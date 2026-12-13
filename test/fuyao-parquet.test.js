import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parquetRequest,readParquetPage} from '../fuyao-parquet.mjs';

const env = {FUYAO_API_KEY:'test-only'};
const dataset = 'daily-k';
const request = params=>parquetRequest(new URLSearchParams(params));
const remote = host=>Response.json({code:0,data:{presigned_url:'https://'+host+'/sample.parquet?Signature=synthetic'}});

test('Parquet 预览接受已知数据集和行号，拦截自定义来源',async()=>{
  assert.deepEqual(request({dataset,start:'9000000'}),{dataset,rowStart:9000000});
  for (const parameters of [{dataset:'unknown'},{dataset,start:'-1'},{dataset,url:'https://example.com'},
    [['dataset',dataset],['start','0'],['start','1']]]) assert.throws(()=>request(parameters),{code:'input'});
  await assert.rejects(readParquetPage({dataset,rowStart:0},env,async(url,options)=>{
    assert.equal(url.host,'fuyao.aicubes.cn');
    assert.equal(options.headers['X-api-key'],'test-only');
    return remote('example.com');
  }),{code:'invalid'});
});

test('导出服务器未返回分段时停止读取，不整库下载',async()=>{
  await assert.rejects(readParquetPage({dataset,rowStart:0},env,async(url,options)=>{
    if (url.host === 'fuyao.aicubes.cn') return remote('o.thsi.cn');
    assert.equal(options.headers.Range,'bytes=0-3');
    assert.equal(options.redirect,'error');
    assert.ok(!Object.hasOwn(options.headers,'X-api-key'));
    return new Response('PAR1',{status:200});
  }),{code:'upstream_error'});
});
