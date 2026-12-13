const chinaDate = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'});
const chinaTime = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium'});

export function rawAt(data,path) {
  return path.reduce((value,key)=>value != null && Object.hasOwn(value,key) ? value[key] : undefined,data);
}

const groupNames = {
  item:'查询记录',items:'查询记录',stock_items:'股票记录',position_item:'持仓明细',
  average_item:'持仓均价',trades:'成交记录',curve_points:'回测曲线',dates:'日期',
  page_boards:'分档统计',exact_boards:'连板统计',abilities:'财务能力分类',klines:'日线',indicators:'指标',summary:'摘要',
  index_list:'所属板块',metrics:'汇总指标',boards:'连板档位'
};

export function queryCollections(data,basePath = []) {
  if (Array.isArray(data)) return [{name:'查询记录',path:basePath,items:data}];
  if (data == null || typeof data !== 'object') return [{name:'查询结果',path:basePath,items:null}];
  const groups = [];
  for (const [key,value] of Object.entries(data)) {
    if (key === 'curve_points' && value && typeof value === 'object' && !Array.isArray(value)) {
      groups.push({name:groupNames[key],path:[...basePath,key],items:Object.values(value),keys:Object.keys(value)});
      continue;
    }
    if (!Array.isArray(value)) {
      if (value && typeof value === 'object' && key !== 'metrics') {
        for (const group of queryCollections(value,[...basePath,key])) {
          if (group.items) groups.push({...group,name:(groupNames[key] ?? fieldLabel(key))+' / '+group.name});
        }
      }
      continue;
    }
    if (value.length && value.every(row=>Array.isArray(row?.item) && typeof row.thscode === 'string')) {
      groups.push(...value.map((row,i)=>({name:row.thscode,path:[...basePath,key,i,'item'],items:row.item})));
    } else {
      groups.push({name:groupNames[key] ?? key,path:[...basePath,key],items:value});
    }
  }
  if (!groups.length) return [{name:'查询结果',path:basePath,items:null}];
  if (!basePath.length && Object.values(data).some(value=>value != null && !Array.isArray(value))) {
    groups.push({name:'查询汇总',path:[],items:null});
  }
  return groups;
}

function dateText(value,intraday = false) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 10_000_000_000 && value < 8_640_000_000_000_000) {
    return (intraday ? chinaTime : chinaDate).format(value);
  }
  if (typeof value !== 'string') return null;
  const iso = value.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3').replace('T',' ');
  if (!/^\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2}(?::\d{2})?)?$/.test(iso)) return null;
  const stamp = Date.parse(iso.slice(0,10)+'T00:00:00Z');
  if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0,10) !== iso.slice(0,10)) return null;
  return intraday ? iso : iso.slice(0,10);
}

const metrics = (...entries)=>entries.map(([field,label,unit])=>({field,label,unit}));
const balance = metrics(['assets_total','总资产','元'],['total_debt','总负债','元'],['holder_equity_total','股东权益','元']);
const income = metrics(['operating_income','营业收入','元'],['operating_profit','营业利润','元'],['parent_holder_net_profit','归母净利润','元']);
const cashFlow = metrics(['act_cash_flow_net','经营净现金流','元'],['invest_cash_flow_net','投资净现金流','元'],['financing_cash_flow_net','筹资净现金流','元']);
const valuations = metrics(['pe_ttm','市盈率 TTM','倍'],['pe_mrq','市盈率 MRQ','倍'],['pb_mrq','市净率 MRQ','倍'],
  ['ps_ttm','市销率 TTM','倍'],['pcf_ttm','市现率 TTM','倍']);
const nav = metrics(['unit_nav','单位净值','元/份'],['adj_nav','复权净值','元/份']);
const positions = metrics(['long_position','多头持仓','手'],['short_position','空头持仓','手'],['net_position','净持仓','手'],
  ['volume','成交量','手'],['company_long_avg','多头持仓均价','上游报价单位'],['company_short_avg','空头持仓均价','上游报价单位']);
