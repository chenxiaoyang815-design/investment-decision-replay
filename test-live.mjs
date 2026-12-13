import assert from 'node:assert/strict';
import { fetchMarket } from './market.mjs';
import { withLiveMarket, timeline, candidates } from './dist/core.js';

const market = await fetchMarket();
assert.deepEqual(market.missing,[], '上游没有返回完整历史区间');
assert.deepEqual(timeline(withLiveMarket(market),'before').filter(row => row.kind === '行情')
  .map(row => row.id),['K1']);
const finding = candidates(withLiveMarket(market),'full').find(item => item.key === 'liveClose');
assert.ok(finding);
console.log(market.code, market.fetchedAt);
console.table(market.bars.map(({date,close}) => ({date,close})));
console.log(finding.title, finding.ids.join(', '));
