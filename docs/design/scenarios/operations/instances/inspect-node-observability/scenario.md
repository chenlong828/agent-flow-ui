---
layer: design
module: instances
status: verified
flow: inspect-node-observability
scenario: SCN-0021
execution: playwright
updated: 2026-12-23
---

# SCN-0021 运行节点文件与执行会话审查

> 需求：`REQ-0022` / `REQ-0037` / `REQ-0038` / `REQ-0043` / `REQ-0044` / `REQ-0046`；上下游契约：orchestrator `API-48`–`API-53`、`API-62`、`API-69`、`RunSessionRichEvent`、`RunDetail.intentMarkdown`、`RunNodePromptList`。

## 入口

- `CMP-instances/assets/js/pages/instance-detail.js#init`
- `CMP-instances/pages/instance-detail.html?id=<runId>`
- `CMP-instances/assets/js/run/views/expert.js#mountRunExpert`（`CMP-instances` 内部视图）
- `CMP-run-files/assets/js/run/views/files.js#mountRunFiles`
- `CMP-run-session/assets/js/run/views/session.js#mountRunSession`
- `CMP-run-data/assets/js/run/data.js#createRunData`
- `CMP-skills/assets/js/pages/skill-panel-modal.js#openSkillPanelModal`（`SKPM.open`）
- `CMP-bff/bff/index.js#handle`（SSE/raw 流式转发）

## 运行序

1. 打开运行详情 `GET /runs/{id}`；页头出现「任务文件」按钮。点击后打开 90% 弹层，`CMP-run-files` 以 `root=task-space`、`path=''` 调 `GET /runs/{id}/files`，列出目录与文件；文件栏显示由 `RunDetail.taskSpacePath` 拼出的当前目录绝对路径。
2. 双击轨迹图节点：90% 弹层出现「概要 / 专家 / 文件 / 执行会话 / 会话日志」五个 Tab；默认概要。
3. 切到「专家」：专家卡显示当前节点绑定专家（`RunNodeView.expertName` 快照名优先，详情取 `GET /experts/{id}`）的角色、性格、职责与 Skill 装配顺序；Skill 行打开共享 Skill 面板的 `readOnly` 查看态（`DF.modal` 叠层，无编辑入口）；同一 Tab 显示 `RunDetail.intentMarkdown` 的最初请求；默认折叠的「调试 · 节点提示词」展开时懒加载 `GET /runs/{id}/nodes/{nodeId}/prompts`，按 `visit` 与下发时间展示全部 prompt（同一轮确认续跑的多条也逐条展示）。
4. 文件 Tab 复用同一个 `CMP-run-files` 视图；根可切 `task-space`/`workspace`，面包屑可回上级；目录懒加载；文件经 `GET /runs/{id}/files/content` 预览；当前目录绝对路径随根与目录切换更新，根路径缺失时显示不可用。
5. 文件预览：`.md`/`text/markdown` 用 `renderMarkdown`（其中 `mermaid` 围栏先输出带源码的占位容器，再由共享预览增强异步渲染）；`.mmd`/`.mermaid` 文件直接进入同一 Mermaid 渲染容器；其他文本用带行号栏的 `<pre>` 并显示语言标签，已知语言由按需加载的 highlight.js 高亮，未知语言/纯文本维持原文；加载或语法失败时保留源码并显示错误，不阻塞预览；受支持图片（PNG/JPEG/GIF/WebP/BMP/AVIF，按扩展名/contentType 识别）用同源 `API-69` raw URL 通过 `<img>` 直接加载，图片加载/解码失败通过一次错误响应诊断显示类型不支持、超限、能力缺失、文件不存在等文案；`reason=binary|too_large` 的非图片文件显示原因与大小；`truncated` 显示截断提示；文件头「下载」按钮可下载当前文本/Markdown/代码/Mermaid（使用已读取内容）与受支持图片（点击时 fetch raw URL 原字节），非图片二进制与截断文本按钮禁用并说明原因，图片下载失败只显示 Toast 不产生错误文件；`400 path_escape` 回根目录并提示；文件只读，无编辑/上传/删除入口。有可读内容的文本/Markdown 在文件工具条显示「全屏阅读」：点击后所在弹层切为 100% 视口（保留标题与右上关闭，隐藏轮次/确认卡/Tab/页脚），左侧文件列表保留且可「折叠/展开」，预览按比例保持滚动位置；全窗口内可继续切根、进目录、换文件，Esc 或「退出全屏」只退出阅读模式并回到原弹层；图片不在本次全屏阅读范围内。
6. 切到「执行会话」：`GET /runs/{id}/nodes/{nodeId}/session?visit=<n>` 取状态、cwd、起止时间、事件数、归档状态；`GET .../session/events?visit=&limit=200` 取历史事件并按 seq 升序展示；会话仍为 `running` 时用 `EventSource` 打开 `GET .../session/events/stream?visit=`，`snapshot` 合并、`event` 追加、`heartbeat` 忽略、`end` 关闭；`session_archive_not_ready` 时 raw 只显示不可下载；归档就绪后给 `GET .../session/raw?visit=` 下载链接。概览六项（时长/事件/工具/Token/思考/归档）宽屏单行、窄屏按列换行，六项始终可见。
7. 轮次切换：历史轮只读；执行会话按 `visit` 重新取数与建流，文件不随轮次变化；专家 Tab 不重建，调试区包含该节点全部轮次的下发。5s 轮询只刷新概要与确认卡；停留在专家/文件/执行会话 Tab 时不重建面板、不重开 EventSource，选中目录/文件与事件滚动位置保持。
8. 关闭弹层 / 切走执行会话 Tab / 切轮次 / 页面卸载：`unmount` 关闭 EventSource、中止在飞请求、清理定时器；专家/文件视图停止后续渲染。文件视图在卸载前先退出全窗口阅读并恢复宿主弹层尺寸与页面滚动。页头「任务文件」弹层关闭同样 `unmount`。

