import { renderDataResults } from './data-results.js?v=3';
import { cases, liveCase, withCaseData, timeline, candidates } from './core.js?v=4';

const get = id => document.getElementById(id);
const make = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const button = (text, action, style) => {
  const node = make('button', text, style);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
};
const key = 'decision-replay-checklist-v1';
let record = liveCase;
let view = 'before';
let active = null;
let marketRequest = null;
let snapshotId = null;
let snapshotExpiresAt = 0;
let expiryTimer;
let saved = [];
try {
  const cached = JSON.parse(localStorage.getItem(key) ?? '[]');
  if (Array.isArray(cached)) saved = cached.filter(item => typeof item?.id === 'string' &&
    typeof item.text === 'string' && typeof item.done === 'boolean');
} catch {
  get('save-status').textContent = '浏览器存储不可读取，当前仍可查看复盘。';
}

const labels = { before:['当时可知',''], after:['事后公开','post'], unknown:['时点待确认','caution'] };
const formatTime = time => time?.replace('T',' ').replace('+08:00',' UTC+8') ?? '时间未知';
function renderTimeline() {
  get('symbol').textContent = record.symbol ?? '示例证券 A';
  get('trade-label').textContent = record.tradeLabel ?? '买入 100 股 · ¥10.00';
  get('decision-at').textContent = record.decisionAt.slice(0,16).replace('T',' ');
  get('data-label').textContent = record.id === 'live' ? '真实来源 · 模拟交易' : '构造数据';
  get('market-strip').hidden = record.id !== 'live';
  for (const mode of ['before','full']) get(mode).setAttribute('aria-pressed', String(mode === view));
  get('view-hint').textContent = view === 'before' ? '截至交易发生时已知的记录。' : '包含事后公开和时点待确认的记录。';
  get('warnings').replaceChildren(...record.warnings.map(text => make('p', text)));
  const nodes = timeline(record, view).map(row => {
    const details = make('details', undefined, 'evidence');
    details.id = 'ev-' + row.id;
    const summary = make('summary');
    const main = make('span', undefined, 'row-main');
    const header = make('span', undefined, 'row-top');
    const [label, tone] = labels[row.period];
    header.append(make('span', row.kind, 'badge neutral'), make('span', label, 'badge ' + tone));
    if (row.state) header.append(make('span',row.state === 'conflict' ? '数据冲突' : '数据缺失','badge caution'));
    header.append(make('span', formatTime(row.time), 'row-time'));
    main.append(header, make('strong', row.title));
    summary.append(main);
    const evidence = make('dl');
    for (const [name, value] of Object.entries({
      '证据编号':row.id, '来源':row.source, '可知时间归类依据':formatTime(row.known), ...row.fields
    })) evidence.append(make('dt', name), make('dd', value));
    if (row.sourceUrl) {
      const link = make('a','查看原始来源');
      link.href = row.sourceUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      const value = make('dd');
      value.append(link);
      evidence.append(make('dt','来源链接'),value);
    }
    details.append(summary, evidence);
    return details;
  });
  get('timeline').replaceChildren(...nodes);
}

function showEvidence(id) {
  const details = get('ev-' + id);
  if (!details) return;
  document.querySelectorAll('.evidence.opened').forEach(node => node.classList.remove('opened'));
  details.open = true;
  details.classList.add('opened');
  details.querySelector('summary').focus();
  details.scrollIntoView({ block:'nearest' });
}

function updateSaved(next, success) {
  saved = next;
  try {
    localStorage.setItem(key, JSON.stringify(saved));
    get('save-status').textContent = success;
  } catch {
    get('save-status').textContent = '浏览器存储不可写，本次修改只在页面打开期间有效。';
  }
  get('nav-count').textContent = String(saved.length);
}
function renderSaved() {
  get('nav-count').textContent = String(saved.length);
  const rows = saved.map(item => {
    const row = make('div', undefined, 'saved-row');
    const input = make('input');
    input.type = 'text';
    input.maxLength = 180;
    input.value = item.text;
    input.setAttribute('aria-label','编辑检查项');
    function writeText() {
      const text = input.value.trim();
      if (!text) { input.value = item.text; return; }
      updateSaved(saved.map(entry => entry.id === item.id ? { ...entry, text } : entry), '已更新检查项。');
      item.text = text;
    }
    input.addEventListener('change', writeText);
    input.addEventListener('keydown', event => { if (event.key === 'Enter') input.blur(); });
    const label = make('label');
    const check = make('input');
    check.type = 'checkbox';
    check.checked = item.done;
    check.addEventListener('change', () => updateSaved(
      saved.map(entry => entry.id === item.id ? { ...entry, done:check.checked } : entry), '已更新完成状态。'
    ));
    label.append(check, document.createTextNode(' 已核对'));
    row.append(input, label, button('移除', () => {
      updateSaved(saved.filter(entry => entry.id !== item.id), '已移除检查项。');
      renderSaved();
      const sourceButton = Array.from(get('findings').querySelectorAll('.save'))
        .find(node => node.dataset.finding === item.id);
      if (sourceButton) sourceButton.textContent = '加入检查清单';
    }, 'remove'));
    return row;
  });
  get('saved').replaceChildren(...(rows.length ? rows : [make('p','还没有检查项。可从上方复盘发现添加。','empty')]));
}
function renderFindings(items) {
  const nodes = items.map(item => {
    const article = make('article', undefined, 'finding');
    const chips = make('div', undefined, 'chips');
    item.ids.forEach(id => chips.append(button('证据 ' + id, () => showEvidence(id), 'chip')));
    const save = button('加入检查清单', () => {
      if (saved.some(entry => entry.id === item.key)) return;
      updateSaved([...saved, { id:item.key, text:item.checklist, done:false }], '已加入下次决策清单。');
      renderSaved();
      save.textContent = '已加入检查清单';
    }, 'save');
    save.dataset.finding = item.key;
    save.textContent = saved.some(entry => entry.id === item.key) ? '已加入检查清单' : '加入检查清单';
    article.append(make('span', item.category, 'badge neutral'), make('h3', item.title), make('p', item.detail), chips, save);
    return article;
  });
  get('findings').replaceChildren(...(nodes.length ? nodes : [make('p','现有证据不足以产生复盘发现。','empty')]));
}

