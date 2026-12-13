import { dataCategories, loadDataCategory } from './data-explorer.mjs';
import { loadNewsDetail, loadTickers } from './fuyao-catalog.mjs';
import { describeExtraOperations, getOperation, loadOperationExample, parseOperationRequest, queryOperation } from './fuyao-endpoints.mjs';

const configured = Boolean(process.env.FUYAO_API_KEY?.trim());
let halted = false;

function failure(name,error) {
  const code = error.code ?? 'error';
  const providerCode = Number.isInteger(error.providerCode) ? '扶摇业务码 '+error.providerCode : '';
  console.error(name,code,providerCode,error.message);
  process.exitCode = 1;
  // An entitlement error for one capability does not determine the rest of the account's permissions.
  if (code === 'rate_limit' || (code === 'auth' && error.providerCode !== 2003)) halted = true;
}

for (const [mode,query] of [
  ['tickerSearch',{q:'600519.SH',asset:'a-share',page:1}],
  ['tickerList',{q:'',asset:'fund-etf',page:1}]
]) {
  if (halted) break;
  try {
    const result = await loadTickers(query);
    console.log(mode,result.state,result.items.length);
    if (configured && !result.items.length) process.exitCode = 1;
  } catch (error) { failure(mode,error); }
}

for (const category of dataCategories) {
  if (halted) break;
  try {
    const result = await loadDataCategory(category);
    console.log(category,result.state,result.source,result.rows.length);
    if (result.state === 'unconfigured' && !configured) continue;
    if (result.state === 'empty') {
      console.log('  接口可调用，样例查询为空。');
      continue;
    }
    if (!['ok','partial'].includes(result.state) ||
        (configured && result.source !== '扶摇金融数据')) process.exitCode = 1;
    if (category === 'flash' || category === 'notices') {
      const kind = category === 'flash' ? 'article' : 'notice';
      const id = result.rows.find(row=>row.detailId)?.detailId;
      if (id) {
        const detail = await loadNewsDetail(kind,id);
        console.log(kind+'Detail',detail.state);
      } else console.log(kind+'Detail','样例查询没有可用详情标识');
    }
  } catch (error) {
    if (['not_found','not_ready'].includes(error.code)) {
      console.log(category,error.code,'该样例暂无数据');
      continue;
    }
    failure(category,error);
  }
}
if (configured && !halted) {
  for (const descriptor of describeExtraOperations()) {
    if (halted) break;
    const params = new URLSearchParams({operation:descriptor.id});
    for (const field of descriptor.fields) if (field.value) params.set(field.name,field.value);
    try {
      if (descriptor.dynamicExample) {
        const {values} = await loadOperationExample(getOperation(descriptor.id));
        for (const [name,value] of Object.entries(values)) params.set(name,value);
      }
      if (descriptor.flashRefresh) {
        const feed = await queryOperation(getOperation('/api/news/flash/list'),{tag_id:'21103',seq:'0'});
        const newest = feed.data?.items?.[0];
        if (newest?.seq && Number.isSafeInteger(newest.create_time_ms)) {
          params.set('seq',newest.seq);
          params.set('create_time_ms',String(newest.create_time_ms));
        }
      }
      const missing = descriptor.fields.filter(field=>field.required && !params.has(field.name));
      if (missing.length) {
        console.log(descriptor.id,'需要提供',missing.map(field=>field.name).join(','));
        continue;
      }
      const {operation,query} = parseOperationRequest(params);
      const result = await queryOperation(operation,query);
      console.log(descriptor.id,result.state);
      if (result.state !== 'ok') process.exitCode = 1;
    } catch (error) {
      if (['not_found','not_ready'].includes(error.code)) console.log(descriptor.id,'样例暂时无可用记录');
      else failure(descriptor.id,error);
    }
  }
}
if (!configured) {
  console.log('扶摇鉴权联测需要 FUYAO_API_KEY。股票和指数使用备用数据源。');
  process.exitCode ||= 2;
}
