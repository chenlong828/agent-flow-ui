---
layer: design
module: run-files
component: CMP-run-files
requirement: REQ-0022
scenario: SCN-0021
status: active
updated: 2026-12-23
---

# 运行任务文件（只读）

> 导航：运行与运营 / 运行实例 → 节点弹层文件 Tab | 形态：L2 只读视图（无独立页面） | 前置：`design/components/run-data/spec.md`、`design/components/instances/spec.md`

## 0 模块卡

- 状态：active（2026-11-18 随 `REQ-0022` 实现；2026-12-11 随 `REQ-0038` 增加全窗口阅读；2026-12-22 随 `REQ-0043` 增加代码高亮、行号与 Mermaid 渲染；2026-12-23 随 `REQ-0044` 接入 `API-69` 图片预览，随 `REQ-0046` 增加当前文件下载）
- 单元 / 层：组件 / L2 页面视图
- 业务价值：运行观察者要在运行详情内直接确认 task-space/workspace 产物是否存在、内容是否正确；没有它，只能下载会话日志或回到执行机找文件。长产物在 90% 弹层里被文件列表与页头挤压，没有全窗口阅读时只能反复滚动。
- 负责 / 不负责：负责根切换（`task-space`/`workspace`）、面包屑、当前目录绝对路径展示、目录懒加载、文件只读预览（Markdown、代码高亮与行号、Mermaid、受支持图片）、下载当前可完整读取的文本/图片、全窗口阅读（100% 宿主席位、列表折叠、滚动位置保持）、加载/空/错误态与 `path_escape` 回根；不负责取数端点、run 状态机、文件编辑/上传/删除、终端、非图片二进制预览（二进制只显示原因与大小）、二进制/截断文本下载、图片全屏阅读、浏览器原生 Fullscreen API、宿主席位尺寸与弹层关闭。
- 内部逻辑：`mountRunFiles` 建一次壳；`listFiles` 列当前目录，目录点击下钻、文件点击 `readFile`；`.md`/`text/markdown` 用 `renderMarkdown`（`mermaid` 围栏输出源码占位），`.mmd`/`.mermaid` 直接输出 Mermaid 占位，其他文本输出带行号栏的 `.rf-code`，受支持图片经 `fileRawUrl` 输出 `<img>` 占位；每次渲染后调用 `enhanceFilePreview(preview, { file, imageUrl })`，按需加载 highlight.js / mermaid 并替换占位，图片由浏览器直接加载，失败时一次错误响应诊断，失败保留源码或显示图片错误态，不阻塞预览；文件头按 `canDownload` 决定「下载」按钮：文本使用完整 `content`，图片点击时 fetch raw URL，`binary`/`truncated`/`too_large` 禁用并给出 title 原因；`reason=binary|too_large` 的图片会先进入图片分支，其他二进制显示原因与大小；`truncated` 显示截断提示；每次新请求 abort 旧请求；每次 `renderBar` 用 `roots[root]` 与相对 `path` 拼出当前目录绝对路径（去重首尾 `/`），根缺失时显示不可用；`unmount` abort 在飞请求并清空 DOM。有可读内容且宿主传入 `onFullModeChange` 时，工具条显示「全屏阅读」：进入时回调宿主把弹层置为 100% 视口，视图加 `in-reader`、显示「折叠文件列表 / 退出全屏」、锁定页面滚动、注册捕获阶段 Esc；列表折叠只加 `rf-nolist`，不改目录；进出前后按 `scrollTop / (scrollHeight - clientHeight)` 保存/恢复预览阅读位置，切根/目录/文件仍只走既有请求；Esc 或「退出全屏」回调宿主还原并移除 `in-reader`，不关闭宿主弹层。
- 数据所有权：无持久化；只持有当前 `root/path/selected` 视图态（经 `getState()` 交还页面保存）与 `fullMode` / `readerListCollapsed` 阅读态（仅当前挂载实例内存，切 Tab/重挂载复位为展开）；业务数据仍由后端拥有，本组件不缓存。
- 公开契约：`mountRunFiles(container, { runId, root = 'task-space', path = '', selectedPath, roots, onFullModeChange }) -> { unmount(), getState() }`；`roots` 为 `{ 'task-space': string, workspace: string }`，只用于绝对路径展示，缺省时显示不可用；`onFullModeChange(on: boolean)` 可选，进入/退出全窗口时各调用一次，由宿主负责把所在弹层切到 100% 视口（未传时不显示入口）；`getState()` 返回 `{root, path, selectedPath}`，不包含阅读态。
- 依赖：`DF`（`esc/icon/fmtBytes/toast/kv`）、`CMP-run-data#listFiles/readFile/fileRawUrl`、`shared/file-preview`（文件头、Markdown/代码/Mermaid/图片/文本/二进制/截断渲染与语言标签；内部使用 `shared/markdown`、`shared/syntax-highlight`、`shared/mermaid-render`、`shared/image-preview`、`shared/vendor-script`）、`DEP-0002` highlight.js、`DEP-0003` mermaid（均按需加载）；宿主回调 `onFullModeChange`；不 import 页面、不直接 `fetch`、不直接操作宿主 `.modal` 的尺寸。
- 冷热属性：热（用户点击目录/文件），无后台轮询、无缓存；失败快速返回错误态。
- 变化轴：文件 DTO 字段、预览类型（Markdown/代码/Mermaid/图片/文本/二进制）、root 集合、下载可用性（文本/图片/禁用）、阅读模式（嵌入式/全窗口）；变化集中在视图预览分支、阅读态与 `run-data`。
- 验证入口：`node tools/verify-node-observability.js`（SCN-0021-T1/T2/T5/T11/T14/T15/T16/T17/T18/T19/T20/T21）。
- 验证计划：根切换与面包屑；目录懒加载；`.md` 渲染；代码语言标签、高亮与行号；Mermaid 围栏/独立文件渲染与语法错误降级；图片 raw URL、图片加载与 415/413/409/404 文案；文本/图片下载文件名与内容、二进制/截断禁用、无效图片下载 Toast；二进制/超大/截断文案；跨 Tab 恢复 `root/path/selected`；绝对路径随根/目录变化、根缺失不可用；`503 client_observability_unavailable` 错误态与重试；`path_escape` 分支由 `errorText` 单测覆盖（`tests/shared/run-data.test.js`）；全窗口阅读：入口仅对可读文本/Markdown 显示、100% 视口、列表折叠/展开、滚动比例保持、全窗口内换文件、Esc 只退阅读层、进出不重取目录、关闭弹层时退出并恢复页面滚动。
- 预算：组件与共享预览源码约 36 KB + 规格约 11 KB，远低于 120k token。
- 单独运行：`node tools/verify-node-observability.js`。
- 删除测试：删除后节点弹层与页头「任务文件」都无法浏览产物，只能看结论/日志；复杂度回流到 `CMP-instances`，故保留独立视图。
- 已知偏差：文件头/正文预览拆至 `shared/file-preview`，与客户端工作区目录浏览共用同一套渲染规则；运行文件的全窗口仍由弹层宿主切换，工作区浏览由页面宿主切换固定阅读层，两者各自保留宿主实现。代码高亮只使用用户批准的 `DEP-0002` highlight.js 全语言包（按需加载，不引入构建链）；Mermaid 使用 `DEP-0003` 的单文件 UMD（约 916 KiB gzip，只有在出现图时才加载）；图片预览使用 `API-69` raw URL，浏览器直接加载，失败时一次错误响应诊断（不读取成功图片字节），不纳入全屏阅读；二进制/超大文件只显示原因与大小；非图片二进制与截断文本下载按钮禁用，文本/图片下载当前文件（不新增后端下载接口）；绝对路径只由 `RunDetail.taskSpacePath`/`workspacePath` 拼接，旧运行缺根路径时显示不可用，不向执行节点另发请求。全窗口阅读只是把宿主弹层放大到 100% 视口，不使用浏览器原生 Fullscreen API；依赖宿主传入 `onFullModeChange` 并在页面 CSS 提供 `id-fullmode` 样式，未传回调的宿主不显示入口；阅读态与列表折叠状态不写本机、切 Tab/重挂载后列表恢复展开。

