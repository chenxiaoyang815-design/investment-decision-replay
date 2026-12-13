import { readFileSync } from 'node:fs';
import { MarketError } from './market.mjs';
import { requestFuyao } from './providers.mjs';
import { hasDynamicExample, updateExample } from './fuyao-examples.mjs';
import { assetTypes, fundTypes, isThscode } from './fuyao-catalog.mjs';

const inventory = JSON.parse(readFileSync(new URL('./FUYAO-API-inventory.json',import.meta.url),'utf8'));
const openOperations = new Map(inventory.rest.filter(entry=>entry.auth === 'X-api-key' && entry.method === 'GET')
  .map(entry=>[entry.path,entry]));
const groupNames = {
  'a-share':'股票数据','a-share-index':'指数数据',fund:'基金数据',futures:'期货数据',
  options:'期权数据',news:'资讯','hk-share':'港股数据',dump:'数据导出',meta:'公共基础数据'
};
const dateKeys = new Set(['date','begin_date','start_date','end_date','from','to']);
const jsonKeys = new Set(['buy_conditions','sell_conditions','tab']);
const numericKeys = new Set(['start','end','create_time_ms','date_ms','page','size','limit','tag_id','max_buy_times']);
const fundPages = new Set(['fund-company','fund-managers','fund-quota','fund-offerings','fund-backtest']);
const tags = ['21103','34843','33775','21111','21105','21107'];

const overrides = {
  '/api/a-share/prices/historical-batch':{interval:['1d','1w','1mo'],adjust:['forward','none','backward']},
  '/api/a-share/auction/snapshot':{stage:['final','live']},
  '/api/a-share-index/catalog/ths-index-list':{tag:['cn_concept','region','tszs','industry']},
  '/api/fund/offerings/list':{subscribe:['active','upcoming']},
  '/api/hk-share/ipo/calendar-list':{status:['subscribable','awaiting_listing']},
  '/api/a-share/ipo/calendar-list':{market:['sh_sz','bj'],status:['upcoming','subscribable','awaiting_listing']},
  '/api/news/article/detail':{client_type:['WEB','WEB_ENCRYPTED','PC','PC_LIST']}
};

function optionsFor(operation,name) {
  const specific = overrides[operation.path]?.[name];
  if (specific) return specific;
  if (name === 'adjust') return ['none','forward','backward'];
  if (name === 'tag_id') return tags;
  if (name === 'period' && operation.path.includes('/financials/')) return ['annual','quarterly'];
  if (name === 'period' && /hot-stock-list$|skyrocket-list$/.test(operation.path)) return ['day','hour'];
  if (name === 'session') return ['pre_market','intraday','post_market'];
  if (name === 'trade_date' && /\/intraday$/.test(operation.path)) return ['0'];
  if (name === 'time_period' && /\/prices\/daily$/.test(operation.path)) return ['day_1'];
  if (name === 'interval' && /\/historical(?:-batch)?$/.test(operation.path)) return ['1d'];
  if (name === 'sort_dir') return ['asc','desc'];
  if (['buy','exclude_st','important_only'].includes(name)) return ['true','false'];
  return null;
}

function assetsFor(operation) {
  if (!operation.requestKeys.some(key=>['thscode','thscodes'].includes(key.name))) return [];
  const domain = operation.path.split('/')[2];
  if (domain === 'a-share-index') {
    return operation.path.endsWith('/ths-index-list-by-stock') ? ['a-share'] : ['a-share-index'];
  }
  if (domain === 'a-share' || domain === 'news') return ['a-share'];
  if (domain === 'fund') {
    if (operation.path.includes('/market/')) return operation.path.endsWith('/snapshot') ? ['fund-etf','fund-lof'] : ['fund-etf'];
    if (!fundPages.has(operation.page.split('/').at(-2)) || operation.path.endsWith('/backtest/result')) return fundTypes;
  }
  if (domain === 'futures') return operation.path.includes('/prices/') ? ['futures','futures-commodity-index'] : ['futures'];
  return domain === 'options' ? ['options'] : [];
}

function describeOperation(operation) {
  const assets = assetsFor(operation);
  const fields = operation.requestKeys.map(key=>{
    let value = operation.example?.[key.name] ?? '';
    if (operation.path.endsWith('/flash/refresh') && ['seq','create_time_ms'].includes(key.name)) value = '';
    return {...key,value,options:optionsFor(operation,key.name)};
  });
  return {id:operation.path,label:operation.label,group:groupNames[operation.path.split('/')[2]],assets,fields,
    doc:inventory.origin+operation.page,method:operation.method,upstream:operation.path,
    download:operation.path.startsWith('/api/dump/'),dynamicExample:hasDynamicExample(operation.path),
    flashRefresh:operation.path === '/api/news/flash/refresh'};
}