失败路径：

- `404 session_not_linked`：执行会话显示「该节点结果未关联会话」，文件 Tab 与页头任务文件仍可用；不重试。
- `503`/`504 client_observability_*`：显示「执行节点观测面不可用」或「执行节点未响应」，提供重试；不阻塞 run 轮询。提示词接口失败同样显示错误与「重试」，不自动重试。
- `404` 专家详情：只显示 `RunNodeView.expertName` 快照名与「专家已删除」，不回显裸 UUID；Skill 组合显示不可用。
- `RunDetail.intentMarkdown` 缺失（旧后端）：显示「当前后端未返回最初请求」，不读 `intent.md` 兜底。
- `RunDetail.taskSpacePath`/`workspacePath` 缺失：文件栏显示绝对路径不可用，不猜路径。
- `410 run_gone`：显示「运行记录已清理」，不重试。
- `409 session_archive_not_ready`：raw 显示「归档未完成」，稍后刷新。
- `400 path_escape`：文件视图回根目录并提示路径非法。
- Mermaid 语法错误或高亮/Mermaid 依赖加载失败：保留源码并在预览内显示错误或降级提示，不抛页面错误、不清空文件头、不影响再次选择其他文件。
- 图片 raw 失败：`415` 显示「不支持的图片格式」，`413` 显示「图片超过 8 MiB 预览上限」，`404` 显示「图片文件不存在或已被移除」，`409 client_unsupported` 显示执行节点需升级/未连接，`403` 显示无权限或工作区文件面未开启；错误不阻塞文件列表与其他文件预览，不自动重试。图片下载失败只显示 Toast，不生成错误文件。
- 文件为二进制/超大/无内容或尚未选中：不显示「全屏阅读」入口；宿主未提供全窗口回调时也不显示。全窗口进出只切布局，不重取目录或文件；在阅读层内按 Esc 只退出阅读模式，不关闭节点弹层。
- 任何响应/DOM 不出现 `sessionId`/`attemptId`；页面只请求同源 3000，不直连 3100/client。

## 不可变引用