const priceRoutes = /\/(?:prices|market)\/(?:historical(?:-batch)?|daily|weekly|monthly|intraday)$/;
const events = /\/news\/(?:flash\/(?:list|refresh)|notice\/list|stock\/timeline-list|topic\/hot-list|anomaly\/analysis)$|\/calendar\/trading-days$|\/ipo\/(?:calendar-list|application-list)$|\/corporate-actions\/(?:dividends|adjustment-factors)$/;
const dateFields = ['date_ms','timestamp','nav_date','period_end_ms','end_date_ms','date','trade_date','trade_date_ms',
  'ex_date_ms','ex_dividend_date_ms','publish_date_ms','publish_time_ms','create_time_ms','publish_date','listed_date'];
const nameFields = ['title','stock_name','company_name','variety_name','name','fund_name','manager_name','indicator_name',
  'industry_name','index_name','class_name','desc','thscode','ticker','variety_code','board_level','board_num','index_id'];
const firstField = (row,fields)=>fields.map(key=>row?.[key]).find(value=>value != null && value !== '');

function observedDate(row,fields,intraday = false) {
  if (typeof row === 'string') return dateText(row,intraday);
  return fields.map(key=>dateText(row?.[key],intraday)).find(Boolean) ?? null;
}
const chartNumber = value=>Number.isFinite(value) ? value : null;
const numberLike = value=>typeof value === 'string' && /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) &&
  Number.isFinite(Number(value)) ? Number(value) : chartNumber(value);
const displayName = row=>String(firstField(row,nameFields) ?? '');
const securityName = row=>{
  const label = displayName(row);
  return row?.thscode && label && label !== row.thscode ? label+' · '+row.thscode : label;
};
const rawPoint = (raw,index,label)=>{
  const value = numberLike(raw);
  return {index,label,value,text:typeof raw === 'string' && value != null ? raw : undefined};
};
const comparable = points=>points.filter(point=>point.value != null).length >= 2;