function resetReview() {
  active?.abort();
  active = null;
  get('run-ai').disabled = record.id !== 'live';
  get('focus').disabled = record.id !== 'live';
  const custom = record.id === 'live' && get('focus').value === 'custom';
  get('custom-focus-field').hidden = !custom;
  get('custom-focus').disabled = !custom;
  get('ai-scope').textContent = record.id === 'live' ? 'AI 使用模拟理由、公开交易所信息和当前视角的行情摘要。' : '此构造案例提供规则复盘。';
  get('review-status').textContent = '选择一种方式查看当前视角的复盘。';
  get('findings').replaceChildren();
}
function clearSnapshot() {
  clearTimeout(expiryTimer);
  snapshotId = null;
  snapshotExpiresAt = 0;
}
function expireSnapshot() {
  clearSnapshot();
  if (record.id !== 'live') return;
  record = {...liveCase,warnings:['当前行情快照已过期或更新。行情和公告结论已停用，请重新读取。']};
  resetReview();
  get('market-status').textContent = '历史行情与公告待重新读取。';
  renderTimeline();
}
function checkSnapshot() {
  if (record.id === 'live' && snapshotId && Date.now() >= snapshotExpiresAt) expireSnapshot();
}
function showRules() {
  checkSnapshot();
  resetReview();
  get('review-status').textContent = '规则复盘 · 依据当前视角中的证据。';
  renderFindings(candidates(record, view));
}
function showMarketSources(data) {
  const info = [
    [data.market ? data.market.source + ' · 不复权' : '个股行情未就绪',data.market?.missing.length ? 'partial' : data.market ? 'ok' : 'failed'],
    [data.index ? data.index.source : '指数行情未就绪',data.index?.missing.length ? 'partial' : data.index ? 'ok' : 'failed']
  ];
  const names = {fuyaoStock:'扶摇个股',fuyaoIndex:'扶摇指数',fuyaoCalendar:'交易日历',ifind:'iFinD 公告'};
  const states = {ok:'已读取',partial:'部分缺失',failed:'读取失败',unconfigured:'待配置'};
  for (const [id,label] of Object.entries(names)) {
    const state = data.statuses[id]?.state;
    if (state) info.push([label + ' · ' + (states[state] ?? '状态未知'),state]);
  }
  get('market-status').replaceChildren(...info.map(([label,state])=>make('span',label,
    'badge ' + (state === 'ok' ? '' : state === 'unconfigured' ? 'neutral' : 'caution'))));
}
async function loadMarket() {
  marketRequest?.abort();
  const controller = new AbortController();
  marketRequest = controller;
  clearSnapshot();
  record = liveCase;
  resetReview();
  renderTimeline();
  get('reload-market').disabled = true;
  get('market-status').textContent = '正在读取历史行情与公告…';
  const timer = setTimeout(() => controller.abort(),22000);
  try {
    const response = await fetch('./api/market', { signal:controller.signal, cache:'no-store' });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.message ?? '行情服务无响应。');
    const expires = Date.parse(data?.snapshotExpiresAt);
    if (!data?.statuses?.fuyaoStock || !data.statuses.ifind || !Array.isArray(data.notices) ||
        typeof data.snapshotId !== 'string' || !Number.isFinite(expires)) throw new Error('页面与行情服务版本不一致，请刷新页面后重试。');
    if (marketRequest !== controller) return;
    record = withCaseData(data);
    snapshotId = data.snapshotId;
    snapshotExpiresAt = expires;
    if (Date.now() >= expires) {
      expireSnapshot();
      return;
    }
    expiryTimer = setTimeout(expireSnapshot,expires-Date.now());
    showMarketSources(data);
  } catch (error) {
    if (marketRequest !== controller) return;
    get('market-status').textContent = controller.signal.aborted ? '行情请求超时。' : error.message;
    record = { ...liveCase, warnings:['本次未能验证行情，价格变动归因已暂停。'] };
  } finally {
    clearTimeout(timer);
    if (marketRequest === controller) {
      marketRequest = null;
      get('reload-market').disabled = false;
      resetReview();
      renderTimeline();
    }
  }
}
async function showAI() {
  checkSnapshot();
  resetReview();
  if (record.id !== 'live') return;
  const profile = get('focus').value;
  const customFocus = profile === 'custom' ? get('custom-focus').value.trim() : undefined;
  if (profile === 'custom' && !customFocus) {
    get('review-status').textContent = '请先填写想复盘的问题。';
    get('custom-focus').focus();
    return;
  }
  const optionItems = candidates(record,view);
  const controller = new AbortController();
  active = controller;
  const timer = setTimeout(() => controller.abort(), 23000);
  get('run-ai').disabled = true;
  get('review-status').textContent = '正在生成历史决策复盘…';
  try {
    const result = await fetch('./api/review',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({profile,customFocus,view,snapshotId:snapshotId ?? undefined}),signal:controller.signal});
    const payload = await result.json().catch(() => null);
    if (active !== controller || controller.signal.aborted) return;
    if (result.status === 400 && typeof payload?.message === 'string') {
      get('review-status').textContent = payload.message;
      return;
    }
    if (result.status === 409 && payload?.code === 'expired') {
      expireSnapshot();
      get('review-status').textContent = payload.message || '请重新读取历史行情。';
      renderFindings(candidates(record,view));
      return;
    }
    checkSnapshot();
    if (active !== controller) return;
    if (!result.ok || !Array.isArray(payload?.findings)) throw new Error(payload?.message ?? '服务端模型暂时不可用。');
    const visibleIds = new Set(timeline(record,view).filter(row => !row.state).map(row => row.id));
    if (payload.findings.some(item => !Array.isArray(item.ids) || item.ids.some(id => !visibleIds.has(id)))) {
      throw new Error('复盘引用与当前页面的证据不一致，请重新读取行情。');
    }
    get('review-status').textContent = (payload.provider === 'local' ? 'AI 复盘 · 本地 Qwen 筛选' : 'AI 复盘') +
      ' · 点击证据核对，再保存检查项。';
    const proven = optionItems.filter(item => ['已核实事实','行情事实'].includes(item.category));
    renderFindings([...proven,...payload.findings]);
  } catch (error) {
    checkSnapshot();
    if (active !== controller) return;
    get('review-status').textContent =
      (controller.signal.aborted ? '模型运行超时。' : (error instanceof Error ? error.message : '服务端模型调用失败。')) +
      ' 以下为规则复盘。';
    renderFindings(candidates(record,view));
  } finally {
    clearTimeout(timer);
    if (active === controller) {
      active = null;
      get('run-ai').disabled = false;
    }
  }
}
for (const mode of ['before','full']) get(mode).addEventListener('click', () => {
  checkSnapshot();
  if (view === mode) return;
  view = mode;
  renderTimeline();
  resetReview();
});
get('case').addEventListener('change', event => {
  marketRequest?.abort();
  marketRequest = null;
  view = 'before';
  if (event.target.value === 'live') {
    loadMarket();
    return;
  }
  clearSnapshot();
  record = cases[event.target.value];
  renderTimeline();
  resetReview();
});
get('run-rules').addEventListener('click', showRules);
get('run-ai').addEventListener('click', showAI);
get('focus').addEventListener('change',() => {
  resetReview();
  if (get('focus').value === 'custom') get('custom-focus').focus();
});
get('custom-focus').addEventListener('input',resetReview);
get('custom-focus').addEventListener('keydown',event => {
  if (event.key === 'Enter' && !get('run-ai').disabled) showAI();
});
get('reload-market').addEventListener('click', loadMarket);
let explorerRequest = null;
let detailRequest = null;
let activeTicker = null;
let catalog = [];
let operations = new Map();
let directorySelection = null;
let assetLabels = {};
let tickerRequest = null;
let tickerPage = 1;
let listMode = false;
let queryGroup = '';
let directoryGroup = '';
let inventory = null;
let directoryLoading = false;
let flashCursorRequest = null;
let exampleRequest = null;

