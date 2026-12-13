import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dataCategories, loadDataCategory } from '../data-explorer.mjs';

const env = {FUYAO_API_KEY:'test-only-key'};
const dateMs = Date.parse('2025-04-07T00:00:00+08:00');
const bar = {date_ms:dateMs,timestamp:dateMs,open_price:100,high_price:111,low_price:99,close_price:110};
const equity = {thscode:'600519.SH',name:'贵州茅台'};
const success = data => Response.json({code:0,request_id:'test-only-id',data});

const examples = {
  stock:['/api/a-share/prices/historical',{thscode:'600519.SH',adjust:'none',item:[bar]},'2025-04-07'],
  index:['/api/a-share-index/prices/historical',{thscode:'000001.SH',item:[bar]},'2025-04-07'],
  calendar:['/api/a-share/calendar/trading-days',{item:[{date:'20250407',date_ms:dateMs}]},'2025-04-07'],
  finance:['/api/a-share/financials/indicators',{...equity,report:'2024-4',abilities:[
    {ability:'profitability',indicators:[{index_id:'sale_gross_margin',value:'89.12000000'}]}]},'盈利能力'],
  valuation:['/api/a-share/valuations/snapshot',{timestamp:dateMs,item:[{...equity,pe_ttm:-1.2,pe_mrq:1,pb_mrq:2,ps_ttm:3,pcf_ttm:4}]},'600519.SH'],
  constituents:['/api/a-share-index/constituents/ths-stock-list',{timestamp:dateMs,item:[equity]},'600519.SH'],
  hot:['/api/a-share/special-data/hot-stock-list-history',{item:[{...equity,rank:1}]},1],
  limitUp:['/api/a-share/special-data/limit-up-pool',{item:[{...equity,price_change_ratio_pct:10,limit_up_time:'09:34',continue_day_text:'首板',limit_up_reason:'测试'}]},'600519.SH'],
  limitDown:['/api/a-share/special-data/limit-down-pool',{item:[{...equity,price_change_ratio_pct:-10,first_limit_time:'09:34',last_limit_time:'14:56'}]},'600519.SH'],
  etf:['/api/fund/market/historical',{item:[bar],thscode:'510300.SH',adjust:null},'2025-04-07'],
  futures:['/api/futures/prices/daily',{item:[{...bar,open_interest:12}]},'2025-04-07'],
  options:['/api/options/prices/daily',{item:[bar]},'2025-04-07'],
  flash:['/api/news/flash/list',{items:[{create_time_ms:dateMs,title:'快讯测试',encoded_url:'https://example.com/news'}]},'2025-04-07 00:00:00'],
  news:['/api/news/stock/timeline-list',{items:[{publish_time_ms:dateMs,title:'资讯测试',source:'测试来源',jump_url:'javascript:alert(1)'}]},'2025-04-07 00:00:00'],
  stockQuote:['/api/a-share/prices/snapshot',{item:[{...equity,last_price:100}]},'600519.SH'],
  indexQuote:['/api/a-share-index/prices/snapshot',{item:[{thscode:'000001.SH',last_price:100}]},'000001.SH'],
  adjustment:['/api/a-share/corporate-actions/adjustment-factors',{item:[{ex_date_ms:dateMs,dividend_per_share:12}]},'2025-04-07'],
  income:['/api/a-share/financials/income-statements',{item:[{...equity,period_end_ms:dateMs,report_date_ms:dateMs,operating_income:1e8}]},'2025-04-07'],
  balance:['/api/a-share/financials/balance-sheets',{item:[{...equity,period_end_ms:dateMs,assets_total:1e8}]},'2025-04-07'],
  cashFlow:['/api/a-share/financials/cash-flow-statements',{item:[{...equity,period_end_ms:dateMs,act_cash_flow_net:-1e8}]},'2025-04-07'],
  industries:['/api/a-share-index/constituents/ths-index-list-by-stock',{item:[{thscode:'600519.SH',index_list:[
    {thscode:'881273.TI',name:'白酒',type:'industry'}]}]},'881273.TI'],
  aShareIpo:['/api/a-share/ipo/calendar-list',{item:[{...equity,subscription_date:'2025-04-07'}]},'贵州茅台'],
  hkIpo:['/api/hk-share/ipo/calendar-list',{item:[{issue_code:'HK1234',name:'测试公司',issue_price_text:'3–5'}]},'HK1234'],
  dragonTiger:['/api/a-share/special-data/dragon-tiger-list',{trade_date:'2025-04-07',stock_items:[{thscode:null,ticker:'123270',name:'示例转债',change:0.1}]},'123270'],
  abnormal:['/api/a-share/special-data/abnormal-monitor-list',{item:[{...equity,start_date_ms:dateMs}]},'2025-04-07'],
  fundQuote:['/api/fund/market/snapshot',{item:[{thscode:'510300.SH',last_price:4.1}]},'510300.SH'],
  fundProfile:['/api/fund/profile/detail',{item:[{thscode:'510300.SH',fund_name:'ETF 测试'}]},'510300.SH'],
  fundNav:['/api/fund/performance/nav',{item:[{nav_date:dateMs,unit_nav:4.1,adj_nav:8.2}]},'2025-04-07'],
  fundHoldings:['/api/fund/portfolio/holdings',{item:[{...equity,stock_name:'贵州茅台',hold_ratio:3.2}]},'贵州茅台'],
  fundFinancials:['/api/fund/financials/indicators',{item:[{end_date_ms:dateMs,current_profit:-500}]},'2025-04-07'],
  qdii:['/api/fund/quota/summary',[{name:'nazhi100',total_limit:'10690.00'}],'nazhi100'],
  fundDividends:['/api/fund/corporate-actions/dividends',{item:[{ex_dividend_date_ms:dateMs,per_ten_cash_before_tax:0.8}]},'2025-04-07'],
  fundReturns:['/api/fund/performance/returns',{item:[{thscode:'510300.SH',return_month:-2.3}]},'510300.SH'],
  futuresInfo:['/api/futures/contracts/detail',{thscode:'CU2601.SHF',name:'沪铜2601'},'CU2701.SHF'],
  futuresVarieties:['/api/futures/varieties/list',{item:[{variety_code:'CU',name:'沪铜'}]},'CU'],
  futuresBasis:['/api/futures/basis/historical',{item:[{date:'2025-04-07',close_basis:-20}]},'2025-04-07'],
  warehouse:['/api/futures/warehouse-receipts/historical',{item:[{date:'2025-04-07',amount:190}]},'2025-04-07'],
  optionsInfo:['/api/options/contracts/detail',{thscode:'IO2601-C-4000.CFE',name:'股指期权',strike_price:4000},'10011425.SH'],
  optionsVarieties:['/api/options/varieties/list',{item:[{variety_code:'IO',name:'股指期权'}]},'IO'],
  anomalyNews:['/api/news/anomaly/analysis',{items:[{analysis_id:'123',first_publish_time:dateMs,key_word_list:['测试']}]},'123'],
  newsTopics:['/api/news/topic/hot-list',{items:[{title:'专题测试',source_created_at:'2025-04-07 00:00:00'}]},'专题测试'],
  notices:['/api/news/notice/list',{items:[{seq:'60233885',title:'公告测试',date:'2025-04-07',
    pc_url:'http://news.10jqka.com.cn/field/sn/60233885.shtml'}]},'2025-04-07']
};

