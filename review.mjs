const url = 'https://api.openai.com/v1/responses';

export const profiles = {
  breadth:'模拟理由：节后市场情绪可能回暖。我想核对当时有没有行业或市场宽度证据。',
  disclosure:'模拟理由：我以为下单前看到了公司公告。我想核对公告是否已经公开。',
  process:'模拟理由：我主要根据一条行情线索判断。我想检查自己有没有提前写下反证和失效条件。'
};

export class ReviewError extends Error {
  constructor(code,message) {
    super(message);
    this.code = code;
  }
}

// This snapshot has only public exchange information and exercise records.
// Vendor quotes and personal notes remain outside the cloud request.
const base = [
  { id:'S1',text:'上交所公开的清明节休市安排：四月四日至六日休市，七日起开市。',phase:'before' },
  { id:'L1',text:'模拟交易笔记。假设节后市场情绪回暖，没有记录可量化的盘中证据。',phase:'before' },
  { id:'L2',text:'模拟交易发生在节后首日上午。',phase:'before' }
];
const checks = {
  evidence:'补录当时使用的独立证据、来源和观察时点。',
  timestamp:'核对原文公开时间和下单时间，记录当时是否可知。',
  invalidation:'记录什么样的反例会推翻原判断。',
  note:'分别留档当时理由和事后回忆。',
  benchmark:'记录同区间基准与比较口径，区分个股表现和市场背景。'
};
const checkLabels = {
  evidence:'证据是否足够', timestamp:'公告当时是否可知', invalidation:'判断如何被推翻',
  note:'记录是否完整', benchmark:'如何核对市场背景'
};
const categories = { inference:'可能解释', bias:'行为偏差待核实', gap:'不确定因素' };
const keys = Object.keys(checks);
const schema = {
  type:'object',additionalProperties:false,required:['findings'],properties:{
    findings:{type:'array',minItems:1,maxItems:2,items:{
      type:'object',additionalProperties:false,required:['category','check','question','ids'],properties:{
        category:{type:'string',enum:Object.keys(categories)},check:{type:'string',enum:keys},
        question:{type:'string'},ids:{type:'array',minItems:1,maxItems:3,items:{type:'string',enum:base.map(row=>row.id)}}
      }
    }}
  }
};

export function parseReview(raw,profile) {
  const fail = () => { throw new ReviewError('invalid','模型输出未通过复盘校验。'); };
  let value;
  try { value = JSON.parse(raw); } catch { fail(); }
  if (!value || Object.keys(value).length !== 1 || !Array.isArray(value.findings) ||
      value.findings.length < 1 || value.findings.length > 2) fail();
  const used = new Set();
  return value.findings.map(item => {
    if (!item || Object.keys(item).length !== 4 || !Object.hasOwn(categories,item.category) ||
        !Object.hasOwn(checks,item.check) || used.has(item.check) ||
        !Array.isArray(item.ids) || item.ids.length < 1 || item.ids.length > 3 ||
        new Set(item.ids).size !== item.ids.length || item.ids.some(id => !base.some(row => row.id === id))) fail();
    const question = typeof item.question === 'string' ? item.question.normalize('NFKC').trim() : '';
    const restricted = /\d|https?|[@<>]|买入|卖出|加仓|减仓|建仓|清仓|抛售|做空|止损|止盈|目标价|涨停|跌停|必涨|必跌|稳赚|收益|推荐股票|操作建议|明天|明日|明早|下周|未来|应买|该买|应卖|该卖/i;
    if (!question || question.length > 105 || !/^[\p{Script=Han}，。、！？“”‘’（）\s,!?]+$/u.test(question) ||
        !/[?？]$/.test(question) || restricted.test(question)) fail();
    used.add(item.check);
    return { key:'ai-' + profile + '-' + item.check,category:categories[item.category],
      title:checkLabels[item.check],detail:question.replace(/\?$/,'？'),
      ids:item.ids,checklist:checks[item.check] };
  });
}

export async function generateReview({profile,view},env = process.env,fetcher = fetch) {
  if (!Object.hasOwn(profiles,profile) || !['before','full'].includes(view)) {
    throw new ReviewError('invalid_input','请选择已有的模拟复盘视角。');
  }
  const key = env.OPENAI_API_KEY?.trim();
  if (!key) throw new ReviewError('unconfigured','服务端模型尚未配置。');
  const model = env.OPENAI_REVIEW_MODEL?.trim() || 'gpt-5-mini';
  const instructions = [
    '你是历史投资决策复盘助手。只输出简短中文复盘问句，供用户回查证据。',
    '按指定的模拟理由和固定证据，找出一到两项最相关的假设、缺口或待核实的行为。',
    '输出必须是用于核对历史过程的问句。请用全中文，不要写数字、网址或股票代码。',
    '不得给交易指令、买卖建议、价格预测和收益承诺。不要把假设或缺失数据表述为已发生的事实。',
    '每项引用相应证据 ID；只引用已提供的 ID；视角信息不扩展证据范围。',
    '当时情绪焦点优先检查市场或行业证据，公告焦点优先检查时点，记录焦点优先检查反证或留档。'
  ].join('\n');
  let response;
  try {
    response = await fetcher(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(18000),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({model,instructions,store:false,reasoning:{effort:'minimal'},max_output_tokens:650,
        input:JSON.stringify({view,reason:profiles[profile],evidence:base}),
        text:{format:{type:'json_schema',name:'historical_review',strict:true,schema}}})});
  } catch(error) {
    const timeout = ['AbortError','TimeoutError'].includes(error.name) || error.cause?.code === 'UND_ERR_CONNECT_TIMEOUT';
    throw new ReviewError(timeout ? 'timeout' : 'network',timeout ? '服务端模型请求超时。' : '服务端模型网络请求失败。');
  }
  if (!response.ok) {
    const info = await response.json().catch(() => null);
    const errorCode = info?.error?.code;
    if (response.status === 429 && errorCode === 'insufficient_quota') {
      throw new ReviewError('quota','OpenAI 项目额度不足。');
    }
    if ([401,403].includes(response.status)) throw new ReviewError('auth','OpenAI 凭据或模型权限校验失败。');
    if (response.status === 429) throw new ReviewError('rate_limit','模型限流，请稍后重试。');
    throw new ReviewError('upstream','OpenAI 模型请求失败（HTTP ' + response.status + '）。');
  }
  const result = await response.json().catch(() => null);
  if (result?.status !== 'completed' || !Array.isArray(result.output)) {
    throw new ReviewError('incomplete','模型未返回完整复盘。');
  }
  const content = result.output.filter(part => part.type === 'message').flatMap(part => part.content ?? []);
  if (content.some(part => part.type === 'refusal')) throw new ReviewError('refusal','模型拒绝生成该项复盘。');
  const raw = content.filter(part => part.type === 'output_text').map(part => part.text).join('');
  return { model:result.model ?? model,findings:parseReview(raw,profile) };
}