function buildTable(columns,caption) {
  const table = make('table');
  table.setAttribute('aria-label',caption);
  const head = table.createTHead().insertRow();
  for (const title of columns) {
    const cell = make('th',title);
    cell.scope = 'col';
    head.append(cell);
  }
  return table;
}

function renderGroupSwitch(target,groups,active,onSelect) {
  const nodes = groups.map(([id,name])=>{
    const item = button(name,()=>onSelect(id));
    item.setAttribute('aria-pressed',String(id === active));
    if (id === active) item.dataset.selected = 'true';
    return item;
  });
  target.replaceChildren(...nodes);
}

function updateCategories(preferred) {
  const select = get('data-type');
  const previous = preferred ?? select.value;
  const choices = catalog.filter(item=>!activeTicker || item.assets.includes(activeTicker.asset));
  if (directorySelection && !choices.some(entry=>entry.id === directorySelection.id)) choices.push(directorySelection);
  const groups = [...new Set(choices.map(item=>item.group))];
  if (!groups.includes(queryGroup)) queryGroup = groups[0] ?? '';
  renderGroupSwitch(get('query-groups'),groups.map(group=>[group,group]),queryGroup,group=>{
    queryGroup = group;
    updateCategories();
    get('query-groups').querySelector('[data-selected]')?.focus();
  });
  const current = choices.filter(item=>item.group === queryGroup);
  select.replaceChildren(...current.map(({id,label})=>new Option(label,id)));
  if (current.some(item=>item.id === previous)) select.value = previous;
  if (!current.length) select.add(new Option('此标的仅有目录资料',''));
  get('query-count').textContent = choices.length + ' 项查询';
  get('query-count').hidden = false;
  get('reset-ticker').hidden = !activeTicker;
  get('active-ticker').textContent = activeTicker ?
    [activeTicker.name,activeTicker.code,assetLabels[activeTicker.asset]].filter(Boolean).join(' · ') :
    '查询范围 · 各类别的示例标的';
  renderOperationForm();
  resetExplorer();
}

