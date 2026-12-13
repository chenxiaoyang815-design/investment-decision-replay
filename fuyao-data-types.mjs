import { fundTypes, fuyaoDoc } from './fuyao-catalog.mjs';
import { MarketError } from './market.mjs';

export const shanghaiDay = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'});
export const shanghaiClock = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium'});
export const day = value => stamp(value,shanghaiDay);
export function stamp(value,format) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000 ? format.format(value) : null;
}
export function numeric(value) {
  if (value != null && !Number.isFinite(value)) throw new MarketError('invalid','扶摇返回了无法解析的数值。');
  return value ?? null;
}
const stock = ['a-share'];
const index = ['a-share-index'];
const futures = ['futures'];
const options = ['options'];
const code = '600519.SH';
const fund = '510300.SH';
const copper = 'CU2601.SHF';
const option = 'IO2601-C-4000.CFE';
const recent = '当前参考';
const simple = (label,path,doc,query,note,mapping,extra={}) => ({
  label,path,doc:fuyaoDoc(doc),query,note,key:'item',columns:mapping.map(([heading])=>heading),
  fields:row=>mapping.map(([,value])=>typeof value === 'function' ? value(row) : row[value]),...extra
});
const number = field => row => numeric(row[field]);
const toDay = field => row => day(row[field]);
const quote = (label,path,doc,query,assets,note) => simple(label,path,doc,query,note,[
  ['标的','thscode'],['最新价',number('last_price')],['前收',number('prev_price')],['涨跌幅 (%)',number('price_change_ratio_pct')],
  ['开盘',number('open_price')],['最高',number('high_price')],['最低',number('low_price')]
],{assets,showTime:true,matchRowCode:true});
const statement = (label,route,values) => simple(label,'/api/a-share/financials/'+route,'financials',
  {thscode:code,period:'annual',limit:4},'最近四期年报 · 原币元 · 披露日以接口为准',[
    ['报告期末',toDay('period_end_ms')],['披露日',toDay('report_date_ms')],...values.map(([name,id])=>[name,number(id)])
  ],{assets:stock,matchRowCode:true});
const contract = (label,kind,id,assets,values) => simple(label,'/api/'+kind+'/contracts/detail',kind+'-reference',
  {thscode:id},'合约基础资料 · 上海时区',[
    ['标的','thscode'],['名称','name'],['上市','list_date'],['到期','end_date'],
    ['最后交易','last_trade_date'],['最后交割','last_delivery_date'],...values
  ],{assets,single:true});
const varieties = (label,kind) => simple(label,'/api/'+kind+'/varieties/list',kind+'-varieties',{},
  '品种目录',[
    ['品种','variety_code'],['名称','name'],['交易所','exchange_name'],['价格单位','price_unit'],['交易单位','trade_unit']
  ]);