test('每个数据类别独立请求固定扶摇端点并解析对应响应信封',async () => {
  assert.deepEqual(dataCategories,Object.keys(examples));
  for (const [id,[path,data,first]] of Object.entries(examples)) {
    const sampleDay = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(Date.now()-86_400_000);
    const result = await loadDataCategory(id,env,async (url,options) => {
      assert.equal(url.origin,'https://fuyao.aicubes.cn');
      assert.equal(options.headers['X-api-key'],'test-only-key');
      if (url.pathname === '/api/a-share/calendar/trading-days' && path !== url.pathname) {
        return success({item:[{date:sampleDay.replaceAll('-','')}]});
      }
      if (url.pathname === '/api/futures/contracts/main-list') {
        return success({item:[
          {thscode:'CU2601.SHF',variety_code:'CU',end_date:'2026-01-19'},
          {thscode:'CU2701.SHF',variety_code:'CU',end_date:'2099-01-19'}
        ]});
      }
      if (url.pathname === '/api/options/contracts/list') {
        return success({item:[
          {thscode:'IO2601-C-4000.CFE',end_date:'2026-01-16'},
          {thscode:'10011425.SH',end_date:'2099-01-19'}
        ]});
      }
      assert.equal(url.pathname,path);
      assert.equal(options.redirect,'error');
      if (id === 'stock') assert.equal(url.searchParams.get('adjust'),'none');
      if (id === 'limitUp' || id === 'limitDown') assert.equal(url.searchParams.get('date_ms'),String(Date.parse(sampleDay+'T00:00:00+08:00')));
      if (id === 'futuresInfo') return success({...data,thscode:url.searchParams.get('thscode')});
      if (id === 'optionsInfo') return success({...data,thscode:url.searchParams.get('thscode')});
      if (id === 'hot') assert.match(url.searchParams.get('date'),/^\d{4}-\d{2}-\d{2}$/);
      return success(data);
    });
    assert.equal(result.rows[0].cells[0],first,id);
    assert.equal(result.rows[0].cells.length,result.columns.length,id);
    assert.equal(result.requestId,'test-only-id');
    if (id === 'finance') assert.deepEqual(result.rows[0].cells,['盈利能力','销售毛利率 (%)','89.12000000']);
    if (id === 'valuation') assert.equal(result.rows[0].cells[2],-1.2);
    if (id === 'flash') assert.equal(result.rows[0].link,'https://example.com/news');
    if (id === 'news') assert.equal(result.rows[0].link,null);
    if (id === 'notices') {
      assert.equal(result.rows[0].detailId,'60233885');
      assert.match(result.rows[0].link,/^https:/);
    }
    if (id === 'stock' || id === 'index') assert.equal(result.state,'partial');
  }
});