async function loadCatalog() {
  try {
    const response = await fetch('./api/data/catalog',{signal:AbortSignal.timeout(6000)});
    if (!response.ok) throw new Error();
    const payload = await response.json();
    catalog = payload.categories;
    operations = new Map((payload.operations ?? []).map(entry=>[entry.id,entry]));
    if (inventory) renderDirectory();
    queryGroup = catalog.find(item=>item.id === 'stock')?.group ?? '';
    assetLabels = payload.assets;
    get('ticker-asset').append(...Object.entries(assetLabels).map(([id,label])=>new Option(label,id)));
    updateCategories();
  } catch {
    get('ticker-status').textContent = '数据目录暂时无法加载。刷新页面后可重试。';
  }
}

async function loadTickers(mode,page = 1) {
  tickerRequest?.abort();
  tickerRequest = null;
  const q = get('ticker-query').value.trim();
  if (mode === 'search' && !q) {
    get('ticker-status').textContent = '输入名称或代码，也可以直接浏览代码表。';
    get('ticker-query').focus();
    return;
  }
  const controller = new AbortController();
  tickerRequest = controller;
  const timer = setTimeout(()=>controller.abort(),11000);
  const params = new URLSearchParams({page,asset_type:get('ticker-asset').value});
  if (mode === 'search') params.set('q',q);
  get('ticker-status').textContent = '正在读取扶摇标的目录…';
  get('ticker-results').replaceChildren();
  get('ticker-pager').hidden = true;
  try {
    const response = await fetch('./api/tickers?' + params,{signal:controller.signal});
    const data = await response.json();
    if (tickerRequest !== controller) return;
    if (!response.ok) throw new Error(data.message ?? '标的查询失败。');
    const status = data.state === 'unconfigured' ? '标的检索与目录需要配置扶摇 API Key。' :
      data.state === 'empty' ? '当前查询无匹配标的。' :
      (mode === 'list' ? '代码表第 ' + page + ' 页 · ' : '') + data.items.length + ' 条 · ' + data.source;
    get('ticker-status').textContent = status;
    if (data.doc) {
      const link = make('a','接口文档');
      link.href = data.doc;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      get('ticker-status').append(' · ',link);
    }
    tickerPage = page;
    listMode = mode === 'list';
    get('ticker-pager').hidden = !listMode || (page === 1 && !data.hasNext);
    get('ticker-prev').disabled = page <= 1;
    get('ticker-next').disabled = !data.hasNext;
    if (!Object.hasOwn(data,'rawData')) return;
    const rows = data.items.map(item=>({
      ticker:item,rawPath:item.rawPath,chartLabel:item.name+' · '+item.code,
      cells:[item.name,item.code,assetLabels[item.asset],item.exchange,item.currency,item.listed,
        item.expires,item.lastTrade,item.lastDelivery]
    }));
    renderDataResults(get('ticker-results'),{...data,rows,label:mode === 'list' ? '标的代码表' : '标的搜索结果',
      columns:['名称','完整代码','类型','交易所','币种','上市','到期','最后交易','最后交割']
    },{onPick:item=>{
      activeTicker = item;
      directorySelection = null;
      updateCategories();
      get('data-type').focus();
    }});
  } catch (error) {
    if (tickerRequest === controller) get('ticker-status').textContent =
      controller.signal.aborted ? '标的查询超时，请重试。' : error.message;
  } finally {
    clearTimeout(timer);
    if (tickerRequest === controller) tickerRequest = null;
  }
}

async function showDataDetail(kind,id) {
  detailRequest?.abort();
  const controller = new AbortController();
  detailRequest = controller;
  const timer = setTimeout(()=>controller.abort(),11000);
  const target = get('data-detail');
  target.textContent = '正在读取详情…';
  try {
    const response = await fetch('./api/data/detail?' + new URLSearchParams({kind,id}),{signal:controller.signal});
    const data = await response.json();
    if (detailRequest !== controller) return;
    if (!response.ok || data.state !== 'ok') throw new Error(data.message ?? '详情暂不可用。');
    target.replaceChildren(make('h3',data.title));
    const meta = [data.source,data.period,data.publishedAt && formatTime(data.publishedAt)].filter(Boolean);
    if (meta.length) target.append(make('p',meta.join(' · '),'sub'));
    if (data.summary) target.append(make('p',data.summary));
    if (data.points.length) {
      const approved = {title:data.title,source:data.source,period:data.period,points:data.points};
      renderDataResults(target,{data:approved,source:'扶摇金融数据',label:'公告摘要',operation:'/api/news/'+kind+'/detail',
        rawLabel:'接口提供的摘要字段'},{renderFields:showStructuredResponse});
    }
    if (!data.points.length) {
      const summary = {title:data.title,source:data.source,publishedAt:data.publishedAt,summary:data.summary};
      renderDataResults(target,{data:summary,source:'扶摇金融数据',label:'资讯字段',operation:'/api/news/'+kind+'/detail',
        rawLabel:'接口提供的摘要字段'},{renderFields:showStructuredResponse});
      if (!data.summary) target.append(make('p','可通过上方原文链接阅读完整内容。','sub'));
    }
  } catch(error) {
    if (detailRequest === controller) target.textContent = controller.signal.aborted ? '详情查询超时，请重试。' : error.message;
  } finally {
    clearTimeout(timer);
    if (detailRequest === controller) detailRequest = null;
  }
}

