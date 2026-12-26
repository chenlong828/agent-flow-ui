---
layer: plan
module: global
status: current
updated: 2026-12-26
---

# 路线图

## 里程碑

| 里程碑 | 内容 | 状态 | 关联 |
|---|---|---|---|
| M1 | 12 页高保真原型（列表/编辑器/四类资产/实例/看板/工作区/Key） | 已完成（追溯 + 场景验证） | `requirements/REQ-0002..0011`、`design/scenarios/`、`design/components/` 各规格 |
| M2 | 全局外壳交互（用户区显示与下拉菜单） | 已完成 | `REQ-0001` / `SCN-0001` |
| M3 | 开放问题裁定：OQ-1~OQ-6 逐条转需求或决策 | 待排 | `plan/open-questions.md` |
| M4 | 组件基线与门禁（方案 A）：11 个业务模块卡、architecture 现行真相、check-docs 增强 | 已完成 | `history/works/2026-10-23-component-baseline/` |
| M5 | B1 四类资产同源接入：`CMP-bff` + 四页 live（读/写/聚合/乐观锁） | 已完成（BFF 9/9 当时基线、M1 40/40、live 读写 4/4） | `REQ-0012` / `SCN-0012` / `history/works/2026-10-25-b1-integration/` |
| M6 | Skill 契约 v2 展示端适配：`description` 合并 + API-31 全文 200/304 | 已完成（BFF 10/10、M1 40/40 + SCN-0013 6/6、live 读写 4/4） | `REQ-0013` / `SCN-0013` / `history/works/2026-10-26-skill-contract-v2/` |
| M7 | Skill 专门页与 Milkdown 渲染：列表 + 独立页 + 正文只读渲染 | 已完成 | `REQ-0014` / `SCN-0014` / `SCN-0015` / `history/works/2026-10-26-skill-detail-page/` |
| M8 | Skill 包形态重构：`SKILL.md` + `scripts/`/`references/`、草稿编辑、整包下载（对齐 B1 v1 契约） | 施工中（05/06/07 已落代码，08 验证中） | `REQ-0015` / `SCN-0016` / `SCN-0017` / `works/2026-10-27-skill-package/` |
| M9 | 前端全站 ESM 与测试栈迁移：13 页 + Node 侧 `type:module`、Playwright 场景、删除 jsdom | 已完成（2026-10-30；49/49、BFF 12/12、引擎 45/45 + 29/29） | `history/decisions/2026-10-30-frontend-esm.md` / `history/works/2026-10-30-frontend-esm/` |
| M10 | 工作流两页同源接入（B3）：列表 + 编辑器、`workflow/data` 唯一写入口、手动保存与严格校验 | 已完成（2026-10-30；24 纯逻辑 + SCN-0018 14/14 + SCN-0019 11/11；真实 B3 读写） | `REQ-0016` / `REQ-0017` / `SCN-0018` / `SCN-0019` / `works/2026-10-30-workflow-ui/` |
| M11 | 运行实例 live（B4）：列表/详情/发起运行/终止/人工确认/会话日志；工作流编辑器对齐七类节点 | 已完成（2026-11-12；SCN-0004 5/5、M1 49/49、13 页冒烟、真实后端发起/终止） | `REQ-0019` / `REQ-0017` / `SCN-0004` / `history/works/2026-11-12-run-live-integration/` |
| M12 | MOCK 演示页临时关闭：导航隐藏 + 直达占位页 + `?demo=1` 演示模式 | 已完成（2026-11-12；SCN-0020 22/22、M1 50/50、13 页冒烟、`npm test` 通过） | `REQ-0018` / `SCN-0020` / `history/works/2026-11-12-mock-pages-off/` |
| M13 | 真实专家与 Skill 内容提取（旁路）：16 专家 / 30 Skill 入 B1；执行 `catalog.md`、`import-plan.md` | 主体完成（2026-11-02；S4 工作流 9 条、4 工具、4 类知识未做，另立工序） | `history/works/2026-11-01-expert-skill-extraction/` |
| M14 | 节点详情交互统一：双击 90% 弹层，移除右侧抽屉/面板与节点消息二次全屏 | 已完成（2026-11-17；SCN-0019 24/24、SCN-0004 5/5、`npm test` 通过） | `REQ-0020` / `SCN-0019` / `SCN-0004` / `history/works/2026-11-17-node-detail-modal/` |
| M15 | 运行节点多轮历史：按 `visit` 保留全部轮次，弹层轮次 Tab 查看最新与历史；历史轮只读、日志按轮下载 | 已完成（2026-11-17；SCN-0004 6/6、`npm test` 通过） | `REQ-0021` / `SCN-0004` / `history/works/2026-11-17-run-node-history/` |
| M16 | 运行节点观测：文件与执行会话 Tab（`API-48`–`53`）、BFF 流式、页头任务文件入口 | 已完成（2026-11-18；SCN-0021 6/6、BFF 16/16、真实 run 文件/会话/raw 走查） | `REQ-0022` / `SCN-0021` / `history/works/2026-11-18-node-observability/` |
| M17 | 执行会话概览与事件筛选：统计卡、分页、筛选/搜索、工具调用合并 | 已完成（2026-11-18；SCN-0021 7/7、真实 217 条会话走查） | `REQ-0023` / `SCN-0021` / `history/works/2026-11-18-session-overview/` |
| M18 | rich 事件归一化：preview/rich 统一模型、`toolCallId` 配对与 `tool.durationMs` | 已完成（2026-11-18；SCN-0021 7/7、真实运行 `01a1ebf5…` 实时走查） | 旁路 / `SCN-0021` / `history/works/2026-11-18-rich-normalize/` |
| M19 | 发起运行工作区路径历史：按 `clientId` 存最近 10 条，下拉选择与单条删除 | 已完成（2026-11-18；SCN-0004 8/8） | `REQ-0024` / `SCN-0004` / `history/works/2026-11-18-launch-workspace-history/` |
| M20 | 超时节点继续执行：`waiting_resume` 状态、等待横幅/节点继续卡、续跑端点与 409/503 处理 | 已完成（2026-11-18；SCN-0004 11/11、M1 58/58） | `REQ-0025` / `SCN-0004` / `history/works/2026-11-18-run-timeout-resume-ui/` |
| M21 | 执行中确认点：按 `RunNodeView.verdict.kind` 渲染 MCP 确认卡、选项/补充说明拼接与防重 | 已完成（2026-11-18；SCN-0022 8/8、SCN-0004 11/11） | `REQ-0026` / `SCN-0022` / `history/works/2026-11-18-run-confirmation-point/` |
| M22 | 资产删除后的运行快照：RunDetail.graph/workflowName、expertName、删除弹窗与 409 run 引用提示 | 已完成（2026-11-18；SCN-0004 16/16、M1 71/71） | `REQ-0027` / `SCN-0004` / `history/works/2026-11-18-run-asset-snapshot/` |
| M23 | 运行轨迹图与编辑器画布同源：共享连线几何、箭头/回退标签、按保存视口渲染 | 已完成（2026-11-19；SCN-0023 4/4、SCN-0019 24/24、SCN-0004 16/16、SCN-0022 8/8） | `REQ-0028` / `SCN-0023` / `history/works/2026-11-19-run-canvas-parity/` |
| M24 | 发起运行图片初始资料（提交时上传）：本地暂存/校验、提交时上传绑定、失败回滚、详情缩略图 | 已完成（2026-11-19；SCN-0024 6/6、SCN-0004 16/16、`npm run test:gate` 通过） | `REQ-0029` / `SCN-0024` / `history/works/2026-11-19-run-start-images/` |
| M25 | 专家管理按工作流整体导入/导出：接 `API-59`/`API-60`，一次一条工作流导出专家与 Skill 包，导入后留在本页展示结果；BFF 导入上限 512 MiB 文件 | 已完成（2026-12-08；SCN-0027 5/5、SCN-0026 5/5、gate 通过、真实 3101 导出 38 KB zip） | `REQ-0033` / `SCN-0027` / `history/works/2026-12-08-expert-bundle/` |
| M26 | 发起运行记住最近选择：工作流按最近使用排序并默认选中、工作区路径默认带出最近一条、启动意图可勾选记录并回填；三键存 localStorage | 已完成（2026-12-10；SCN-0004 18/18、`tests/shared` 8/8） | `REQ-0035` / `SCN-0004` |
| M27 | 运行实例隐藏已结束运行：单条/批量隐藏、「显示已隐藏」与取消隐藏、详情「已隐藏」标签；隐藏只改可见性 | 已完成（2026-12-10；SCN-0004 22/22、`tests/shared` 38/38） | `REQ-0036` / `SCN-0004` / `history/works/2026-12-10-run-visibility/` |
| M28 | 运行节点专家/最初请求/提示词可见性与观测密度：专家 Tab + Skill 只读叠层、`intentMarkdown`、历次提示词调试、文件绝对路径、会话概览紧凑化 | 已完成（2026-12-11；SCN-0021 13/13、`tests/shared` 6/6、style/docs 门禁通过） | `REQ-0037` / `SCN-0021` / `history/works/2026-12-11-run-node-expert-request/` |
| M29 | 运行任务文件全窗口阅读：节点文件 Tab 与页头任务文件共用，100% 视口、列表可折叠、Esc 只退阅读层 | 已完成（2026-12-11；SCN-0021 15/15） | `REQ-0038` / `SCN-0021` / `history/works/2026-12-11-run-file-reader/` |
| M30 | 运行列表提交内容摘要与两行条目：消费 `RunSummary.intentPreview`，首行摘要、次行元信息与操作；操作按钮换行不裁切，全选移入工具条 | 已完成（2026-12-19；SCN-0004 26/26、真实 dev 列表走查通过） | `REQ-0039` / `SCN-0004` / `history/works/2026-12-18-run-list-intent-preview/` |
| M31 | 客户端节点绑定与工作区管理：节点独立详情、client 绑定、live 工作区注册与目录浏览、发起运行已登记工作区选择 | 已完成（2026-12-20；SCN-0028 5/5、SCN-0029 5/5、SCN-0030 4/4、`npm test` 通过；真实 dev 环境走查通过并清理） | `REQ-0040` / `REQ-0041` / `SCN-0028`–`SCN-0030` / `history/works/2026-12-19-client-workspaces/` |