export function resultCharts(operation,source,rows,missing = [],groupPath = []) {
  const time = fields=>row=>observedDate(row,fields);
  const timestamp = time(dateFields);
  const charts = [];
  const fieldsWithValues = (fields,rowLabel,kind)=>{
    for (const field of fields) {
      const points = rows.map((row,index)=>rawPoint(row.raw?.[field.field],index,rowLabel(row,index)))
        .filter(point=>point.label);
      if (comparable(points)) charts.push({...field,kind,fieldPath:[field.field],points});
    }
  };
  const timeFields = fields=>fieldsWithValues(fields,row=>timestamp(row.raw),'line');
  const categoryFields = fields=>fieldsWithValues(fields,(row,i)=>securityName(row.raw) || observedDate(row.raw,dateFields) || '记录 '+(i+1),'comparison');

  if (priceRoutes.test(operation)) {
    const intraday = operation.endsWith('/intraday');
    const unit = operation.includes('/a-share-index/') ? '点' : operation.includes('/a-share/') ? '元/股' :
      operation.includes('/fund/') ? '元/份' : '合约报价单位';
    const labels = row=>observedDate(row.raw,dateFields,intraday) ?? row.cells?.[0];
    const ohlc = rows.map((row,index)=>{
      const values = typeof row.raw === 'string' ? row.cells?.slice(1,5) ?? [] :
        ['open_price','high_price','low_price','close_price'].map(field=>row.raw?.[field]);
      const [open,high,low,close] = values.map(chartNumber);
      const candle = values.length === 4 && [open,high,low,close].every(Number.isFinite) &&
        low <= Math.min(open,close) && high >= Math.max(open,close) ? {open,high,low,close} : null;
      const value = intraday ? chartNumber(row.raw?.price ?? row.raw?.last_price) : close;
      return {index,label:labels(row),value,candle};
    }).filter(point=>point.label);
    const gaps = missing.map(label=>({index:null,label,value:null,candle:null}));
    if (comparable(ohlc)) charts.push({label:intraday ? '分时价格' : '收盘价',kind:'line',unit,points:[...ohlc,...gaps]});
    if (ohlc.some(point=>point.candle)) charts.push({label:'K 线',kind:'candle',unit,points:[...ohlc,...gaps]});
    const volumeUnit = operation.includes('/a-share/') && source.startsWith('扶摇') ? '股' :
      /\/(?:futures|options)\//.test(operation) ? '手' : '上游原单位';
    const volumes = rows.map((row,index)=>({index,label:labels(row),
      value:chartNumber(typeof row.raw === 'string' ? Number(row.raw.split(',')[5]) : row.raw?.volume)})).filter(point=>point.label);
    if (volumes.some(point=>point.value != null)) charts.push({label:'成交量',kind:'time-bar',unit:volumeUnit,points:[...volumes,...gaps]});
    timeFields(metrics(['open_interest','持仓量','手']));
  } else if (/\/(?:prices|market)\/snapshot$/.test(operation)) {
    const unit = operation.includes('/a-share-index/') ? '点' : operation.includes('/fund/') ? '元/份' : '元/股';
    categoryFields(metrics(['last_price','最新价',unit],['price_change_ratio_pct','涨跌幅','%']));
  } else if (events.test(operation) || groupPath.at(-1) === 'dates') {
    const points = rows.map((row,index)=>({index,label:observedDate(row.raw,[
      'publish_time_ms','create_time_ms','first_publish_time','source_created_at','warn_timestamp','publish_date_ms',
      'subscription_date','subscription_end_date','application_date','ex_date_ms','ex_dividend_date_ms',...dateFields
    ],true),title:String(row.raw?.title ?? row.raw?.tag_name ?? displayName(row.raw))}));
    if (points.filter(point=>point.label).length >= 2) charts.push({label:'时间线',kind:'events',points});
    if (operation.endsWith('/adjustment-factors')) timeFields(metrics(
      ['dividend_per_share','每股现金分红','元/股'],['per_share_bonus','每股送股比例','上游原值'],
      ['allotment_ratio','配股比例','上游原值'],['allotment_price','配股价','元/股']));
  } else if (operation.endsWith('/valuations/snapshot')) categoryFields(valuations);
  else if (operation.endsWith('/performance/nav')) timeFields(nav);
  else if (operation.endsWith('/performance/indicators-historical')) timeFields(metrics(
    ['rsi_pct','相对强弱指标 RSI','上游原值'],['donchian_channel','唐奇安通道指标','上游原值'],
    ['track_index_pe_ttm_five_year_percentile','跟踪指数市盈率五年分位','上游原值']));
  else if (operation.endsWith('/performance/nav-snapshot')) categoryFields(nav);
  else if (operation.endsWith('/portfolio/holdings')) categoryFields(metrics(['hold_ratio','净值占比','%']));
  else if (operation.endsWith('/performance/returns')) categoryFields(metrics(
    ['return_month','近一月收益','%'],['return_tmonth','近三月收益','%'],['return_year','近一年收益','%'],['return_nowyear','今年以来收益','%']));
  else if (operation.endsWith('/income-statements') && operation.includes('/a-share/')) timeFields(income);
  else if (operation.endsWith('/balance-sheets') && operation.includes('/a-share/')) timeFields(balance);
  else if (operation.endsWith('/cash-flow-statements') && operation.includes('/a-share/')) timeFields(cashFlow);
  else if (operation.endsWith('/basis/historical')) timeFields(metrics(
    ['close_basis','收盘基差','合约报价单位'],['settle_basis','结算基差','合约报价单位']));
  else if (operation.endsWith('/warehouse-receipts/historical')) timeFields(metrics(
    ['amount','仓单数量','上游原单位'],['amount_change','仓单变化','上游原单位'],['equivalent_lots','折合手数','手']));
  else if (operation.includes('/positions/') && operation.endsWith('-historical')) {
    const identity = new Set(rows.map(row=>row.raw?.company_name).filter(Boolean));
    const dates = new Set(rows.map(row=>timestamp(row.raw)).filter(Boolean));
    if (identity.size <= 1 && dates.size === rows.length) timeFields(positions);
    else categoryFields(positions);
  } else if (operation.includes('/positions/') && operation.endsWith('-daily')) categoryFields(positions);
  else if (operation.includes('/hot-stock-rank-trend')) timeFields(metrics(['rank','热度排名','名']));
  else if (/\/(?:hot-stock-list|hot-stock-list-history|skyrocket-list)$/.test(operation)) {
    categoryFields(metrics(['heat','热度','上游原单位']));
  } else if (/\/(?:limit-up-pool|limit-down-pool|limit-break-pool)$/.test(operation)) {
    categoryFields(metrics(['price_change_ratio_pct','涨跌幅','%']));
  } else if (operation.endsWith('/dragon-tiger-list')) categoryFields(metrics(['net_value','净买入金额','元']));
  else if (groupPath.at(-1) === 'curve_points') {
    const points = rows.map((row,index)=>{
      const [date,value] = curvePoint(row);
      return {index,label:dateText(date),value:chartNumber(value)};
    }).filter(point=>point.label);
    if (comparable(points)) charts.push({label:'回测曲线',kind:'line',unit:'上游原值',points});
  }
  for (const chart of charts) {
    if (chart.kind === 'events') chart.points.sort((a,b)=>(b.label ?? '').localeCompare(a.label ?? ''));
    else if (['line','time-bar','candle'].includes(chart.kind)) chart.points.sort(comparePointDates);
  }
  return [...charts,...generalCharts(rows,charts,groupPath)];
}

