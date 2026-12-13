import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { loadCaseData } from './providers.mjs';
import { generateReview, ReviewError } from './review.mjs';
import { describeCategories, hasDataCategory, loadDataCategory, selectedTicker } from './data-explorer.mjs';
import { MarketError } from './market.mjs';
import { describeExtraOperations, describeOpenOperations, getOperation, isUncacheableOperation, loadOperationExample, parseOperationRequest, queryOperation } from './fuyao-endpoints.mjs';
import { parquetRequest, readParquetPage } from './fuyao-parquet.mjs';
import { assetTypes, loadNewsDetail, loadTickers, tickerQuery } from './fuyao-catalog.mjs';
import { loadPublicExample, publicCatalog } from './public-data.mjs';

const files = {
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
  '/data-results.js': ['data-results.js', 'text/javascript'],
  '/data-series.js': ['data-series.js', 'text/javascript'],
  '/data-plot.js': ['data-plot.js', 'text/javascript'],
  '/core.js': ['core.js', 'text/javascript'],
  '/fuyao-inventory.json': ['../FUYAO-API-inventory.json','application/json']
};
const port = Number(process.env.PORT || 4088);
const host = process.env.HOST || '127.0.0.1';
const publicDemo = process.env.PUBLIC_DEMO === '1';
const reviewOrigins = new Set(['http://127.0.0.1:' + port,'http://localhost:' + port]);
if (process.env.PUBLIC_ORIGIN) {
  const configured = new URL(process.env.PUBLIC_ORIGIN);
  if (configured.protocol !== 'https:' || configured.origin !== process.env.PUBLIC_ORIGIN) {
    throw new Error('PUBLIC_ORIGIN 需要填写 HTTPS 源地址，不带路径或末尾斜线。');
  }
  reviewOrigins.add(configured.origin);
}
let marketCache = null;
let marketPending = null;
let latestCase = null;
let reviewRunning = false;
const jsonHeaders = { 'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store' };
const dataCache = new Map();
let dataInFlight = 0;
const demoLimits = new Map();
const demoWindow = 60_000;
const localDataPaths = new Set(['/api/data/example','/api/data/query','/api/data/parquet','/api/data/detail','/api/tickers']);
const caseDataCategories = new Set(['stock','index','calendar']);
const demoCaps = {review:[50,10],market:[100,15],data:[160,35]};
const inventoryBytes = await readFile(new URL('./FUYAO-API-inventory.json',import.meta.url));
const compressedInventory = gzipSync(inventoryBytes);
function acceptsGzip(request) {
  return (request.headers['accept-encoding'] ?? '').split(',').some(entry=>{
    const [encoding,quality = 'q=1'] = entry.trim().toLowerCase().split(';');
    return encoding.trim() === 'gzip' && Number(quality.trim().slice(2)) > 0;
  });
}

function demoAllowed(request,response,path,params) {
  if (!path.startsWith('/api/')) return true;
  if (localDataPaths.has(path) ||
      (path === '/api/data' && (params.size !== 1 || !hasDataCategory(params.get('category'))))) {
    json(response,403,{code:'demo_scope',message:'公开演示使用工作台提供的样例参数。自定义查询可在本地使用。'});
    return false;
  }
  const now = Date.now();
  const group = path === '/api/review' ? 'review' : path === '/api/market' ? 'market' : 'data';
  const key = (request.headers['cf-connecting-ip'] || request.socket.remoteAddress) + '|' + group;
  for (const [id,limit] of demoLimits) if (limit.until <= now) demoLimits.delete(id);
  const globalKey = 'all|'+group;
  const counters = [globalKey,key].map(id=>demoLimits.get(id) ?? {count:0,until:now+demoWindow});
  const exhausted = counters.filter((limit,i)=>limit.count >= demoCaps[group][i]);
  if (demoLimits.size > 10000 || exhausted.length) {
    const retryAt = exhausted.length ? Math.max(...exhausted.map(limit=>limit.until)) : now+demoWindow;
    response.setHeader('Retry-After',String(Math.ceil((retryAt-now)/1000)));
    json(response,429,{code:'rate_limit',message:'公开演示请求较多，请稍后重试。'});
    return false;
  }
  for (const [i,id] of [globalKey,key].entries()) {
    counters[i].count++;
    demoLimits.set(id,counters[i]);
  }
  return true;
}