- `API-48`–`API-53`、`API-62`、`API-69` 路径、查询参数、DTO 与错误码（orchestrator `http-gateway/spec.md` §4.1.1）；`API-69` 返回图片原始字节，不新增 JSON DTO。
- `RunSessionRichEvent` 的 `seq/ts/kind/event/message/data` 展示口径；SSE `snapshot/event/heartbeat/end` 事件名。
- `RunNodePromptList` 的 `visit/taskId/attempt/state/prompt/createdAt/dispatchedAt/finishedAt` 与「按 visit、同 visit 按 createdAt 升序」口径；`prompt` 为下发原文，不重新组装。
- `RunDetail.intentMarkdown` 为启动诉求原文，与首节点 prompt 使用同一份内容。
- `CMP-run-data` 的只读方法签名与错误归一；不缓存 run/session/prompt。
- `CMP-run-files` 的取数、只读语义与 `getState()`；全窗口阅读不新增接口，不改变文件 DTO 与宿主 Tab 顺序；代码高亮/Mermaid 只消费现有 `content`，图片与图片下载只消费 `API-69` raw URL；文本下载只消费已读取的完整 `content`；不新增下载接口、不伪造截断/二进制下载。
- `DF.modal`（`size:'screen'` 90% 弹层、`stack` 叠层）、`DF.esc/fmtBytes/fmtClock/icon/tag`、`shared/markdown.js#renderMarkdown`。
- `CMP-skills` 的 `SKPM.open({ readOnly, stack })`；查看态不写草稿。
- `CMP-bff` 透明转发：不改 DTO、不做缓存/重试/DTO 映射。

## 测试

执行层：Playwright WebKit + 本地静态 HTTP + fake B1 文件/会话/专家/提示词夹具 + `window.EventSource` 替身（记录实例、close 与事件注入）；真实 run 走 `debug-runbook.md`。可执行：`node tools/verify-node-observability.js`。最近一次执行：2026-12-23，21/21 通过。

