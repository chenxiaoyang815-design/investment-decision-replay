# 扶摇接口索引

2026-12-13 以官网站点地图、导航链接、`llms.txt`、`llms-full.txt` 交叉核对。站点地图的 184 个文档页与官方索引一致，另核查 8 个站点入口和 AI 快速接入文档，总计 193 个页面成功读取。已核对 1,325 个页内目标。四个开发工具页通过直接访问补齐。

经逐页正文与聚合文档双向核对，公开文档快照列出 129 个具体 REST 路径，其中 116 个公开端点已接入、13 个为同花顺客户端专属。已去掉上一版把模板 `/api/dump/market-dumps/<kind>/download-url` 截断后形成的伪端点。三个实际下载接口仍列于下表。指数概况和股票基础信息为预告页面。

公开 MCP 有六个服务、101 个概览表内工具，另外两个工具页是规划项。逐个工具的服务器地址、对应 REST 路径、文档页以及 REST 参数键和响应字段见 [完整审计清单](FUYAO-API-inventory.json)。清单中的响应字段以官方字段表和示例为准，2026-12-13 已用当前项目的扶摇密钥联测 116 个公开端点，结果见测试说明。客户端专属能力按官方说明保留在目录。

## 鉴权及配置键

| 使用场景 | 记录的键或方式 |
| --- | --- |
| REST 与托管 MCP | HTTP 请求头 `X-api-key` |
| 本地或自托管 MCP | 环境变量 `API_KEY` |
| 官方 CLI、Python SDK、Agent Skill | 环境变量 `HITHINK_FINANCE_API_KEY`，Python SDK 也可在客户端初始化时传入 `api_key` |
| 本项目服务端 | 环境变量 `FUYAO_API_KEY` |
| 市场数据网页下载 | 登录态 Cookie，下载地址为短期有效的 S3 签名链接 |

以上记录配置名、字段名和鉴权方式，不含密钥、Cookie 或签名链接的值。第三方仓库、工具安装和客户端入口作为导航外链记录，登录后的账号能力、隐藏路由与 `tools/list` 实际权限不在公开文档快照内。

## 接入约定

- 标的检索使用 `/api/meta/tickers/search?q=...`，保留 `thscode` 与 `asset_type`。例如 `000001.SH` 和 `000001.SZ` 分别对应两个市场的结果。
- 代码表使用 `/api/meta/tickers/list`，由项目把页码换算成 `offset`。浏览器每次请求 12 条，保留合约上市、到期、最后交易和最后交割日期。
- 绝大多数详情用完整 `thscode`。股票和指数行情快照用复数 `thscodes`，ETF / LOF 快照用单数 `thscode`，基金区间收益在 `thscodes` 模式下保留每行代码。
- 日期统一按上海时区解释。时点、报告期末和披露日分别显示。扶摇原始百分数和小数比率标明口径，空值保留。
- 快讯详情从快讯链接提取 `encoded_seq`，公告详情从公告列表取 `seq`。这些标识按字符串传递，站内详情显示文本摘要，原文由上游链接打开。
- 扶摇凭据仅在服务端读取。HTTP 200 仍要检查业务码，HTTP 429 与业务码 4001 都按限流处理。浏览器查询入口固定到已接入的路径，未开放能力只留文档索引。

## 逐栏端点

“已接入”表示后端允许该固定路径并提供页面参数表单。部分查询需要从关联查询取得标识或填写业务参数。部分端点的账号权限、覆盖范围和数据时效服从扶摇文档及实际回包。

### 公共基础数据