function cachedData(key,load,ttl = 60_000) {
  const now = Date.now();
  const entry = dataCache.get(key);
  if (entry?.expires > now) return entry.promise;
  if (dataInFlight >= 4) throw new MarketError('rate_limit','数据请求较多，请稍后重试。');
  for (const [id,value] of dataCache) if (value.expires <= now) dataCache.delete(id);
  if (dataCache.size >= 128) dataCache.delete(dataCache.keys().next().value);
  dataInFlight++;
  const cached = {expires:Infinity,promise:null};
  cached.promise = Promise.resolve().then(load).catch(error=>{
    if (dataCache.get(key) === cached) dataCache.delete(key);
    throw error;
  }).finally(()=>{
    cached.expires = Date.now()+ttl;
    dataInFlight--;
  });
  dataCache.set(key,cached);
  return cached.promise;
}

function json(response,status,value,request) {
  const body = JSON.stringify(value);
  if (request && body.length >= 4096) {
    const headers = {...jsonHeaders,Vary:'Accept-Encoding'};
    if (acceptsGzip(request)) {
      return response.writeHead(status,{...headers,'Content-Encoding':'gzip'}).end(gzipSync(body));
    }
    return response.writeHead(status,headers).end(body);
  }
  response.writeHead(status,jsonHeaders).end(body);
}

async function serveDataRequest(path,params,request,response) {
  try {
    if (path === '/api/data/catalog') {
      const categories = describeCategories();
      const extra = describeExtraOperations();
      const operations = describeOpenOperations();
      return json(response,200,{categories:publicDemo ? publicCatalog(categories,extra,operations) : [...categories,...extra],
        operations,assets:assetTypes,publicDemo},request);
    }
    if (path === '/api/data/preview' && publicDemo) {
      if (params.size !== 1 || !params.has('operation')) throw new MarketError('input','公开样例只接受一个接口名称。');
      const operation = getOperation(params.get('operation'));
      const ttl = operation.path.startsWith('/api/dump/') ? 1_800_000 : 300_000;
      return json(response,200,await cachedData(JSON.stringify(['preview',operation.path]),()=>loadPublicExample(operation),ttl),request);
    }
    if (path === '/api/data/preview') {
      return json(response,404,{code:'not_found',message:'此入口用于公开演示。'});
    }
    if (path === '/api/data/example') {
      if (params.size !== 1 || !params.has('operation')) throw new MarketError('input','示例参数无效。');
      const operation = getOperation(params.get('operation'));
      return json(response,200,await cachedData(JSON.stringify(['example',operation.path]),()=>loadOperationExample(operation)));
    }
    if (path === '/api/data/parquet') {
      const query = parquetRequest(params);
      return json(response,200,await cachedData(JSON.stringify(['parquet',query]),()=>readParquetPage(query)));
    }
    if (path === '/api/data/query') {
      if (params.toString().length > 10000) throw new MarketError('input','查询参数太长。');
      const {operation,query} = parseOperationRequest(params);
      const run = ()=>queryOperation(operation,query);
      if (isUncacheableOperation(operation)) {
        if (dataInFlight >= 4) throw new MarketError('rate_limit','数据请求较多，请稍后重试。');
        dataInFlight++;
        try { return json(response,200,await run()); }
        finally { dataInFlight--; }
      }
      return json(response,200,await cachedData(JSON.stringify([operation.path,Object.entries(query).sort()]),run));
    }
    if (path === '/api/tickers') {
      const query = tickerQuery(params);
      return json(response,200,await cachedData(JSON.stringify(['tickers',query]),()=>loadTickers(query)));
    }
    if (path === '/api/data/detail') {
      const kind = params.get('kind');
      const id = params.get('id');
      if (params.size !== 2 || !params.has('kind') || !params.has('id')) {
        throw new MarketError('input','资讯详情查询参数无效。');
      }
      return json(response,200,await cachedData(JSON.stringify(['detail',kind,id]),()=>loadNewsDetail(kind,id)));
    }
    if ([...params.keys()].some(key=>!['category','code','asset_type'].includes(key) || params.getAll(key).length > 1)) {
      throw new MarketError('input','数据查询参数无效。');
    }
    const category = params.get('category');
    if (!hasDataCategory(category)) return json(response,404,{message:'请选择界面中提供的数据类别。'});
    const selection = selectedTicker(category,params.get('code'),params.get('asset_type'));
    const ttl = publicDemo && !caseDataCategories.has(category) ? 300_000 : 60_000;
    return json(response,200,await cachedData(JSON.stringify([category,selection]),
      ()=>loadDataCategory(category,process.env,fetch,selection),ttl),request);
  } catch (error) {
    const statuses = {input:400,not_found:404,not_ready:404,unsupported:422,rate_limit:429,too_large:413};
    const timeout = ['TimeoutError','AbortError'].includes(error.name) || ['ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT'].includes(error.cause?.code);
    const code = timeout ? 'timeout' : error instanceof SyntaxError ? 'invalid' : error.code ?? 'internal';
    const message = error instanceof MarketError ? error.message : timeout ?
      '扶摇查询超时，请缩小范围或稍后重试。' : '数据服务暂时不可用。';
    json(response,timeout ? 504 : statuses[code] ?? 502,{code,message});
  }
}

