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

test('行情摘要来自同一视角，模型不能覆盖受控问句的证据引用',async () => {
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
  assert.deepEqual((await generateReview({profile:'breadth',view:'full'},env,fake,data)).findings[0].ids,['L1']);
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

test('自定义焦点发送给模型作为主题，检查项使用独立键',async () => {
  const seen = [];
  const fake = async (_url,options) => {
    const body = JSON.parse(options.body);
    const input = JSON.parse(body.input);
    assert.match(body.instructions,/不能用作历史证据/);
    assert.deepEqual(input.evidence.map(row=>row.id),['S1','L1','L2']);
    assert.equal(input.reason,undefined);
    seen.push(input.customFocus);
    return reply([finding]);
  };
  const first = await generateReview({profile:'custom',view:'before',customFocus:'  当时有没有考虑反证？  '},env,fake);
  const second = await generateReview({profile:'custom',view:'before',customFocus:'下单前的记录是否完整？'},env,fake);
  assert.deepEqual(seen,['当时有没有考虑反证?','下单前的记录是否完整?']);
  assert.notEqual(first.findings[0].key,second.findings[0].key);
  assert.ok(first.findings[0].key.startsWith('ai-custom-'));
});

test('拒绝空焦点、超长、常见敏感字段、交易建议和预设附加内容',async () => {
  const fake = async () => assert.fail('无效焦点不可发往模型');
  for (const customFocus of ['   ','焦'.repeat(161),'邮箱 test@example.com','sk-testonlykey','明天应该买入吗？','一\n二']) {
    await assert.rejects(generateReview({profile:'custom',view:'before',customFocus},env,fake),{code:'invalid_input'});
  }
  await assert.rejects(generateReview({profile:'breadth',view:'before',customFocus:'附加内容'},env,fake),{code:'invalid_input'});
});

test('本地模型只选择允许的历史检查项并保留公告时点核查',async()=>{
  const input={profile:'disclosure',view:'before'};
  const local={REVIEW_MODEL_PROVIDER:'local',LOCAL_REVIEW_API_KEY:'TEST_ONLY'};
  const makeChoice=check=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({check})}}]});
  const result=await generateReview(input,local,async(url,options)=>{
    assert.equal(url.href,'http://127.0.0.1:4089/v1/chat/completions');
    assert.equal(options.headers.Authorization,'Bearer TEST_ONLY');
    const request=JSON.parse(options.body);
    assert.deepEqual(request.response_format.schema.properties.check.enum,['timestamp','note']);
    assert.ok(JSON.parse(request.messages[1].content).evidence.every(row=>row.phase==='before'));
    return makeChoice('note');
  });
  assert.equal(result.provider,'local');
  assert.deepEqual(result.findings.map(item=>item.title),['公告当时是否可知','记录是否完整']);
  await assert.rejects(generateReview(input,local,async()=>makeChoice('benchmark')),{code:'invalid'});
  await assert.rejects(generateReview(input,local,async()=>new Response(null,{status:503})),{code:'upstream'});
});


test('备用模型的自由文本只用于校验，展示问句及相关证据由服务端提供',async()=>{
  const result=await generateReview({profile:'breadth',view:'before'},env,
    async()=>reply([{...finding,question:'眼下赶紧上车，这次一定会翻倍，对吗？',ids:['S1']}]));
  assert.equal(result.findings[0].detail,'当时是否记录了能核对市场情绪的独立证据？');
  assert.deepEqual(result.findings[0].ids,['L1']);
});
