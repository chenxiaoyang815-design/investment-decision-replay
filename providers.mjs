import { MarketError, fetchMarket } from './market.mjs';

const startDay = '2025-04-03';
const endDay = '2025-04-08';
const caseDays = [startDay,'2025-04-07',endDay];
const stock = '600519.SH';
const index = '000001.SH';
const cnDate = new Intl.DateTimeFormat('sv-SE',{ timeZone:'Asia/Shanghai' });
export const ifindNewsUrl = 'https://api-mcp.51ifind.com:8643/ds-mcp-servers/hexin-ifind-ds-news-mcp';
const history = (code, isIndex = false) => ({
  path:isIndex ? '/api/a-share-index/prices/historical' : '/api/a-share/prices/historical',
  query:{ thscode:code, interval:'1d', start:Date.parse(startDay + 'T00:00:00+08:00'),
    end:Date.parse(endDay + 'T23:59:59+08:00'), ...(isIndex ? {} : {adjust:'none'}) }
});
const calendar = { path:'/api/a-share/calendar/trading-days',
  query:{ start_date:'20250403',end_date:'20250408' } };

function dayFromMs(ms) {
  return Number.isSafeInteger(ms) && ms >= 0 && ms <= 8640000000000000 ? cnDate.format(ms) : null;
}

async function readResponseJson(response,maxBytes) {
  if (!maxBytes) return response.json();
  if (Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    throw new MarketError('too_large','扶摇响应超过工作台限制，请缩小查询范围。');
  }
  if (!response.body) throw new MarketError('invalid','扶摇返回了空响应。');
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) throw new MarketError('too_large','扶摇响应超过工作台限制，请缩小查询范围。');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function requestFuyao({ path,query,expectsItems = true,maxBytes }, key, fetcher, signal) {
  const url = new URL(path,'https://fuyao.aicubes.cn');
  url.search = new URLSearchParams(query).toString();
  const response = await fetcher(url,{ headers:{ Accept:'application/json','X-api-key':key },
    signal,redirect:'error' });
  if (response.status === 429) throw new MarketError('rate_limit','扶摇请求过于频繁，请稍后再试。');
  if (!response.ok) throw new MarketError([401,403].includes(response.status) ? 'auth' : 'http','扶摇返回 HTTP ' + response.status + '。');
  const payload = await readResponseJson(response,maxBytes);
  if ([1001,1002,1003,1004].includes(payload?.code)) throw new MarketError('input','扶摇拒绝了查询参数（业务码 '+payload.code+'），请核对接口文档。');
  if ([2001,2002,2003,2004].includes(payload?.code)) {
    const messages = {
      2001:'扶摇 API Key 缺失或无效。',
      2002:'扶摇未通过下载凭据校验。',
      2003:'当前扶摇 API Key 未获此接口权限。',
      2004:'扶摇未通过下载凭据校验。'
    };
    const error = new MarketError('auth',messages[payload.code]);
    error.providerCode = payload.code;
    throw error;
  }
  if (payload?.code === 3001) throw new MarketError('not_found','扶摇未找到符合条件或可对外提供的记录。');
  if ([3002,4040].includes(payload?.code)) throw new MarketError('not_ready','扶摇暂无可用记录。');
  if (payload?.code === 3004) throw new MarketError('unsupported','扶摇该接口不支持所选标的类型。');
  if (payload?.code === 4001) throw new MarketError('rate_limit','扶摇请求过于频繁，请稍后再试。');
  if (payload?.code !== 0) throw new MarketError('upstream_error','扶摇返回业务错误。');
  if (expectsItems && !Array.isArray(payload.data?.item)) throw new MarketError('invalid','扶摇返回字段与文档不一致。');
  return { data:payload.data, sourceUrl:url.href, requestId:typeof payload.request_id === 'string' ? payload.request_id : null };
}

