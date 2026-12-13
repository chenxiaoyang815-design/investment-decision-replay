import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callIfindNotice, loadCaseData, normalizeNotices } from '../providers.mjs';
import { withCaseData, candidates, timeline } from '../dist/core.js';

const days = ['2025-04-03','2025-04-07','2025-04-08'];
const ms = day => Date.parse(day + 'T00:00:00+08:00');
const asJson = (data, extra = {}) => Response.json(data,extra);
const eastmoney = {rc:0,data:{code:'600519',market:1,klines:days.map(day => day + ',99,100,101,98,75,750000')}};
function notice(day, suffix = 0) {
  return {title:'贵州茅台测试公告',publish_time:day,url:'https://www.sse.com.cn/example/' + suffix};
}
function fixtureFetch(overrides = {}) {
  return async (raw,options) => {
    const url = new URL(raw);
    if (url.hostname.includes('eastmoney')) return asJson(eastmoney);
    if (url.hostname.includes('aicubes')) {
      assert.equal(options.headers['X-api-key'],'TEST_ONLY_FUYAO');
      if (overrides.fuyaoError) return asJson({ code:overrides.fuyaoError, data:null });
      if (url.pathname.includes('calendar')) return asJson({code:0,data:{item:days.map(day => ({date:day.replaceAll('-',''),date_ms:ms(day)}))}});
      const stock = url.searchParams.get('thscode') === '600519.SH';
      assert.equal(url.searchParams.get('adjust'),stock ? 'none' : null);
      const item = days.map((day,i) => ({date_ms:ms(day),open_price:100,close_price:100-(stock ? 2 : 1)*i,
        high_price:110,low_price:90,volume:100,turnover:10000}));
      if (stock && overrides.conflict) item.push({...item[0],close_price:99});
      return asJson({code:0,request_id:'test-request',data:{item}});
    }
    assert.equal(options.headers.Authorization,'TEST_ONLY_IFIND');
    const req = JSON.parse(options.body);
    if (req.method === 'initialize') return asJson({jsonrpc:'2.0',id:req.id,result:{protocolVersion:'2025-03-26'}},
      {headers:{'mcp-session-id':'test-session'}});
    assert.equal(options.headers['Mcp-Session-Id'],'test-session');
    assert.equal(options.headers['MCP-Protocol-Version'],'2025-03-26');
    if (req.method === 'notifications/initialized') return new Response(null,{status:202});
    if (req.method === 'tools/list') return asJson({jsonrpc:'2.0',id:req.id,
      result:req.params.cursor ? {tools:[{name:'search_notice'}]} : {tools:[{name:'other'}],nextCursor:'page-2'}});
    assert.equal(req.method,'tools/call');
    assert.equal(req.params.name,'search_notice');
    assert.equal(req.params.arguments.time_end,'2025-04-08');
    const value = {jsonrpc:'2.0',id:req.id,result:{content:[{type:'text',
      text:JSON.stringify({data:{items:[notice('2025-04-07',1),notice('2025-04-07T10:30:00.150+08:00',2)]}})}]}};
    const bytes = new TextEncoder().encode('event: message\ndata: '+JSON.stringify(value)+'\n\n');
    return new Response(new ReadableStream({start(controller) { controller.enqueue(bytes); }}),
      {headers:{'content-type':'text/event-stream'}});
  };
}
const configured = {FUYAO_API_KEY:'TEST_ONLY_FUYAO',IFIND_MCP_AUTHORIZATION:'TEST_ONLY_IFIND'};

test('双数据源调用、日历、单位、来源引用与无前视偏差',async () => {
  const data = await loadCaseData(configured,fixtureFetch());
  assert.deepEqual(data.calendar,days);
  assert.equal(data.market.volumeUnit,'股');
  assert.equal(data.market.requestId,'test-request');
  assert.equal(data.notices.length,2);
  assert.equal(data.notices[0].known,null);
  assert.equal(data.notices[1].known,'2025-04-07T02:30:00.150Z');
  const record = withCaseData(data);
  assert.equal(timeline(record,'before').filter(row => /^F\d+$/.test(row.id)).length,0);
  assert.equal(timeline(record,'before').filter(row => row.kind === '指数').length,1);
  assert.ok(!candidates(record,'before').some(row => row.key === 'liveBenchmark'));
  const finding = candidates(record,'full').find(row => row.key === 'liveBenchmark');
  assert.deepEqual(finding.ids,['K1','K2','I1','I2']);
  assert.match(finding.detail,/-1\.00 个百分点/);
});