| M32 | 同工作区多运行排队与人工等待调度（UI）：`queued` 活动态、排队横幅与轮询、确认/续跑排队提示、`waiting_resume` 文案更新与旧 `run_conflict` 映射移除 | 已完成（2026-12-22；SCN-0004 32/32、`tests/shared` 7/7、`npm run test:gate` 通过） | `REQ-0042` / `SCN-0004` / `history/works/2026-12-22-workspace-run-scheduling/` |
| M33 | 文件预览代码高亮、行号与 Mermaid：共享预览增强、运行文件与客户端工作区接入、highlight.js/mermaid 依赖准入 | 已完成（2026-12-22；SCN-0021 17/17、SCN-0029 7/7、依赖/文档/场景门禁通过） | `REQ-0043` / `SCN-0021` / `SCN-0029` / `history/works/2026-12-22-file-preview-rendering/` |
| M34 | 文件预览图片原始字节接入：BFF 图片 raw 流式、数据层 `fileRawUrl`、共享图片预览与两端宿主、`API-69`/`API-70` 错误诊断 | 已完成（2026-12-23；SCN-0021 19/19、SCN-0029 9/9、`tests/bff` 19/19、`test:gate` 通过；真实 dev `API-70`→BFF→UI 图片走查通过） | `REQ-0044` / `SCN-0021` / `SCN-0029` / `history/works/2026-12-23-image-preview-ui/` |
| M35 | 文件预览下载当前文件：文本/图片下载、二进制与截断禁用、按钮进入普通/全屏阅读文件头 | 已完成（2026-12-23；SCN-0021 21/21、SCN-0029 11/11、真实 dev 文本/图片下载走查通过） | `REQ-0046` / `SCN-0021` / `SCN-0029` / `history/works/2026-12-23-file-preview-download/` |

