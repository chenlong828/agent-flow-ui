---
layer: requirements
module: global
status: delivered
updated: 2026-12-23
req: REQ-0044
---

# REQ-0044 文件预览显示图片

| 字段 | 内容 |
|---|---|
| ID | `REQ-0044` |
| 类型 | `feature` |
| 场景叙述 | 运行观察者或工作区使用者在运行文件视图 / 客户端工作区目录浏览中选中受支持的图片文件（PNG / JPEG / GIF / WebP / BMP / AVIF），直接在预览区看到图片，而不是「二进制文件，暂不支持预览」；图片请求失败时按原因显示可操作文案，不阻塞其他文件预览。 |
| 价值 | 运行产物与工作区里已经有截图、设计图、流程图等图片；当前只能看到文件名和大小，必须离开页面到执行机查看。 |
| 非目标 | 不做图片编辑、裁剪、下载、缩放工具栏、OCR、图库或全屏阅读；不把图片字节以 base64 塞进 JSON 响应；不在前端推断文件真实格式；不绕过 client / 编排侧路径与权限校验；不纳入 SVG；GIF 按浏览器原生动图显示，不做逐帧控制。 |
| 约束 | 使用编排侧 `API-69` / `API-70` 的原始图片读取接口与 `file-preview-images` 能力；浏览器直接用同源 raw URL 通过 `<img>` 加载图片，不把成功图片读入 JS 内存，只有 `<img>` 失败时再取一次错误响应做诊断；列表、文本内容、二进制元数据接口保持兼容；图片读取需遵守路径校验、类型白名单、8 MiB 上限与鉴权；接口只读、不缓存、不改变现有文件 DTO 语义；全屏阅读范围不扩展到图片。 |
| 影响场景 | `SCN-0021`（新增 T18 正例、T19 反例）；`SCN-0029`（新增 T8 正例、T9 反例） |
| 澄清记录 | 2026-12-22 用户要求文件预览支持图片直接展示；同日用户确认：先提出后端修改 proposal，后端改完后前端再做。2026-12-23 `agent-flow-orchaster` 完成 `API-69`/`API-70`、`agent-flow-client` 完成 `O-12`/`W-04` 与 `file-preview-images`；按交接文档接入 UI。后端口径见 `agent-flow-orchaster/docs/works/2026-12-23-image-preview/ui-handoff.md`，历史提案见 `history/works/2026-12-22-image-preview-proposal/`。 |
| 状态 | `delivered`（2026-12-23；`SCN-0021` 19/19、`SCN-0029` 9/9、`tests/bff` 19/19；真实 dev 环境已验证 `API-70`→BFF→UI 图片加载；`API-69` 真实 run 文件映射待有数据时补测，详见 `history/works/2026-12-23-image-preview-ui/result.md` §5） |
