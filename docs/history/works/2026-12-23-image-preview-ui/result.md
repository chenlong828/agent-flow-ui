---
layer: history
module: global
status: frozen
updated: 2026-12-23
---

# 工序结果：文件预览图片原始字节接入（UI）

## 1 结论

`REQ-0044` 已交付：运行文件与客户端工作区预览接入 `API-69` / `API-70` 原始图片接口；BFF 对两类图片 raw 路径流式转发；数据层只拼 URL，浏览器用 `<img>` 直接加载 PNG / JPEG / GIF / WebP / BMP / AVIF；失败时再用一次错误响应诊断 415 / 413 / 409 / 403 / 404 并显示对应文案，不影响文件列表与其他预览。图片不纳入全屏阅读。

## 2 实现与文件

- BFF：`bff/index.js` 将 `/runs/{id}/files/raw`、`/clients/{clientId}/files/raw` 纳入流式路径，透传图片响应头与上游错误体；`tests/bff/stream.test.js` 覆盖两类路径、`Content-Disposition` 与 409 错误体。
- 数据层：`assets/js/run/data.js` 新增 `fileRawUrl`；`assets/js/client-workspaces/data.js` 新增 `fileRawUrl`（只拼 URL，不读字节）；`tests/shared/run-data.test.js`、`tests/shared/client-workspaces.test.js` 覆盖编码。
- 共享预览：新增 `assets/js/shared/image-preview.js`（扩展名/contentType 白名单、`<img>` 占位、失败诊断与文案）；`shared/file-preview.js` 接受 `{ imageUrl }`，图片分支优先于二进制分支；`enhanceFilePreview` 绑定图片加载。
- 宿主：`assets/js/run/views/files.js` 与 `assets/js/client-workspaces/file-view.js` 在渲染时传入 raw URL；样式在 `assets/css/main.css`。
- 测试夹具：`tests/fixtures/images/pixel.png`（真实 2×2 PNG，来自上游 fixtures）；`tools/fake-b1.js` 与 `tools/fake-client-workspaces.js` 支持图片 raw 响应与错误注入；`tools/verify-node-observability.js` 新增 T18/T19，`tools/verify-client-workspaces.js` 新增 T8/T9。
- 文档：`REQ-0044`、`SCN-0021`、`SCN-0029`、`CMP-bff`、`CMP-run-files`、`CMP-run-data`、`CMP-client-workspaces`、`CMP-instances`、architecture、roadmap、README、OQ-11、场景索引。

## 3 验收对照

| 验收 | 落点与结果 |
|---|---|
| BFF 图片 raw 流式与响应头 | `tests/bff/stream.test.js` 两类 raw 路径通过；错误体原样返回 |
| 数据层只拼 URL | `run-data` / `client-workspaces` 单测通过 |
| 真实 PNG 直接展示 | `SCN-0021-T18`、`SCN-0029-T8` 通过（naturalWidth/naturalHeight=2） |
| 415/413/409/404 错误文案 | `SCN-0021-T19` 通过；失败后可继续预览其他图片 |
| 403 workspace_files_disabled 文案 | `SCN-0029-T9` 通过 |
| 非图片二进制保持原提示 | `SCN-0021-T2/T15`、`SCN-0029-T2` 使用 `archive.zip` 回归通过 |
| 图片不显示全屏阅读 | T18/T8 断言入口隐藏 |
| 无运行时错误 | 两个 runner 的 `noErrors` 通过 |

## 4 验证记录

| 项 | 结果 |
|---|---|
| `npm run test:observability` / `node tools/verify-node-observability.js` | 19 passed / 0 failed（2026-12-23） |
| `node tools/verify-client-workspaces.js SCN-0029` | 9 passed / 0 failed（2026-12-23） |
| `npm run test:client-workspaces` | 18 passed / 0 failed（SCN-0028–0030） |
| `npm run test:gate` | PASS（syntax/style/docs/index/deps/architecture/scenario-trace；`tests/shared` 46/46、contract 8/8、bff 19/19） |
| `npm run test:scenarios` | 112 passed / 0 failed |
| `npm run test:smoke` | 16 个页面全部通过 |
| 视觉走查 | 1440×900 图片成功/415 错误两态截图核对，加载态与错误态布局正常 |

## 5 真实 dev 环境验证（2026-12-23）

用户提供完整 dev 环境后补做：

- `curl http://127.0.0.1:3001/api/v1/clients/chenlong-mac-01/files/raw?path=.../uumail-smoke.png`：HTTP 200，`content-type: image/png`，响应体 118,233 字节，`file` 识别为 1800×1184 PNG；`content-disposition: inline; filename*=UTF-8''uumail-smoke.png`、`cache-control: no-store`、`x-content-type-options: nosniff` 均存在。
- Playwright 打开真实 UI `http://127.0.0.1:3001/pages/client-workspace-explorer.html?clientId=chenlong-mac-01&path=.../evidence`，选中 `uumail-smoke.png`：`.rf-image[data-image-state="done"] img` 出现，`naturalWidth=1800`、`naturalHeight=1184`，页面无 `pageerror`/`console.error`，图片不显示「全屏阅读」。
- 真实 `API-69`：现有 run 详情可取到，但其文件列表/内容返回 `404 run_not_found`（client 已无该 run 的文件映射），无法用当前数据完成运行文件 raw 实测；UI 运行文件路径由 fake B1 + `API-69` 契约测试覆盖。
- 观察：真实 `API-70` 在 orchestrator（:3101）与 BFF（:3001）均未带 `Content-Length`，实际为 `Transfer-Encoding: chunked`，与交接文档的响应头描述有偏差；BFF 转发逻辑本身包含该头（单测通过），UI 不依赖该头，建议后端/client 再核对。

## 6 边界与残留

- 图片不提供全屏阅读、缩放、下载、编辑或图库；SVG 不在白名单，由 UI 继续按二进制提示。
- 成功图片不读入 JS；`<img>` 失败后的诊断请求会再取一次错误响应，成功后取消 body；无能力/超限/类型/缺失是持久错误，按约定取到 JSON；瞬态错误可能回落为通用图片失败文案。
- 8 MiB 边界、AVIF 浏览器解码与真实文件魔数校验由后端/client 测试覆盖，本 UI 只验证 PNG 正常与错误响应映射。
