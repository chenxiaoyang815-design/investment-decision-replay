import assert from 'node:assert/strict';
import { generateReview } from './review.mjs';

try {
  const first = await generateReview({profile:'breadth',view:'before'});
  const second = await generateReview({profile:'disclosure',view:'before'});
  for (const [profile,result] of [['breadth',first],['disclosure',second]]) {
    console.log(profile,result.model,result.findings.map(item => ({title:item.title,ids:item.ids})));
  }
  assert.notEqual(first.findings[0].title,second.findings[0].title,'首条发现未体现焦点差异');
} catch(error) {
  console.error(error.code ?? 'validation',error.message);
  process.exitCode = 1;
}
