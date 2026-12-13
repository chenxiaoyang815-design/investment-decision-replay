import assert from 'node:assert/strict';
import { fetchMarket } from './market.mjs';
import { withCaseData, timeline, candidates } from './dist/core.js';
import { reviewEvidence } from './review.mjs';

const [market,index] = await Promise.all([fetchMarket(),fetchMarket(fetch,true)]);
assert.deepEqual(market.missing,[], '上游没有返回完整历史区间');
assert.deepEqual(index.missing,[], '上游没有返回完整指数区间');
const data = {market,index,notices:[],statuses:{}};
const record = withCaseData(data);
assert.deepEqual(timeline(record,'before').filter(row => ['行情','指数'].includes(row.kind))
  .map(row => row.id),['K1','I1']);
const comparison = candidates(record,'full').find(item => item.key === 'liveBenchmark');
assert.deepEqual(comparison.ids,['K1','K2','I1','I2']);
assert.ok(!reviewEvidence(data,'before').some(row => row.phase === 'after'));
assert.deepEqual(reviewEvidence(data,'full').filter(row => row.phase === 'after').map(row => row.id),['K2','I2']);
console.table(market.bars.map(({date,close},i) => ({date,stockClose:close,indexClose:index.bars[i].close})));
console.log(comparison.detail);
