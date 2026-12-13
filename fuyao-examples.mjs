import { MarketError } from './market.mjs';
import { requestFuyao } from './providers.mjs';
import { isThscode } from './fuyao-catalog.mjs';

const shanghaiDay = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'});
const calendar = '/api/a-share/calendar/trading-days';
const future = '/api/futures/contracts/main-list';
const option = '/api/options/contracts/list';

export async function sampleTradingDate(key,fetcher=fetch,now=Date.now()) {
  const cutoff = shanghaiDay.format(now-86_400_000);
  const since = shanghaiDay.format(now-16*86_400_000);
  const {data} = await requestFuyao({path:calendar,query:{
    start_date:since.replaceAll('-',''),end_date:cutoff.replaceAll('-','')
  }},key,fetcher,AbortSignal.timeout(8000));
  const dates = data.item.map(row=>row?.date).filter(date=>typeof date === 'string' &&
    /^\d{8}$/.test(date) && date >= since.replaceAll('-','') && date <= cutoff.replaceAll('-','')).sort();
  if (!dates.length) throw new MarketError('not_ready','扶摇暂未返回最近已结束的交易日。');
  return dates.at(-1).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
}

export async function sampleContract(kind,key,fetcher=fetch,now=Date.now()) {
  const futures = kind === 'futures';
  const day = shanghaiDay.format(now);
  const {data} = await requestFuyao({path:futures ? future : option,query:futures ? {} : {limit:100,offset:0}},
    key,fetcher,AbortSignal.timeout(8000));
  const available = data.item.filter(row=>row && isThscode(row.thscode) &&
    typeof row.end_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.end_date) && row.end_date >= day &&
    (typeof row.list_date !== 'string' || row.list_date <= day));
  const row = futures ? available.find(item=>item.variety_code === 'CU') : available[0];
  if (!row) throw new MarketError('not_ready','扶摇合约目录没有找到仍可用的示例合约，建议选择具体标的。');
  return {code:row.thscode,variety:row.variety_code};
}

export function hasDynamicExample(path) {
  return /^\/api\/(futures|options)\/(prices\/|calendar\/|contracts\/detail$|basis\/historical$|positions\/contract-|warehouse-receipts\/historical$)/.test(path) ||
    /^\/api\/a-share\/special-data\/limit-(up|down|break)-pool$/.test(path);
}

export async function updateExample(path,query,key,fetcher=fetch) {
  if (!key || !hasDynamicExample(path)) return {...query};
  const updated = {...query};
  const group = path.split('/')[2];
  if (group === 'futures' || group === 'options') {
    const {code,variety} = await sampleContract(group,key,fetcher);
    updated.thscode = code;
    if (Object.hasOwn(updated,'variety')) updated.variety = variety;
  }
  if (/(?:contract-daily|contract-historical|trading-schedule|warehouse-receipts\/historical|limit-(?:up|down|break)-pool)$/.test(path)) {
    const tradingDay = await sampleTradingDate(key,fetcher);
    if (path.endsWith('/contract-daily')) updated.date = tradingDay;
    else if (path.endsWith('/trading-schedule')) Object.assign(updated,{start_date:tradingDay,end_date:tradingDay});
    else if (path.endsWith('/contract-historical') || path.endsWith('/warehouse-receipts/historical')) {
      const day = shanghaiDay.format(Date.parse(tradingDay+'T00:00:00+08:00')-14*86_400_000);
      updated.start_date = day;
      if (path.endsWith('/contract-historical')) updated.company = '中信期货';
      else updated.end_date = tradingDay;
    } else updated.date_ms = Date.parse(tradingDay+'T00:00:00+08:00');
  }
  return updated;
}