const currentQuery = ()=>catalog.find(item=>item.id === get('data-type').value) ?? operations.get(get('data-type').value);
const fieldLabels = {
  thscode:'完整标的代码',thscodes:'完整标的代码列表',start:'起始毫秒时间戳',end:'结束毫秒时间戳',
  date:'查询日期',start_date:'开始日期',end_date:'结束日期',interval:'行情周期',adjust:'复权口径',
  manager_id:'基金经理 ID',company_id:'公司 ID',department_id:'营业部 ID',issue_code:'港股发行编号',
  buy_conditions:'回测买入条件',sell_conditions:'回测卖出条件',per_buy_amount:'每次模拟投入',max_buy_times:'最大买入次数',
  create_time_ms:'快讯创建毫秒时间戳',seq:'快讯序号',tag_id:'资讯栏目'
};

function renderOperationForm() {
  flashCursorRequest?.abort();
  flashCursorRequest = null;
  exampleRequest?.abort();
  exampleRequest = null;
  const operation = currentQuery();
  const form = get('operation-form');
  form.hidden = !operation?.fields;
  get('operation-inputs').replaceChildren();
  if (form.hidden) return;
  get('operation-doc').href = operation.doc;
  get('operation-refresh').hidden = !operation.flashRefresh;
  get('operation-refresh').disabled = false;
  get('operation-example').hidden = !operation.dynamicExample;
  get('operation-example').disabled = false;
  get('operation-hint').textContent = operation.flashRefresh ?
    '请选择栏目，以同一条最新快讯的序号和创建时间作为游标。' :
    operation.fields.length ? '必填参数已标记。标的列表用英文逗号分隔，时间戳为毫秒。' :
    operation.download ? '每次读取会向扶摇获取新的短期签名链接。' : '此接口可直接读取。';
  const codeKey = operation.fields.find(field=>field.name === 'thscode')?.name ?? 'thscodes';
  for (const field of operation.fields) {
    const label = make('label');
    const title = fieldLabels[field.name];
    label.append(make('span',(title ? title+' · ' : '')+field.name+(field.required ? ' *' : '')));
    let value = operation.dynamicExample && ['thscode','date','start_date','end_date','date_ms','variety','company'].includes(field.name) ? '' : field.value;
    if (activeTicker && field.name === codeKey) value = activeTicker.code;
    if (activeTicker && field.name === 'thscodes' && codeKey !== field.name) value = '';
    if (activeTicker && field.name === 'variety') value = activeTicker.code.match(/^[A-Z]+/)?.[0] ?? '';
    const input = make(field.options ? 'select' : /^(buy_conditions|sell_conditions|tab)$/.test(field.name) ? 'textarea' : 'input');
    input.name = field.name;
    input.required = Boolean(field.required);
    if (field.options) {
      if (!field.required || !value) input.add(new Option(field.default ? '接口默认 · '+field.default : '请选择',''));
      for (const option of field.options) input.add(new Option(option,option));
    } else {
      input.maxLength = input.tagName === 'TEXTAREA' ? 1200 : 4000;
      input.placeholder = field.default ? '接口默认 · '+field.default : '';
      if (input.tagName === 'TEXTAREA') input.rows = 2;
      else if (['integer','long','number'].includes(field.type)) input.inputMode = 'numeric';
    }
    input.value = value;
    label.append(input);
    get('operation-inputs').append(label);
  }
}

async function loadOperationDefaults() {
  const operation = currentQuery();
  if (!operation?.dynamicExample) return;
  exampleRequest?.abort();
  const controller = new AbortController();
  exampleRequest = controller;
  const trigger = get('operation-example');
  const timer = setTimeout(()=>controller.abort(),19000);
  trigger.disabled = true;
  get('operation-hint').textContent = '正在读取最近交易日和合约目录…';
  try {
    const args = new URLSearchParams({operation:operation.id});
    const response = await fetch('./api/data/example?'+args,{signal:controller.signal});
    const data = await response.json();
    if (exampleRequest !== controller) return;
    if (data.state === 'unconfigured') throw new Error('待配置扶摇 API Key。');
    if (!response.ok) throw new Error(data.message ?? '读取示例失败。');
    for (const [key,value] of Object.entries(data.values)) {
      const field = get('operation-form').elements.namedItem(key);
      if (field) field.value = value;
    }
    resetExplorer();
    get('operation-hint').textContent = '样例已填写。确认参数后点击「读取数据」。';
  } catch (error) {
    if (exampleRequest === controller) get('operation-hint').textContent =
      controller.signal.aborted ? '读取样例超时，请重试。' : error.message;
  } finally {
    clearTimeout(timer);
    if (exampleRequest === controller) {
      exampleRequest = null;
      trigger.disabled = false;
    }
  }
}

async function loadFlashCursor() {
  flashCursorRequest?.abort();
  const controller = new AbortController();
  flashCursorRequest = controller;
  const form = get('operation-form');
  const trigger = get('operation-refresh');
  const tag = form.elements.namedItem('tag_id').value;
  trigger.disabled = true;
  get('operation-hint').textContent = '正在读取该栏目的最新快讯…';
  try {
    const query = new URLSearchParams({operation:'/api/news/flash/list',tag_id:tag,seq:'0'});
    const response = await fetch('./api/data/query?'+query,{signal:controller.signal});
    const result = await response.json();
    if (flashCursorRequest !== controller) return;
    if (!response.ok) throw new Error(result.message ?? '快讯读取失败。');
    if (result.state === 'unconfigured') throw new Error('待配置扶摇 API Key。');
    const latest = result.data?.items?.[0];
    if (typeof latest?.seq !== 'string' || !Number.isSafeInteger(latest.create_time_ms)) {
      throw new Error('该栏目暂时没有可用于刷新的快讯。');
    }
    form.elements.namedItem('seq').value = latest.seq;
    form.elements.namedItem('create_time_ms').value = latest.create_time_ms;
    get('operation-hint').textContent = '游标已填写。点击「读取数据」查看该条之后的新快讯。';
  } catch(error) {
    if (flashCursorRequest === controller) get('operation-hint').textContent = error.message;
  } finally {
    if (flashCursorRequest === controller) {
      flashCursorRequest = null;
      trigger.disabled = false;
    }
  }
}