test('区分未配置、合法空结果、权限、限流和格式错误',async () => {
  assert.equal((await loadDataCategory('finance',{},async () => assert.fail())).state,'unconfigured');
  assert.equal((await loadDataCategory('news',env,async () => success({items:[]}))).state,'empty');
  await assert.rejects(loadDataCategory('constructor',env,async () => assert.fail()),{code:'unknown'});
  for (const [make,code] of [
    [() => Response.json({code:2003}),'auth'],
    [() => Response.json({code:4001}),'rate_limit'],
    [() => new Response('',{status:429}),'rate_limit'],
    [() => new Response('invalid'),'invalid'],
    [() => success({item:[{date_ms:dateMs,open_price:{unexpected:12}}]}),'invalid'],
    [() => success({thscode:'wrong',item:[]}),'invalid']
  ]) await assert.rejects(loadDataCategory('etf',env,async () => make()),{code});
});

test('股票和指数从备用源降级时明确标注来源',async () => {
  for (const [id,code] of [['stock','600519'],['index','000001']]) {
    const result = await loadDataCategory(id,env,async url => {
      if (url.hostname === 'fuyao.aicubes.cn') return Response.json({code:2001});
      assert.equal(url.hostname,'push2his.eastmoney.com');
      assert.equal(url.searchParams.get('secid'),'1.'+code);
      return Response.json({rc:0,data:{code,market:1,klines:['2025-04-07,100,110,111,99,100,1']}});
    });
    assert.equal(result.state,'partial');
    assert.match(result.source,/东方财富/);
    assert.match(result.note,/已切换备用源/);
  }
});