export function normalizeFuyaoHistory(result, code, expected = caseDays) {
  const {data,sourceUrl,requestId} = result;
  if ((data.thscode != null && data.thscode !== code) ||
      (code === stock && data.adjust != null && data.adjust !== 'none')) {
    throw new MarketError('invalid','扶摇返回了非预期的标的或复权口径。');
  }
  const rows = new Map();
  for (const row of data.item) {
    const {date_ms,open_price:open,close_price:close,high_price:high,low_price:low,volume,turnover} = row ?? {};
    const date = dayFromMs(date_ms);
    if (!expected.includes(date) || (row.thscode != null && row.thscode !== code) ||
        ![open,close,high,low].every(price => Number.isFinite(price) && price > 0) ||
        high < Math.max(open,close) || low > Math.min(open,close) ||
        (volume != null && (!Number.isFinite(volume) || volume < 0)) ||
        (turnover != null && (!Number.isFinite(turnover) || turnover < 0))) {
      throw new MarketError('invalid','扶摇日线的日期、标的或数值未通过校验。');
    }
    const raw = JSON.stringify({date_ms,open_price:open,close_price:close,high_price:high,low_price:low,volume,turnover});
    if (rows.has(date) && rows.get(date).raw !== raw) throw new MarketError('conflict','扶摇同一交易日返回冲突日线。');
    rows.set(date,{ date,open,close,high,low,volume:volume ?? null,turnover:turnover ?? null,raw });
  }
  return { code, source:'扶摇历史行情',sourceUrl,requestId,volumeUnit:code === stock ? '股' : null,
    fetchedAt:new Date().toISOString(),bars:expected.flatMap(date => rows.has(date) ? [rows.get(date)] : []),
    missing:expected.filter(date => !rows.has(date)) };
}

function normalizeCalendar({data}) {
  const dates = data.item.map(row => {
    const day = dayFromMs(row?.date_ms);
    if (!day || day < startDay || day > endDay || row.date !== day.replaceAll('-','')) {
      throw new MarketError('invalid','扶摇交易日历的日期未通过校验。');
    }
    return day;
  });
  if (dates.length !== caseDays.length || caseDays.some(day => !dates.includes(day))) {
    throw new MarketError('conflict','扶摇交易日历与当前案例已核对的交易日不一致。');
  }
  return dates.sort();
}

