---
layer: history
module: global
status: frozen
updated: 2026-12-23
---

# 工序结果：文件预览下载当前文件

## 1 结论

`REQ-0046` 已交付：运行文件与客户端工作区文件预览的文件头新增「下载」按钮，可下载当前完整文本/Markdown/代码/Mermaid（已读取内容）与受支持图片（`API-69`/`API-70` raw URL 原字节）。非图片二进制与 `truncated`/`too_large` 文本按钮禁用并在 title 说明；图片下载失败只 Toast、不产生文件。按钮在普通阅读与全屏阅读的文件头均可用。

## 2 实现与文件

- 共享预览：`assets/js/shared/file-preview.js` 新增下载可用性判断、文件头按钮与点击处理；文本使用 `DF.download` 生成 Blob，图片点击时 fetch raw URL、校验 `image/*` 与错误响应后保存原字节。
- 图片适配：`assets/js/shared/image-preview.js` 新增 `imageErrorFromResponse`，供预览失败诊断与图片下载共用错误响应解析。
- 宿主接入：`assets/js/run/views/files.js`、`assets/js/client-workspaces/file-view.js` 将 `{ file, imageUrl }` 传给文件头与 `enhanceFilePreview`。
- 样式：`assets/css/main.css` 增加 `.rf-download` 右对齐按钮。
- 测试：`tools/verify-node-observability.js` 新增 T20/T21，`tools/verify-client-workspaces.js` 新增 T10/T11。
- 文档：`REQ-0046`、`SCN-0021`、`SCN-0029`、`CMP-run-files`、`CMP-client-workspaces`、`CMP-instances`、architecture、README、roadmap 与场景索引。

## 3 验收对照

| 验收 | 落点与结果 |
|---|---|
| 文件头「下载」按钮 | `SCN-0021-T20`、`SCN-0029-T10` 通过；真实 UI 截图确认位置 |
| 文本下载内容与文件名 | T20/T10 下载 `intent.md`/`README.md`，断言文件名与正文 |
| 图片下载原始字节 | T20/T10 下载 `logo.png`，字节与 `tests/fixtures/images/pixel.png` 完全一致 |
| 二进制/截断禁用 | T21/T11 对 `archive.zip`、`big.log` 断言 disabled 与 title 原因 |
| 无效图片下载不产生文件 | T21/T11 点击下载后 Toast「不支持的图片格式」，download 计数为 0 |
| 真实 dev 下载 | 真实 UI 下载 `intent.md`（1034 B）与 `pixel.png`（73 B，字节一致），无页面错误 |
| 既有预览/全屏/导航不回归 | 两个 runner 全绿；现有图片/代码/Mermaid/二进制断言保持通过 |

## 4 验证记录

| 项 | 结果 |
|---|---|
| `node tools/verify-node-observability.js` | 21 passed / 0 failed（2026-12-23） |
| `node tools/verify-client-workspaces.js SCN-0029` | 11 passed / 0 failed（2026-12-23） |
| `npm run test:client-workspaces` | 20 passed / 0 failed（SCN-0028–0030） |
| `npm run test:gate` | PASS（syntax/style/docs/index/deps/architecture/scenario-trace；`tests/shared` 46/46、contract 8/8、bff 19/19） |
| `npm run test:smoke` | 16 个页面全部通过 |
| 真实 dev 走查 | API-69 run file `intent.md` 1034 B、`pixel.png` 73 B 下载成功，字节与源文件一致 |

## 5 边界与残留

- 非图片二进制与超过 1 MiB 的截断文本没有原始字节接口，下载按钮禁用并说明；若需覆盖，需要后端/client 新增通用原始文件下载接口。
- 图片下载在点击时读取一次 raw 响应到 Blob；成功后才生成下载，失败只 Toast。大图仍受 8 MiB 上限约束。
- 全屏阅读仅复用同一文件头，不新增独立下载入口；按钮在普通与全屏阅读都可见。
- 当前实现未修改后端、client、BFF 或现有文件 DTO。
