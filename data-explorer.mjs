import { fetchMarket, MarketError } from './market.mjs';
import { normalizeFuyaoHistory, requestFuyao } from './providers.mjs';
import { assetTypes, flashArticleId, fuyaoDoc as docs, isThscode } from './fuyao-catalog.mjs';
import { hasDynamicExample, updateExample } from './fuyao-examples.mjs';
import { additionalDataTypes, day, numeric, shanghaiDay as date, shanghaiClock as clock, stamp } from './fuyao-data-types.mjs';

const start = Date.parse('2025-04-03T00:00:00+08:00');
const end = Date.parse('2025-04-08T23:59:59+08:00');
const barColumns = ['日期','开盘','最高','最低','收盘'];
const bar = (r,day) => [day,...[r.open_price,r.high_price,r.low_price,r.close_price].map(numeric)];
const equityColumns = ['代码','名称'];
const equity = r => [r.thscode,r.name];
const pool = (direction,columns,fields) => ({
  path:'/api/a-share/special-data/limit-' + direction + '-pool',doc:docs('limit-up-data'),
  query:{page:1,size:12},note:'最近已结束交易日 · 股票池 · 完整日参考',
  key:'item',columns:[...equityColumns,'涨跌幅 (%)',...columns],
  fields:r=>[...equity(r),numeric(r.price_change_ratio_pct),...fields(r)]
});
const prices = (path,slug,thscode,note,assets,extra = {}) => ({
  path,doc:docs(slug),query:{thscode,start,end,...extra},note,assets,window:true,columns:barColumns,key:'item',
  fields:r=>bar(r,stamp(r.date_ms ?? r.timestamp,date))
});
const abilityLabels = {
  growth:'成长能力',profitability:'盈利能力',solvency:'偿债能力',operation:'营运能力','cash-flow':'现金流'
};
const financeLabels = {
  total_assets_growth_ratio:'总资产增长率 (%)',operating_profit_yoy_growth_ratio:'营业利润同比增长率 (%)',
  total_assets_net_ratio:'总资产收益率 (%)',index_deduct_weighted_avg_roe:'扣非加权净资产收益率 (%)',
  cash_ratio:'现金比率 (%)',long_term_debt_equity_ratio:'长期负债权益比率',
  current_assets_turnover_ratio:'流动资产周转率 (次)',receive_account_turnover_ratio:'应收账款周转率 (次)',
  cash_operating_index:'现金营运指数',operating_cash_flow_net_divide_income:'销售现金比率 (%)',
  net_profit_cash_content:'净利润现金含量',operating_cash_net_yoy_growth_ratio:'现金流量净额增长率 (%)',
  cash_meet_invest_ratio:'现金满足投资比率',
  operating_income_yoy_growth_ratio:'营业收入同比增长率 (%)',
  net_profit_yoy_growth_ratio:'净利润同比增长率 (%)',
  sale_gross_margin:'销售毛利率 (%)',sale_net_interest_ratio:'销售净利率 (%)',
  index_weighted_avg_roe:'净资产收益率 (%)',assets_debt_ratio:'资产负债率 (%)',
  current_ratio:'流动比率',quick_ratio:'速动比率',earned_interest_multiple:'已获利息倍数',
  total_assets_turnover_ratio:'总资产周转率 (次)',inventory_turnover_ratio:'存货周转率 (次)'
};
const baseLabels = {
  stock:'A 股日线',index:'指数日线',calendar:'交易日历',finance:'A 股财务指标',
  valuation:'A 股估值快照',constituents:'指数 / 板块成分股',hot:'A 股历史热榜',limitUp:'A 股涨停股票池',
  limitDown:'A 股跌停股票池',etf:'ETF 日线',futures:'期货日线',options:'期权日线',flash:'A 股快讯',news:'个股资讯'
};
const categories = {
  stock: prices('/api/a-share/prices/historical','prices','600519.SH','贵州茅台 · 案例日期 · 日线不复权 · 元/股',['a-share'],{interval:'1d',adjust:'none'}),
  index: prices('/api/a-share-index/prices/historical','a-share-index','000001.SH','上证综指 · 案例日期 · 指数点',['a-share-index'],{interval:'1d'}),
  calendar:{path:'/api/a-share/calendar/trading-days',doc:docs('calendar'),query:{start_date:'20250403',end_date:'20250408'},
    note:'案例日期区间 · 上海时区',columns:['交易日'],key:'item',
    fields:r=>[typeof r.date === 'string' && /^\d{8}$/.test(r.date) ? r.date.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3') : stamp(r.date_ms,date)]},
  finance:{path:'/api/a-share/financials/indicators',doc:docs('financial-indicators'),query:{thscode:'600519.SH',report:'2024-4'},
    note:'贵州茅台 · 2024 年报指标 · 报告期与实际披露时间有别',columns:['能力类别','指标','原始值'],key:'abilities',
    assets:['a-share'],rows:list=>list.flatMap((group,groupIndex) => {
      if (!Array.isArray(group.indicators)) throw new MarketError('invalid','扶摇财务指标分组格式异常。');
      return group.indicators.map((indicator,index)=>({rawPath:['abilities',groupIndex,'indicators',index],cells:[
        abilityLabels[group.ability] ?? group.ability,financeLabels[indicator?.index_id] ?? indicator?.index_id,
        indicator?.value ?? null
      ]}));
    })},
  valuation:{path:'/api/a-share/valuations/snapshot',doc:docs('valuations'),query:{thscodes:'600519.SH,000858.SZ'},
    note:'贵州茅台与五粮液 · 最新估值 · 当前参考',key:'item',assets:['a-share'],matchRowCode:true,
    columns:[...equityColumns,'市盈率 TTM','市盈率 MRQ','市净率 MRQ','市销率 TTM','市现率 TTM'],
    fields:r=>[...equity(r),...[r.pe_ttm,r.pe_mrq,r.pb_mrq,r.ps_ttm,r.pcf_ttm].map(numeric)]},
  constituents:{path:'/api/a-share-index/constituents/ths-stock-list',doc:docs('a-share-index'),
    query:{thscode:'886042.TI'},note:'同花顺白酒概念 · 当前成分股',
    key:'item',columns:equityColumns,fields:equity,assets:['a-share-index']},
  hot:{path:'/api/a-share/special-data/hot-stock-list-history',doc:docs('hot-list-data'),
    query:()=>({date:date.format(Date.now()-86_400_000)}),note:'上一自然日（上海时区）· A 股热度排名参考',
    key:'item',columns:['排名',...equityColumns],fields:r=>[numeric(r.rank),...equity(r)]},
  limitUp:pool('up',['涨停时间','连板','原因'],r=>[r.limit_up_time,r.continue_day_text,r.limit_up_reason]),
  limitDown:pool('down',['首次跌停','最后跌停'],r=>[r.first_limit_time,r.last_limit_time]),
  etf:prices('/api/fund/market/historical','fund-market','510300.SH','沪深300 ETF · 案例日期 · 前复权 · 元/份',['fund-etf'],{interval:'1d'}),
  futures:{path:'/api/futures/prices/daily',doc:docs('futures-prices'),query:{thscode:'CU2601.SHF',time_period:'day_1'},
    note:'当前沪铜主力合约 · 最近可用日线 · 合约原始报价',columns:[...barColumns,'持仓量'],key:'item',
    assets:['futures','futures-commodity-index'],sortByDate:true,fields:r=>[...bar(r,day(r.timestamp)),numeric(r.open_interest)]},
  options:{path:'/api/options/prices/daily',doc:docs('options-prices'),query:{thscode:'IO2601-C-4000.CFE',time_period:'day_1'},
    note:'目录内未到期期权示例 · 最近可用日线 · 合约原始报价',columns:barColumns,key:'item',
    assets:['options'],sortByDate:true,fields:r=>bar(r,day(r.timestamp))},
  flash:{path:'/api/news/flash/list',doc:docs('news-flash'),query:{tag_id:'21103',seq:'0'},
    note:'A 股栏目最新快讯 · 创建时间（上海时区）· 当前参考',columns:['创建时间','标题'],key:'items',
    requiredCell:1,fields:r=>[stamp(r.create_time_ms,clock),r.title],link:r=>r.encoded_url},
  news:{path:'/api/news/stock/timeline-list',doc:docs('news-stock-timeline'),query:{thscode:'600519.SH',offset:'first',size:'12'},
    note:'贵州茅台最新资讯 · 发布时间（上海时区）· 当前参考',columns:['发布时间','标题','来源'],key:'items',
    assets:['a-share'],requiredCell:1,fields:r=>[stamp(r.publish_time_ms,clock),r.title,r.source],link:r=>r.jump_url},
  ...additionalDataTypes
};

export const dataCategories = Object.freeze(Object.keys(categories));

const categoryGroups = {
  'a-share':'股票数据','a-share-index':'指数数据',fund:'基金数据',futures:'期货数据',options:'期权数据',
  news:'资讯','hk-share':'股票数据'
};

export function describeCategories() {
  return dataCategories.map(id=>{
    const config = categories[id];
    const group = id === 'calendar' ? '公共基础数据' : categoryGroups[config.path.split('/')[2]];
    return {id,label:config.label ?? baseLabels[id],assets:config.assets ?? [],group};
  });
}

export function hasDataCategory(id) {
  return Object.hasOwn(categories,id);
}

function sourceLink(value) {
  if (typeof value !== 'string' || value.length > 500) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    if (url.protocol === 'http:' && url.hostname === 'news.10jqka.com.cn' && !url.port) url.protocol = 'https:';
    return url.protocol === 'https:' ? url.href : null;
  } catch { return null; }
}

export function selectedTicker(id,code,asset) {
  if (code == null && asset == null) return null;
  if (!isThscode(code) || !Object.hasOwn(assetTypes,asset) || !categories[id]?.assets?.includes(asset)) {
    throw new MarketError('input','请选择与数据类别匹配的完整标的。');
  }
  return {code,asset};
}

function selectedNote(id,config,query,selection) {
  if (!selection) return config.note;
  if (config.window) {
    const unit = {stock:'不复权 · 元/股',index:'指数点',etf:'前复权 · 元/份'};
    return selection.code + ' · ' + day(query.start) + ' 至 ' + day(query.end) + ' · 日线 · ' + unit[id];
  }
  const scope = {
    finance:'2024 年报指标 · 报告期与披露时间有别',valuation:'最新估值 · 当前参考',
    constituents:'当前成分股',futures:'最近可用日线 · 合约原始报价',options:'最近可用日线 · 合约原始报价',
    news:'最新资讯 · 发布时间（上海时区）· 当前参考'
  };
  return selection.code + ' · ' + (scope[id] ?? config.note);
}

export async function loadDataCategory(id,env = process.env,fetcher = fetch,selection = null) {
  if (!hasDataCategory(id)) throw new MarketError('unknown','没有该数据类别。');
  const config = categories[id];
  selection = selection && selectedTicker(id,selection.code,selection.asset);
  const query = {...(typeof config.query === 'function' ? config.query() : config.query)};
  if (selection) {
    query[Object.hasOwn(query,'thscodes') ? 'thscodes' : 'thscode'] = selection.code;
    if (config.window) {
      query.end = Date.now();
      query.start = query.end - 30*86_400_000;
    }
  }
  const base = {source:'扶摇金融数据',operation:config.path,note:selectedNote(id,config,query,selection),doc:config.doc,columns:config.columns};
  const canFallback = !selection && (id === 'stock' || id === 'index');
  const key = env.FUYAO_API_KEY?.trim();
  if (!key && !canFallback) return {...base,state:'unconfigured',rows:[]};
  let problem;
  if (key) {
    try {
      if (!selection && hasDynamicExample(config.path)) {
        Object.assign(query,await updateExample(config.path,query,key,fetcher));
        if (query.thscode) base.note = query.thscode + ' · ' + base.note;
      }
      const response = await requestFuyao({...config,query,expectsItems:false,maxBytes:4_000_000},key,fetcher,AbortSignal.timeout(9000));
      const {data} = response;
      const list = config.single ? (data?.thscode == null ? [] : [data]) : config.topLevel ? data : data?.[config.key];
      if (config.single && (!data || Array.isArray(data) || !Object.hasOwn(data,'thscode'))) {
        throw new MarketError('invalid','扶摇没有返回合约详情字段。');
      }
      if (!Array.isArray(list) || list.some(row=>!row || typeof row !== 'object' || Array.isArray(row)) ||
          (data.thscode != null && query.thscode && data.thscode !== query.thscode) ||
          (data.report != null && query.report && data.report !== query.report) ||
          (data.date != null && query.date && data.date !== query.date) ||
          (data.interval != null && (query.interval || query.time_period) && data.interval !== '1d')) {
        throw new MarketError('invalid','扶摇返回的标的、口径或字段与接口文档不一致。');
      }
      if (config.matchRowCode) {
        const codes = (query.thscodes ?? query.thscode).split(',');
        if (list.some(row=>!codes.includes(row.thscode))) {
          throw new MarketError('invalid','扶摇返回了查询范围外的标的。');
        }
      }
      if (config.groups && list.some(group=>group.thscode !== query.thscode || !Array.isArray(group[config.groups.key]))) {
        throw new MarketError('invalid','扶摇返回的板块分组异常。');
      }
      const meta = {rawData:data,symbols:query.thscodes ?? query.thscode,requestId:response.requestId,fetchedAt:new Date().toISOString(),
        dataTime:query.date ?? (query.date_ms == null ? null : day(query.date_ms)) ?? (config.timeField ? data[config.timeField] : null) ?? (config.showTime || ['valuation','constituents'].includes(id) ? stamp(data.timestamp,clock) : null)};
      if (canFallback) {
        const market = normalizeFuyaoHistory(response,query.thscode);
        const indices = new Map(list.map((row,index)=>[day(row.date_ms),index]));
        return {...base,...meta,state:!market.bars.length ? 'empty' : market.missing.length ? 'partial' : 'ok',
          missing:market.missing,rows:market.bars.map(r=>({cells:[r.date,r.open,r.high,r.low,r.close],rawPath:[config.key,indices.get(r.date)]}))};
      }
      const records = list.flatMap((row,index)=>{
        const path = config.single ? [] : config.topLevel ? [index] : [config.key,index];
        return config.groups ? row[config.groups.key].map((child,childIndex)=>({
          row:child,rawPath:[...path,config.groups.key,childIndex]
        })) : [{row,rawPath:path}];
      });
      const rows = config.rows ? config.rows(list) :
        records.map(({row,rawPath})=>{
          const cells = config.fields(row).map(cell=>cell ?? null);
          const link = sourceLink(config.link?.(row));
          const detailId = id === 'flash' ? flashArticleId(link) : id === 'notices' ? row.seq : null;
          return {cells,rawPath,link,...(typeof detailId === 'string' ? {detailId} : {})};
        });
      if (rows.some(({cells}) => (config.requiredCell != null ? typeof cells[config.requiredCell] !== 'string' || !cells[config.requiredCell].trim() : cells[0] == null) ||
        (id === 'finance' && typeof cells[1] !== 'string') ||
        cells.some(cell => cell != null && typeof cell !== 'string' && !Number.isFinite(cell)))) {
        throw new MarketError('invalid','扶摇明细包含缺失的主字段或无法解析的值。');
      }
      if (config.window && rows.some(row=>row.cells[0] < day(query.start) || row.cells[0] > day(query.end))) {
        throw new MarketError('invalid','扶摇返回了查询日期范围外的日线。');
      }
      if (config.sortByDate || (config.window && selection)) rows.sort((a,b)=>String(b.cells[0]).localeCompare(String(a.cells[0])));
      return {...base,...meta,state:!rows.length ? 'empty' :
        rows.some(row=>row.cells.includes(null)) ? 'partial' : 'ok',rows};
    } catch(error) {
      problem = error instanceof MarketError ? error :
        error instanceof SyntaxError ? new MarketError('invalid','扶摇未返回有效 JSON。') :
        new MarketError('network','扶摇连接失败或请求超时。');
      if (!canFallback || ['invalid','conflict'].includes(problem.code)) throw problem;
    }
  }
  const fallback = await fetchMarket(fetcher,id === 'index',{includeRaw:true});
  const indices = new Map(fallback.rawData.klines.map((row,index)=>[row.split(',')[0],index]));
  return {...base,rawData:fallback.rawData,symbols:fallback.code,source:fallback.source,sourceUrl:fallback.sourceUrl,
    state:!fallback.bars.length ? 'empty' : fallback.missing.length ? 'partial' : 'ok',
    note:base.note + '。' + (problem ? problem.message + ' 已切换备用源。' : '扶摇未配置，显示东方财富数据。'),
    fetchedAt:fallback.fetchedAt,missing:fallback.missing,
    rows:fallback.bars.map(r=>({cells:[r.date,r.open,r.high,r.low,r.close],rawPath:['klines',indices.get(r.date)]}))};
}
