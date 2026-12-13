import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { loadCaseData } from './providers.mjs';
import { generateReview, ReviewError } from './review.mjs';

const files = {
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
  '/core.js': ['core.js', 'text/javascript']
};
const port = Number(process.env.PORT || 4088);
let marketCache = null;
let marketPending = null;
let latestCase = null;
let reviewRunning = false;
const jsonHeaders = { 'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store' };

async function serveReview(request,response) {
  const origin = request.headers.origin;
  if (origin && origin !== 'http://127.0.0.1:' + port && origin !== 'http://localhost:' + port) {
    response.writeHead(403,jsonHeaders).end(JSON.stringify({message:'当前来源无法调用本地复盘接口。'}));
    return;
  }
  if (!request.headers['content-type']?.startsWith('application/json')) {
    response.writeHead(415,jsonHeaders).end(JSON.stringify({message:'复盘请求格式不支持。'}));
    return;
  }
  if (reviewRunning) {
    response.writeHead(429,jsonHeaders).end(JSON.stringify({message:'已有复盘请求正在处理。'}));
    return;
  }
  reviewRunning = true;
  try {
    let raw = '';
    for await (const chunk of request) {
      raw += chunk;
      if (Buffer.byteLength(raw) > 1024) throw new ReviewError('invalid_input','复盘请求超出长度限制。');
    }
    let input;
    try { input = JSON.parse(raw); } catch { throw new ReviewError('invalid_input','复盘请求 JSON 无效。'); }
    if (!input || typeof input !== 'object' || Object.keys(input).some(key => !['profile','view','snapshotId'].includes(key)) ||
        typeof input.profile !== 'string' || typeof input.view !== 'string' ||
        (input.snapshotId !== undefined && (typeof input.snapshotId !== 'string' || !/^[\da-f-]{36}$/.test(input.snapshotId)))) {
      throw new ReviewError('invalid_input','复盘请求仅接受模拟焦点和视角。');
    }
    const data = latestCase && latestCase.data.snapshotId === input.snapshotId &&
      Date.now() < latestCase.expires ? latestCase.data : null;
    if (input.snapshotId && !data) throw new ReviewError('expired','当前行情快照已更新或过期，请重新读取行情。');
    const result = await generateReview(input,process.env,fetch,data);
    response.writeHead(200,jsonHeaders).end(JSON.stringify(result));
  } catch(error) {
    const known = error instanceof ReviewError;
    const code = known ? error.code : 'internal';
    response.writeHead(code === 'invalid_input' ? 400 : code === 'expired' ? 409 : code === 'unconfigured' ? 503 : 502,jsonHeaders)
      .end(JSON.stringify({code,message:known ? error.message : '复盘模型服务暂时不可用。'}));
  } finally {
    reviewRunning = false;
  }
}

async function serveMarket(response) {
  const headers = { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' };
  try {
    if (!marketCache || Date.now() >= marketCache.expires) {
      marketPending ??= loadCaseData().then(result => {
        const data = { ...result, snapshotId:randomUUID() };
        latestCase = { data,expires:Date.now() + 300_000 };
        if (data.market && !data.market.missing.length && !data.index?.missing.length &&
            Object.values(data.statuses).every(status => status.state !== 'failed')) {
          marketCache = { data, expires:Date.now() + 300_000 };
        }
        return data;
      }).finally(() => { marketPending = null; });
      return response.writeHead(200,headers).end(JSON.stringify(await marketPending));
    }
    response.writeHead(200,headers).end(JSON.stringify(marketCache.data));
  } catch {
    response.writeHead(502,headers).end(JSON.stringify({ code:'internal', message:'复盘数据服务暂时不可用。' }));
  }
}

const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url,'http://localhost');
  if (pathname === '/api/market' && request.method === 'GET') {
    await serveMarket(response);
    return;
  }
  if (pathname === '/api/review' && request.method === 'POST') {
    await serveReview(request,response);
    return;
  }
  const entry = Object.hasOwn(files,pathname) ? files[pathname] : null;
  if (!entry) {
    response.writeHead(404).end();
    return;
  }
  try {
    const bytes = await readFile(new URL('./dist/' + entry[0], import.meta.url));
    response.writeHead(200, { 'Content-Type': entry[1] + '; charset=utf-8', 'Cache-Control':'no-store' }).end(bytes);
  } catch {
    response.writeHead(500).end();
  }
});
server.on('error', error => {
  console.error(error.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
