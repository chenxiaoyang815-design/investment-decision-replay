import {test} from 'node:test';
import assert from 'node:assert/strict';
import {queryCollections,rawAt,resultCharts} from '../dist/data-series.js';
import {loadDataCategory} from '../data-explorer.mjs';

test('整理、排序后的日线仍可定位原始记录，缺少交易日形成空档',async()=>{
  const bar = day=>({date_ms:Date.parse(day+'T00:00:00+08:00'),open_price:100,high_price:111,low_price:99,close_price:110,volume:7,extra:'保留'});
  const data = {thscode:'600519.SH',adjust:'none',item:[bar('2025-04-08'),bar('2025-04-03')]};
  const result = await loadDataCategory('stock',{FUYAO_API_KEY:'test-only'},async()=>Response.json({code:0,data}));
  assert.deepEqual(result.rawData,data);
  assert.deepEqual(result.rows.map(row=>row.rawPath),[['item',1],['item',0]]);
  const rows = result.rows.map(row=>({...row,raw:rawAt(result.rawData,row.rawPath)}));
  const [close,candle,volume] = resultCharts(result.operation,result.source,rows,result.missing);
  assert.deepEqual(close.points.map(point=>[point.label,point.index,point.value]),[
    ['2025-04-03',0,110],['2025-04-07',null,null],['2025-04-08',1,110]
  ]);
  assert.equal(candle.points[1].candle,null);
  assert.equal(volume.points.at(-1).value,7);
  assert.equal(rows[0].raw.extra,'保留');
});

test('批量日线按标的分组，定位时不跨标的',()=>{
  const data = {item:[{thscode:'600519.SH',item:[{close_price:12}]},{thscode:'000858.SZ',item:[{close_price:18}]}]};
  const groups = queryCollections(data);
  assert.deepEqual(groups.map(({name,path})=>[name,path]),[
    ['600519.SH',['item',0,'item']],['000858.SZ',['item',1,'item']]
  ]);
  assert.equal(rawAt(data,[...groups[1].path,0,'close_price']),18);
});

test('回测日期键保留原始路径，持仓均价不采用持仓手数单位',()=>{
  const data = {curve_points:{'2025-04-08':0.15,'2025-04-07':0.1},trades:[{trade_date:'2025-04-08'}]};
  const [group,trades] = queryCollections(data);
  assert.deepEqual(trades.path,['trades']);
  const rows = group.items.map((raw,i)=>({raw,curveKey:group.keys[i]}));
  const [chart] = resultCharts('/api/fund/backtest/result','扶摇',rows,[],group.path);
  assert.deepEqual(chart.points.map(point=>[point.index,point.value]),[[1,0.1],[0,0.15]]);
  assert.equal(rawAt(data,[...group.path,group.keys[chart.points[0].index]]),0.1);
  const [average] = resultCharts('/api/futures/positions/contract-historical','扶摇',
    [{raw:{date:'2025-04-07',company_long_avg:123}},{raw:{date:'2025-04-08',company_long_avg:132}}],[],['average_item']);
  assert.equal(average.label,'多头持仓均价');
  assert.equal(average.unit,'上游报价单位');
});

test('标的资料、只有名次的历史热榜、不同财务指标和单条汇总直接使用表格',()=>{
  const rows = [
    {raw:{name:'平安银行',thscode:'000001.SZ',asset_type:'a-share',date_ms:1743984000000,manager_id:345}},
    {raw:{name:'上证综指',thscode:'000001.SH',asset_type:'a-share-index',date_ms:1743984000000,manager_id:837}}
  ];
  assert.deepEqual(resultCharts('/api/meta/tickers/search','扶摇',rows),[]);
  const hot = '/api/a-share/special-data/hot-stock-list-history';
  assert.deepEqual(resultCharts(hot,'扶摇',rows.map(({raw},i)=>({raw:{...raw,rank:i+1}}))),[]);
  const [heat] = resultCharts(hot,'扶摇',rows.map(({raw},i)=>({raw:{...raw,rank:i+1,heat:[830,625][i]}})));
  assert.equal(heat.label,'热度');
  assert.deepEqual(heat.points.map(p=>[p.value,p.label]),[[830,'平安银行 · 000001.SZ'],[625,'上证综指 · 000001.SH']]);
  assert.deepEqual(resultCharts('/api/a-share/financials/indicators','扶摇',[
    {raw:{index_id:'profit',value:'45.00'}},{raw:{index_id:'turnover',value:'6.12'}}
  ]),[]);
  assert.deepEqual(resultCharts('/api/fund/backtest/result','扶摇',[{raw:{metrics:{max_drawdown:0.1}}}]),[]);
});

test('保留数值字符串及正负值，多标的按条比较，单标的可按日期绘图',()=>{
  const rows = [
    {raw:{name:'一',thscode:'000001.SZ',date:'2025-04-03',net_value:'-12.500'}},
    {raw:{name:'二',thscode:'000002.SZ',date:'2025-04-07',net_value:'0.00'}},
    {raw:{name:'三',thscode:'000003.SZ',date:'2025-04-08',net_value:null}}
  ];
  const [chart] = resultCharts('/api/futures/example','扶摇',rows);
  assert.equal(chart.kind,'comparison');
  assert.deepEqual(chart.points.map(p=>[p.index,p.value,p.text]),[[0,-12.5,'-12.500'],[1,0,'0.00'],[2,null,undefined]]);
  const [series] = resultCharts('/api/futures/example','扶摇',rows.map(row=>({raw:{...row.raw,thscode:'000001.SZ'}})));
  assert.equal(series.kind,'line');
  assert.deepEqual(series.points.map(p=>p.label),['2025-04-03','2025-04-07','2025-04-08']);
});

test('嵌套记录保留原始字段路径，空分组不会生成虚假图表',()=>{
  const data = {title:'公告',summary:{items:[{title:'事项',content:'摘要'}]}};
  const [group,summary] = queryCollections(data);
  assert.deepEqual(group.path,['summary','items']);
  assert.deepEqual(summary.path,[]);
  assert.equal(rawAt(data,[...group.path,0]).title,'事项');
  assert.deepEqual(resultCharts('/api/news/notice/detail','扶摇',[{raw:data.summary.items[0]}],[],group.path),[]);
  assert.deepEqual(resultCharts('/api/news/notice/detail','扶摇',[]),[]);
});


test('批量和 Parquet 行情使用原始 OHLC，明细中的格式化字符串不影响 K 线',()=>{
  const raw = {date_ms:1743984000000,open_price:100,high_price:111,low_price:99,close_price:110};
  const rows = [{raw,cells:['2025-04-07','100','111','99','110']}];
  for (const route of ['historical','historical-batch']) {
    const charts = resultCharts('/api/a-share/prices/'+route,'扶摇',rows);
    assert.deepEqual(charts.find(chart=>chart.kind==='candle').points[0].candle,
      {open:100,high:111,low:99,close:110});
  }
});


test('估值柱直接显示同一字段的原值，保留小数位、零与空值',()=>{
  const [pe] = resultCharts('/api/a-share/valuations/snapshot','扶摇',[
    {raw:{thscode:'600519.SH',pe_ttm:'12.4500'}},{raw:{thscode:'000858.SZ',pe_ttm:0}},
    {raw:{thscode:'000001.SZ',pe_ttm:null}}
  ]);
  assert.deepEqual(pe.fieldPath,['pe_ttm']);
  assert.deepEqual(pe.points.map(p=>[p.value,p.text]),[[12.45,'12.4500'],[0,undefined],[null,undefined]]);
});
