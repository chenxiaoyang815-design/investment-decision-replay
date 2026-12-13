import { flashArticleId, loadNewsDetail } from './fuyao-catalog.mjs';
import { getOperation, parseOperationRequest, queryOperation } from './fuyao-endpoints.mjs';
import { hasDynamicExample, sampleTradingDate, updateExample } from './fuyao-examples.mjs';
import { readParquetPage } from './fuyao-parquet.mjs';
import { MarketError } from './market.mjs';

const flashList = '/api/news/flash/list';
const noticeList = '/api/news/notice/list';
const flashRefresh = '/api/news/flash/refresh';
const articleDetail = '/api/news/article/detail';
const noticeDetail = '/api/news/notice/detail';
const dailyPositions = new Set([
  '/api/futures/positions/company-variety-daily',
  '/api/futures/positions/variety-daily'
]);

function exampleParams(operation, values = operation.example) {
  const params = new URLSearchParams({operation:operation.path});
  for (const {name} of operation.requestKeys) {
    if (values?.[name] != null && String(values[name]).trim()) params.set(name,values[name]);
  }
  return params;
}

async function exampleNews(operation,env,fetcher) {
  const isNotice = operation.path === noticeDetail;
  const list = getOperation(isNotice ? noticeList : flashList);
  const {query} = parseOperationRequest(exampleParams(list));
  const {data} = await queryOperation(list,query,env,fetcher);
  const items = Array.isArray(data?.items) ? data.items : [];
  if (operation.path === flashRefresh) {
    const cursor = items.findLast(item=>typeof item?.seq === 'string' &&
      Number.isSafeInteger(item.create_time_ms) && item.create_time_ms % 1000 === 0);
    if (!cursor) throw new MarketError('not_ready','当前快讯样例没有可用于增量查询的游标。');
    const params = exampleParams(operation,{...query,seq:cursor.seq,create_time_ms:cursor.create_time_ms});
    const latest = parseOperationRequest(params);
    return {...await queryOperation(operation,latest.query,env,fetcher),parameters:latest.query};
  }
  const match = items.map(item=>({
    id:isNotice ? item?.seq : flashArticleId(item?.encoded_url),
    url:isNotice ? item?.pc_url : item?.encoded_url
  })).find(({id})=>typeof id === 'string' && /^[A-Za-z0-9._~+=-]{1,100}$/.test(id) && id !== '.' && id !== '..');
  if (!match) throw new MarketError('not_ready','当前样例没有可对照的资讯详情。');
  const kind = isNotice ? 'notice' : 'article';
  const detail = await loadNewsDetail(kind,match.id,env,fetcher);
  const {state,doc,...summary} = detail;
  let sourceUrl;
  if (typeof match.url === 'string') {
    const url = URL.parse(match.url);
    if (url && ['http:','https:'].includes(url.protocol) && url.host === 'news.10jqka.com.cn' && !url.username && !url.password) {
      url.protocol = 'https:';
      sourceUrl = url.href;
    }
  }
  return {state,doc,source:'扶摇金融数据',sourceUrl,operation:operation.path,data:summary,
    rawLabel:'上游资讯的摘要字段',fetchedAt:new Date().toISOString()};
}

export async function loadPublicExample(operation,env = process.env,fetcher = fetch) {
  const path = operation.path;
  const key = env.FUYAO_API_KEY?.trim();
  if (!key) return {state:'unconfigured',source:'扶摇金融数据',operation:path};
  if (path.startsWith('/api/dump/market-dumps/')) {
    const dataset = path.split('/').at(-2);
    const preview = await readParquetPage({dataset,rowStart:0},env,fetcher);
    return {...preview,fileRowStart:0,fetchedAt:new Date().toISOString()};
  }
  if ([articleDetail,noticeDetail,flashRefresh].includes(path)) return exampleNews(operation,env,fetcher);
  let values = operation.example;
  if (hasDynamicExample(path)) values = await updateExample(path,values,key,fetcher);
  if (dailyPositions.has(path)) values = {...values,date:await sampleTradingDate(key,fetcher)};
  const {query} = parseOperationRequest(exampleParams(operation,values));
  return {...await queryOperation(operation,query,env,fetcher),parameters:query};
}

const dedicatedExamples = new Set([
  '/api/meta/tickers/search', '/api/meta/tickers/list', articleDetail, noticeDetail
]);

export function publicCatalog(categories,extra,operations) {
  return [...categories,...extra,...operations.filter(operation=>dedicatedExamples.has(operation.id))];
}