export function describeOpenOperations() {
  return [...openOperations.values()].map(operation=>describeOperation(operation));
}

export function describeExtraOperations() {
  return [...openOperations.values()].filter(operation=>operation.workspace === 'extended').map(operation=>describeOperation(operation));
}

export async function loadOperationExample(operation,env=process.env,fetcher=fetch) {
  const key = env.FUYAO_API_KEY?.trim();
  if (!key) return {state:'unconfigured',values:{}};
  if (!hasDynamicExample(operation.path)) throw new MarketError('input','此查询没有动态示例。');
  const chosen = await updateExample(operation.path,operation.example,key,fetcher);
  const accepted = new Set(operation.requestKeys.map(field=>field.name));
  return {state:'ok',values:Object.fromEntries(Object.entries(chosen).filter(([key])=>accepted.has(key)))};
}

export function isUncacheableOperation(operation) {
  return operation.path.startsWith('/api/dump/') || operation.path === '/api/news/flash/refresh';
}

export function listOpenOperations() {
  return [...openOperations.keys()];
}

export function getOperation(path) {
  const operation = openOperations.get(path);
  if (!operation) throw new MarketError('not_found','当前工作台没有该公开接口。');
  return operation;
}

function inputError(label) {
  throw new MarketError('input',label);
}

function validDay(value) {
  const date = value.length === 8 ? value.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3') : value;
  const stamp = Date.parse(date+'T00:00:00Z');
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(stamp) && new Date(stamp).toISOString().startsWith(date);
}

function validateParameter(operation,key,value) {
  const {name,type} = key;
  if (value.length > (jsonKeys.has(name) ? 1200 : 4000) || (jsonKeys.has(name) ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/).test(value)) inputError(name+' 格式无效。');
  const options = optionsFor(operation,name);
  if (options && !options.includes(value)) inputError(name+' 的取值不在文档范围内。');
  if (name === 'thscode' || name === 'thscodes') {
    const batch = name === 'thscodes' || ['/api/fund/market/snapshot','/api/a-share-index/constituents/ths-index-list-by-stock'].includes(operation.path);
    const limit = operation.path.endsWith('-batch') ? 10 : operation.path.includes('/fund/performance/') ? 20 : 100;
    const list = value.split(',').map(code=>code.trim().toUpperCase());
    if ((!batch && list.length !== 1) || list.length > limit || !list.every(isThscode)) inputError(name+' 需要完整标的代码，代码数量须符合接口限制。');
    return list.join(',');
  }
  if (name === 'asset_type' && !value.split(',').every(type=>Object.hasOwn(assetTypes,type.trim()))) inputError('asset_type 不是扶摇支持的资产类型。');
  if (dateKeys.has(name) && !validDay(value)) inputError(name+' 需要有效日期。');
  if (name === 'seq' && operation.path.startsWith('/api/news/flash/') &&
      (!/^\d{1,19}$/.test(value) || BigInt(value)>9223372036854775807n)) inputError('seq 需要原始长整数字符串。');
  if (name === 'encoded_seq' || name === 'seq' && operation.path.endsWith('/notice/detail')) {
    if (!/^[A-Za-z0-9._~+=-]{1,100}$/.test(value) || ['.','..'].includes(value)) inputError(name+' 需要来源返回的资讯标识。');
  }
  if (jsonKeys.has(name)) {
    let decoded;
    try { decoded = JSON.parse(value); } catch { inputError(name+' 需要有效的 JSON 数据。'); }
    if (name === 'tab' ? !Array.isArray(decoded) || !decoded.length || decoded.some(item=>typeof item !== 'string') :
      !decoded || typeof decoded !== 'object') inputError(name+' 的 JSON 结构无效。');
  }
  if (type === 'integer' || type === 'long' || numericKeys.has(name) && type !== 'string') {
    const numeric = Number(value);
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(numeric)) inputError(name+' 需要非负整数。');
    if (['page','size','limit','max_buy_times'].includes(name) && numeric === 0) inputError(name+' 需要正整数。');
    if (name === 'create_time_ms' && numeric%1000) inputError('create_time_ms 须与快讯条目一致并能被 1000 整除。');
    if (name === 'limit' && numeric > (operation.path === '/api/meta/tickers/list' ? 10000 : 1000)) inputError('limit 超出工作台允许的范围。');
    if (name === 'size' && numeric > 200) inputError('size 超出工作台允许的范围。');
  }
  if (type === 'number' && (!/^[+-]?\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(Number(value)))) inputError(name+' 需要数值。');
  if (name === 'per_buy_amount' && Number(value)<=0) inputError('每次回测投入需要为正数。');
  return value;
}