| M36 | 工作区运行队列页：按工作区请求 `running + queued` 真实顺序，`running` 置顶、`queued` 编号，运行/排队均可勾选或行内终止；轮询、入口与失败重试 | 已完成（2026-12-23；SCN-0031 6/6、SCN-0004 32/32、client-workspaces 20/20、scenarios 118/118、smoke 17/17、test:gate 通过） | `REQ-0045` / `SCN-0031` / `history/works/2026-12-23-workspace-run-queue/` |

| M37 | 计划任务与定时触发器 UI（旧模型，已被 M39 按新版交接重做）：触发器/计划任务两个一级入口、两行条目、五种周期、计划任务详情与执行记录 | 已完成（初版 2026-12-26；旧 `scheduled-tasks` 模型已被重写） | `REQ-0047` / `SCN-0032`–`SCN-0034` / `history/works/2026-12-26-scheduled-tasks-ui/` |
| M38 | 运行与运营入口调整：工作区移入运行与运营、运行队列提升一级入口；工作区/运行队列默认选可用客户端，运行队列默认首个已登记工作区 | 已完成（2026-12-26；SCN-0035 4/4、SCN-0031 7/7、SCN-0029 11/11、mock-pages 22/22、smoke 20/20、npm test 通过） | `REQ-0048` / `SCN-0035` / `history/works/2026-12-26-workspace-run-queue-entry/` |
| M39 | 预定义任务与触发器任务绑定 UI 重做：预定义任务定义（无 trigger/enabled）、触发器详情绑定区、多选绑定弹窗、独立绑定详情与执行记录/立即执行、`predefined_task`/`trigger` 引用、旧 scheduled-tasks 移除 | 已完成（2026-12-26；SCN-0032 7/7、SCN-0033 9/9、SCN-0034 9/9、schedule-data 11/11、schedule-model 10/10、smoke 22/22、npm test 通过） | `REQ-0047` / `SCN-0032`–`SCN-0034` / `history/works/2026-12-26-predefined-task-binding-ui/` |

