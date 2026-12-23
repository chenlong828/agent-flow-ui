---
layer: history
module: instances
status: frozen
updated: 2026-12-23
procedure: 2026-12-23-workspace-run-queue-walkthrough
level: P2
---

# 工序：工作区运行队列页真实 dev 走查

## 需求

- `REQ-0045`：为已交付的工作区运行队列页补做真实 dev 环境完整走查。
- 用户 2026-12-23 明确要求「做一轮完整走查测试」，授权创建并取消临时真实运行并清理。

## 背景

功能交付时只执行了 fake B1/B3 的 Playwright 场景与门禁，没有在真实 `agent-flow-orchaster` + client 上做界面走查。真实环境核对 `http://127.0.0.1:3101/healthz` 为 `200`、`http://127.0.0.1:3001/pages/run-queue.html` 可访问。

## 验收标准

1. 从真实工作区列表的「运行队列」入口进入临时工作区队列，列表请求带 `state=running&state=queued`、`clientId`、`workspacePath`、`sort=queue`。
2. 真实队列显示 running 置顶并标「正在执行」，queued 按后端返回顺序从 1 编号。
3. 勾选两条 queued 批量终止、行内终止一条 queued、行内终止 running；确认文本、toast、列表刷新与只影响目标运行符合预期。
4. 全程无页面运行时错误；清理临时运行（取消并隐藏）、临时工作区登记与临时目录。

## 任务表

| ID | 类型 | 组件 | 状态 | 装载清单 |
|---|---|---|---|---|
| T-0045V-01 | verify | `CMP-instances` + 真实编排/client | 已完成（2026-12-23） | 真实 UI `:3001`、编排 `:3101`、client `chenlong-mac-01`、现有工作流与 Harness、临时 `/tmp` 工作区 |

## 装载清单（必读）

- `docs/requirements/REQ-0045-workspace-run-queue-page.md`
- `docs/history/works/2026-12-23-workspace-run-queue/result.md`
- `docs/design/scenarios/operations/instances/workspace-run-queue/scenario.md`
- `pages/run-queue.html`、`assets/js/pages/run-queue.js`、`assets/js/pages/client-workspaces.js`、`assets/js/pages/client-workspace-explorer.js`
- 真实接口：`API-44`（`state`/`clientId`/`workspacePath`/`sort=queue`）、`API-45`（cancel）、`API-63`–`API-65`（工作区登记/解除）

## 风险与约束

- 走查使用既有工作流「单一任务开发流程」与临时目录 `/tmp/af-queue-e2e-20261223-2247`，不写用户已登记工作区。
- 取消真实 running 运行会取消其当前节点任务；走查后所有临时运行取消并隐藏，临时工作区解除登记、临时目录删除。
- 运行记录无删除接口，只能隐藏；这是本次清理的已知残留。

## 验证结果

- 真实 dev 完整走查通过，步骤与证据见 [result.md](result.md)。