## 1 契约与生命周期

```js
const view = mountRunFiles(container, {
  runId, root, path, selectedPath, roots,
  onFullModeChange: (on) => { /* 宿主把所在弹层切到 100% 视口 / 还原 */ }
});
view.getState(); // { root, path, selectedPath }（不含阅读态）
view.unmount();  // 先退出全窗口并回调宿主还原，再 abort 在飞请求、关闭 DOM
```

- `root` 只接受 `task-space|workspace`；非法值回落 `task-space`。
- `selectedPath` 用于切 Tab 重挂载后恢复选中文件；目录不存在时只恢复到目录。
- `roots` 由页面从 `RunDetail.taskSpacePath`/`workspacePath` 传入；视图不自行拼接与缓存。
- 页面负责在切 Tab 时保存 `getState()`、重挂载时传入；视图内部不持久化。
- `onFullModeChange` 可选：仅当传入且当前文件有可读内容时显示「全屏阅读」；进入/退出各回调一次，宿主负责弹层尺寸，视图只负责自己的 `in-reader` / `rf-nolist` 与滚动恢复。

## 2 预览规则

| 文件 | 行为 |
|---|---|
| `language=markdown` / `text/markdown` / `.md` | `renderMarkdown` 渲染为 `.md-body`；`mermaid` 围栏先输出带源码的 `.md-mermaid` 占位，插入后按需加载 mermaid 替换为 SVG |
| `.mmd` / `.mermaid` / `language=mermaid` | 输出 `.rf-mermaid.md-mermaid` 源码占位，渲染为 SVG；失败时保留源码并显示 `Mermaid 图语法错误` |
| 受支持图片（PNG/JPEG/GIF/WebP/BMP/AVIF） | 输出 `.rf-image` 占位，`<img>` 直接加载 `API-69` raw URL；成功显示 natural 尺寸图片，失败按 415/413/409/403/404 显示错误；不显示「全屏阅读」 |
| 其他文本（`content` 非空） | 带行号栏的 `.rf-code`：左侧 `.rf-gutter` 显示 1..N，右侧 `<pre class="rf-pre"><code>` 原样转义；已知语言按需加载 highlight.js 高亮，未知语言/纯文本保持原文；头部显示语言标签 |
| `reason=binary`（非图片） | 「二进制文件，暂不支持预览」+ 大小 |
| `reason=too_large`（非图片） | 「文件超过 1 MiB 预览上限」+ 大小 |
| `truncated=true` | 预览上方提示「文件超过 1 MiB，已截断显示」 |
| 目录列表 `truncated=true` | 「目录条目超过 2000 条，仅显示前 2000 条」 |
| 下载 | 文件头「下载」：文本/Markdown/代码/Mermaid 用完整 `content` 生成 Blob；受支持图片点击时 fetch `API-69` raw URL 并校验响应后保存原字节；非图片二进制与 `truncated`/`too_large` 文本禁用并显示原因 title；图片下载失败只 Toast，不生成错误文件 |
| 绝对路径 | 根切换与进目录后同步更新为 `roots[root] + '/' + path`；根缺失显示「绝对路径不可用（运行未返回 taskSpacePath/workspacePath）」 |
| 全屏入口 | 当前文件有可读内容且宿主传入 `onFullModeChange` 时，工具条显示「全屏阅读」；二进制/图片/超大/无内容/未选中/加载中/错误态不显示 |
| 全窗口 | 宿主弹层 100% 视口；文件列表保留，工具条出现「折叠文件列表 / 退出全屏」；全窗口内换文件/切根只更新视图，不重取目录；Esc 只退出阅读态 |
| 列表折叠 | `rf-nolist` 隐藏 `.rf-list`，预览占满；按钮文案与 `aria-pressed` 同步；退出全窗口时列表恢复显示，折叠偏好保留到下次进入 |
| 滚动保持 | 进入/退出按下式比例恢复预览位置：`scrollTop / (scrollHeight - clientHeight)`；两侧高度为 0 时回到顶部 |