async function serveReview(request,response) {
  const origin = request.headers.origin;
  if ((!origin && publicDemo) || (origin && !reviewOrigins.has(origin))) {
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
    if (!input || typeof input !== 'object' || Object.keys(input).some(key => !['profile','view','snapshotId','customFocus'].includes(key)) ||
        typeof input.profile !== 'string' || typeof input.view !== 'string' ||
        (input.snapshotId !== undefined && (typeof input.snapshotId !== 'string' || !/^[\da-f-]{36}$/.test(input.snapshotId)))) {
      throw new ReviewError('invalid_input','复盘请求仅接受焦点、视角和行情快照。');
    }
    const data = latestCase && latestCase.data.snapshotId === input.snapshotId &&
      Date.now() < latestCase.expires ? latestCase.data : null;
    if (input.snapshotId && !data) throw new ReviewError('expired','当前行情快照已更新或过期，请重新读取行情。');
    const result = await generateReview(input,process.env,fetch,data);
    if (data && (latestCase?.data !== data || Date.now() >= latestCase.expires)) {
      throw new ReviewError('expired','本次复盘使用的行情快照已更新或过期，请重新读取行情。');
    }
    response.writeHead(200,jsonHeaders).end(JSON.stringify(result));
  } catch(error) {
    const known = error instanceof ReviewError;
    const code = known ? error.code : 'internal';
    const statuses = {invalid_input:400,expired:409,unconfigured:503,timeout:504,rate_limit:429};
    response.writeHead(statuses[code] ?? 502,jsonHeaders)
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
        const expires = Date.now() + 300_000;
        const data = { ...result, snapshotId:randomUUID(),snapshotExpiresAt:new Date(expires).toISOString() };
        latestCase = { data,expires };
        if (data.market && !data.market.missing.length && data.index && !data.index.missing.length &&
            Object.values(data.statuses).every(status => status.state !== 'failed')) {
          marketCache = { data,expires };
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
  const { pathname,searchParams } = new URL(request.url,'http://localhost');
  if (publicDemo) {
    response.setHeader('X-Content-Type-Options','nosniff');
    response.setHeader('Referrer-Policy','no-referrer');
    response.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'");
    if (!demoAllowed(request,response,pathname,searchParams)) return;
  }
  if (pathname === '/api/market' && request.method === 'GET') {
    await serveMarket(response);
    return;
  }
  if (pathname === '/api/review' && request.method === 'POST') {
    await serveReview(request,response);
    return;
  }
  if ((['/api/data','/api/data/catalog','/api/data/preview'].includes(pathname) || localDataPaths.has(pathname)) && request.method === 'GET') {
    await serveDataRequest(pathname,searchParams,request,response);
    return;
  }
  const entry = Object.hasOwn(files,pathname) ? files[pathname] : null;
  if (!entry) {
    response.writeHead(404).end();
    return;
  }
  try {
    if (pathname === '/fuyao-inventory.json') {
      const headers = {...jsonHeaders,Vary:'Accept-Encoding'};
      if (acceptsGzip(request)) {
        return response.writeHead(200,{...headers,'Content-Encoding':'gzip'}).end(compressedInventory);
      }
      return response.writeHead(200,headers).end(inventoryBytes);
    }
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
server.listen(port, host, () => console.log('http://' + host + ':' + port));