test('缺凭据或认证失败时清楚标注东方财富回退',async () => {
  const missing = await loadCaseData({},fixtureFetch());
  assert.equal(missing.statuses.fuyaoStock.state,'unconfigured');
  assert.equal(missing.statuses.ifind.state,'unconfigured');
  assert.match(missing.market.source,/东方财富/);
  const rejected = await loadCaseData({FUYAO_API_KEY:configured.FUYAO_API_KEY},fixtureFetch({fuyaoError:2003}));
  assert.equal(rejected.statuses.fuyaoStock.code,'auth');
  assert.match(rejected.market.source,/东方财富/);
  assert.equal(withCaseData(rejected).rows.find(row => row.id === 'K1').fields['成交量'],'7500 股');
});

test('冲突行情停止价格归因，iFinD 拒绝鉴权的状态可区分',async () => {
  const data = await loadCaseData({FUYAO_API_KEY:configured.FUYAO_API_KEY},fixtureFetch({conflict:true}));
  assert.equal(data.market,null);
  assert.equal(data.statuses.fuyaoStock.code,'conflict');
  assert.ok(!candidates(withCaseData(data),'full').some(row => row.key === 'liveClose'));
  await assert.rejects(callIfindNotice('TEST_ONLY_IFIND',async () => new Response(null,{status:401})),{code:'auth'});
});

test('iFinD 公告须有标的、可信来源和公开时间',() => {
  const item = notice('2025-04-03');
  assert.equal(normalizeNotices({structuredContent:{items:[item,item]}})[0].known,'2025-04-03T23:59:59+08:00');
  assert.throws(() => normalizeNotices({structuredContent:{items:[{...item,url:'https://example.com/test'}]}}),{code:'unverified'});
  assert.throws(() => normalizeNotices({content:[{type:'text',text:'公告称股价上涨'}]}),{code:'unverified'});
  assert.throws(() => normalizeNotices({structuredContent:{items:[item,{...item,publish_time:'2025-04-07'}]}}),{code:'conflict'});
});

test('iFinD 双层 JSON 公告按标题和日期核对扶摇链接，模糊或非官方链接不入链',()=>{
  const title = '贵州茅台：关于回购股份实施进展的公告';
  const response = {content:[{type:'text',text:JSON.stringify({code:1,msg:'success',
    data:JSON.stringify([{'公告标题':title,'公告片段内容':'不入链的检索片段','日期':'2025-04-08'}])})}]};
  const reference = {title,date:'2025-04-08',url:'http://news.10jqka.com.cn/field/sn/20250408/51483387.shtml'};
  const [item] = normalizeNotices(response,[reference]);
  assert.equal(item.url,'https://news.10jqka.com.cn/field/sn/20250408/51483387.shtml');
  assert.equal(item.precision,'仅日期');
  assert.match(item.source,/iFinD 公告检索 · 扶摇公告链接/);
  assert.doesNotMatch(JSON.stringify(item),/不入链的检索片段/);
  for (const refs of [[{...reference,date:'2025-04-03'}],
    [{...reference,url:'https://example.com/field/sn/20250408/51483387.shtml'}],
    [reference,{...reference,url:'https://news.10jqka.com.cn/field/sn/20250408/51483388.shtml'}]]) {
    assert.throws(()=>normalizeNotices(response,refs),{code:'unverified'});
  }
});

test('iFinD 工具内部业务失败不会被当作合法空公告',()=>{
  const response = {content:[{type:'text',text:JSON.stringify({code:5,msg:'不可用',data:'[]'})}]};
  assert.throws(()=>normalizeNotices(response),{code:'upstream_error'});
});
