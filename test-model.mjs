import assert from 'node:assert/strict';
import { generateReview } from './review.mjs';
import { loadCaseData } from './providers.mjs';

try {
  const data = await loadCaseData();
  assert.ok(data.market?.bars.length && data.index?.bars.length,'缺少真实行情，无法评测模型与行情联动');
  const first = await generateReview({profile:'breadth',view:'full'},process.env,fetch,data);
  const second = await generateReview({profile:'disclosure',view:'before'},process.env,fetch,data);
  for (const [profile,result] of [['breadth',first],['disclosure',second]]) {
    console.log(profile,result.model,result.findings.map(item => ({title:item.title,ids:item.ids})));
  }
  assert.notEqual(first.findings[0].title,second.findings[0].title,'首条发现未体现焦点差异');
} catch(error) {
  console.error(error.code ?? 'validation',error.message);
  process.exitCode = 1;
}
