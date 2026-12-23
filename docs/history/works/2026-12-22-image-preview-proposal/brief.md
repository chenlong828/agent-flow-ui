---
layer: history
module: global
status: frozen
updated: 2026-12-23
procedure: 2026-12-22-image-preview-proposal
level: P2
---

# 工序：文件预览图片读取（后端提案）

## 需求

- `REQ-0044`：运行文件与客户端工作区文件预览支持受支持的图片直接展示。

## 背景

当前 `API-49`（运行文件内容）与 `API-67`（客户端工作区文件内容）对二进制文件只返回元数据：`content=null`、`binary=true` 或 `reason=binary`；前端拿不到图片字节，只能显示「二进制文件，暂不支持预览」。图片原始内容必须由执行节点读取、经编排侧转发；该能力目前不存在，先由后端补齐契约与实现。

领取开放问题：`OQ-11`。

## 目标 / 非目标

- 目标：提出可施工的后端（`agent-flow-orchaster` + `agent-flow-client`）接口与能力契约，明确路径、响应头、类型白名单、体积上限、错误码、能力声明、兼容性与验收。
- 非目标：本工序不改前端、不落图片渲染代码、不改现有 JSON 文件接口语义；前端在接口完成后另开工序。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0044-01 | design | `CMP-run-files` / `CMP-client-workspaces`（消费方） | 已完成（2026-12-22） | 提案：`proposal.md`；现状：`API-49` / `API-67` 契约与 UI 预览规则 |
| T-0044-02 | verify | 后端 | 已完成（2026-12-23） | 编排侧 `API-69`/`API-70` 与 client `O-12`/`W-04`、`file-preview-images` 已实现；交接见 `agent-flow-orchaster/docs/works/2026-12-23-image-preview/ui-handoff.md` |

## 验收标准

1. 编排侧与 client 的原始图片读取契约可施工，包含成功、失败、类型、体积、路径、权限与能力缺失分支。
2. 不改变现有文件列表/内容接口与 DTO；旧 client 在能力缺失时得到明确错误，不误报文件不存在。
3. 明确 BFF 透传与流式要求，不把图片转成 base64、不在前端内存中读大图。
4. 前端等待事项与后续验收可追溯。

## 装载清单（必读）

- `docs/requirements/REQ-0044-image-file-preview.md`
- `docs/works/2026-12-22-image-preview-proposal/proposal.md`
- `docs/design/components/run-files/spec.md`
- `docs/design/components/client-workspaces/spec.md`
- `agent-flow-orchaster/src/components/http-gateway/openapi.yaml`（`API-49`、`API-67`）
- `agent-flow-client/docs/design/contracts/client-observability-v1.md`、`client-workspace-files-v1.md`