function showStructuredResponse(value,depth = 0) {
  if (value == null || typeof value !== 'object') return make('span',value == null ? '—' : String(value));
  const list = Array.isArray(value);
  const entries = Object.entries(value);
  if (!entries.length) return make('p',list ? '该列表无记录。' : '该对象无字段。','sub');
  if (depth >= 5) return make('pre',JSON.stringify(value,null,2),'structured-json');
  if (list && value.every(item=>item && typeof item === 'object' && !Array.isArray(item))) {
    const table = buildTable([...new Set(value.slice(0,50).flatMap(item=>Object.keys(item)))],'扶摇数据记录');
    const body = table.createTBody();
    const columns = Array.from(table.tHead.rows[0].cells,cell=>cell.textContent);
    for (const item of value.slice(0,50)) {
      const row = body.insertRow();
      for (const key of columns) {
        const cell = row.insertCell();
        const field = item[key];
        if (field && typeof field === 'object') {
          const details = make('details');
          details.append(make('summary',Array.isArray(field) ? '查看 '+field.length+' 项' : '查看字段'));
          details.addEventListener('toggle',()=>{
            if (details.open && details.childElementCount === 1) details.append(showStructuredResponse(field,depth+1));
          });
          cell.append(details);
        } else cell.textContent = field == null ? '—' : String(field);
      }
    }
    const wrapper = make('div',undefined,'structured-table');
    wrapper.append(table);
    if (value.length>50) wrapper.append(make('p','显示前 50 条，共 '+value.length+' 条，完整结果可下载。','sub'));
    return wrapper;
  }
  const properties = make('dl',undefined,'structured-fields');
  for (const [key,item] of entries.slice(0,50)) {
    const term = make('dt',list ? String(Number(key)+1) : key);
    const data = make('dd');
    if (item && typeof item === 'object') {
      const details = make('details');
      details.append(make('summary',Array.isArray(item) ? item.length+' 条' : '查看字段'));
      details.addEventListener('toggle',()=>{
        if (details.open && details.childElementCount === 1) details.append(showStructuredResponse(item,depth+1));
      });
      data.append(details);
    } else data.append(showStructuredResponse(item,depth+1));
    properties.append(term,data);
  }
  if (entries.length>50) properties.append(make('dd','显示前 50 项，完整结果可下载。'));
  return properties;
}

function showParquetPreview(target,operation) {
  const dataset = operation.id.split('/').at(-2);
  const form = make('form',undefined,'parquet-preview-controls');
  const input = make('input');
  input.type = 'number';
  input.min = '1';
  input.max = '10000000000';
  input.step = '1';
  input.value = '1';
  input.required = true;
  const label = make('label','文件起始行');
  label.append(input);
  const load = make('button','预览图表','secondary');
  load.type = 'submit';
  const previous = button('上一段',()=>fetchPage(Math.max(0,range.rowStart-120)),'secondary');
  const next = button('下一段',()=>fetchPage(range.rowEnd),'secondary');
  previous.hidden = next.hidden = true;
  const message = make('p','按文件行号读取，每次最多 120 行。','sub');
  message.setAttribute('role','status');
  const contents = make('div');
  let controller,range;
  form.append(label,load,previous,next);
  target.append(form,message,contents);
  form.addEventListener('submit',event=>{
    event.preventDefault();
    fetchPage(Number(input.value)-1);
  });
  async function fetchPage(start) {
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;
    const timer = setTimeout(()=>controller.signal === signal && controller.abort(),45000);
    load.disabled = previous.disabled = next.disabled = true;
    message.textContent = '正在读取 Parquet 文件分段…';
    try {
      const response = await fetch('./api/data/parquet?'+new URLSearchParams({dataset,start}),{signal});
      const data = await response.json();
      if (signal.aborted || !form.isConnected) return;
      if (!response.ok || data.state !== 'ok') throw new Error(data.message ?? '扶摇文件暂不可预览。');
      range = data;
      input.value = String(data.rowStart+1);
      input.max = String(Math.max(1,data.totalRows));
      previous.hidden = data.rowStart === 0;
      next.hidden = data.rowEnd >= data.totalRows;
      message.textContent = data.totalRows ? '文件第 '+(data.rowStart+1).toLocaleString('zh-CN')+'–'+
        data.rowEnd.toLocaleString('zh-CN')+' 行 · 全文件 '+data.totalRows.toLocaleString('zh-CN')+' 行' : '此文件没有记录。';
      contents.replaceChildren();
      renderDataResults(contents,{...data,fileRowStart:data.rowStart,label:operation.label+'预览',rawLabel:'当前文件分段 · 含完整记录字段'},
        {renderFields:showStructuredResponse});
    } catch(error) {
      if (form.isConnected && (controller.signal === signal)) {
        message.textContent = signal.aborted ? '读取文件分段超时。' : error.message;
      }
    } finally {
      clearTimeout(timer);
      if (controller.signal === signal) load.disabled = previous.disabled = next.disabled = false;
    }
  }
}

