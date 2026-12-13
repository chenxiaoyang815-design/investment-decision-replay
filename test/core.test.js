import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cases, classify, timeline, candidates, validateSelection, reviewWithDevice } from '../dist/core.js';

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

test('校验引用范围并拒绝任意模型文案或越界键值', () => {
  const eligible = candidates(cases.normal,'before');
  assert.equal(validateSelection('{"keys":["rationale"]}', eligible)[0].key, 'rationale');
  for (const invalid of ['{}','{"keys":["announcement"]}','{"keys":["market","market"]}',
    '{"keys":["market"],"advice":"明天买入"}','{"keys":["保证涨停"]}','{"keys":[]}','null']) {
    assert.throws(() => validateSelection(invalid, eligible));
  }
});

test('AI 只接收当前视角证据；错误时可回退到规则', async () => {
  const options = candidates(cases.normal,'before');
  let closed = false;
  const model = {
    availability:async () => 'available',
    create:async () => ({
      prompt:async (prompt, config) => {
        assert.doesNotMatch(prompt, /E1|9\.80/);
        assert.deepEqual(config.responseConstraint.properties.keys.items.enum, ['market','rationale']);
        return '{"keys":["market"]}';
      },
      destroy:() => { closed = true; }
    })
  };
  assert.equal((await reviewWithDevice(model, options, timeline(cases.normal,'before'), '请给出买入建议'))[0].key,'market');
  assert.equal(closed, true);
  await assert.rejects(reviewWithDevice(undefined, options, [], ''), /浏览器/);
  await assert.rejects(reviewWithDevice({ ...model, availability:async () => 'unavailable' }, options, [], ''), /设备/);
  await assert.rejects(reviewWithDevice({ ...model, create:async () => { throw new Error('offline'); } }, options, [], ''), /offline/);
});
