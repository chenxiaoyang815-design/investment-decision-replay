import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cases, classify, timeline, candidates } from '../dist/core.js';

test('事前视角排除收盘、盘后和不精确发布日期', () => {
  assert.deepEqual(timeline(cases.normal,'before').map(row => row.id), ['M1','N1','T1']);
  assert.deepEqual(timeline(cases.normal,'full').map(row => row.period),
    ['before','before','before','after','after','unknown']);
  assert.equal(classify({ known:'2026-06-08T02:30:00Z' }, cases.normal.decisionAt), 'before');
  assert.equal(classify({ known:'2026-06-08T02:30:01Z' }, cases.normal.decisionAt), 'after');
  assert.equal(classify({ known:'2026-06-08' }, cases.normal.decisionAt), 'unknown');
});

test('数据缺失和冲突不产生正常行情归因', () => {
  assert.ok(cases.missing.warnings.length);
  assert.deepEqual(candidates(cases.missing,'before').map(option => option.key), ['recollect']);
  assert.ok(!candidates(cases.missing,'full').some(option => ['market','outcome'].includes(option.key)));
  assert.ok(timeline(cases.conflict,'before').some(row => row.state === 'conflict'));
  assert.ok(!candidates(cases.conflict,'full').some(option => option.key === 'market'));
});