function renderOperationResult(result,operation) {
  const status = get('data-status');
  status.textContent = result.state === 'unconfigured' ? '待配置扶摇 API Key' : '已读取扶摇数据';
  const source = make('a','接口文档');
  source.href = result.doc ?? operation.doc;
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  const bar = make('div',undefined,'query-source');
  bar.append(make('span',result.source,'badge neutral'),source);
  if (result.requestId) bar.append(make('span','请求编号 '+result.requestId,'sub'));
  get('data-source').append(bar);
  if (result.state !== 'ok') return;
  if (result.download) {
    const link = make('a','下载 Parquet 文件','inline-link');
    link.href = result.download;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.referrerPolicy = 'no-referrer';
    get('data-results').append(link);
    const expiresAt = result.expiresAt && new Date(result.expiresAt)
      .toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+' UTC+8';
    const target = get('data-results');
    const meta = ['Parquet',expiresAt && '链接有效至 '+expiresAt].filter(Boolean);
    target.append(make('p',meta.join(' · '),'sub'));
    showParquetPreview(target,operation);
    return;
  }
  renderDataResults(get('data-results'),{...result,label:operation.label},{renderFields:showStructuredResponse});
}

function resetExplorer() {
  explorerRequest?.abort();
  explorerRequest = null;
  detailRequest?.abort();
  detailRequest = null;
  get('data-detail').replaceChildren();
  get('load-data').disabled = !get('data-type').value;
  get('data-status').textContent = get('data-type').value ?
    '选择类别后点击「读取数据」。' : '此资产类型目前提供标的资料。';
  get('data-source').replaceChildren();
  get('data-results').replaceChildren();
}
async function loadExplorer() {
  const operation = currentQuery();
  const category = get('data-type').value;
  if (!category) return;
  const extended = Boolean(operation?.fields);
  const form = get('operation-form');
  if (extended && !form.reportValidity()) return;
  resetExplorer();
  const query = extended ? new URLSearchParams({operation:category}) : new URLSearchParams({category});
  if (extended) {
    for (const [name,value] of new FormData(form)) if (value.trim()) query.set(name,value.trim());
  }
  if (!extended && activeTicker && operation?.assets.length) {
    query.set('code',activeTicker.code);
    query.set('asset_type',activeTicker.asset);
  }
  const controller = new AbortController();
  explorerRequest = controller;
  get('load-data').disabled = true;
  get('data-status').textContent = '正在读取数据…';
  const timer = setTimeout(() => controller.abort(),extended ? 35000 : 20000);
  try {
    const result = await fetch((extended ? './api/data/query?' : './api/data?') + query,{signal:controller.signal});
    const data = await result.json().catch(() => null);
    if (explorerRequest !== controller) return;
    if (!result.ok) throw new Error(data?.message ?? '数据请求失败。');
    if (extended) { renderOperationResult(data,operation); return; }
    if (!Array.isArray(data?.columns) || !Array.isArray(data.rows)) throw new Error('数据返回格式异常。');
    const status = {unconfigured:'待配置扶摇 API Key',empty:'当前查询无记录',partial:'部分数据缺失',ok:'已读取 ' + data.rows.length + ' 条'};
    get('data-status').textContent = status[data.state] ?? '数据暂不可用';
    const source = make('a','接口文档');
    source.href = data.sourceUrl ?? data.doc;
    if (data.sourceUrl) source.textContent = '数据来源';
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    const line = make('div',undefined,'query-source');
    line.append(make('span',data.source,'badge neutral'),source);
    if (data.requestId) line.append(make('span','请求编号 '+data.requestId,'sub'));
    const format = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'medium'});
    const symbols = data.symbols?.split(',').join('、');
    const facts = [symbols && !data.note.includes(symbols) && '标的 '+symbols,data.note,data.dataTime && '数据时点 ' + data.dataTime,
      data.fetchedAt && '获取于 ' + format.format(new Date(data.fetchedAt)) + ' UTC+8'].filter(Boolean);
    get('data-source').append(line,make('p',facts.join(' · '),'sub'));
    if (!Object.hasOwn(data,'rawData')) return;
    renderDataResults(get('data-results'),{...data,label:operation.label},{
      onDetail:id=>showDataDetail(category === 'flash' ? 'article' : 'notice',id)
    });
  } catch(error) {
    if (explorerRequest === controller) {
      get('data-status').textContent = controller.signal.aborted ? '读取超时，请重试。' : error.message;
    }
  } finally {
    clearTimeout(timer);
    if (explorerRequest === controller) {
      explorerRequest = null;
      get('load-data').disabled = false;
    }
  }
}
const directoryLabels = {
  meta:'公共基础', 'a-share':'A 股', 'a-share-index':'指数', 'hk-share':'港股', fund:'基金',
  futures:'期货', options:'期权', news:'资讯', dump:'数据导出'
};
const endpointGroup = endpoint=>endpoint.path.split('/')[2];

