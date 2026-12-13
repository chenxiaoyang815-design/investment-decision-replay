import { cases, liveCase, withCaseData, timeline, candidates } from './core.js?v=3';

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
  get('ai-scope').textContent = record.id === 'live' ? 'AI 使用模拟理由、公开交易所信息和当前视角的行情摘要。' : '此构造案例提供规则复盘。';
  get('review-status').textContent = '选择一种方式查看当前视角的复盘。';
  get('findings').replaceChildren();
}
function showRules() {
  resetReview();
  get('review-status').textContent = '规则复盘 · 依据当前视角中的证据。';
  renderFindings(candidates(record, view));
}
async function loadMarket() {
  marketRequest?.abort();
  const controller = new AbortController();
  marketRequest = controller;
  snapshotId = null;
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
    if (!data?.statuses?.fuyaoStock || !data.statuses.ifind || !Array.isArray(data.notices) ||
        typeof data.snapshotId !== 'string') throw new Error('页面与行情服务版本不一致，请刷新页面后重试。');
    if (marketRequest !== controller) return;
    record = withCaseData(data);
    snapshotId = data.snapshotId;
    const marketLabel = data.market ? data.market.source + (data.market.missing.length ? '（部分缺失）' : ' · 不复权') : '个股行情未就绪';
    const badge = {ok:'已读取',partial:'部分缺失',failed:'读取失败',unconfigured:'未配置'};
    const indexLabel = data.index ? data.index.source + (data.index.missing.length ? '（部分缺失）' : '') : '指数行情未就绪';
    get('market-status').textContent = [marketLabel,indexLabel,'扶摇 ' + badge[data.statuses.fuyaoStock.state],
      'iFinD 公告 ' + badge[data.statuses.ifind.state]].join(' ｜ ');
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
  resetReview();
  if (record.id !== 'live') return;
  const optionItems = candidates(record,view);
  const controller = new AbortController();
  active = controller;
  const timer = setTimeout(() => controller.abort(), 23000);
  get('run-ai').disabled = true;
  get('review-status').textContent = '正在生成历史决策复盘…';
  try {
    const result = await fetch('./api/review',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({profile:get('focus').value,view,snapshotId:snapshotId ?? undefined}),signal:controller.signal});
    const payload = await result.json().catch(() => null);
    if (!result.ok || !Array.isArray(payload?.findings)) throw new Error(payload?.message ?? '服务端模型暂时不可用。');
    const visibleIds = new Set(timeline(record,view).filter(row => !row.state).map(row => row.id));
    if (payload.findings.some(item => !Array.isArray(item.ids) || item.ids.some(id => !visibleIds.has(id)))) {
      throw new Error('复盘引用与当前页面的证据不一致，请重新读取行情。');
    }
    if (active !== controller || controller.signal.aborted) return;
    get('review-status').textContent = 'AI 复盘 · 点击证据核对，再保存检查项。';
    const proven = optionItems.filter(item => ['已核实事实','行情事实'].includes(item.category));
    renderFindings([...proven,...payload.findings]);
  } catch (error) {
    if (active !== controller) return;
    get('review-status').textContent =
      (controller.signal.aborted ? '模型运行超时。' : (error instanceof Error ? error.message : '服务端模型调用失败。')) +
      ' 以下为规则复盘。';
    renderFindings(optionItems);
  } finally {
    clearTimeout(timer);
    if (active === controller) {
      active = null;
      get('run-ai').disabled = false;
    }
  }
}
for (const mode of ['before','full']) get(mode).addEventListener('click', () => {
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
  record = cases[event.target.value];
  renderTimeline();
  resetReview();
});
get('run-rules').addEventListener('click', showRules);
get('run-ai').addEventListener('click', showAI);
get('focus').addEventListener('change',resetReview);
get('reload-market').addEventListener('click', loadMarket);
renderTimeline();
renderSaved();
loadMarket();