export function curvePoint(row) {
  if (row.curveKey != null) return [row.curveKey,row.raw];
  if (row.raw && typeof row.raw === 'object' && !Array.isArray(row.raw)) {
    const entries = Object.entries(row.raw);
    if (entries.length === 1) return entries[0];
  }
  return [];
}

const comparePointDates = (a,b)=>String(a.label).localeCompare(String(b.label));
const dimensionFields = ['thscode','company_name','fund_name','variety_code','currency','period','asset_type'];
const descriptiveField = /(?:^|_)(?:id|ids|seq|type|category|status|state|code|codes|ticker|timestamp|date|time|year|month|url|version|rank|index_id)(?:_|$)|_at$/i;
const measureField = /(?:^|_)(?:pct|percentile|yield|nav|price|amount|value|count|ratio|rate|profit|income|assets?|debt|equity|cash|dividend|return|fee|volume|turnover|heat|holdings?|position|basis|rsi|drawdown|weight|shares|lots|limit)(?:_|$)/i;
const queryMetadata = /^(?:limit|page|offset|size|page_no|page_size|count_per_page|count|total_count|total|value)$/;
const fieldLabel = key=>Object.hasOwn(labels,key) ? labels[key] : key;

function generalCharts(rows,charts,groupPath) {
  if (rows.length < 2 || groupPath.at(-1) === 'curve_points') return [];
  const values = rows.map(row=>row.raw);
  const dates = values.map(value=>observedDate(value,dateFields));
  const titles = values.map((value,i)=>securityName(value) || rows[i].chartLabel || dates[i] || '记录 '+(i+1));
  const present = new Set(charts.flatMap(chart=>[chart.field,chart.label]));
  const sameContext = key=>new Set(values.map(value=>value?.[key]).filter(value=>value != null)).size <= 1;
  const timeSeries = dates.every(Boolean) && new Set(dates).size === rows.length && dimensionFields.every(sameContext);
  const sameUnits = ['currency','period','unit','index_id'].every(sameContext);
  if (!sameUnits || (!timeSeries && !values.some(value=>securityName(value)))) return [];
  const fields = new Map();
  for (const value of values) {
    if (value == null || typeof value !== 'object' || Array.isArray(value)) continue;
    for (const [key,raw] of Object.entries(value)) {
      if (descriptiveField.test(key) || !measureField.test(key) || queryMetadata.test(key) ||
          present.has(key) || present.has(fieldLabel(key)) || numberLike(raw) == null ||
          (key === 'close_price' && present.has('收盘价')) || (key === 'price' && present.has('分时价格'))) continue;
      fields.set(key,(fields.get(key) ?? 0)+1);
    }
  }
  return [...fields].filter(([,count])=>count>=2).map(([key])=>({
    label:fieldLabel(key),kind:timeSeries ? 'line' : 'comparison',unit:key.endsWith('_pct') ? '%' : '上游原值',
    fieldPath:[key],get points() {
      const points = values.map((value,index)=>rawPoint(value?.[key],index,timeSeries ? dates[index] : titles[index]));
      return timeSeries ? points.sort(comparePointDates) : points;
    }
  }));
}