function renderDirectory() {
  if (!inventory) return;
  const query = get('directory-search').value.trim().toLowerCase();
  const status = get('directory-status').value;
  const pageTitles = new Map(inventory.pages.map(page=>[page.path,page.title.split(' | ')[0]]));
  const items = inventory.rest.filter(item=>
    (!directoryGroup || endpointGroup(item) === directoryGroup) && (!status || item.status === status) &&
    (!query || [item.path,item.mcpTool,pageTitles.get(item.page),...item.requestKeys.map(key=>key.name),...item.responseKeys]
      .some(value=>value?.toLowerCase().includes(query))));
  get('directory-count').textContent = items.length + ' 个接口';
  const nodes = items.map(item=>{
    const details = make('details',undefined,'directory-item');
    const summary = make('summary');
    summary.append(make('span',item.status,
      'badge ' + (item.status === '已接入' ? '' : item.status === '客户端专属' ? 'caution' : 'neutral')),
      make('code',item.method + ' ' + item.path));
    const body = make('div');
    const params = item.requestKeys.map(key=>key.name + (key.required ? '（必填）' : ''));
    const line = text=>make('p',text);
    body.append(make('strong',pageTitles.get(item.page)),line('鉴权 · ' + (item.auth === 'client-only' ? '同花顺客户端' : item.auth)),
      line('参数 · ' + (params.join('、') || '无业务参数或文档未列出')));
    if (item.responseKeys.length) body.append(line('返回字段 · ' + item.responseKeys.join('、')));
    if (item.mcpTool) body.append(line('MCP · ' + item.mcpTool));
    const source = make('a','打开官方文档');
    source.href = inventory.origin + item.page;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    body.append(source);
    const operation = operations.get(item.path);
    if (operation) body.append(button('在工作台查询',()=>{
      activeTicker = null;
      directorySelection = operation;
      queryGroup = operation.group;
      updateCategories(operation.id);
      location.hash = 'data';
      requestAnimationFrame(()=>get('load-data').focus());
    },'secondary'));
    details.append(summary,body);
    return details;
  });
  get('directory-results').replaceChildren(...(nodes.length ? nodes : [make('p','没有符合条件的接口。','empty')]));
}

function renderDirectoryGroups() {
  const groups = Object.entries(directoryLabels);
  renderGroupSwitch(get('directory-groups'),[['','全部'],...groups],directoryGroup,group=>{
    directoryGroup = group;
    renderDirectoryGroups();
    renderDirectory();
    get('directory-groups').querySelector('[data-selected]')?.focus();
  });
}

async function loadDirectory() {
  if (inventory || directoryLoading) return;
  directoryLoading = true;
  get('directory-count').textContent = '正在读取接口目录…';
  try {
    const response = await fetch('./fuyao-inventory.json',{signal:AbortSignal.timeout(7000)});
    if (!response.ok) throw new Error();
    inventory = await response.json();
    const coverage = inventory.coverage;
    get('directory-summary').textContent = coverage.restOperations + ' 个 REST 路径 · ' +
      coverage.docsPages + ' 个文档页 · 审计日期 ' + inventory.checkedOn;
    renderDirectoryGroups();
    renderDirectory();
  } catch {
    inventory = null;
    get('directory-count').textContent = '接口目录读取失败。切换到数据查询后再试。';
  } finally { directoryLoading = false; }
}

function changeWorkspace() {
  const route = location.hash.slice(1);
  const directory = route === 'directory';
  const data = route === 'data' || directory;
  get('review-pane').hidden = data;
  get('data-pane').hidden = !data;
  get('data-explorer').hidden = directory;
  get('directory-pane').hidden = !directory;
  document.body.dataset.mode = data ? 'data' : 'review';
  const active = data ? 'data' : route === 'checklist' ? 'checklist' : 'review';
  for (const link of document.querySelectorAll('[data-workspace]')) {
    if (link.dataset.workspace === active) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  for (const [id,current] of [['query-tab',!directory],['directory-tab',directory]]) {
    if (current) get(id).setAttribute('aria-current','page');
    else get(id).removeAttribute('aria-current');
  }
  if (directory) loadDirectory();
  if (route === 'checklist') get('checklist').scrollIntoView({block:'start'});
  else if (route === 'review' || data) window.scrollTo(0,0);
}

get('directory-search').addEventListener('input',renderDirectory);
get('directory-status').addEventListener('change',renderDirectory);
window.addEventListener('hashchange',changeWorkspace);
get('ticker-form').addEventListener('submit',event=>{event.preventDefault();loadTickers('search');});
get('ticker-browse').addEventListener('click',()=>loadTickers('list'));
get('ticker-asset').addEventListener('change',()=>{
  if (listMode) loadTickers('list');
  else if (get('ticker-query').value.trim()) loadTickers('search');
});
get('ticker-prev').addEventListener('click',()=>loadTickers('list',tickerPage-1));
get('ticker-next').addEventListener('click',()=>loadTickers('list',tickerPage+1));
get('reset-ticker').addEventListener('click',()=>{
  activeTicker = null;
  directorySelection = null;
  queryGroup = catalog.find(item=>item.id === 'stock')?.group ?? '';
  updateCategories('stock');
  get('data-type').focus();
});
get('load-data').addEventListener('click',loadExplorer);
get('data-type').addEventListener('change',()=>{renderOperationForm();resetExplorer();});
get('operation-form').addEventListener('submit',event=>{event.preventDefault();loadExplorer();});
get('operation-inputs').addEventListener('input',event=>{
  if (event.target.name === 'tag_id' && currentQuery()?.flashRefresh) {
    flashCursorRequest?.abort();
    flashCursorRequest = null;
    get('operation-refresh').disabled = false;
    const form = get('operation-form');
    form.elements.namedItem('seq').value = '';
    form.elements.namedItem('create_time_ms').value = '';
  }
  resetExplorer();
});
get('operation-refresh').addEventListener('click',loadFlashCursor);
get('operation-example').addEventListener('click',loadOperationDefaults);
changeWorkspace();
renderTimeline();
renderSaved();
loadMarket();
loadCatalog();