| ID | 类型 | 断言 | 对应脚本 |
|---|---|---|---|
| SCN-0021-T1 | 正 | 页头「任务文件」打开 90% 弹层并列出 task-space 根目录（`intent.md` 可见）；双击节点弹层出现五个 Tab；文件 Tab 可切 `workspace` 根、面包屑回上级；`.md` 按 Markdown 渲染 | `tools/verify-node-observability.js#scn0021T1` |
| SCN-0021-T2 | 正 | 代码文件以带行号栏的 `<pre>` 展示并带语言标签；二进制文件显示原因与大小；`truncated` 显示截断提示；目录懒加载与选中文件在切换到其他 Tab 再切回后保持 | `tools/verify-node-observability.js#scn0021T2` |
| SCN-0021-T3 | 正 | 执行会话显示状态/cwd/事件数/归档状态且无 `sessionId`；历史事件按 seq 展示；EventSource 的 rich `snapshot`（`kind/tool/usage/text`）经归一化后进入统计、筛选与工具合并；`end` 后关闭；raw 链接指向 `/session/raw?visit=1` | `tools/verify-node-observability.js#scn0021T3` |
| SCN-0021-T4 | 正 | 5s 轮询后文件 Tab 选中路径不重置、执行会话 EventSource 不重建；切走执行会话 Tab 与关闭弹层均调用 `close()` | `tools/verify-node-observability.js#scn0021T4` |
| SCN-0021-T5 | 反 | confirm 节点 `404 session_not_linked` 显示「未关联会话」且文件可用；文件接口 `503 client_observability_unavailable` 显示观测面不可用与重试；DOM 与请求均不含 `sessionId`/`attemptId` | `tools/verify-node-observability.js#scn0021T5` |
| SCN-0021-T6 | 正 | 多轮节点从第 2 轮切到第 1 轮时关闭旧 EventSource、按 `visit=1` 重载会话（历史轮已结束不建流），切回第 2 轮新建 `visit=2` 流 | `tools/verify-node-observability.js#scn0021T6` |
| SCN-0021-T7 | 正 | 217 条事件分页载入并显示概览（217 / 工具 66 / Token 116,257）；默认活动视图 72 行（66 次工具合并）；多选加「用量」114 行、再加「思考」151 行（全部预设高亮）；回活动预设 72 行；关「工具」6 行；搜索 `bash` 只留工具行 | `tools/verify-node-observability.js#scn0021T7` |
| SCN-0021-T8 | 正 | 选中「活动 + 用量」后写入 `localStorage.df-run-session-filter`；刷新后仍为 114 行且用量 chip 高亮；非法 JSON 与未知类别均回落「活动」72 行 | `tools/verify-node-observability.js#scn0021T8` |
| SCN-0021-T9 | 正 | 专家 Tab 显示专家名/角色/Skill 装配顺序与 `intentMarkdown` 最初请求；点 Skill 打开共享面板 `readOnly` 查看态（无编辑入口、叠在节点弹层上），关闭后节点弹层与专家 Tab 保持 | `tools/verify-node-observability.js#scn0021T9` |
| SCN-0021-T10 | 正 | 调试区默认折叠且不请求提示词；展开后按 `visit`、同轮按 `createdAt` 展示 3 条（第 1 轮 2 次、第 2 轮 1 次）原文；点刷新重新请求；无 `sessionId`/`attemptId` | `tools/verify-node-observability.js#scn0021T10` |
| SCN-0021-T11 | 正 | 页头任务文件与节点文件 Tab 显示 task-space 绝对路径；进入 `src` 后追加 `/src`；切 `workspace` 后显示 `workspacePath` | `tools/verify-node-observability.js#scn0021T11` |
| SCN-0021-T12 | 正 | 1440 宽屏概览六项单行（概览 ≤80px、事件区 ≥380px）；1024 窄屏六项仍全部可见（概览 ≤150px、事件区 ≥220px） | `tools/verify-node-observability.js#scn0021T12` |
| SCN-0021-T13 | 反 | 提示词接口 503 显示错误与重试，重试后成功；专家详情 404 只显示快照名与「专家已删除」、不回显裸 UUID，Skill 组合不可用 | `tools/verify-node-observability.js#scn0021T13` |
| SCN-0021-T14 | 正 | 节点文件 Tab 的全窗口阅读：100% 视口、滚动比例保持、列表折叠/展开、全窗口内换文件、Esc 只退阅读层、退出后目录与选中文件保持 | `tools/verify-node-observability.js#scn0021T14` |
| SCN-0021-T15 | 反 | 二进制/未选中文件无入口；页头「任务文件」可全窗口且不重取目录；关闭弹层清理阅读态并恢复页面滚动 | `tools/verify-node-observability.js#scn0021T15` |
| SCN-0021-T16 | 正 | 代码文件显示 hljs 高亮与行号；Markdown `mermaid` 围栏与独立 `.mmd` 文件渲染 SVG，Markdown 代码块高亮 | `tools/verify-node-observability.js#scn0021T16` |
| SCN-0021-T17 | 反 | Mermaid 语法错误保留源码并显示错误且不留下 SVG；纯文本预览不因高亮库加载而报错 | `tools/verify-node-observability.js#scn0021T17` |
| SCN-0021-T18 | 正 | 真实 2×2 PNG 通过 `API-69` raw URL 在 `<img>` 中展示（naturalWidth 2），不进入全屏阅读 | `tools/verify-node-observability.js#scn0021T18` |
| SCN-0021-T19 | 反 | 图片 415/413/409/404 分别显示错误文案，失败后其他图片仍可预览 | `tools/verify-node-observability.js#scn0021T19` |
| SCN-0021-T20 | 正 | 当前 Markdown 文本与图片可下载，文件名正确且字节/内容一致 | `tools/verify-node-observability.js#scn0021T20` |
| SCN-0021-T21 | 反 | 二进制/截断文件下载按钮禁用；无效图片下载报错且不产生文件 | `tools/verify-node-observability.js#scn0021T21` |