const labels = {
  dividend_per_share:'每股现金分红',per_share_bonus:'每股送股比例',allotment_ratio:'配股比例',allotment_price:'配股价',
  fileRows:'全文件记录数',fileBytes:'文件字节数',company_long_avg:'多头持仓均价',company_short_avg:'空头持仓均价',
  asset_count:'资产数',manager_name:'基金经理',purchase_status:'申购状态',net_profit:'净利润',total_assets:'总资产',
  asset_type:'资产类型',exchange:'交易所',exchange_code:'交易所',exchange_name:'交易所',currency:'币种',
  type:'类型',category:'分类',classify:'分类',status:'状态',state:'状态',listing_status:'上市状态',market:'市场',
  ability:'财务能力',fund_type:'基金类型',option_type:'期权方向',board_level:'板位',tag_name:'标签',industry:'行业',
  index_id:'指标代码',value:'指标值',stock_count:'股票数',fund_count:'基金数',fund_name:'基金名称',
  metrics:'汇总指标',strategy_return:'策略收益',fund_return:'基金收益',excess_return:'超额收益',
  max_drawdown:'最大回撤',win_rate:'胜率',expiresAt:'有效期',format:'格式',file_name:'文件名',file_size:'文件大小',
  thscode:'标的代码',ticker:'证券代码',name:'名称',date:'日期',date_ms:'行情日期',
  timestamp:'时间',trade_date:'交易日期',title:'标题',publish_time_ms:'发布时间',create_time_ms:'创建时间',
  open_price:'开盘',high_price:'最高',low_price:'最低',close_price:'收盘',last_price:'最新价',price:'价格',
  volume:'成交量',turnover:'成交额',unit_nav:'单位净值',adj_nav:'复权净值',nav_date:'净值日期',
  open_interest:'持仓量',stock_name:'资产名称',hold_ratio:'净值占比 (%)',rank:'排名',heat:'热度',source:'来源',
  company_name:'机构名称',variety_name:'品种名称',long_position:'多头持仓',short_position:'空头持仓',net_position:'净持仓',
  price_change_ratio_pct:'涨跌幅 (%)',pe_ttm:'市盈率 TTM',pb_mrq:'市净率 MRQ',end_date_ms:'期末日期',publish_date_ms:'披露日期'
};
const priority = ['date','date_ms','timestamp','trade_date','nav_date','publish_time_ms','create_time_ms','thscode','name','title',
  'company_name','open_price','high_price','low_price','close_price','price','volume','turnover'];

export function describeFields(keys) {
  return [...new Set(keys)].sort((a,b)=>(priority.includes(a) ? priority.indexOf(a) : priority.length) -
    (priority.includes(b) ? priority.indexOf(b) : priority.length)).map(key=>({key,label:fieldLabel(key)}));
}

export function fieldText(key,value) {
  if (value == null) return '—';
  if (key === 'curveDate') return dateText(value) ?? String(value);
  if (typeof value === 'object') return Array.isArray(value) ? value.length+' 项' : Object.keys(value).length+' 个字段';
  if (/^(?:timestamp|date_ms|nav_date|\w+_date_ms|\w+_time_ms)$/.test(key)) {
    const day = dateText(value,key === 'timestamp' || key.endsWith('_time_ms'));
    if (day) return day;
  }
  return String(value);
}
