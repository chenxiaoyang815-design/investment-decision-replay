import {rawAt,queryCollections,resultCharts,describeFields,fieldText,curvePoint} from './data-series.js';
import {drawResultChart} from './data-plot.js';

const pageSize = 12;
const fieldPageSize = 24;

function element(tag,text,className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function button(text,action,style = 'secondary') {
  const node = element('button',text,style);
  node.type = 'button';
  node.addEventListener('click',action);
  return node;
}
function selectControl(label,names,onChange) {
  const wrapper = element('label',undefined,'result-select');
  const control = element('select');
  control.setAttribute('aria-label',label);
  names.forEach((name,index)=>control.add(new Option(name,String(index))));
  control.addEventListener('change',()=>onChange(Number(control.value)));
  wrapper.append(element('span',label),control);
  return wrapper;
}
const pathText = path=>'data'+path.map(key=>Number.isInteger(key) ? '['+key+']' : /^[A-Za-z_]\w*$/.test(key) ? '.'+key : '['+JSON.stringify(key)+']').join('');
const recordId = raw=>raw?.title ?? raw?.name ?? raw?.stock_name ?? raw?.company_name ?? raw?.thscode;

function download(value,operation) {
  const href = URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
  const anchor = element('a');
  anchor.href = href;
  anchor.download = 'data-'+operation.split('/').at(-1)+'.json';
  anchor.click();
  setTimeout(()=>URL.revokeObjectURL(href),1000);
}

function rawViewer(value) {
  const box = element('div');
  const json = (JSON.stringify(value,null,2) ?? 'null').split('\n');
  const panel = element('pre',undefined,'result-json');
  panel.tabIndex = 0;
  panel.setAttribute('aria-label','原始 JSON');
  box.append(panel);
  if (json.length <= 900) {
    panel.textContent = json.join('\n');
    return box;
  }
  const pager = pagination(json.length,900,(start,end)=>{
    panel.textContent = json.slice(start,end).join('\n');
    panel.scrollTop = 0;
  },'行');
  box.append(pager.controls);
  pager.show();
  return box;
}

function pagination(total,size,draw,unit = '条') {
  let page = 0;
  const controls = element('div',undefined,'result-chart-tools');
  const count = element('span',undefined,'sub');
  const previous = button('上一页',()=>{page--;show();});
  const next = button('下一页',()=>{page++;show();});
  controls.append(count,previous,next);
  function show(index) {
    if (Number.isInteger(index)) page = Math.floor(index/size);
    const start = page*size;
    const end = Math.min(start+size,total);
    count.textContent = total ? (start+1)+'–'+end+' / '+total+' '+unit : '0 '+unit;
    previous.disabled = start === 0;
    next.disabled = end === total;
    previous.hidden = next.hidden = total <= size;
    draw(start,end);
  }
  return {controls,show};
}

export function renderStructuredData(value,depth = 0) {
  if (value == null || typeof value !== 'object') return element('span',value ?? '—');
  const list = Array.isArray(value);
  const entries = Object.entries(value);
  if (!entries.length) return element('p',list ? '该列表无记录。' : '该对象无字段。','sub');
  if (depth >= 5) return element('pre',JSON.stringify(value,null,2),'structured-json');
  const inline = item=>{
    if (item == null || typeof item !== 'object') return element('span',item ?? '—');
    const details = element('details');
    details.append(element('summary',Array.isArray(item) ? '查看 '+item.length+' 项' : '查看字段'));
    details.addEventListener('toggle',()=>{
      if (details.open && details.childElementCount === 1) details.append(renderStructuredData(item,depth+1));
    });
    return details;
  };
  const wrapper = element('div');
  const objectRows = list && value.every(item=>item && typeof item === 'object' && !Array.isArray(item));
  let draw;
  if (objectRows) {
    const scrolling = element('div',undefined,'structured-table');
    scrolling.tabIndex = 0;
    scrolling.setAttribute('aria-label','完整字段表，可横向滚动');
    const table = element('table');
    table.setAttribute('aria-label','完整字段');
    const columns = [...new Set(value.flatMap(item=>Object.keys(item)))];
    const head = table.createTHead().insertRow();
    for (const key of columns) {
      const cell = element('th',key);
      cell.scope = 'col';
      head.append(cell);
    }
    const body = table.createTBody();
    scrolling.append(table);
    wrapper.append(scrolling);
    draw = (start,end)=>{
      body.replaceChildren();
      for (const item of value.slice(start,end)) {
        const row = body.insertRow();
        for (const key of columns) row.insertCell().append(inline(Object.hasOwn(item,key) ? item[key] : null));
      }
    };
  } else {
    const properties = element('dl',undefined,'structured-fields');
    wrapper.append(properties);
    draw = (start,end)=>{
      properties.replaceChildren();
      for (const [key,item] of entries.slice(start,end)) {
        const term = element('dt',list ? Number(key)+1 : key);
        const data = element('dd');
        data.append(inline(item));
        properties.append(term,data);
      }
    };
  }
  const pager = pagination(entries.length,fieldPageSize,draw,list ? '条' : '项');
  if (entries.length > fieldPageSize) wrapper.append(pager.controls);
  pager.show();
  return wrapper;
}

function model(result,group) {
  if (group.curated) {
    const rows = result.rows.map(row=>({...row,raw:rawAt(result.rawData,row.rawPath ?? []),chartLabel:row.chartLabel ?? row.cells.find(cell=>typeof cell === 'string')}));
    return {columns:result.columns.map(label=>({label})),rows};
  }
  const curve = group.path.at(-1) === 'curve_points';
  const rawData = Object.hasOwn(result,'rawData') ? result.rawData : result.data;
  const rows = (group.items ?? [rawAt(rawData,group.path)]).map((raw,index)=>({
    raw,curveKey:group.keys?.[index],rawPath:group.items ? [...group.path,group.keys?.[index] ?? index] : group.path
  }));
  const keys = new Set();
  const summary = !group.items;
  for (const {raw} of rows) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const key of Object.keys(raw)) if (summary || raw[key] == null || typeof raw[key] !== 'object') keys.add(key);
    }
  }
  const columns = curve ? [{key:'curveDate',label:'日期'},{key:'curveValue',label:'曲线原值'}] :
    keys.size ? describeFields(keys) : [{label:'记录'}];
  rows.forEach(row=>{
    const entries = curve ? curvePoint(row) : null;
    row.cells = columns.map(({key},i)=>curve ? fieldText(key,entries[i]) :
      key ? fieldText(key,row.raw?.[key]) : recordId(row.raw) ?? fieldText('',row.raw));
  });
  return {columns,rows};
}