async function rpcBody(response,id,notification) {
  if (!response.headers.get('content-type')?.includes('text/event-stream')) {
    const body = await response.text();
    return notification && !body.trim() ? undefined : JSON.parse(body);
  }
  const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
  if (!reader) throw new MarketError('invalid','iFinD 事件流无响应正文。');
  let pending = '';
  try {
    while (true) {
      const {done,value} = await reader.read();
      pending += value ?? '';
      if (pending.length > 1_000_000) throw new MarketError('invalid','iFinD 公告响应超出读取限制。');
      const events = pending.split(/\r?\n\r?\n/);
      pending = done ? '' : events.pop();
      for (const event of events) {
        const data = event.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
        if (!data) continue;
        const reply = JSON.parse(data);
        if (reply.id === id) return reply;
      }
      if (done) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (notification) return undefined;
  throw new MarketError('invalid','iFinD 事件流中没有对应的响应。');
}

export async function callIfindNotice(authorization, fetcher = fetch, fuyaoKey) {
  const signal = AbortSignal.timeout(10000);
  const headers = { 'Content-Type':'application/json', Accept:'application/json, text/event-stream', Authorization:authorization };
  let id = 0;
  async function post(method, params, notification = false) {
    const requestId = notification ? undefined : ++id;
    const response = await fetcher(ifindNewsUrl,{ method:'POST',headers:{...headers},signal,redirect:'error',
      body:JSON.stringify({jsonrpc:'2.0',id:requestId,method,params}) });
    if (!response.ok) throw new MarketError([401,403].includes(response.status) ? 'auth' : 'http','iFinD 返回 HTTP ' + response.status + '。');
    if (method === 'initialize' && response.headers.has('mcp-session-id')) {
      headers['Mcp-Session-Id'] = response.headers.get('mcp-session-id');
    }
    const value = await rpcBody(response,requestId,notification);
    if (value?.error) throw new MarketError('upstream_error','iFinD MCP 返回协议错误。');
    if (notification) return undefined;
    if (value?.id !== requestId || !value.result) throw new MarketError('invalid','iFinD MCP 响应无法识别。');
    return value.result;
  }
  const initialization = await post('initialize',{protocolVersion:'2025-03-26',capabilities:{},
    clientInfo:{name:'decision-replay',version:'0.2.0'}});
  if (!['2025-03-26','2025-06-18','2025-11-25'].includes(initialization.protocolVersion)) {
    throw new MarketError('invalid','iFinD MCP 协议版本暂不兼容。');
  }
  headers['MCP-Protocol-Version'] = initialization.protocolVersion;
  await post('notifications/initialized',undefined,true);
  let cursor;
  for (let page = 0; page < 5; page++) {
    const result = await post('tools/list',cursor ? {cursor} : {});
    if (!Array.isArray(result.tools)) throw new MarketError('invalid','iFinD 未返回可核验的工具清单。');
    if (result.tools.some(tool => tool.name === 'search_notice')) {
      const response = await post('tools/call',{name:'search_notice',arguments:{
        query:'贵州茅台 600519.SH 上市公司公告，返回标题、公开发布时间及原文链接。',
        time_start:startDay,time_end:endDay,size:5
      }});
      if (response.isError) throw new MarketError('upstream_error','iFinD 公告工具执行失败。');
      const records = readNoticeRecords(response);
      const matched = normalizeNotices(response,[],true);
      if (!fuyaoKey || matched.length || !records.length) return normalizeNotices(response);
      const references = await findFuyaoNoticeReferences(fuyaoKey,fetcher);
      return normalizeNotices(response,references);
    }
    cursor = result.nextCursor;
    if (!cursor) break;
  }
  throw new MarketError('unavailable','iFinD 当前账号未提供 search_notice。');
}

function parseNoticeDate(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  const day = value.slice(0,10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < startDay || day > endDay) return null;
  if (value === day) return {day,known:day < '2025-04-07' ? day + 'T23:59:59+08:00' :
    day > '2025-04-07' ? day + 'T00:00:00+08:00' : null,precision:'仅日期'};
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  const localDay = dayFromMs(ms);
  return localDay >= startDay && localDay <= endDay ? {day:localDay,known:new Date(ms).toISOString(),precision:'公开时间'} : null;
}

function readNoticeRecords(result) {
  const records = [];
  let recognized = false;
  function walk(node, depth = 0) {
    if (depth > 7) return;
    if (typeof node === 'string' && /^[\[{]/.test(node.trimStart()) && node.length < 1_000_000) {
      let decoded;
      try { decoded = JSON.parse(node); } catch { return; }
      walk(decoded,depth+1);
      return;
    }
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { recognized = true; node.slice(0,25).forEach(value => walk(value,depth+1)); return; }
    if (Number.isInteger(node.code) && Object.hasOwn(node,'msg') && node.code !== 1 && node.code !== 0) {
      throw new MarketError('upstream_error','iFinD 公告工具返回业务失败。');
    }
    const title = node.title ?? node.notice_title ?? node.noticeTitle ?? node['公告标题'] ?? node['标题'];
    const url = node.url ?? node.link ?? node.notice_url ?? node.noticeUrl ?? node['原文链接'];
    const published = node.publish_time ?? node.publishTime ?? node.publish_date ?? node.publishDate ??
      node['发布时间'] ?? node['公告日期'] ?? node['日期'];
    if (title || url || published) { recognized = true; records.push({title,url,published}); }
    for (const [key,value] of Object.entries(node)) {
      if (/^(?:data|result|answer|items|list|rows|records|notices|results|sub_answer_\d+)$/.test(key)) walk(value,depth+1);
    }
  }
  walk(result.structuredContent);
  for (const item of result.content ?? []) if (item.type === 'text') walk(item.text);
  if (!recognized) throw new MarketError('unverified','iFinD 未返回可解析的公告记录，本次未纳入复盘。');
  return records;
}

function companyNoticeTitle(title) {
  return title.normalize('NFKC').replace(/\s/g,'');
}

function noticeUrl(raw,fuyao) {
  try {
    const link = new URL(raw);
    if (link.username || link.password || link.port) return null;
    const host = link.hostname;
    if (fuyao) {
      if (host !== 'news.10jqka.com.cn' || !/^\/field\/sn\/\d{8}\/\d+\.shtml$/.test(link.pathname)) return null;
      if (link.protocol === 'http:') link.protocol = 'https:';
    } else if (!/(^|\.)(?:sse\.com\.cn|cninfo\.com\.cn|moutaichina\.com)$/.test(host)) return null;
    return link.protocol === 'https:' ? link.href : null;
  } catch { return null; }
}

async function findFuyaoNoticeReferences(key,fetcher) {
  const references = [];
  const seen = new Set(['0']);
  const signal = AbortSignal.timeout(10000);
  let ctime = '0';
  for (let page = 0; page < 5; page++) {
    const {data} = await requestFuyao({path:'/api/news/notice/list',
      query:{thscode:stock,limit:100,ctime,classify:'all'},expectsItems:false},key,fetcher,signal);
    if (!Array.isArray(data?.items)) throw new MarketError('invalid','扶摇公告列表格式异常，无法核对 iFinD 原文。');
    for (const item of data.items) {
      if (typeof item?.title !== 'string' || item.date < startDay || item.date > endDay) continue;
      const url = noticeUrl(item.pc_url,true);
      if (url) references.push({title:item.title,date:item.date,url});
    }
    if (!data.items.length || data.items.at(-1)?.date < startDay ||
        typeof data.next_ctime !== 'string' || seen.has(data.next_ctime)) break;
    ctime = data.next_ctime;
    seen.add(ctime);
  }
  return references;
}

export function normalizeNotices(result,references = [],allowUnverified = false) {
  const records = readNoticeRecords(result);
  const unique = new Map();
  for (const record of records) {
    const time = parseNoticeDate(record.published);
    if (!time || typeof record.title !== 'string' || !record.title.trim() ||
        !/贵州茅台|600519/.test(record.title)) continue;
    const direct = noticeUrl(record.url,false);
    const matched = new Set(references.filter(reference=>reference.date === time.day &&
      companyNoticeTitle(reference.title) === companyNoticeTitle(record.title))
      .map(reference=>noticeUrl(reference.url,true)).filter(Boolean));
    const url = direct ?? (matched.size === 1 ? [...matched][0] : null);
    if (!url) continue;
    if (unique.has(url) && unique.get(url).published !== record.published) {
      throw new MarketError('conflict','iFinD 同一公告返回冲突的公开时点。');
    }
    unique.set(url,{title:record.title.trim().slice(0,180),url,published:record.published,...time,
      ...(direct ? {} : {source:'iFinD 公告检索 · 扶摇公告链接'})});
  }
  if (records.length && !unique.size && !allowUnverified) {
    throw new MarketError('unverified','iFinD 公告未能核对标的、公开日期和可回查链接。');
  }
  return [...unique.values()].slice(0,5);
}

function providerStatus(result,label) {
  if (result.status === 'fulfilled') return {state:'ok'};
  if (result.reason instanceof MarketError) return {state:'failed',code:result.reason.code,message:result.reason.message};
  const name = result.reason?.name;
  if (name === 'TimeoutError' || name === 'AbortError') return {state:'failed',code:'timeout',message:label + '请求超时。'};
  return {state:'failed',code:'network',message:label + '请求或解析失败。'};
}

export async function loadCaseData(env = process.env, fetcher = fetch) {
  const key = env.FUYAO_API_KEY?.trim();
  const authorization = env.IFIND_MCP_AUTHORIZATION?.trim();
  const offline = {state:'unconfigured'};
  const signal = AbortSignal.timeout(8000);
  const run = request => requestFuyao(request,key,fetcher,signal);
  const [stockResult,indexResult,calendarResult,noticesResult] = await Promise.allSettled([
    key ? run(history(stock)).then(result => normalizeFuyaoHistory(result,stock)) : null,
    key ? run(history(index,true)).then(result => normalizeFuyaoHistory(result,index)) : null,
    key ? run(calendar).then(normalizeCalendar) : null,
    authorization ? callIfindNotice(authorization,fetcher,key) : null
  ]);
  const statuses = {
    fuyaoStock:key ? providerStatus(stockResult,'扶摇个股行情') : offline,
    fuyaoIndex:key ? providerStatus(indexResult,'扶摇指数行情') : offline,
    fuyaoCalendar:key ? providerStatus(calendarResult,'扶摇交易日历') : offline,
    ifind:authorization ? providerStatus(noticesResult,'iFinD 公告') : offline
  };
  if (stockResult.value?.missing.length) statuses.fuyaoStock = {state:'partial'};
  if (indexResult.value?.missing.length) statuses.fuyaoIndex = {state:'partial'};
  let market = stockResult.value;
  let benchmark = indexResult.value;
  // Conflicting or malformed primary evidence stays visible as an error rather than being replaced.
  const allowFallback = !['conflict','invalid'].includes(statuses.fuyaoStock.code);
  const indexFallback = !benchmark && !['conflict','invalid'].includes(statuses.fuyaoIndex.code);
  if ((!market && allowFallback) || indexFallback) {
    const [fallback,fallbackIndex] = await Promise.allSettled([
      !market && allowFallback ? fetchMarket(fetcher) : null,
      indexFallback ? fetchMarket(fetcher,true) : null
    ]);
    if (!market && allowFallback) {
      statuses.eastmoney = providerStatus(fallback,'东方财富个股行情');
      market = fallback.value;
    }
    if (indexFallback) {
      statuses.eastmoneyIndex = providerStatus(fallbackIndex,'东方财富指数行情');
      benchmark = fallbackIndex.value;
    }
  }
  return {market:market ?? null,index:benchmark ?? null,calendar:calendarResult.value ?? null,
    notices:noticesResult.value ?? [],statuses};
}
