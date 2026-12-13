import { loadCaseData } from './providers.mjs';

const fuyao = Boolean(process.env.FUYAO_API_KEY?.trim());
const ifind = Boolean(process.env.IFIND_MCP_AUTHORIZATION?.trim());
const requireIfind = process.argv.includes('--require-ifind');
if (requireIfind && !ifind) {
  console.error('缺少 IFIND_MCP_AUTHORIZATION，iFinD 真实授权测试尚未运行。');
  process.exitCode = 2;
} else if (!fuyao && !ifind) {
  console.error('缺少服务端凭据。请在本地设置 FUYAO_API_KEY 或 IFIND_MCP_AUTHORIZATION。');
  process.exitCode = 2;
} else {
  const data = await loadCaseData();
  console.log('数据源状态',JSON.stringify(data.statuses,null,2));
  if (fuyao) {
    console.log('个股来源',data.market?.source ?? '无');
    console.log('个股与指数的记录数',data.market?.bars.length ?? 0,data.index?.bars.length ?? 0);
    console.log('交易日数量',data.calendar?.length ?? 0);
    if (data.statuses.fuyaoStock.state !== 'ok' || data.market?.missing.length ||
        !data.index || data.index.missing.length || !data.calendar) process.exitCode = 1;
  }
  if (ifind) {
    console.log('可回查公告数量',data.notices.length);
    console.log('带具体公开时间的公告数量',data.notices.filter(row => row.precision === '公开时间').length);
    if (data.statuses.ifind.state !== 'ok' || !data.notices.length) process.exitCode = 1;
  }
}
