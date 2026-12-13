import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { loadCaseData } from './providers.mjs';

const files = {
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
  '/core.js': ['core.js', 'text/javascript']
};
const port = Number(process.env.PORT || 4088);
let marketCache = null;
let marketPending = null;

async function serveMarket(response) {
  const headers = { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' };
  try {
    if (!marketCache || Date.now() >= marketCache.expires) {
      marketPending ??= loadCaseData().then(data => {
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
  const entry = Object.hasOwn(files,pathname) ? files[pathname] : null;
  if (!entry) {
    response.writeHead(404).end();
    return;
  }
  try {
    const bytes = await readFile(new URL('./dist/' + entry[0], import.meta.url));
    response.writeHead(200, { 'Content-Type': entry[1] + '; charset=utf-8' }).end(bytes);
  } catch {
    response.writeHead(500).end();
  }
});
server.on('error', error => {
  console.error(error.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
