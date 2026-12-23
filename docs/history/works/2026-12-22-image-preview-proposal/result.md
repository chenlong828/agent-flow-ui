---
layer: history
module: global
status: frozen
updated: 2026-12-23
---

# 工序结果：文件预览图片读取（后端提案）

## 1 结论

`REQ-0044` 的后端提案已被采纳并实现：`agent-flow-orchaster` 落地 `API-69` / `API-70`（图片原始字节读取、8 MiB 上限、六种图片 MIME 白名单、`file-preview-images` 能力门禁），`agent-flow-client` 落地 `O-12` / `W-04` 与能力声明。UI 侧按 `ui-handoff.md` 另开 `works/2026-12-23-image-preview-ui/` 接入。

## 2 交付物

- 提案：`proposal.md`（推荐原始字节端点，否决 base64/内容协商/BFF 直连 client/复用 run-inputs）。
- 后端交接：`agent-flow-orchaster/docs/works/2026-12-23-image-preview/ui-handoff.md`。
- client 交接：`agent-flow-client/docs/works/2026-12-23-image-preview/result.md`。
- 需求卡：`REQ-0044`。

## 3 收口

- 开放问题 `OQ-11` 已由后端/client 实现关闭。
- 提案工序关闭；UI 实现与验收记录见 `history/works/2026-12-23-image-preview-ui/`。
