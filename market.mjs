export const marketUrl = new URL('https://push2his.eastmoney.com/api/qt/stock/kline/get');
marketUrl.search = new URLSearchParams({
  secid:'1.600519', klt:'101', fqt:'0', beg:'20250403', end:'20250408', lmt:'10',
  fields1:'f1,f2,f3,f4,f5,f6', fields2:'f51,f52,f53,f54,f55,f56,f57'
}).toString();

const expectedDates = ['2025-04-03','2025-04-07','2025-04-08'];
export const indexUrl = new URL(marketUrl);
indexUrl.searchParams.set('secid','1.000001');

export class MarketError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function normalizeMarket(payload, isIndex = false) {
  if (payload?.rc !== 0) throw new MarketError('upstream_error','行情接口返回业务错误。');
  const data = payload.data;
  if (data == null) throw new MarketError('missing','行情接口未返回该标的数据。');
  if (data.code !== (isIndex ? '000001' : '600519') || data.market !== 1 || !Array.isArray(data.klines)) {
    throw new MarketError('invalid','行情的标的或字段与请求不一致。');
  }
  const byDate = new Map();
  for (const row of data.klines) {
    const fields = typeof row === 'string' ? row.split(',') : [];
    const [date, ...values] = fields;
    if (fields.length !== 7 || !expectedDates.includes(date) ||
        values.some(value => !/^\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(Number(value)))) {
      throw new MarketError('invalid','行情返回了区间外或无法解析的记录。');
    }
    const [open,close,high,low,volume,turnover] = values.map(Number);
    if (low <= 0 || high < Math.max(open,close) || low > Math.min(open,close) || !Number.isSafeInteger(volume)) {
      throw new MarketError('invalid','行情的价格范围或成交量未通过校验。');
    }
    const prior = byDate.get(date);
    if (prior && prior.raw !== row) throw new MarketError('conflict','同一交易日出现不同的原始行情。');
    byDate.set(date,{ date, open, close, high, low, volume, turnover, raw:row });
  }
  return {
    code:isIndex ? '000001.SH' : '600519.SH',
    source:isIndex ? '东方财富指数历史行情' : '东方财富历史行情',
    sourceUrl:(isIndex ? indexUrl : marketUrl).href,
    bars:expectedDates.flatMap(date => byDate.has(date) ? [byDate.get(date)] : []),
    missing:expectedDates.filter(date => !byDate.has(date))
  };
}

export async function fetchMarket(fetcher = fetch, isIndex = false, {includeRaw = false} = {}) {
  let response;
  let payload;
  try {
    response = await fetcher(isIndex ? indexUrl : marketUrl, {
      signal:AbortSignal.timeout(8000),
      headers:{ Accept:'application/json' },
      redirect:'error'
    });
    if (!response.ok) throw new MarketError('http','行情接口返回 HTTP ' + response.status + '。');
    payload = await response.json();
  } catch (error) {
    if (error instanceof MarketError) throw error;
    if (['TimeoutError','AbortError'].includes(error.name)) throw new MarketError('timeout','行情接口请求超时。');
    if (error instanceof SyntaxError) throw new MarketError('invalid','行情接口未返回有效 JSON。');
    throw new MarketError('network','行情接口网络连接失败。');
  }
  return { ...normalizeMarket(payload,isIndex), fetchedAt:new Date().toISOString(), ...(includeRaw ? {rawData:payload.data} : {}) };
}
