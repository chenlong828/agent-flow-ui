---
layer: history
module: instances
status: frozen
updated: 2026-12-23
procedure: 2026-12-23-workspace-run-queue-walkthrough
---

# 工序结果：工作区运行队列页真实 dev 走查

## 1 结论

在真实 dev 环境完成一轮完整走查：工作区列表入口、工作区队列请求、running/queued 顺序展示、批量终止、行内终止（queued 与 running）、列表刷新与清理均通过；页面无运行时错误与控制台错误。

## 2 环境与数据

- UI：`http://127.0.0.1:3001`；编排接口：`http://127.0.0.1:3101`；`/healthz` 返回 `database=up`。
- client / Harness：`chenlong-mac-01`；使用既有工作流「单一任务开发流程」；未新建或修改工作流。
- 临时工作区：`/tmp/af-queue-e2e-20261223-2247`，名称 `queue-e2e-20261223-2247`，走查期间临时登记到 client，结束后解除并删除目录。
- 启动 4 个真实运行（同一工作区），初始 API 队列顺序为：
  - running：`01a2a361-116a-7149-9e44-da9ffd8ff79b`
  - queued：`01a2a361-118b-719c-8945-c61aa851a036`、`01a2a361-1199-7794-af34-502233b584e2`、`01a2a361-11a2-757d-b0f5-0e0dd541c9bd`

## 3 走查步骤与结果

1. 打开真实工作区列表 `client-workspaces.html?clientId=chenlong-mac-01`，找到临时工作区行，行内「运行队列」链接正确指向 `run-queue.html?clientId=chenlong-mac-01&workspacePath=%2Ftmp%2Faf-queue-e2e-20261223-2247`；点击进入。
2. 队列页展示 4 行：第 1 行为 running，顺序列为「正在执行」、状态「运行中」；其后 3 行为 queued，顺序列依次为 `1`、`2`、`3`、状态「排队中」。捕获的真实列表请求包含 `state=running&state=queued`、`clientId`、`workspacePath`、`sort=queue`。
3. 勾选第 1、2 条 queued 运行，确认框显示「将终止所选 2 条运行；不会影响同工作区其他运行」，确认后发出两次目标取消请求；两行从列表消失，提示「已终止 2 条运行」，running 行保留。
4. 对剩余 1 条 queued 行使用行内「终止」，确认后该行消失。
5. 对 running 行使用行内「终止」，确认后该行消失。
6. 页面全程无 `pageerror` 与 `console.error`；终止请求共 4 次，均指向目标运行。
7. 结束后队列接口返回 `total=0`。

## 4 清理

| 对象 | 结果 |
|---|---|
| 4 条临时运行 | 全部 `done` / `outcome=cancelled`，并已通过 `PATCH /runs` 设为 `hidden=true`（无删除运行接口，记录保留但默认列表不可见） |
| 临时工作区登记 | 已解除（HTTP `204`）；client 当前仅剩原有 `af-archive` |
| 临时目录 | `/tmp/af-queue-e2e-20261223-2247` 已删除 |
| 工作流 / Harness / client | 未修改、未删除 |

## 5 留存说明

- 真实走查脚本为临时脚本，核心可重复验证仍由 `SCN-0031` 的 Playwright fake B1/B3 场景承担；本次结果记录在真实服务上的界面与接口联调证据。
- 未对真实队列页做跨工作区取消、批量中的 running+queued 混合选择；这两项由 `SCN-0031` 自动化覆盖。真实走查已分别覆盖 queued 批量、queued 行内与 running 行内。