export const additionalDataTypes = {
  stockQuote:quote('A 股行情快照','/api/a-share/prices/snapshot','prices',{thscodes:code},stock,'最新快照 · 元/股 · '+recent),
  indexQuote:quote('指数行情快照','/api/a-share-index/prices/snapshot','a-share-index',
    {thscodes:'000001.SH'},index,'最新快照 · 指数点 · '+recent),
  adjustment:simple('A 股除权除息','/api/a-share/corporate-actions/adjustment-factors','corporate-actions',
    {thscode:code},'除权除息事件',[
      ['除权除息日',toDay('ex_date_ms')],['每股税前现金分红 (元)',number('dividend_per_share')],['每股送股比例',number('per_share_bonus')]
    ],{assets:stock}),
  income:statement('A 股利润表','income-statements',[
    ['营业收入','operating_income'],['营业利润','operating_profit'],['归母净利润','parent_holder_net_profit']
  ]),
  balance:statement('A 股资产负债表','balance-sheets',[
    ['总资产','assets_total'],['总负债','total_debt'],['股东权益','holder_equity_total']
  ]),
  cashFlow:statement('A 股现金流量表','cash-flow-statements',[
    ['经营净现金流','act_cash_flow_net'],['投资净现金流','invest_cash_flow_net'],['筹资净现金流','financing_cash_flow_net']
  ]),
  industries:simple('个股所属行业 / 板块','/api/a-share-index/constituents/ths-index-list-by-stock','a-share-index',
    {thscode:code},'个股当前归属 · '+recent,[['代码','thscode'],['名称','name'],['分类','type']],{
      assets:stock,groups:{key:'index_list'}
    }),
  aShareIpo:simple('A 股发行日历','/api/a-share/ipo/calendar-list','a-share-ipo',
    {market:'sh_sz',status:'upcoming'},'沪深市场待申购列表 · '+recent,[
      ['名称','name'],['正式代码','thscode'],['申购代码','subscription_code'],['申购日期','subscription_date'],
      ['上市日期','listing_date'],['发行价 (元)',number('issue_price')]
    ]),
  hkIpo:simple('港股新股发行','/api/hk-share/ipo/calendar-list','hk-share-ipo',
    {status:'subscribable'},'港股可认购列表 · '+recent,[
      ['发行编号','issue_code'],['名称','name'],['截止日期','subscription_end_date'],['发行价区间 (港元)','issue_price_text'],
      ['入场费 (港元)',number('entry_fee')]
    ]),
  dragonTiger:simple('龙虎榜','/api/a-share/special-data/dragon-tiger-list','dragon-tiger-data',{board_type:'all'},
    '最近可用交易日 · 金额为元 · 涨跌幅为小数',[
      ['代码',r=>r.thscode ?? r.ticker],['名称','name'],['涨跌幅（小数）',number('change')],['净买入金额',number('net_value')],
      ['上榜天数',number('range_days')],['上榜原因','limit_reason']
    ],{key:'stock_items',timeField:'trade_date'}),
  abnormal:simple('异动监控','/api/a-share/special-data/abnormal-monitor-list','abnormal-monitor',
    {state:'current',page:1,size:12},'当前监控列表 · 日期按上海时区显示',[
      ['开始日期',toDay('start_date_ms')],['结束日期',toDay('end_date_ms')],['标的','thscode'],['名称','name'],['类型','monitor_label']
    ]),
  fundQuote:quote('ETF / LOF 行情快照','/api/fund/market/snapshot','fund-market',
    {thscode:fund},['fund-etf','fund-lof'],'最新快照 · 元/份 · '+recent),
  fundProfile:simple('基金基础资料','/api/fund/profile/detail','fund-profile',{thscode:fund},recent,[
    ['标的','thscode'],['名称','fund_name'],['成立日期',toDay('estab_date')],['管理人','mgmt_name'],['基金经理','manager_name'],
    ['单位净值 (元/份)',number('unit_nav')]
  ],{assets:fundTypes,showTime:true,matchRowCode:true}),
  fundNav:simple('基金净值','/api/fund/performance/nav','fund-performance',
    {thscode:fund,range:'month',nav_type:'unit,adj'},'近一个月 · 元/份',[
      ['净值日期',toDay('nav_date')],['单位净值',number('unit_nav')],['复权净值',number('adj_nav')]
    ],{assets:fundTypes,sortByDate:true}),
  fundHoldings:simple('基金披露持仓','/api/fund/portfolio/holdings','fund-holdings',
    {thscode:fund},'最近可用定期披露 · 占净值比为百分数',[
      ['资产名称','stock_name'],['资产代码','thscode'],['资产类别','asset_type'],['报告期末',toDay('end_date_ms')],
      ['发布日期',toDay('publish_date_ms')],['净值占比 (%)',number('hold_ratio')]
    ],{assets:fundTypes}),
  fundFinancials:simple('基金财务指标','/api/fund/financials/indicators','fund-financials',{thscode:fund},
    '最近披露期 · 金额和净值使用原始口径',[
      ['报告期末',toDay('end_date_ms')],['发布日期',toDay('publish_date_ms')],
      ['本期利润',number('current_profit')],['可分配利润',number('distribution_profit')],['单位净值',number('share_nav')]
    ],{assets:fundTypes,sortByDate:true}),
  qdii:simple('QDII 额度','/api/fund/quota/summary','fund-quota',
    {tab:JSON.stringify(['nazhi100','meigukeji','biaopu','yatai','ouzhou'])},'按类别汇总 · 额度保留上游原值',[
      ['类别','name'],['额度合计','total_limit'],['无限额基金数','unlimited'],['基金数','total'],['可购基金数','buy']
    ],{topLevel:true}),
  fundDividends:simple('基金分红','/api/fund/corporate-actions/dividends','fund-corporate-actions',
    {thscode:fund},'最近可用分红记录 · 按每 10 份显示',[
      ['除息日',toDay('ex_dividend_date_ms')],['公告日',toDay('publish_date_ms')],['派息日',toDay('payment_date_ms')],
      ['税前每 10 份',number('per_ten_cash_before_tax')],['税后每 10 份',number('per_ten_cash_after_tax')],['进度','progress']
    ],{assets:fundTypes,sortByDate:true}),
  fundReturns:simple('基金区间收益','/api/fund/performance/returns','fund-performance',{thscodes:fund},
    '历史区间收益 · 百分数 · 当前参考',[
      ['标的','thscode'],['近一月 (%)',number('return_month')],['近三月 (%)',number('return_tmonth')],
      ['近一年 (%)',number('return_year')],['今年以来 (%)',number('return_nowyear')]
    ],{assets:fundTypes,showTime:true,matchRowCode:true}),
  futuresInfo:contract('期货合约资料','futures',copper,futures,[['品种','variety_name'],['交易所','exchange_code']]),
  futuresVarieties:varieties('期货品种目录','futures'),
  futuresBasis:simple('期货历史基差','/api/futures/basis/historical','futures-basis',{thscode:copper},
    '上游默认现货口径',[
      ['日期','date'],['折算现货价',number('converted_spot_price')],['期货收盘价',number('close_price')],
      ['收盘基差',number('close_basis')],['结算基差',number('settle_basis')]
    ],{assets:futures,sortByDate:true}),
  warehouse:simple('期货历史仓单','/api/futures/warehouse-receipts/historical','futures-warehouse-receipts',
    ()=>({thscode:copper,start_date:day(Date.now()-30*86_400_000),end_date:day(Date.now())}),
    '近 30 天 · 仓单按原始单位显示',[
      ['日期','date'],['仓单数量',number('amount')],['仓单变化',number('amount_change')],['折合手数',number('equivalent_lots')]
    ],{assets:futures,sortByDate:true}),
  optionsInfo:contract('期权合约资料','options',option,options,[
    ['行权价',number('strike_price')],['方向','option_type'],['行权方式','exercise_style']
  ]),
  optionsVarieties:varieties('期权品种目录','options'),
  anomalyNews:simple('个股异动解读','/api/news/anomaly/analysis','news-anomaly-analysis',()=>{
    const now = Date.now();
    return {thscode:code,begin_date:day(now-2*86_400_000),end_date:day(now)};
  },'最近三个自然日 · 上游解读 · 当前参考',[
    ['解读编号','analysis_id'],['首次解读时间',r=>stamp(r.first_publish_time,shanghaiClock)],
    ['标签','tag_name'],['关键词',r=>Array.isArray(r.key_word_list) ? r.key_word_list.filter(value=>typeof value === 'string').join('、') : null]
  ],{assets:stock,key:'items',link:r=>r.link_url}),
  newsTopics:simple('热门资讯专题','/api/news/topic/hot-list','news-topics',{limit:10},recent,[
    ['标题','title'],['上游发布时间','source_created_at']
  ],{key:'items',link:r=>r.url}),
  notices:simple('个股公告列表','/api/news/notice/list','news-notice',
    {thscode:code,ctime:'0',limit:12,classify:'all'},'最新公告 · 发布日期精确到日 · '+recent,[
      ['发布日期','date'],['公告标题','title'],['公告序号','seq']
    ],{assets:stock,key:'items',requiredCell:1,link:r=>r.pc_url})
};