> **M1 追溯与验收（2026-10-23 用户要求）**：10 个页面组件已补 `REQ-0002..0011` + M1 场景，组件 frontmatter 反查、`check-docs` 强制。`tools/verify-m1-scenarios.js` 覆盖 10 场景 × 3 正 1 反，40/40 通过；SCN 转 `verified`、REQ 转 `delivered`，R7/R10 关闭。详见 `history/works/2026-10-23-m1-scenario-verification/result.md`。

## 候选批次（未排期）

| 批次 | 内容 | 前置/依据 | 规模 |
|---|---|---|---|
| B1 | 列表分页统一：运行实例 / 工具 / Skill 库 → 专家 / Harness → 工作流换统一分页器 | `OQ-9` 裁定；提案见 `works/2026-11-12-list-pagination-proposal/proposal.md` | 5 个 `change` + 2 个 `verify`（分批验收） |
| B2 | MOCK 三页 live 化或解禁（效能看板 / 工作区 / Key） | 后端 B2/B4 对应能力就绪后再评估；解禁只需去掉 `mockOnly` 与门禁 | 待估 |

> 分页（B1）由用户 2026-11-12 明确「暂时不增加，以后再做」：需求已整理为提案，进入候选批次与 OQ-9，裁定后再转 REQ/SCN 并排期；裁定前不新增分页代码。

## 工序与依赖

- 一个 REQ 同一时刻只允许一个在飞工序；开工即在 `works/` 建目录并写 brief（引 REQ ID）。
- M3 的每条裁定先落需求卡，再排工序；裁定前不新增页面。
- 无用户旅程的文档/债务活走旁路，不进 `requirements/`。

## 当前在飞

- `works/2026-10-27-skill-package`：Skill 包形态重构（`REQ-0015`；对齐 B1 v1 契约，施工中）。
- `works/2026-10-30-workflow-ui`：工作流两页同源接入（`REQ-0016` / `REQ-0017`；实现、fake + 真实写路径与文档已收口，存量测试数据清理待确认）。
- `works/2026-11-12-list-pagination-proposal`：列表分页统一提案（旁路，待裁；无代码改动，裁定后转 REQ/SCN）。
