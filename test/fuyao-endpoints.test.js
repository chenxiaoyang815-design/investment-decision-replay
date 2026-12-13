import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeExtraOperations, describeOpenOperations, getOperation, isUncacheableOperation,
  listOpenOperations, parseOperationRequest, queryOperation } from '../fuyao-endpoints.mjs';

const env = {FUYAO_API_KEY:'fixture-key'};
const history = '/api/a-share/prices/historical-batch';
const refresh = '/api/news/flash/refresh';
const statement = '/api/a-share/financials/income-statements-batch';
const download = '/api/dump/market-dumps/daily-k/download-url';
const signed = 'https://example.com/data.parquet?X-Amz-Signature=synthetic';
const input = (operation,query) => new URLSearchParams({operation,...query});
const success = data => Response.json({code:0,request_id:'fixture',data});

test('116 个公开端点具备运行入口，70 个补齐项有参数表单且逐个发向官方路径',async () => {
  const all = describeOpenOperations();
  const extras = describeExtraOperations();
  assert.equal(all.length,116);
  assert.equal(extras.length,70);
  assert.equal(new Set(listOpenOperations()).size,116);
  assert.throws(()=>getOperation('/api/a-share/capital-flow/snapshot'),{code:'not_found'});
  assert.throws(()=>getOperation('https://example.com'),{code:'not_found'});
  for (const descriptor of extras) {
    const values = Object.fromEntries(descriptor.fields.map(field=>[field.name,field.value]).filter(([,value])=>value));
    if (descriptor.flashRefresh) {
      values.seq = '9223372036854775807';
      values.create_time_ms = '1796470612000';
    }
    if (descriptor.id.endsWith('/positions/contract-historical')) {
      values.company = '测试期货';
      values.start_date = '2026-12-01';
    }
    const {operation,query} = parseOperationRequest(input(descriptor.id,values));
    const result = await queryOperation(operation,query,env,async (url,{headers,redirect})=>{
      assert.equal(url.origin,'https://fuyao.aicubes.cn');
      assert.equal(url.pathname,descriptor.id);
      assert.equal(headers['X-api-key'],'fixture-key');
      assert.equal(redirect,'error');
      assert.deepEqual(Object.fromEntries(url.searchParams),query);
      if (descriptor.download) return success({presigned_url:signed});
      if (descriptor.id.includes('/backtest/indicators')) return success([{indicator_code:'test'}]);
      return success({item:[{thscode:'600519.SH',item:[{close_price:12.35}]}]});
    });
    assert.equal(result.state,'ok');
    assert.equal(result.operation,descriptor.id);
    assert.ok(!JSON.stringify(result).includes('fixture-key'));
  }
});

test('拒绝未声明参数、重复操作、无效日期、超量代码和财报查询冲突',()=>{
  for (const params of [
    input(history,{thscodes:'600519.SH',interval:'1d',start:1,end:2,extra:'x'}),
    new URLSearchParams([['operation',history],['operation',history]]),
    input(history,{thscodes:Array(11).fill('600519.SH').join(','),interval:'1d',start:1,end:2}),
    input(history,{thscodes:'600519.SH',interval:'1m',start:1,end:2}),
    input(history,{thscodes:'600519.SH',interval:'1d',start:2,end:1}),
    input(statement,{thscodes:'600519.SH',period:'annual',start:1,end:2,limit:4}),
    input('/api/futures/positions/variety-daily',{date:'2026-02-30'}),
    input(refresh,{seq:'9223372036854775808',create_time_ms:'1796470612000',tag_id:21103}),
    input(refresh,{seq:'123',create_time_ms:'1796470612001',tag_id:21103}),
    input('/api/options/prices/intraday',{thscode:'IO2601-C-4000.CFE',trade_date:'20250101'})
  ]) assert.throws(()=>parseOperationRequest(params),{code:'input'});
});

test('真实鉴权缺失、上游业务失败与大响应按各自状态处理',async ()=>{
  const operation = getOperation('/api/a-share-index/catalog/ths-index-list');
  assert.equal((await queryOperation(operation,{}, {},async()=>assert.fail())).state,'unconfigured');
  for (const [status,response,code] of [
    [200,{code:2003},'auth'],[200,{code:1002},'input'],[200,{code:4040},'not_ready'],
    [200,{code:4001},'rate_limit'],[429,{},'rate_limit'],[200,{code:0,data:null},'invalid']
  ]) await assert.rejects(queryOperation(operation,{},env,async()=>Response.json(response,{status})),{code});
  await assert.rejects(queryOperation(operation,{},env,async()=>Response.json({code:2003})),
    {code:'auth',providerCode:2003});
  await assert.rejects(queryOperation(operation,{},env,async()=>new Response('large',{
    headers:{'Content-Length':'5500000'}
  })),{code:'too_large'});
});

test('导出仅展示有效 HTTPS 签名链接，导出与增量刷新禁用缓存',async ()=>{
  const operation = getOperation(download);
  assert.equal(isUncacheableOperation(operation),true);
  assert.equal(isUncacheableOperation(getOperation(refresh)),true);
  assert.equal(isUncacheableOperation(getOperation(history)),false);
  const expiresAt = new Date(Date.now()+60000).toISOString();
  const valid=await queryOperation(operation,{},env,async()=>success({presigned_url:signed,presigned_url_expires_at:expiresAt}));
  assert.equal(valid.download,signed);
  assert.equal(valid.expiresAt,expiresAt);
  assert.equal(valid.data,undefined);
  for (const url of ['javascript:alert(1)','https://example.com/unsigned','https://name:pass@example.com/?X-Amz-Signature=x']) {
    await assert.rejects(queryOperation(operation,{},env,async()=>success({presigned_url:url})),{code:'invalid'});
  }
  await assert.rejects(queryOperation(operation,{},env,async()=>success({
    presigned_url:signed,presigned_url_expires_at:'2020-01-01T00:00:00Z'
  })),{code:'not_ready'});
});
