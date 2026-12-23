---
layer: history
module: global
status: frozen
updated: 2026-12-23
procedure: 2026-12-23-image-preview-ui
level: P2
---

# 工序：文件预览图片原始字节接入（UI）

## 需求

- `REQ-0044`：运行文件与客户端工作区文件预览支持 PNG / JPEG / GIF / WebP / BMP / AVIF 图片直接展示；按 `API-69` / `API-70` 的同源 raw URL 加载；逐项显示 415 / 413 / 409 / 403 / 404 失败文案，不阻塞文件列表与其他预览。
- 上游已就绪：`agent-flow-orchaster/docs/works/2026-12-23-image-preview/ui-handoff.md`；client `O-12` / `W-04` 与 `file-preview-images` 已实现。

## 背景

`REQ-0043` 完成后，图片仍走 `reason=binary` / `binary=true` 的「二进制文件，暂不支持预览」。后端与 client 已完成原始图片读取与能力声明；本工序只改 `agent-flow-ui`（BFF、数据层、共享预览、两个宿主、测试与文档），不修改后端/client。

## 验收标准

1. BFF 将 `/api/v1/runs/{id}/files/raw` 与 `/api/v1/clients/{clientId}/files/raw` 纳入流式转发，透传 `Content-Type` / `Content-Length` / `Content-Disposition` / `Cache-Control` / `X-Content-Type-Options`；能力错误 JSON 不被吞成 502。
2. 数据层只新增 `fileRawUrl`；视图用 `<img>` 直接加载 raw URL，不把成功图片读入 JS，不 base64。
3. 受支持图片在运行文件与客户端工作区预览中显示；`archive.zip` 等非图片二进制继续显示原提示；图片不显示全屏阅读入口（不在本次范围）。
4. 失败时通过一次诊断请求区分 415、413、409、403、404 并显示约定文案；页面无运行时错误；随后选择其他文件仍正常。
5. `SCN-0021` T18/T19、`SCN-0029` T8/T9 通过；`tests/bff` 覆盖新流式路径；数据层 URL 单测通过；`npm run test:gate` 通过。
6. 文档同步：`REQ-0044`、场景、组件规格、BFF 规格、架构、路线图、README、开放问题、场景索引与本工序结果。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0044-03 | design | `CMP-bff` / `CMP-run-files` / `CMP-client-workspaces` | 已完成（2026-12-23） | 后端交接、`API-69`/`API-70`、现有 `file-preview` 分支 |
| T-0044-04 | change | `CMP-bff` | 已完成（2026-12-23） | `STREAM_PATH`、`tests/bff/stream.test.js` |
| T-0044-05 | change | `CMP-run-files` / `CMP-client-workspaces` | 已完成（2026-12-23） | `run/data`、`client-workspaces/data`、`shared/file-preview`、`shared/image-preview`、两个宿主与样式 |
| T-0044-06 | verify | 场景 + 单测 | 已完成（2026-12-23） | `tests/shared/*`、`tests/bff/stream.test.js`、`tools/fake-*.js`、两个 Playwright runner |
| T-0044-07 | docs | 文档同步 | 已完成（2026-12-23） | 需求、场景、规格、架构、路线图、README、OQ-11、结果 |
| T-0044-08 | verify | dev 环境（`agent-flow-ui` :3001 + orchaster :3101 + client） | 已完成（2026-12-23） | 真实 client workspace 图片走查；见 `result.md` §5 |

## 装载清单（必读）

- `agent-flow-orchaster/docs/works/2026-12-23-image-preview/ui-handoff.md`
- `docs/requirements/REQ-0044-image-file-preview.md`
- `docs/design/components/{bff,run-files,run-data,client-workspaces}/spec.md`
- `assets/js/shared/file-preview.js`、`assets/js/shared/image-preview.js`
- `assets/js/run/data.js`、`assets/js/run/views/files.js`
- `assets/js/client-workspaces/data.js`、`assets/js/client-workspaces/file-view.js`
- `bff/index.js`、`tests/bff/stream.test.js`
- `tools/fake-b1.js`、`tools/fake-client-workspaces.js`、`tools/verify-node-observability.js`、`tools/verify-client-workspaces.js`

## 风险与边界

- 图片失败时诊断请求会再取一次错误响应；真实能力缺失/413/415/404 是持久错误，能拿到正确 JSON；成功响应立即取消 body，不把图片读入 JS。
- `contentType` 在二进制文件上可能是 `application/octet-stream`，图片识别必须以扩展名兜底（服务端按魔数最终校验）。
- 图片不进入全屏阅读；SVG、到 8 MiB 边界/AVIF 浏览器兼容等由后端/client 契约与后续评估覆盖。
