import { MarketError } from './market.mjs';
import { requestFuyao } from './providers.mjs';

export const fuyaoDoc = slug => 'https://fuyao.aicubes.cn/docs/api-reference/' + slug + '/';
export const assetTypes = Object.freeze({
  'a-share':'A 股','a-share-index':'指数 / 板块','fund-otc':'场外基金',
  'fund-etf':'ETF','fund-lof':'LOF','fund-reits':'REITs','forex':'外汇',
  'futures':'期货合约','futures-commodity-index':'期货商品指数','options':'期权合约'
});
export const fundTypes = ['fund-otc','fund-etf','fund-lof','fund-reits'];
export const isThscode = value => typeof value === 'string' && /^[A-Z0-9][A-Z0-9_-]{0,30}\.[A-Z0-9]{1,8}$/.test(value);
const pageSize = 12;
const exchanges = new Set(['SH','SZ','BJ','HK','CFFEX','SHFE','INE','DCE','CZCE','GFEX','SSE','SZSE']);
const iso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;

export function tickerQuery(params) {
  if ([...params.keys()].some(key=>!['q','asset_type','exchange','page'].includes(key) || params.getAll(key).length > 1)) {
    throw new MarketError('input','标的查询参数无效。');
  }
  const q = (params.get('q') ?? '').normalize('NFKC').trim();
  const asset = params.get('asset_type');
  const exchange = params.get('exchange')?.toUpperCase();
  const page = params.get('page') ?? '1';
  if (q.length > 48 || (q && !/^[\p{L}\p{N} .·()_+&%-]+$/u.test(q)) ||
      (asset && !Object.hasOwn(assetTypes,asset)) || (exchange && !exchanges.has(exchange)) ||
      !/^[1-9][0-9]{0,3}$/.test(page) || (q && page !== '1') || (!q && exchange)) {
    throw new MarketError('input','请检查关键词、资产类型、交易所或页码。');
  }
  return {q,asset:asset || null,exchange:exchange || null,page:Number(page)};
}

export async function loadTickers({q,asset,exchange,page},env = process.env,fetcher = fetch) {
  const doc = fuyaoDoc(q ? 'ticker-search' : 'ticker-list');
  const path = q ? '/api/meta/tickers/search' : '/api/meta/tickers/list';
  const base = {source:'扶摇金融数据',doc,page,operation:path,mode:q ? 'search' : 'list'};
  const key = env.FUYAO_API_KEY?.trim();
  if (!key) return {...base,state:'unconfigured',items:[],hasNext:false};
  const query = {limit:pageSize};
  if (asset) query.asset_type = asset;
  if (q) {
    query.q = q;
    if (exchange) query.exchange = exchange;
  } else {
    query.offset = (page-1)*pageSize;
  }
  const {data,requestId} = await requestFuyao({path,query,maxBytes:500_000},key,fetcher,AbortSignal.timeout(9000));
  const found = new Map();
  for (const [index,row] of data.item.slice(0,pageSize).entries()) {
    if (!isThscode(row?.thscode) || typeof row.name !== 'string' || !row.name.trim() ||
        !Object.hasOwn(assetTypes,row.asset_type) || (asset && row.asset_type !== asset) ||
        (found.has(row.thscode) && found.get(row.thscode).asset !== row.asset_type)) {
      throw new MarketError('invalid','扶摇标的代码或资产类型未通过校验。');
    }
    found.set(row.thscode,{
      code:row.thscode,name:row.name,asset:row.asset_type,rawPath:['item',index],
      exchange:typeof row.exchange === 'string' ? row.exchange : null,
      currency:typeof row.currency === 'string' ? row.currency : null,
      listed:iso(row.list_date),expires:iso(row.end_date),lastTrade:iso(row.last_trade_date),
      lastDelivery:iso(row.last_delivery_date)
    });
  }
  const items = [...found.values()];
  const dataTime = Number.isSafeInteger(data.timestamp) && data.timestamp > 0 && data.timestamp <= 8640000000000000 ?
    new Date(data.timestamp).toISOString() : null;
  return {...base,state:items.length ? 'ok' : 'empty',items,rawData:data,requestId,hasNext:!q && data.item.length >= pageSize,dataTime};
}

export function flashArticleId(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    const match = url.pathname.match(/\/([A-Za-z0-9._~+=-]{1,100})\.shtml$/);
    return url.protocol === 'https:' && url.hostname === 'news.10jqka.com.cn' && match && !['.','..'].includes(match[1]) ?
      match[1] : null;
  } catch { return null; }
}

export async function loadNewsDetail(kind,id,env = process.env,fetcher = fetch) {
  if (!['article','notice'].includes(kind) || typeof id !== 'string' ||
      !/^[A-Za-z0-9._~+=-]{1,100}$/.test(id) || ['.','..'].includes(id)) {
    throw new MarketError('input','资讯详情标识无效。');
  }
  const article = kind === 'article';
  const doc = fuyaoDoc(article ? 'news-article-detail' : 'news-notice');
  const key = env.FUYAO_API_KEY?.trim();
  if (!key) return {state:'unconfigured',doc};
  const {data} = await requestFuyao({
    path:'/api/news/'+kind+'/detail',
    query:article ? {client_type:'WEB',encoded_seq:id} : {seq:id},
    expectsItems:false
  },key,fetcher,AbortSignal.timeout(9000));
  if (data?.[article ? 'encoded_seq' : 'seq'] !== id || typeof data.title !== 'string' || !data.title.trim()) {
    throw new MarketError('invalid','扶摇返回的资讯标识或标题不一致。');
  }
  const str = value => typeof value === 'string' ? value.slice(0,500) : null;
  const points = Array.isArray(data.summary?.items) ?
    data.summary.items.slice(0,5).filter(item=>typeof item?.title === 'string' && typeof item?.content === 'string')
      .map(item=>({title:str(item.title),text:str(item.content)})) : [];
  return {state:'ok',doc,title:str(data.title),source:str(data.source),period:str(data.report_period),
    publishedAt:article && Number.isSafeInteger(data.publish_time_ms) && data.publish_time_ms > 0 &&
      data.publish_time_ms <= 8640000000000000 ? new Date(data.publish_time_ms).toISOString() : null,
    summary:article ? str(data.summary) : null,points};
}
