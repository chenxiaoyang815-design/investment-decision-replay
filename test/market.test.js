import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMarket, fetchMarket } from '../market.mjs';
import { withLiveMarket, timeline, candidates } from '../dist/core.js';

const sample = [
  '2025-04-03,100.00,101.00,105.00,98.00,50,505000.00',
  '2025-04-07,98.00,99.00,103.00,97.00,60,594000.00',
  '2025-04-08,97.00,100.00,102.00,95.00,30,300000.00'
];
const payload = klines => ({ rc:0, data:{ code:'600519', market:1, klines } });

test('匹配标的、解析不复权历史行情并按交易日排序', () => {
  const result = normalizeMarket(payload([sample[2],sample[0],sample[1],sample[1]]));
  assert.deepEqual(result.bars.map(bar => bar.close),[101,99,100]);
  assert.deepEqual(result.missing,[]);
  assert.match(result.sourceUrl,/fqt=0/);
  assert.equal(result.bars[0].raw,sample[0]);
});

test('只允许此前已收盘日线进入事前视角，事后变化计算可回溯', () => {
  const record = withLiveMarket({ ...normalizeMarket(payload(sample)), fetchedAt:'2026-12-13T00:00:00Z' });
  assert.deepEqual(timeline(record,'before').map(row => row.id),['S1','K1','L1','L2']);
  assert.deepEqual(timeline(record,'full').map(row => row.id),['S1','K1','L1','L2','K2','K3']);
  assert.equal(candidates(record,'before').length,1);
  const finding = candidates(record,'full').find(item => item.key === 'liveClose');
  assert.deepEqual(finding.ids,['K1','K2']);
  assert.match(finding.title,/-1\.98%/);
});

test('缺失日线只在对应视角标注，不生成正常比较', () => {
  const result = normalizeMarket(payload([sample[0],sample[2]]));
  assert.deepEqual(result.missing,['2025-04-07']);
  const record = withLiveMarket(result);
  assert.ok(!timeline(record,'before').some(row => row.state === 'missing'));
  assert.ok(timeline(record,'full').some(row => row.state === 'missing'));
  assert.ok(!candidates(record,'full').some(item => item.key === 'liveClose'));
  assert.equal(normalizeMarket(payload([])).missing.length,3);
});

test('拒绝冲突、假期内的记录、极端值和错标的响应', () => {
  const variants = [
    [payload([sample[0], sample[0].replace('101.00','102.00')]), 'conflict'],
    [payload([sample[0].replace('04-03','04-04')]), 'invalid'],
    [payload([sample[0].replace('101.00','999.00')]), 'invalid'],
    [payload([sample[0].replace('101.00','NaN')]), 'invalid'],
    [{ ...payload(sample), data:{ ...payload(sample).data, code:'000001' } }, 'invalid'],
    [{ rc:0, data:null }, 'missing']
  ];
  for (const [input,code] of variants) assert.throws(() => normalizeMarket(input), { code });
});

test('区分上游 HTTP、超时、网络和 JSON 解析失败', async () => {
  await assert.rejects(fetchMarket(async () => new Response('',{status:429})), { code:'http' });
  await assert.rejects(fetchMarket(async () => { throw new DOMException('expired','TimeoutError'); }), { code:'timeout' });
  await assert.rejects(fetchMarket(async () => { throw new TypeError('DNS'); }), { code:'network' });
  await assert.rejects(fetchMarket(async () => new Response('<html>')), { code:'invalid' });
  await assert.rejects(fetchMarket(async () => Response.json({rc:1})), { code:'upstream_error' });
});