export function parseOperationRequest(params) {
  const operation = getOperation(params.get('operation'));
  if (params.getAll('operation').length !== 1 || params.size > 40) inputError('接口或参数数量无效。');
  const definitions = new Map(operation.requestKeys.map(key=>[key.name,key]));
  const query = {};
  for (const [name,value] of params) {
    if (name === 'operation') continue;
    if (!definitions.has(name) || params.getAll(name).length !== 1) inputError('接口不接受参数 '+name+'。');
    if (value.trim()) query[name] = validateParameter(operation,definitions.get(name),value.trim());
  }
  for (const [name,definition] of definitions) {
    if (definition.required && !Object.hasOwn(query,name)) inputError('请填写必填参数 '+name+'。');
  }
  const {start,end} = query;
  if (definitions.has('start') && definitions.has('end') &&
      (Boolean(start) !== Boolean(end) || Number(start)>Number(end))) inputError('起止时间须成对填写，结束时间不得早于开始时间。');
  if (start && end && operation.path.includes('/financials/') && query.limit) {
    inputError('财报的时间范围与最近期数 limit 只能选一种。');
  }
  if (start && end && operation.path.includes('/historical')) {
    const limitYears = operation.path.startsWith('/api/fund/') ? 5 : 10;
    const startDay = new Date(Number(start)+8*3600000);
    const last = new Date(startDay);
    last.setUTCDate(1);
    last.setUTCFullYear(startDay.getUTCFullYear()+limitYears);
    const monthEnd = new Date(last);
    monthEnd.setUTCMonth(last.getUTCMonth()+1,0);
    last.setUTCDate(Math.min(startDay.getUTCDate(),monthEnd.getUTCDate()));
    if (Number(end)>last.getTime()-8*3600000) inputError('历史查询超过 '+limitYears+' 个自然年的工作台范围。');
  }
  if (query.thscode && query.thscodes) inputError('thscode 和 thscodes 请选择一个。');
  if (/^\/api\/fund\/performance\/(drawdowns|returns)$/.test(operation.path) && !query.thscode && !query.thscodes) inputError('请填写一个或多个基金代码。');
  return {operation,query};
}

function signedLink(data) {
  const fields = ['download_url','presigned_url','signed_url','url','downloadUrl','presignedUrl','signedUrl'];
  for (const value of [typeof data === 'string' ? data : null,...fields.map(field=>data?.[field])]) {
    if (typeof value !== 'string' || value.length > 8192) continue;
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && !url.username && !url.password &&
          (url.searchParams.has('X-Amz-Signature') || url.searchParams.has('Signature'))) return url.href;
    } catch { continue; }
  }
  return null;
}

export async function queryOperation(operation,query,env=process.env,fetcher=fetch) {
  const meta = describeOperation(operation);
  const result = {source:'扶摇金融数据',doc:meta.doc,operation:operation.path};
  const key = env.FUYAO_API_KEY?.trim();
  if (!key) return {...result,state:'unconfigured'};
  const json = await requestFuyao({path:operation.path,query,expectsItems:false,maxBytes:5*1024*1024},key,fetcher,
    AbortSignal.timeout(operation.path.endsWith('/backtest/result') ? 30000 : 12000));
  const data = json.data;
  if (data == null || typeof data !== 'object' && !meta.download) {
    throw new MarketError('invalid','扶摇响应没有可展示的数据。');
  }
  if (meta.download) {
    const download = signedLink(data);
    if (!download) throw new MarketError('invalid','扶摇未返回可识别的 HTTPS 签名下载地址。');
    const expiresAt = typeof data?.presigned_url_expires_at === 'string' && Number.isFinite(Date.parse(data.presigned_url_expires_at)) ?
      new Date(data.presigned_url_expires_at).toISOString() : null;
    if (expiresAt && Date.parse(expiresAt) <= Date.now()) throw new MarketError('not_ready','扶摇返回的链接已过期，请重新读取。');
    return {...result,state:'ok',download,expiresAt,fetchedAt:new Date().toISOString()};
  }
  return {...result,state:'ok',data,requestId:json.requestId,fetchedAt:new Date().toISOString()};
}