## 3 测试

| 场景 | 断言 |
|---|---|
| `SCN-0021-T1` | 页头与节点文件 Tab 列 task-space；根切换；面包屑回根；`.md` 渲染 |
| `SCN-0021-T2` | 代码语言标签与行号；二进制/截断文案；目录懒加载；跨 Tab 恢复目录 |
| `SCN-0021-T5` | `503 client_observability_unavailable` 错误文案与重试；无 sessionId |
| `SCN-0021-T11` | 页头与节点文件 Tab 显示 task-space 绝对路径；进 `src` 追加 `/src`；切 workspace 显示 workspacePath |
| `SCN-0021-T14` | 全屏入口 → 100% 视口；滚动比例保持；列表折叠/展开；全窗口内换文件；Esc 只退阅读层并恢复目录/选中 |
| `SCN-0021-T15` | 二进制/未选中无入口；页头任务文件可全窗口且进出不重取目录；关闭弹层退出阅读态并恢复页面滚动 |
| `SCN-0021-T16` | 代码文件 hljs 高亮与行号；Markdown mermaid 围栏与独立 `.mmd` 文件渲染 SVG；Markdown 代码块高亮 |
| `SCN-0021-T17` | Mermaid 语法错误保留源码并提示、无残留 SVG；纯文本预览不因高亮库加载而报错 |
| `SCN-0021-T18` | 真实 PNG 通过 `API-69` raw URL 在 `<img>` 中展示，不显示全屏入口 |
| `SCN-0021-T19` | 图片 415/413/409/404 错误文案正确，失败后其他图片仍可预览 |
| `SCN-0021-T20` | 当前 Markdown 与图片可下载，文件名/文本/字节正确 |
| `SCN-0021-T21` | 二进制/截断文件下载禁用；无效图片下载 Toast 且不产生文件 |