| REST 路径 | 项目状态 | 文档 |
| --- | --- | --- |
| `/api/meta/tickers/search` | 已接入 | [ticker-search](https://fuyao.aicubes.cn/docs/api-reference/ticker-search/) |
| `/api/meta/tickers/list` | 已接入 | [ticker-list](https://fuyao.aicubes.cn/docs/api-reference/ticker-list/) |

### A 股

| REST 路径 | 项目状态 | 文档 |
| --- | --- | --- |
| `/api/a-share/prices/snapshot` | 已接入 | [prices](https://fuyao.aicubes.cn/docs/api-reference/prices/) |
| `/api/a-share/prices/historical` | 已接入 | [prices](https://fuyao.aicubes.cn/docs/api-reference/prices/) |
| `/api/a-share/prices/historical-batch` | 已接入 | [prices](https://fuyao.aicubes.cn/docs/api-reference/prices/) |
| `/api/a-share/corporate-actions/adjustment-factors` | 已接入 | [corporate-actions](https://fuyao.aicubes.cn/docs/api-reference/corporate-actions/) |
| `/api/a-share/financials/income-statements` | 已接入 | [financials](https://fuyao.aicubes.cn/docs/api-reference/financials/) |
| `/api/a-share/financials/balance-sheets` | 已接入 | [financials](https://fuyao.aicubes.cn/docs/api-reference/financials/) |
| `/api/a-share/financials/cash-flow-statements` | 已接入 | [financials](https://fuyao.aicubes.cn/docs/api-reference/financials/) |
| `/api/a-share/financials/income-statements-batch` | 已接入 | [financials](https://fuyao.aicubes.cn/docs/api-reference/financials/) |
| `/api/a-share/financials/balance-sheets-batch` | 已接入 | [financials](https://fuyao.aicubes.cn/docs/api-reference/financials/) |
| `/api/a-share/financials/cash-flow-statements-batch` | 已接入 | [financials](https://fuyao.aicubes.cn/docs/api-reference/financials/) |
| `/api/a-share/calendar/trading-days` | 已接入 | [calendar](https://fuyao.aicubes.cn/docs/api-reference/calendar/) |
| `/api/a-share/special-data/limit-up-pool` | 已接入 | [limit-up-data](https://fuyao.aicubes.cn/docs/api-reference/limit-up-data/) |
| `/api/a-share/special-data/limit-down-pool` | 已接入 | [limit-up-data](https://fuyao.aicubes.cn/docs/api-reference/limit-up-data/) |
| `/api/a-share/special-data/limit-break-pool` | 已接入 | [limit-up-data](https://fuyao.aicubes.cn/docs/api-reference/limit-up-data/) |
| `/api/a-share/special-data/limit-up-ladder` | 已接入 | [limit-up-data](https://fuyao.aicubes.cn/docs/api-reference/limit-up-data/) |
| `/api/a-share/special-data/skyrocket-list` | 已接入 | [hot-list-data](https://fuyao.aicubes.cn/docs/api-reference/hot-list-data/) |
| `/api/a-share/special-data/hot-stock-list` | 已接入 | [hot-list-data](https://fuyao.aicubes.cn/docs/api-reference/hot-list-data/) |
| `/api/a-share/special-data/hot-stock-list-history` | 已接入 | [hot-list-data](https://fuyao.aicubes.cn/docs/api-reference/hot-list-data/) |
| `/api/a-share/special-data/hot-stock-rank-trend` | 已接入 | [hot-list-data](https://fuyao.aicubes.cn/docs/api-reference/hot-list-data/) |
| `/api/a-share/special-data/anomaly-analysis-list` | 已接入 | [anomaly-analysis](https://fuyao.aicubes.cn/docs/api-reference/anomaly-analysis/) |
| `/api/a-share/special-data/anomaly-analysis-stock` | 已接入 | [anomaly-analysis](https://fuyao.aicubes.cn/docs/api-reference/anomaly-analysis/) |
| `/api/a-share/special-data/dragon-tiger-list` | 已接入 | [dragon-tiger-data](https://fuyao.aicubes.cn/docs/api-reference/dragon-tiger-data/) |
| `/api/a-share/special-data/limit-up-statistics` | 已接入 | [limit-up-statistics](https://fuyao.aicubes.cn/docs/api-reference/limit-up-statistics/) |
| `/api/a-share/special-data/dragon-tiger-stock-institution` | 已接入 | [dragon-tiger-institution](https://fuyao.aicubes.cn/docs/api-reference/dragon-tiger-institution/) |
| `/api/a-share/special-data/dragon-tiger-department-classic-record` | 已接入 | [dragon-tiger-department](https://fuyao.aicubes.cn/docs/api-reference/dragon-tiger-department/) |
| `/api/a-share/special-data/dragon-tiger-department-history` | 已接入 | [dragon-tiger-department](https://fuyao.aicubes.cn/docs/api-reference/dragon-tiger-department/) |
| `/api/a-share/special-data/abnormal-monitor-list` | 已接入 | [abnormal-monitor](https://fuyao.aicubes.cn/docs/api-reference/abnormal-monitor/) |
| `/api/a-share/special-data/auction-stock-opportunities` | 已接入 | [auction-opportunities](https://fuyao.aicubes.cn/docs/api-reference/auction-opportunities/) |
| `/api/a-share/special-data/auction-opportunity-dates` | 已接入 | [auction-opportunities](https://fuyao.aicubes.cn/docs/api-reference/auction-opportunities/) |
| `/api/a-share/special-data/turnover-prediction-snapshot` | 客户端专属 | [turnover-prediction](https://fuyao.aicubes.cn/docs/api-reference/turnover-prediction/) |
| `/api/a-share/special-data/chip-shape-dates` | 客户端专属 | [chip-shape](https://fuyao.aicubes.cn/docs/api-reference/chip-shape/) |
| `/api/a-share/special-data/chip-shape-stocks` | 客户端专属 | [chip-shape](https://fuyao.aicubes.cn/docs/api-reference/chip-shape/) |
| `/api/a-share/ipo/calendar-list` | 已接入 | [a-share-ipo](https://fuyao.aicubes.cn/docs/api-reference/a-share-ipo/) |
| `/api/a-share/auction/snapshot` | 已接入 | [auction](https://fuyao.aicubes.cn/docs/api-reference/auction/) |
| `/api/a-share/auction/short-term-benchmark` | 已接入 | [auction](https://fuyao.aicubes.cn/docs/api-reference/auction/) |
| `/api/a-share/capital-flow/snapshot` | 客户端专属 | [capital-flow](https://fuyao.aicubes.cn/docs/api-reference/capital-flow/) |
| `/api/a-share/capital-flow/historical` | 客户端专属 | [capital-flow](https://fuyao.aicubes.cn/docs/api-reference/capital-flow/) |
| `/api/a-share/capital-flow/intraday` | 客户端专属 | [capital-flow](https://fuyao.aicubes.cn/docs/api-reference/capital-flow/) |
| `/api/a-share/financials/indicators` | 已接入 | [financial-indicators](https://fuyao.aicubes.cn/docs/api-reference/financial-indicators/) |
| `/api/a-share/high-frequency/historical` | 客户端专属 | [high-frequency](https://fuyao.aicubes.cn/docs/api-reference/high-frequency/) |
| `/api/a-share/high-frequency/intraday` | 客户端专属 | [high-frequency](https://fuyao.aicubes.cn/docs/api-reference/high-frequency/) |
| `/api/a-share/valuations/snapshot` | 已接入 | [valuations](https://fuyao.aicubes.cn/docs/api-reference/valuations/) |

### 指数与板块

| REST 路径 | 项目状态 | 文档 |
| --- | --- | --- |
| `/api/a-share-index/catalog/ths-index-list` | 已接入 | [a-share-index](https://fuyao.aicubes.cn/docs/api-reference/a-share-index/) |
| `/api/a-share-index/constituents/ths-stock-list` | 已接入 | [a-share-index](https://fuyao.aicubes.cn/docs/api-reference/a-share-index/) |
| `/api/a-share-index/prices/snapshot` | 已接入 | [a-share-index](https://fuyao.aicubes.cn/docs/api-reference/a-share-index/) |
| `/api/a-share-index/prices/historical` | 已接入 | [a-share-index](https://fuyao.aicubes.cn/docs/api-reference/a-share-index/) |
| `/api/a-share-index/constituents/ths-index-list-by-stock` | 已接入 | [a-share-index](https://fuyao.aicubes.cn/docs/api-reference/a-share-index/) |
| `/api/a-share-index/prices/historical-batch` | 已接入 | [a-share-index](https://fuyao.aicubes.cn/docs/api-reference/a-share-index/) |
| `/api/a-share-index/capital-flow/intraday` | 客户端专属 | [index-capital-flow](https://fuyao.aicubes.cn/docs/api-reference/index-capital-flow/) |
| `/api/a-share-index/baseinfo/new-concepts` | 客户端专属 | [new-concepts](https://fuyao.aicubes.cn/docs/api-reference/new-concepts/) |

### 港股

| REST 路径 | 项目状态 | 文档 |
| --- | --- | --- |
| `/api/hk-share/ipo/application-list` | 已接入 | [hk-share-ipo](https://fuyao.aicubes.cn/docs/api-reference/hk-share-ipo/) |
| `/api/hk-share/ipo/calendar-list` | 已接入 | [hk-share-ipo](https://fuyao.aicubes.cn/docs/api-reference/hk-share-ipo/) |
| `/api/hk-share/ipo/issue-detail` | 已接入 | [hk-share-ipo](https://fuyao.aicubes.cn/docs/api-reference/hk-share-ipo/) |

### 基金

| REST 路径 | 项目状态 | 文档 |
| --- | --- | --- |
| `/api/fund/etf-flow/net-inflow-historical` | 客户端专属 | [etf-net-flow](https://fuyao.aicubes.cn/docs/api-reference/etf-net-flow/) |
| `/api/fund/backtest/result` | 已接入 | [fund-backtest](https://fuyao.aicubes.cn/docs/api-reference/fund-backtest/) |
| `/api/fund/backtest/indicators` | 已接入 | [fund-backtest](https://fuyao.aicubes.cn/docs/api-reference/fund-backtest/) |
| `/api/fund/companies/detail` | 已接入 | [fund-company](https://fuyao.aicubes.cn/docs/api-reference/fund-company/) |
| `/api/fund/corporate-actions/dividends` | 已接入 | [fund-corporate-actions](https://fuyao.aicubes.cn/docs/api-reference/fund-corporate-actions/) |
| `/api/fund/diagnostics/detail` | 已接入 | [fund-diagnostics](https://fuyao.aicubes.cn/docs/api-reference/fund-diagnostics/) |
| `/api/fund/financials/indicators` | 已接入 | [fund-financials](https://fuyao.aicubes.cn/docs/api-reference/fund-financials/) |
| `/api/fund/financials/income-statements` | 已接入 | [fund-financials](https://fuyao.aicubes.cn/docs/api-reference/fund-financials/) |
| `/api/fund/financials/balance-sheets` | 已接入 | [fund-financials](https://fuyao.aicubes.cn/docs/api-reference/fund-financials/) |
| `/api/fund/holders/detail` | 已接入 | [fund-holders](https://fuyao.aicubes.cn/docs/api-reference/fund-holders/) |
| `/api/fund/holders/top` | 已接入 | [fund-holders](https://fuyao.aicubes.cn/docs/api-reference/fund-holders/) |
| `/api/fund/portfolio/holdings` | 已接入 | [fund-holdings](https://fuyao.aicubes.cn/docs/api-reference/fund-holdings/) |
| `/api/fund/managers/investment-style` | 已接入 | [fund-managers](https://fuyao.aicubes.cn/docs/api-reference/fund-managers/) |
| `/api/fund/managers/performance` | 已接入 | [fund-managers](https://fuyao.aicubes.cn/docs/api-reference/fund-managers/) |
| `/api/fund/managers/experience` | 已接入 | [fund-managers](https://fuyao.aicubes.cn/docs/api-reference/fund-managers/) |
| `/api/fund/managers/detail` | 已接入 | [fund-managers](https://fuyao.aicubes.cn/docs/api-reference/fund-managers/) |
| `/api/fund/market/snapshot` | 已接入 | [fund-market](https://fuyao.aicubes.cn/docs/api-reference/fund-market/) |
| `/api/fund/market/historical` | 已接入 | [fund-market](https://fuyao.aicubes.cn/docs/api-reference/fund-market/) |
| `/api/fund/market/historical-batch` | 已接入 | [fund-market](https://fuyao.aicubes.cn/docs/api-reference/fund-market/) |
| `/api/fund/news/article-list` | 已接入 | [fund-news](https://fuyao.aicubes.cn/docs/api-reference/fund-news/) |
| `/api/fund/offerings/list` | 已接入 | [fund-offerings](https://fuyao.aicubes.cn/docs/api-reference/fund-offerings/) |
| `/api/fund/performance/nav` | 已接入 | [fund-performance](https://fuyao.aicubes.cn/docs/api-reference/fund-performance/) |
| `/api/fund/performance/nav-snapshot` | 已接入 | [fund-performance](https://fuyao.aicubes.cn/docs/api-reference/fund-performance/) |
| `/api/fund/performance/returns` | 已接入 | [fund-performance](https://fuyao.aicubes.cn/docs/api-reference/fund-performance/) |
| `/api/fund/performance/indicators-historical` | 已接入 | [fund-performance](https://fuyao.aicubes.cn/docs/api-reference/fund-performance/) |
| `/api/fund/performance/drawdowns` | 已接入 | [fund-performance](https://fuyao.aicubes.cn/docs/api-reference/fund-performance/) |
| `/api/fund/portfolio/stock-history` | 已接入 | [fund-portfolio](https://fuyao.aicubes.cn/docs/api-reference/fund-portfolio/) |
| `/api/fund/portfolio/bond-history` | 已接入 | [fund-portfolio](https://fuyao.aicubes.cn/docs/api-reference/fund-portfolio/) |
| `/api/fund/portfolio/stock-report-dates` | 已接入 | [fund-portfolio](https://fuyao.aicubes.cn/docs/api-reference/fund-portfolio/) |
| `/api/fund/portfolio/bond-report-dates` | 已接入 | [fund-portfolio](https://fuyao.aicubes.cn/docs/api-reference/fund-portfolio/) |
| `/api/fund/portfolio/asset-allocation` | 已接入 | [fund-portfolio](https://fuyao.aicubes.cn/docs/api-reference/fund-portfolio/) |
| `/api/fund/portfolio/industry-allocation` | 已接入 | [fund-portfolio](https://fuyao.aicubes.cn/docs/api-reference/fund-portfolio/) |
| `/api/fund/profile/detail` | 已接入 | [fund-profile](https://fuyao.aicubes.cn/docs/api-reference/fund-profile/) |
| `/api/fund/quota/summary` | 已接入 | [fund-quota](https://fuyao.aicubes.cn/docs/api-reference/fund-quota/) |
| `/api/fund/quota/list` | 已接入 | [fund-quota](https://fuyao.aicubes.cn/docs/api-reference/fund-quota/) |

### 期货

| REST 路径 | 项目状态 | 文档 |
| --- | --- | --- |
| `/api/futures/basis/main-continuous-latest` | 已接入 | [futures-basis](https://fuyao.aicubes.cn/docs/api-reference/futures-basis/) |
| `/api/futures/basis/historical` | 已接入 | [futures-basis](https://fuyao.aicubes.cn/docs/api-reference/futures-basis/) |
| `/api/futures/calendar/trading-schedule` | 已接入 | [futures-calendar](https://fuyao.aicubes.cn/docs/api-reference/futures-calendar/) |
| `/api/futures/contracts/main-continuous-list` | 已接入 | [futures-contracts-extended](https://fuyao.aicubes.cn/docs/api-reference/futures-contracts-extended/) |
| `/api/futures/contracts/main-list` | 已接入 | [futures-contracts-extended](https://fuyao.aicubes.cn/docs/api-reference/futures-contracts-extended/) |
| `/api/futures/contracts/secondary-main-list` | 已接入 | [futures-contracts-extended](https://fuyao.aicubes.cn/docs/api-reference/futures-contracts-extended/) |
| `/api/futures/contracts/commodity-index-list` | 已接入 | [futures-contracts-extended](https://fuyao.aicubes.cn/docs/api-reference/futures-contracts-extended/) |
| `/api/futures/fundamentals/indicators-historical` | 客户端专属 | [futures-fundamentals](https://fuyao.aicubes.cn/docs/api-reference/futures-fundamentals/) |
| `/api/futures/positions/variety-daily` | 已接入 | [futures-positions](https://fuyao.aicubes.cn/docs/api-reference/futures-positions/) |
| `/api/futures/positions/company-variety-daily` | 已接入 | [futures-positions](https://fuyao.aicubes.cn/docs/api-reference/futures-positions/) |
| `/api/futures/positions/contract-daily` | 已接入 | [futures-positions](https://fuyao.aicubes.cn/docs/api-reference/futures-positions/) |
| `/api/futures/positions/contract-historical` | 已接入 | [futures-positions](https://fuyao.aicubes.cn/docs/api-reference/futures-positions/) |
| `/api/futures/positions/company-list` | 已接入 | [futures-positions](https://fuyao.aicubes.cn/docs/api-reference/futures-positions/) |
| `/api/futures/prices/intraday` | 已接入 | [futures-prices](https://fuyao.aicubes.cn/docs/api-reference/futures-prices/) |
| `/api/futures/prices/daily` | 已接入 | [futures-prices](https://fuyao.aicubes.cn/docs/api-reference/futures-prices/) |
| `/api/futures/contracts/detail` | 已接入 | [futures-reference](https://fuyao.aicubes.cn/docs/api-reference/futures-reference/) |
| `/api/futures/contracts/list` | 已接入 | [futures-reference](https://fuyao.aicubes.cn/docs/api-reference/futures-reference/) |
| `/api/futures/calendar/session-timeline` | 已接入 | [futures-session-timeline](https://fuyao.aicubes.cn/docs/api-reference/futures-session-timeline/) |
| `/api/futures/varieties/list` | 已接入 | [futures-varieties](https://fuyao.aicubes.cn/docs/api-reference/futures-varieties/) |
| `/api/futures/variety-plates/list` | 已接入 | [futures-variety-plates](https://fuyao.aicubes.cn/docs/api-reference/futures-variety-plates/) |
| `/api/futures/warehouse-receipts/historical` | 已接入 | [futures-warehouse-receipts](https://fuyao.aicubes.cn/docs/api-reference/futures-warehouse-receipts/) |

### 期权

| REST 路径 | 项目状态 | 文档 |
| --- | --- | --- |
| `/api/options/prices/intraday` | 已接入 | [options-prices](https://fuyao.aicubes.cn/docs/api-reference/options-prices/) |
| `/api/options/prices/daily` | 已接入 | [options-prices](https://fuyao.aicubes.cn/docs/api-reference/options-prices/) |
| `/api/options/contracts/detail` | 已接入 | [options-reference](https://fuyao.aicubes.cn/docs/api-reference/options-reference/) |
| `/api/options/contracts/list` | 已接入 | [options-reference](https://fuyao.aicubes.cn/docs/api-reference/options-reference/) |
| `/api/options/calendar/session-timeline` | 已接入 | [options-session-timeline](https://fuyao.aicubes.cn/docs/api-reference/options-session-timeline/) |
| `/api/options/varieties/list` | 已接入 | [options-varieties](https://fuyao.aicubes.cn/docs/api-reference/options-varieties/) |

### 资讯

| REST 路径 | 项目状态 | 文档 |
| --- | --- | --- |
| `/api/news/anomaly/analysis` | 已接入 | [news-anomaly-analysis](https://fuyao.aicubes.cn/docs/api-reference/news-anomaly-analysis/) |
| `/api/news/article/detail` | 已接入 | [news-article-detail](https://fuyao.aicubes.cn/docs/api-reference/news-article-detail/) |
| `/api/news/events/search` | 客户端专属 | [news-events](https://fuyao.aicubes.cn/docs/api-reference/news-events/) |
| `/api/news/flash/list` | 已接入 | [news-flash](https://fuyao.aicubes.cn/docs/api-reference/news-flash/) |
| `/api/news/flash/refresh` | 已接入 | [news-flash](https://fuyao.aicubes.cn/docs/api-reference/news-flash/) |
| `/api/news/notice/list` | 已接入 | [news-notice](https://fuyao.aicubes.cn/docs/api-reference/news-notice/) |
| `/api/news/notice/detail` | 已接入 | [news-notice](https://fuyao.aicubes.cn/docs/api-reference/news-notice/) |
| `/api/news/stock/timeline-list` | 已接入 | [news-stock-timeline](https://fuyao.aicubes.cn/docs/api-reference/news-stock-timeline/) |
| `/api/news/topic/hot-list` | 已接入 | [news-topics](https://fuyao.aicubes.cn/docs/api-reference/news-topics/) |

### 批量下载

| REST 路径 | 项目状态 | 文档 |
| --- | --- | --- |
| `/api/dump/market-dumps/daily-k/download-url` | 已接入 | [market-dumps](https://fuyao.aicubes.cn/docs/api-reference/market-dumps/) |
| `/api/dump/market-dumps/daily-k-10d/download-url` | 已接入 | [market-dumps](https://fuyao.aicubes.cn/docs/api-reference/market-dumps/) |
| `/api/dump/market-dumps/adjustment-factors/download-url` | 已接入 | [market-dumps](https://fuyao.aicubes.cn/docs/api-reference/market-dumps/) |

## 联测

单元测试使用按官方响应结构编写的样例。运行 `npm run test:data` 可顺序检查标的检索、代码表、数据类别和可用的详情链接。未配置扶摇密钥时，案例个股和指数由东方财富提供真实日线。

来源为 [REST 接口总览](https://fuyao.aicubes.cn/docs/api-reference/overview/) 与 [官方文档全文](https://fuyao.aicubes.cn/llms-full.txt)。

数据导出字段及相关业务错误码另见 [扶摇官方导出契约](https://github.com/HiThink-Tech/Financial-API/blob/main/docs/api/endpoints-market-dumps.md)。
