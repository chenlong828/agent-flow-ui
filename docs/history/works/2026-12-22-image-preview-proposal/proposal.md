---
layer: history
module: global
status: frozen
updated: 2026-12-23
---

# 后端提案：文件预览原始图片读取

> 关联需求：`REQ-0044`；提出方：`agent-flow-ui`；涉及仓库：`agent-flow-orchaster`、`agent-flow-client`。本文是交给后端施工的契约提案，不代表当前实现；界面接入在接口完成并通过真实验证后进行。

## 1 现状与缺口

| 接口 | 当前行为 | 缺口 |
|---|---|---|
| `API-49` `GET /api/v1/runs/{id}/files/content` | 返回 `RunFileContent`；二进制 `content=null`、`reason=binary`，只带 `contentType` / `language` / `sizeBytes` | 浏览器拿不到图片字节 |
| `API-67` `GET /api/v1/clients/{clientId}/files/content` | 返回 `WorkspaceFileContent`；二进制 `content=null`、`binary=true` | 浏览器拿不到图片字节；DTO 无 `contentType` |
| client `O-10` / `W-02` | 只读文本；二进制只返回元数据 | client 未提供原始图片读取路径 |
| 当前 UI | 图片显示「二进制文件，暂不支持预览」 | 无法满足 `REQ-0044` |

前端不应通过 base64/JSON 取图：8 MiB 图片经 base64 后约 10.7 MiB，叠加 JSON 转义与内存副本，既浪费也不利于浏览器流式加载。

## 2 推荐方案：新增原始字节读取端点

新增只读 GET，直接返回图片字节；已有 JSON 文件接口保持原样。

### 2.1 编排侧 API（编号由后端分配，建议 `API-69` / `API-70`）

| 建议 ID | 方法 / 路径 | 用途 |
|---|---|---|
| `API-69` | `GET /api/v1/runs/{id}/files/raw?root=task-space\|workspace&path=<相对路径>` | 读取运行 task-space / workspace 内的图片 |
| `API-70` | `GET /api/v1/clients/{clientId}/files/raw?path=<绝对路径>` | 读取 client 工作区内的图片 |

成功响应：

- 状态 `200`，响应体是图片原始字节，不做 JSON 包装、不做 base64。
- `Content-Type` 只能是白名单内的图片 MIME；必须由实际字节的魔数（magic bytes）校验，不能只信扩展名。
- 带 `Content-Length`（client 能 stat 时）与 `X-Content-Type-Options: nosniff`、`Cache-Control: no-store`。
- `Content-Disposition: inline`；不需要 `Range`、`ETag`、`If-None-Match`。
- 只读、无请求体、无写入副作用；鉴权与同组文本接口一致。

建议首期 MIME 白名单：`image/png`、`image/jpeg`、`image/gif`、`image/webp`、`image/bmp`、`image/avif`。SVG 是可变 XML 且可能引用外部资源，首期不纳入；若后续要纳入，必须先定义清洗与独立安全评审。

### 2.2 client 侧协议（编号由后端分配，建议 `O-12` / `W-04`）

在现有 client 观测面 HTTP 服务上新增：

| 建议 ID | 路径（相对观测面 base） | 用途 |
|---|---|---|
| `O-12` | `GET /runs/{runId}/files/raw?root=task-space\|workspace&path=<相对路径>` | 运行文件原始图片 |
| `W-04` | `GET /workspace/files/raw?path=<绝对路径>` | 工作区文件原始图片 |

- 路径、路径越界与权限错误沿用 `O-10` / `W-02` 的口径；`O-12` 受观测面文件读取开关约束，`W-04` 受 `workspace_files_enabled` 约束。
- 保持现有响应头 `cache-control: no-store`、`x-content-type-options: nosniff`；图片响应另带 `content-type` 与可得的 `content-length`。
- 魔数校验在 client 读取原始文件后完成；错误响应仍是既有 JSON 错误信封。
- client 不把图片转成文本或 JSON；从文件读取后以二进制响应写出。

### 2.3 能力声明与旧 client 兼容

`X-Executor-Capabilities` 新增 token（建议 `file-preview-images`，顺序无语义），表示该 client 同时实现了 `O-12` 与 `W-04`：

- 只有 client 启动成功且对应文件面开启时才声明；没有实现原始图片读取的旧 client 不声明。
- `API-69` / `API-70` 在调用 client 前检查该能力；缺失时返回 `409 client_unsupported`，`details.reason=capability_missing`、`details.capability=file-preview-images`，不要伪装成文件不存在。
- 现有 `API-48` / `API-49` / `API-66` / `API-67` 的响应字段与语义不变；旧 client 仍可继续提供文本与二进制元数据。
- 前端在能力缺失时保留「二进制文件，暂不支持预览」并提示执行节点需升级；不自动重试。

### 2.4 体积与错误

- 原始图片上限建议 **8 MiB（8,388,608 字节）**，与运行初始图片上传单张上限一致；不改变现有文本 1 MiB 上限。
- 超过上限返回 `413 payload_too_large`，`details.limit=preview_image_bytes`、`details.maxBytes=8388608`。
- 类型不在白名单或实际字节不是图片：`415 unsupported_file`，`details.reason=unsupported_image_format`。
- 其他错误沿用现有口径：

