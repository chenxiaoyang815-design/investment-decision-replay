import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeCategories } from '../data-explorer.mjs';
import { describeExtraOperations, describeOpenOperations, getOperation } from '../fuyao-endpoints.mjs';
import { loadPublicExample, publicCatalog } from '../public-data.mjs';

const env = {FUYAO_API_KEY:'test-only'};
const reply = data=>Response.json({code:0,data});

test('公开工作台补齐专用查询，样例只发送接口声明的业务参数',async()=>{
  const catalog = publicCatalog(describeCategories(),describeExtraOperations(),describeOpenOperations());
  assert.equal(new Set(catalog.map(row=>row.id)).size,catalog.length);
  for (const id of ['/api/meta/tickers/list','/api/meta/tickers/search','/api/news/article/detail','/api/news/notice/detail']) {
    assert.ok(catalog.some(row=>row.id === id));
  }
  const operation = getOperation('/api/a-share/valuations/snapshot');
  assert.equal((await loadPublicExample(operation,{},async()=>assert.fail())).state,'unconfigured');
  const rows = [{thscode:'600519.SH',pe_ttm:20,pe_mrq:null}];
  const result = await loadPublicExample(operation,env,async(url,options)=>{
    assert.equal(url.origin,'https://fuyao.aicubes.cn');
    assert.equal(url.pathname,operation.path);
    assert.deepEqual([...url.searchParams.keys()],['thscodes']);
    assert.equal(url.searchParams.get('thscodes'),operation.example.thscodes);
    assert.equal(options.headers['X-api-key'],'test-only');
    return reply({item:rows});
  });
  assert.deepEqual(result.data.item,rows);
  assert.equal(result.parameters.thscodes,operation.example.thscodes);
  assert.ok(!JSON.stringify(result).includes('test-only'));
});

test('公开资讯使用同一条快讯的游标，详情仅返回可展示字段',async()=>{
  const time = 1796470612000;
  const id = 'article-1';
  const articleLink = 'https://news.10jqka.com.cn/20261205/'+id+'.shtml';
  async function fetcher(url) {
    if (url.pathname.endsWith('/flash/list')) {
      return reply({items:[{encoded_url:articleLink,seq:'1234',create_time_ms:time}]});
    }
    if (url.pathname.endsWith('/flash/refresh')) {
      assert.equal(url.searchParams.get('seq'),'1234');
      assert.equal(url.searchParams.get('create_time_ms'),String(time));
      return reply({items:[{title:'最新快讯'}]});
    }
    assert.equal(url.searchParams.get('encoded_seq'),id);
    return reply({encoded_seq:id,title:'资讯标题',summary:'公开摘要',content_html:'<p>上游正文</p>'});
  }
  const refreshed = await loadPublicExample(getOperation('/api/news/flash/refresh'),env,fetcher);
  assert.deepEqual(refreshed.data.items,[{title:'最新快讯'}]);
  const detail = await loadPublicExample(getOperation('/api/news/article/detail'),env,fetcher);
  assert.equal(detail.sourceUrl,articleLink);
  assert.equal(detail.data.summary,'公开摘要');
  assert.ok(!JSON.stringify(detail).includes('上游正文'));
  await assert.rejects(loadPublicExample(getOperation('/api/news/article/detail'),env,async()=>reply({items:[]})),{code:'not_ready'});
});
