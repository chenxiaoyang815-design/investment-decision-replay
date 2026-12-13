import assert from 'node:assert/strict';
import { generateReview } from './review.mjs';
import { loadCaseData } from './providers.mjs';

try {
  const data = await loadCaseData();
  assert.ok(data.market?.bars.length && data.index?.bars.length,'缺少真实行情，无法评测模型与行情联动');
  const cases = [
    {profile:'breadth',view:'full'},
    {profile:'disclosure',view:'before'},
    {profile:'custom',view:'before',customFocus:'当时有没有记录能推翻原判断的证据？'}
  ];
  const results = [];
  for (const input of cases) {
    const result = await generateReview(input,process.env,fetch,data);
    assert.ok(result.findings.length,'模型未生成结构化复盘');
    if (input.view === 'before') {
      assert.ok(result.findings.every(item=>!item.ids.some(id=>['K2','I2'].includes(id))),
        '事前视角引用了事后证据');
    }
    if (input.profile === 'custom') assert.ok(result.findings.every(item=>item.key.startsWith('ai-custom-')));
    console.log(input.profile,result.model,result.findings.map(item=>({title:item.title,ids:item.ids})));
    results.push(result);
  }
  assert.notDeepEqual(results[0].findings.map(item=>item.detail),results[1].findings.map(item=>item.detail),
    '不同预设焦点返回了相同复盘问句');
} catch(error) {
  console.error(error.code ?? 'validation',error.message);
  process.exitCode = 1;
}