| 状态 / code | 触发 |
|---|---|
| `400 validation_error` / `path_escape` | 路径形状非法或越出允许根 |
| `403 file_permission_denied` | client 读取权限不足 |
| `404 file_not_found` / `run_not_found` / `not_found` | 文件、运行或 client 不存在 |
| `409 client_unsupported` | 未连接 / 无能力 / 能力缺失 |
| `410 run_gone` | 运行记录已按保留策略清理 |
| `503` / `504` | 执行节点观测面不可用 / 未响应 |
| `502` | 编排侧适配器或 BFF 上游异常 |

## 3 分层改动点

### 3.1 `agent-flow-client`

- 观测面 HTTP 路由增加 `O-12`；工作区文件面路由增加 `W-04`。
- 抽一处原始图片读取：路径校验、权限、魔数识别、体积上限、MIME 白名单；`O-10` / `W-02` 的文本/二进制判定不改。
- poll 能力声明增加 `file-preview-images`。
- 更新 `client-observability-v1` / `client-workspace-files-v1` 契约、健康字段（如实测需要）与测试。

### 3.2 `agent-flow-orchaster`

- `http-gateway` 增加 `API-69` / `API-70` 路由、OpenAPI operation、错误映射与测试。
- `run` 与 `client-workspace` 增加原始图片读取入口；`observability-client` 端口增加流式/二进制读取方法，保留 `Content-Type`、`Content-Length`，不先转成字符串。
- 调用 client 前检查 `file-preview-images` 能力；不改变现有文件列表/内容 DTO。
- 不得把图片字节写入日志、错误 message 或跟踪字段。

### 3.3 `agent-flow-ui`（后端完成后再做）

- BFF 透明转发；把 `/api/v1/runs/{id}/files/raw` 与 `/api/v1/clients/{clientId}/files/raw` 加入响应流式白名单，透传 `Content-Type` / `Content-Length`，避免 8 MiB 图片在 BFF 缓冲。
- `run/data` 与 `client-workspaces/data` 只增加拼 raw URL 的方法；视图用同源 `<img src>` 加载，浏览器直接解码，不把图片读入 JS 内存。
- 按扩展名/`contentType` 白名单选择图片分支；`reason=binary` 且不在白名单时维持原提示。
- 能力缺失、413、415、404 分别显示可操作文案；预览失败不阻塞文件列表与其他文件预览。
- 若图片也进入「全屏阅读」，由后续任务单独定义，不混入本次接口契约。

## 4 备选方案与否决

| 方案 | 结论 | 理由 |
|---|---|---|
| 在 `API-49` / `API-67` 的 JSON 中返回 `contentBase64` 或 data URL | 否决 | 8 MiB 图片膨胀约 33%，重复内存与转义成本；无法利用浏览器流式加载与缓存语义；改变现有 DTO 上限语义 |
| 复用现有 content 端点，用 `Accept: image/*` 做内容协商 | 否决 | 同一路径返回 JSON 或二进制，缓存、错误体、客户端适配与 OpenAPI 都更复杂；显式 raw 路径更清楚 |
| BFF 直接连接 client 取文件 | 否决 | 违背 BFF 透明转发边界，BFF 不持有 client 地址/鉴权；能力检测与错误归一应在编排侧 |
| 复用 `run-inputs` 的图片内容接口 | 否决 | 只覆盖运行初始上传图片，不覆盖 task-space / workspace 文件 |

## 5 验收与测试

后端（实施后）：

1. 用真实 PNG / JPEG / GIF / WebP / BMP / AVIF 文件分别验证 200、`Content-Type`、`Content-Length`、`no-store`、`nosniff`；响应体字节与实际文件一致。
2. 扩展名伪装（如 `.png` 实际是文本）返回 415；SVG、PDF、ZIP 返回 415。
3. 超过 8 MiB 返回 413 并带 `details.limit=preview_image_bytes`；恰好 8 MiB 通过（由后端边界测试证明）。
4. 路径越界、目录、缺失文件、权限不足、运行已清理、client 未连接、能力缺失分别返回约定错误，不误报 `file_not_found`。
5. 旧 client 无 `file-preview-images` 时 `API-69` / `API-70` 返回 `409 client_unsupported`，现有文本/元数据接口仍可用。
6. 现有 `API-48` / `API-49` / `API-66` / `API-67` 契约与测试不回归；现有 JSON 文件响应不出现图片字节。
7. 真实 client 走查：通过编排侧 raw URL 用 `curl` 取字节并核对文件类型；同源经 BFF 后响应头与字节不变（BFF 流式改造由 UI 工序完成）。
8. 更新 OpenAPI、`http-gateway` 契约、client 两份协议契约与场景/组件规格；登记 capability 与滚动发布兼容说明。

前端（另行开工）：

- `SCN-0021` / `SCN-0029` 各新增图片预览正例与失败反例（类型不支持、超限、能力缺失），用真实小图片 fixture 断言 `<img>` 可见且没有页面错误；再按 `npm run test:scenario…`、`npm run test:gate` 收口。

## 6 待后端确认

1. 是否接受 8 MiB 上限与上述 MIME 白名单；AVIF 是否随首期上线。
2. SVG 首期排除是否同意。
3. 是否接受新增 `file-preview-images` capability token（或后端已有更合适的命名/扩展方式）。
4. `API-69` / `API-70` 的最终编号、路由命名与 OpenAPI 归属；本文编号只是建议。
5. client `O-12` / `W-04` 是否复用现有开关，还是新增独立配置项。
6. 前端是否要求 `Content-Disposition` 带文件名；如果带，必须安全编码，避免响应头注入。

以上确认后，后端先实现并按第 5 节验证；完成后通知 UI 侧开图片预览工序。在此之前 `REQ-0044` 保持 `draft`。
