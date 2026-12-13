const axisFormat = new Intl.NumberFormat('zh-CN',{notation:'compact',maximumFractionDigits:2});
const pageSize = 48;

function element(tag,text,className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function button(text,action) {
  const node = element('button',text,'secondary');
  node.type = 'button';
  node.addEventListener('click',action);
  return node;
}
const pointValue = point=>point?.candle?.close ?? point?.value;
const describe = (point,chart)=>{
  if (!point) return '选择图中的数据点查看精确值。';
  if (pointValue(point) == null) return point.label+' · 缺失';
  const {candle,label,value} = point;
  if (chart.kind === 'candle' && candle) {
    return label+' · 开 '+candle.open+' · 高 '+candle.high+' · 低 '+candle.low+' · 收 '+candle.close+' '+chart.unit;
  }
  if (chart.kind === 'candle') return label+' · 开高低收字段不完整';
  return label+' · '+chart.label+' '+(point.text ?? value)+' '+chart.unit;
};

export function drawResultChart(target,chart,select,getSelected) {
  const {points,kind} = chart;
  if (kind === 'events') {
    renderTimeline(target,points,select);
    return;
  }
  if (kind === 'comparison') {
    renderComparison(target,chart,select);
    return;
  }
  const canvas = element('canvas',undefined,'result-plot');
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label',chart.label+'图。左右方向键浏览，按回车查看记录。');
  const info = element('p',undefined,'result-chart-point');
  const range = element('span',undefined,'sub');
  let end = points.length;
  let start = Math.max(0,end-pageSize);
  let hovered = -1;
  const previous = button('更早',()=>setWindow(Math.max(0,start-pageSize)));
  const next = button('更晚',()=>setWindow(Math.min(points.length-1,end)));
  const tools = element('div',undefined,'result-chart-tools');
  tools.append(range,previous,next);
  const unit = element('p',chart.unit+' · 按记录等距排列'+(chart.kind === 'candle' ? ' · 涨跌按收盘价相对开盘价显示' : ''),'sub');
  target.append(unit,canvas,info,tools);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let width, height, left, right, bottom;
  const top = 15;
  const ink = '#45606a', lineColor = '#006b58';

  function setWindow(index) {
    start = Math.min(index,Math.max(0,points.length-pageSize));
    end = Math.min(points.length,start+pageSize);
    hovered = -1;
    render();
  }
  function render() {
    const size = canvas.getBoundingClientRect();
    width = Math.max(240,Math.floor(size.width-2));
    height = Math.max(160,Math.floor(size.height-2));
    const scale = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width*scale) || canvas.height !== Math.round(height*scale)) {
      canvas.width = Math.round(width*scale);
      canvas.height = Math.round(height*scale);
    }
    ctx.setTransform(scale,0,0,scale,0,0);
    right = width-16;
    bottom = height-29;
    const shown = points.slice(start,end);
    const isCandle = kind === 'candle';
    const isBar = kind === 'time-bar';
    const values = shown.flatMap(p=>isCandle ? p.candle ? [p.candle.low,p.candle.high] : [] : p.value == null ? [] : [p.value]);
    let min = isBar ? Math.min(0,...values) : Math.min(...values);
    let max = isBar ? Math.max(0,...values) : Math.max(...values);
    if (!values.length) [min,max] = [0,1];
    if (min === max) [min,max] = isBar ? [0,1] : [min-0.5,max+0.5];
    ctx.clearRect(0,0,width,height);
    ctx.font = '12px system-ui';
    const labels = Array.from({length:5},(_,i)=>axisFormat.format(min+(max-min)*i/4));
    left = Math.max(45,Math.ceil(Math.max(...labels.map(label=>ctx.measureText(label).width)))+17);
    const x = i=>left+(i+0.5)*(right-left)/shown.length;
    const y = value=>bottom-(value-min)*(bottom-top)/(max-min);
    ctx.lineWidth = 1;
    for (let i=0;i<=4;i++) {
      const value = min+(max-min)*i/4;
      ctx.strokeStyle = '#dae5e5';
      ctx.fillStyle = ink;
      ctx.textAlign = 'right';
      ctx.fillText(labels[i],left-9,y(value)+5);
      ctx.beginPath();
      ctx.moveTo(left,y(value));
      ctx.lineTo(right,y(value));
      ctx.stroke();
    }
    const tickCount = Math.min(width < 450 ? 3 : 5,shown.length);
    ctx.font = '12px system-ui';
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    for (let i=0;i<tickCount;i++) {
      const index = tickCount === 1 ? 0 : Math.round(i*(shown.length-1)/(tickCount-1));
      const label = String(shown[index].label);
      const concise = label.includes(' ') ? label.slice(11,16) : label.slice(5);
      ctx.fillText(concise || label,Math.min(width-27,Math.max(left+12,x(index))),height-9);
    }
    if (isBar || isCandle) {
      const width = Math.min(20,Math.max(3,(right-left)/shown.length*0.55));
      shown.forEach((point,i)=>{
        if (isCandle && point.candle) {
          const {open,high,low,close} = point.candle;
          ctx.fillStyle = ctx.strokeStyle = close > open ? '#aa3f39' : close < open ? '#007463' : ink;
          ctx.beginPath();
          ctx.moveTo(x(i),y(high));
          ctx.lineTo(x(i),y(low));
          ctx.stroke();
          ctx.fillRect(x(i)-width/2,Math.min(y(open),y(close)),width,Math.max(2,Math.abs(y(open)-y(close))));
        } else if (isBar && point.value != null) {
          ctx.fillStyle = lineColor;
          ctx.fillRect(x(i)-width/2,Math.min(y(0),y(point.value)),width,Math.max(1,Math.abs(y(point.value)-y(0))));
        }
      });
    } else {
      ctx.strokeStyle = lineColor;
      ctx.fillStyle = lineColor;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      let continues = false;
      shown.forEach((point,i)=>{
        if (point.value == null) { continues = false; return; }
        if (continues) ctx.lineTo(x(i),y(point.value));
        else ctx.moveTo(x(i),y(point.value));
        continues = true;
      });
      ctx.stroke();
      shown.forEach((point,i)=>{
        if (point.value == null) return;
        ctx.beginPath();
        ctx.arc(x(i),y(point.value),shown.length > 24 ? 2.5 : 4,0,2*Math.PI);
        ctx.fill();
      });
    }
    const chosen = hovered >= 0 ? hovered-start : shown.findIndex(point=>point.index === getSelected() && point.index != null);
    if (shown[chosen]) {
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#007b68';
      ctx.setLineDash([4,4]);
      ctx.beginPath();
      ctx.moveTo(x(chosen),top);
      ctx.lineTo(x(chosen),bottom);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const point = shown[chosen];
    if (point && isCandle && !point.candle) info.textContent = point.label+' · 开高低收字段缺失';
    else info.textContent = describe(point,chart);
    range.textContent = shown[0].label+' 至 '+shown.at(-1).label+' · '+(start+1)+'–'+end+' / '+points.length+' 个数据点位';
    previous.hidden = next.hidden = points.length <= pageSize;
    previous.disabled = start === 0;
    next.disabled = end === points.length;
  }
  function selectPoint(index) {
    hovered = index;
    render();
    if (points[index]?.index != null) select(points[index].index);
  }
  function fromPointer(event) {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX-rect.left)*width/rect.width;
    return Math.min(end-1,Math.max(start,start+Math.floor((x-left)/(right-left)*(end-start))));
  }
  canvas.addEventListener('pointermove',event=>{
    const index = fromPointer(event);
    if (hovered !== index) {
      hovered = index;
      render();
    }
  });
  canvas.addEventListener('pointerleave',()=>{hovered = -1;render();});
  canvas.addEventListener('click',event=>selectPoint(fromPointer(event)));
  canvas.addEventListener('keydown',event=>{
    if (!['ArrowLeft','ArrowRight','Enter',' '].includes(event.key)) return;
    event.preventDefault();
    const index = hovered >= 0 ? hovered : Math.min(end-1,Math.max(start,points.findIndex(point=>point.index != null && point.index === getSelected())));
    if (event.key === 'Enter' || event.key === ' ') selectPoint(index);
    else {
      hovered = Math.min(end-1,Math.max(start,index+(event.key === 'ArrowRight' ? 1 : -1)));
      render();
    }
  });
  render();
  const observer = new ResizeObserver(()=>{
    if (canvas.isConnected) render();
    else observer.disconnect();
  });
  observer.observe(canvas);
  return ()=>observer.disconnect();
}