function sourceActions(container,row,onDetail,onPick) {
  if (row.ticker && onPick) container.append(button('使用',()=>onPick(row.ticker)));
  if (row.detailId && onDetail) container.append(button('查看详情',()=>onDetail(row.detailId)));
  if (row.link) {
    const link = element('a','原文');
    link.href = row.link;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    container.append(link);
  }
}

export function renderDataResults(target,result,{onDetail,onPick,defaultMode} = {}) {
  const rawData = Object.hasOwn(result,'rawData') ? result.rawData : result.data;
  const groups = result.rows ? [{name:'查询记录',path:[],items:null,curated:true}] : queryCollections(rawData);
  if (result.fileRowStart != null && Array.isArray(rawData?.item) && rawData.item.length) {
    const securities = new Map();
    for (const [i,row] of rawData.item.entries()) {
      const name = row.thscode ?? '标的未提供';
      if (!securities.has(name)) securities.set(name,{name,path:['item'],items:[],keys:[]});
      const security = securities.get(name);
      security.items.push(row);
      security.keys.push(i);
    }
    groups.splice(0,groups.length,...securities.values());
  }
  const stack = [];
  const shell = element('section',undefined,'result-workbench');
  shell.setAttribute('aria-label','查询结果');
  const heading = element('div',undefined,'result-heading');
  const title = element('div');
  title.append(element('h3',result.label ?? '查询结果'));
  const count = element('p',undefined,'sub');
  title.append(count);
  heading.append(title,button(result.fileRowStart == null ? '下载完整 JSON' : '下载本段 JSON',()=>download(rawData,result.operation)));
  const bar = element('div',undefined,'result-view-tabs');
  bar.setAttribute('aria-label','查询结果视图');
  const contents = element('div',undefined,'result-view');
  const record = element('section',undefined,'result-record');
  record.setAttribute('aria-label','所选记录');
  const scope = element('div',undefined,'result-subgroups');
  scope.hidden = true;
  const picker = groups.length > 1 ? selectControl('数据分组',groups.map(group=>group.name+
    (group.items ? ' ('+group.items.length+')' : '')),index=>{stack.length = 0;changeGroup(groups[index]);}) : null;
  shell.append(heading);
  if (picker) shell.append(picker);
  shell.append(scope);
  shell.append(bar,contents,record);
  target.append(shell);

  let selected,group,rows,columns,charts,mode,metric,rawScope,clearPlot;
  changeGroup(groups[0]);
  function changeGroup(nextGroup,selectedRecord = null) {
    group = nextGroup;
    ({rows,columns} = model(result,group));
    charts = resultCharts(result.operation,result.source ?? '',rows,result.missing,group.path);
    selected = selectedRecord;
    metric = 0;
    rawScope = 'all';
    mode = defaultMode === 'table' || !charts.length ? 'table' : 'chart';
    count.textContent = rows.length+' 条记录'+(groups.length > 1 || stack.length ? ' · '+group.name : '')+
      (result.missing?.length ? ' · 缺少交易日 '+result.missing.join('、') : '');
    scope.replaceChildren();
    scope.hidden = stack.length === 0;
    if (stack.length) {
      scope.append(button('返回上一级',()=>{
        const prior = stack.pop();
        changeGroup(prior.group,prior.selected);
        shell.querySelector(stack.length ? '.result-subgroups button' : '.result-view-tabs button')?.focus();
      }),element('code',pathText(group.path)));
    }
    render();
  }

  function setMode(value) {
    mode = value;
    render();
    bar.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
  }
  function render() {
    const choices = [['table','明细'],['raw','原始数据']];
    if (charts.length) choices.unshift(['chart',charts[0].kind === 'events' ? '时间线' : '图表']);
    if (!bar.childElementCount || bar.firstChild.dataset.mode !== choices[0][0] || bar.firstChild.textContent !== choices[0][1]) {
      bar.replaceChildren(...choices.map(([value,label])=>{
        const tab = button(label,()=>setMode(value));
        tab.dataset.mode = value;
        return tab;
      }));
    }
    for (const tab of bar.children) tab.setAttribute('aria-pressed',String(tab.dataset.mode === mode));
    clearPlot?.();
    clearPlot = undefined;
    contents.replaceChildren();
    record.hidden = mode === 'raw';
    if (mode === 'chart') chartView();
    if (mode === 'table') tableView();
    if (mode === 'raw') rawView();
    if (mode !== 'raw') recordView();
  }

  function setRecord(index,scroll = false) {
    selected = index;
    if (mode === 'table') {
      for (const tr of contents.querySelectorAll('[data-index]')) tr.dataset.selected = String(Number(tr.dataset.index) === selected);
    }
    recordView();
    if (scroll) record.scrollIntoView({block:'nearest'});
  }
  function chartView() {
    const plot = element('div',undefined,'result-graph');
    if (charts.length > 1) contents.append(selectControl('指标',charts.map(chart=>chart.label),index=>{metric = index;draw();recordView();}));
    if (charts.length > 1) contents.querySelector('select').value = String(metric);
    contents.append(plot);
    function draw() {
      clearPlot?.();
      plot.replaceChildren();
      clearPlot = drawResultChart(plot,charts[metric],index=>setRecord(index,true),()=>selected);
    }
    draw();
  }

  function tableView() {
    if (!rows.length) { contents.append(element('p','当前查询无记录。','sub')); return; }
    const wrap = element('div',undefined,'result-table');
    wrap.tabIndex = 0;
    wrap.setAttribute('aria-label','记录明细表，可横向滚动');
    const table = element('table');
    table.setAttribute('aria-label','查询记录明细');
    if (!group.items && !group.curated && rows[0].raw &&
        typeof rows[0].raw === 'object' && !Array.isArray(rows[0].raw)) {
      const body = table.createTBody();
      for (const {key,label} of columns) {
        const tr = body.insertRow();
        const name = element('th',label);
        name.scope = 'row';
        tr.append(name);
        const cell = tr.insertCell();
        const value = rows[0].raw[key];
        if (value && typeof value === 'object') {
          const details = element('details');
          details.append(element('summary',Array.isArray(value) ? fieldText(key,value) : '查看字段'));
          details.addEventListener('toggle',()=>{
            if (details.open && details.childElementCount === 1) details.append(renderStructuredData(value));
          });
          cell.append(details);
        } else {
          cell.textContent = fieldText(key,value);
        }
      }
      wrap.append(table);
      wrap.classList.add('result-summary-table');
      contents.append(wrap);
      return;
    }
    const head = table.createTHead().insertRow();
    for (const {label} of [...columns,{label:'操作'}]) {
      const cell = element('th',label);
      cell.scope = 'col';
      head.append(cell);
    }
    const body = table.createTBody();
    wrap.append(table);
    const pager = pagination(rows.length,pageSize,(start,end)=>{
      body.replaceChildren();
      for (let index=start;index<end;index++) {
        const row = rows[index];
        const tr = body.insertRow();
        tr.dataset.index = index;
        tr.dataset.selected = String(index === selected);
        row.cells.forEach(cell=>tr.append(element('td',cell ?? '—',typeof cell === 'number' ? 'data-value' : undefined)));
        const actions = tr.insertCell();
        const open = button('查看记录',()=>setRecord(index,true));
        open.setAttribute('aria-label','查看记录 '+(index+1));
        actions.append(open);
        sourceActions(actions,row,onDetail,onPick);
      }
    });
    contents.append(wrap,pager.controls);
    pager.show(selected);
  }

  function recordView() {
    const row = rows[selected];
    record.replaceChildren();
    if (!row) {
      if (rows.length && mode === 'chart') record.append(element('p','选中数据点可查看对应记录。','sub'));
      return;
    }
    const heading = element('div',undefined,'result-heading');
    const name = recordId(row.raw);
    const title = element('div');
    const sequence = result.fileRowStart != null ? result.fileRowStart+row.rawPath[1]+1 : selected+1;
    const recordLabel = result.fileRowStart != null ? '文件第 '+sequence.toLocaleString('zh-CN')+' 行' : '记录 '+sequence;
    title.append(element('h4',recordLabel+(name == null ? '' : ' · '+name)),element('code',pathText(row.rawPath ?? [])));
    const actions = element('div',undefined,'result-record-actions');
    if (mode === 'chart') actions.append(button('定位到明细',()=>setMode('table')));
    actions.append(button('查看该条原始数据',()=>{rawScope = 'record';setMode('raw');}));
    sourceActions(actions,row,onDetail,onPick);
    heading.append(title,actions);
    record.append(heading);
    const facts = element('dl',undefined,'result-record-fields');
    columns.forEach(({label},index)=>{
      const property = element('div');
      property.append(element('dt',label),element('dd',row.cells[index] ?? '—'));
      facts.append(property);
    });
    if (mode === 'chart' && charts[metric]?.fieldPath) {
      const chart = charts[metric];
      if (!columns.some(({label})=>label === chart.label)) {
        const field = rawAt(row.raw,chart.fieldPath);
        const property = element('div');
        property.append(element('dt',chart.label),element('dd',fieldText(chart.fieldPath.at(-1),field)));
        facts.append(property);
      }
    }
    record.append(facts);
    if (row.raw && typeof row.raw === 'object' && !Array.isArray(row.raw)) {
      const subgroups = queryCollections(row.raw,row.rawPath).filter(group=>group.items && group.path.length > row.rawPath.length);
      if (subgroups.length) {
        const links = element('div',undefined,'result-subgroups');
        for (const child of subgroups) links.append(button(child.name+' ('+child.items.length+')',()=>{
          stack.push({group,selected});
          changeGroup(child);
          scope.querySelector('button').focus({preventScroll:true});
          shell.scrollIntoView({block:'nearest'});
        }));
        record.append(links);
      }
    }
    if (row.raw && typeof row.raw === 'object') {
      const fields = element('details');
      fields.append(element('summary','展开全部字段'));
      fields.addEventListener('toggle',()=>{
        if (fields.open && fields.childElementCount === 1) fields.append(renderStructuredData(row.raw));
      });
      record.append(fields);
    }
  }

  function rawView() {
    const selection = rows[selected];
    const toolbar = element('div',undefined,'result-chart-tools');
    const description = element('p',undefined,'sub');
    const viewport = element('div');
    const showAll = button('完整返回',()=>{rawScope = 'all';update();});
    toolbar.append(showAll);
    const single = selection && button('所选记录 '+(selected+1),()=>{rawScope = 'record';update();});
    if (single) toolbar.append(single);
    contents.append(toolbar,description,viewport);
    function update() {
      const onlyRecord = Boolean(selection && rawScope === 'record');
      showAll.setAttribute('aria-pressed',String(!onlyRecord));
      if (single) single.setAttribute('aria-pressed',String(onlyRecord));
      description.textContent = onlyRecord ? pathText(selection.rawPath ?? []) :
        (result.rawLabel ?? '上游 data 字段')+' · '+result.source+(result.requestId ? ' · 请求编号 '+result.requestId : '');
      viewport.replaceChildren(rawViewer(onlyRecord ? selection.raw : rawData));
    }
    update();
  }
}
