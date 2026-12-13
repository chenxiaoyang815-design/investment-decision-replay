import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateReview, parseReview, reviewEvidence } from '../review.mjs';

const env = { OPENAI_API_KEY:'TEST_ONLY_MODEL_KEY' };
const finding = {category:'gap',check:'evidence',question:'当时是否记录了支持判断的独立证据？',ids:['L1']};
const wrap = items => JSON.stringify({findings:items});
const reply = items => Response.json({status:'completed',model:'test-model',
  output:[{type:'message',content:[{type:'output_text',text:wrap(items)}]}]});

test('AI 只收到固定公开和模拟证据，并能按不同复盘焦点切换结果',async () => {
  const fake = async (url,options) => {
    assert.equal(url,'https://api.openai.com/v1/responses');
    const body = JSON.parse(options.body);
    assert.equal(body.store,false);
    assert.equal(body.text.format.strict,true);
    const input = JSON.parse(body.input);
    assert.deepEqual(input.evidence.map(row => row.id),['S1','L1','L2']);
    assert.ok(input.evidence.every(row => row.phase === 'before'));
    if (input.reason.includes('公告')) {
      return reply([{...finding,check:'timestamp',question:'想引用的公司公告在当时是否已经公开？'}]);
    }
    return reply([finding]);
  };
  const first = await generateReview({profile:'breadth',view:'before'},env,fake);
  const second = await generateReview({profile:'disclosure',view:'full'},env,fake);
  assert.equal(first.model,'test-model');
  assert.notEqual(first.findings[0].title,second.findings[0].title);
  assert.deepEqual(first.findings[0].ids,['L1']);
});

test('拒绝伪造证据、交易指令、预测和重复结论',() => {
  const invalid = [
    [{...finding,ids:['K2']}],
    [{...finding,question:'现在应该买入吗？'}],
    [{...finding,question:'明天是否必涨？'}],
    [{...finding,question:'能否获得百分之十收益？',category:'advice'}],
    [finding,finding]
  ];
  for (const items of invalid) assert.throws(() => parseReview(wrap(items),'breadth'),{code:'invalid'});
});

test('行情摘要来自同一视角，模型无法引用事后或缺失数据',async () => {
  const series = closes => ({source:'测试来源',code:'测试标的',missing:[],bars:closes.map((close,i) => ({
    date:['2025-04-03','2025-04-07'][i],open:100,close,high:110,low:90,volume:null,turnover:null,raw:'DO_NOT_SEND'
  }))});
  const data = {market:series([100,98]),index:series([100,95]),notices:[],statuses:{}};
  assert.deepEqual(reviewEvidence(data,'before').map(row=>row.id),['S1','L1','L2','K1','I1']);
  const fake = async (_url,options) => {
    assert.doesNotMatch(options.body,/DO_NOT_SEND/);
    const {view,evidence} = JSON.parse(JSON.parse(options.body).input);
    assert.equal(evidence.some(row=>row.id === 'K2'),view === 'full');
    return reply([{...finding,ids:['K2']}]);
  };
  await assert.rejects(generateReview({profile:'breadth',view:'before'},env,fake,data),{code:'invalid'});
  assert.deepEqual((await generateReview({profile:'breadth',view:'full'},env,fake,data)).findings[0].ids,['K2']);
  assert.ok(!reviewEvidence({...data,market:series([100])},'full').some(row => row.phase === 'after'));
});

test('额度、鉴权、超时、拒绝和不完整输出各自返回可辨别状态',async () => {
  const input = {profile:'breadth',view:'before'};
  const errors = [
    [async () => Response.json({error:{code:'insufficient_quota'}},{status:429}),'quota'],
    [async () => new Response(null,{status:401}),'auth'],
    [async () => { throw new DOMException('test','TimeoutError'); },'timeout'],
    [async () => Response.json({status:'incomplete',output:[]}),'incomplete'],
    [async () => Response.json({status:'completed',output:[{type:'message',content:[{type:'refusal'}]}]}),'refusal']
  ];
  for (const [fetcher,code] of errors) await assert.rejects(generateReview(input,env,fetcher),{code});
  await assert.rejects(generateReview(input,{},async () => assert.fail()),{code:'unconfigured'});
  await assert.rejects(generateReview({...input,profile:'custom'},env,async () => assert.fail()),{code:'invalid_input'});
});