function pagedPlot(target,points,render) {
  let page = 0;
  const size = 12;
  const contents = element('div');
  const label = element('span',undefined,'sub');
  const previous = button('上一页',()=>{page--;update();});
  const next = button('下一页',()=>{page++;update();});
  const tools = element('div',undefined,'result-chart-tools');
  tools.append(label,previous,next);
  target.append(contents,tools);
  function update() {
    const start = page*size;
    const end = Math.min(start+size,points.length);
    contents.replaceChildren(...points.slice(start,end).map(render));
    label.textContent = (start+1)+'–'+end+' / '+points.length+' 条';
    previous.hidden = next.hidden = points.length <= size;
    previous.disabled = page === 0;
    next.disabled = end === points.length;
  }
  update();
}

function renderComparison(target,chart,select) {
  let absolute = 0;
  let negative = false;
  for (const point of chart.points) {
    if (point.value == null) continue;
    absolute = Math.max(absolute,Math.abs(point.value));
    negative ||= point.value < 0;
  }
  target.append(element('p',chart.label+' · '+chart.unit+' · 以 0 为基准','sub'));
  pagedPlot(target,chart.points,point=>{
    const item = button('',()=>select(point.index));
    item.className = 'result-comparison';
    const track = element('span',undefined,'result-bar-track');
    track.setAttribute('aria-hidden','true');
    if (negative) track.dataset.signed = 'true';
    if (point.value != null) {
      const width = absolute ? Math.abs(point.value)/absolute*(negative ? 50 : 100) : 0;
      const bar = element('span',undefined,'result-bar-fill');
      bar.style.width = width+'%';
      bar.style.left = (negative ? 50-(point.value < 0 ? width : 0) : 0)+'%';
      if (point.value < 0) bar.dataset.negative = 'true';
      track.append(bar);
    }
    const text = point.value == null ? '缺失' : String(point.text ?? point.value);
    item.append(element('span',point.label),track,element('strong',text,'result-bar-value'));
    return item;
  });
}

function renderTimeline(target,points,select) {
  target.append(element('p','按所列时间倒序 · 日期和时间按上海时区显示','sub'));
  pagedPlot(target,points,point=>{
    const item = button('',()=>select(point.index));
    item.className = 'result-event';
    item.append(element('span',point.label ?? '时间缺失'),element('strong',point.title || point.label || '查看记录'));
    return item;
  });
}
