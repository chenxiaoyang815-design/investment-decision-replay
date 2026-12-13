import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assetTypes, flashArticleId, loadNewsDetail, loadTickers, tickerQuery } from '../fuyao-catalog.mjs';
import { describeCategories, loadDataCategory, selectedTicker } from '../data-explorer.mjs';

const env = {FUYAO_API_KEY:'synthetic'};
const success = data => Response.json({code:0,data});
const ticker = (thscode,asset_type) => ({thscode,asset_type,name:thscode,list_date:'2000-01-01'});
const query = parameters => tickerQuery(new URLSearchParams(parameters));

test('搜索保留完整代码消歧，目录按规范化资产类型和偏移量查询',async () => {
  const matches = await loadTickers(query({q:'０００００１',exchange:'SSE'}),env,async (url,options) => {
    assert.equal(url.pathname,'/api/meta/tickers/search');
    assert.equal(url.searchParams.get('q'),'000001');
    assert.equal(url.searchParams.get('exchange'),'SSE');
    assert.equal(options.headers['X-api-key'],'synthetic');
    return success({item:[ticker('000001.SH','a-share-index'),ticker('000001.SZ','a-share')]});
  });
  assert.deepEqual(matches.items.map(({code,asset})=>[code,asset]),[
    ['000001.SH','a-share-index'],['000001.SZ','a-share']
  ]);
  const result = await loadTickers(query({asset_type:'fund-otc',page:2}),env,async url => {
    assert.equal(url.pathname,'/api/meta/tickers/list');
    assert.equal(url.searchParams.get('offset'),'12');
    assert.equal(url.searchParams.get('limit'),'12');
    assert.equal(url.searchParams.get('asset_type'),'fund-otc');
    return success({item:[ticker('025480.OF','fund-otc')]});
  });
  assert.equal(result.items[0].exchange,null);
  assert.equal(result.hasNext,false);
  assert.equal(Object.keys(assetTypes).length,10);
});

test('拒绝错资产和附加参数，目录缺密钥时明确说明',async () => {
  assert.throws(()=>query({q:'/?',asset_type:'other'}),{code:'input'});
  assert.throws(()=>query([['q','茅台'],['q','沪铜']]),{code:'input'});
  assert.throws(()=>selectedTicker('stock','600519.SH','fund-etf'),{code:'input'});
  assert.throws(()=>selectedTicker('stock','600519','a-share'),{code:'input'});
  assert.throws(()=>selectedTicker('calendar','600519.SH','a-share'),{code:'input'});
  assert.equal((await loadTickers(query({}),{},async()=>assert.fail())).state,'unconfigured');
  await assert.rejects(loadTickers(query({asset_type:'fund-etf'}),env,async()=>success({item:[
    ticker('000001.SZ','a-share')
  ]})),{code:'invalid'});
});

test('选中标的按资产映射到对应端点，近 30 天窗口替代案例窗口',async () => {
  const code = '159915.SZ';
  const selection = selectedTicker('etf',code,'fund-etf');
  assert.ok(describeCategories().some(item=>item.id === 'etf' && item.assets.includes('fund-etf')));
  const result = await loadDataCategory('etf',env,async url=>{
    assert.equal(url.pathname,'/api/fund/market/historical');
    assert.equal(url.searchParams.get('thscode'),code);
    assert.equal(Number(url.searchParams.get('end'))-Number(url.searchParams.get('start')),30*86_400_000);
    return success({thscode:code,item:[{date_ms:Date.now(),open_price:4,high_price:5,low_price:3,close_price:4.2}]});
  },selection);
  assert.equal(result.state,'ok');
  assert.equal(result.rows[0].cells[4],4.2);
  assert.match(result.note,/159915\.SZ/);
  assert.equal((await loadDataCategory('stock',{},async()=>assert.fail(),{
    code:'000001.SZ',asset:'a-share'
  })).state,'unconfigured');
});

test('资讯详情使用上游标识，保留长 ID 并且仅返回摘要字段',async () => {
  const id = '01234567891234567890';
  assert.equal(flashArticleId('https://news.10jqka.com.cn/20261205/'+id+'.shtml'),id);
  assert.equal(flashArticleId('https://example.com/'+id+'.shtml'),null);
  const news = await loadNewsDetail('article',id,env,async url=>{
    assert.equal(url.searchParams.get('encoded_seq'),id);
    assert.equal(url.searchParams.get('client_type'),'WEB');
    return success({encoded_seq:id,title:'测试快讯',summary:'摘要',content:'<script>ignored</script>'});
  });
  assert.equal(news.summary,'摘要');
  assert.ok(!JSON.stringify(news).includes('<script>'));
  const notice = await loadNewsDetail('notice',id,env,async url=>{
    assert.equal(url.searchParams.get('seq'),id);
    return success({seq:id,title:'测试公告',report_period:'2026Q3',summary:{items:[{title:'经营',content:'公开摘要'}]}});
  });
  assert.equal(notice.points[0].text,'公开摘要');
  await assert.rejects(loadNewsDetail('article','../other',env),{code:'input'});
});
