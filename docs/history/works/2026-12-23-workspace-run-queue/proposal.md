---
layer: history
module: instances
status: frozen
updated: 2026-12-23
---

# 后端提案：运行列表按工作区精确过滤（队列页支持）

> 关联需求：`REQ-0045`（UI 队列页）；提出方：`agent-flow-ui`；涉及仓库：`agent-flow-orchaster`。本文是交给编排侧施工的契约提案，不代表当前实现。所提出的 API-44 扩展不新增端点、不新增 DTO 字段、不做数据库迁移。
>
> **2026-12-23 交付说明**：编排侧已实现 `clientId`/`workspacePath` 过滤，并按用户确认扩展为 `running + queued` 的真实执行顺序（`sort=queue`）；交付见 `agent-flow-orchaster/docs/works/2026-12-23-run-list-queue-order/result.md` 与 `ui-handoff.md`。本提案中「只列 `queued`、不展示顺序」的部分由该交接取代；UI 按交接实现，最终范围以 `REQ-0045` / `SCN-0031` 为准。

## 1 现状与缺口

| 能力 | 当前行为 | 缺口 |
|---|---|---|
| `GET /api/v1/runs`（API-44） | 只支持 `workflowId`、可重复 `state`、`hidden`、`limit/offset`；排序 `created_at desc` | 无法直接限定一个 `clientId` 与 `workspacePath` |
| `RunSummary` | 含 `runId`、`workflowName`、`clientId`、`instanceId`、`state` 等，不含 `workspacePath` | 列表响应无法在客户端按工作区筛选 |
| `RunDetail` | 含 `workspacePath` | UI 只能逐条 `GET /runs/{id}` 再过滤，产生 N+1 |
| 同工作区多运行 | `queued` 运行可在同一工作区并存 | 运行实例页是全局列表，没有「当前工作区队列」入口；UI 无法只取当前工作区 `queued` 运行 |

UI 需要的查询是：给定 `clientId` 与 `workspacePath`，只取该工作区的 `state=queued` 运行，用于展示队列并勾选终止。单独按 `clientId` 会把该执行节点下其他工作区的排队运行也列出来，不满足「当前工作区」；逐条详情过滤会把列表变成 N+1。

## 2 推荐方案：扩展 API-44 的可选工作区过滤

不新增端点，在现有 `GET /api/v1/runs` 上增加两个可选查询参数：

| 参数 | 类型 | 语义 |
|---|---|---|
| `clientId` | string，1–64 个非空白字符 | 只返回 `workflow_run.client_id` 等于该值（执行节点 client）的运行 |
| `workspacePath` | string，绝对路径 | 只返回 `workflow_run.workspace_path` 等于规范化后路径的运行 |

规则：

- 两个参数均可选、可单独传，也可组合；与其他过滤条件（`workflowId`、可重复 `state`、`hidden`）按 **AND** 叠加。
- `workspacePath` 按启动时同一规则校验并规范化：必须 `/` 开头的绝对路径，去除尾部斜杠，长度 ≤1024。运行启动时会规范化并持久化，因此过滤值可与启动入参直接对齐。
- `clientId` 与启动/Harness 绑定的 clientId 使用同一取值规则（1–64 个非空白字符）。
- 无匹配返回 `200` 空页（`items: []`、`total: 0`），不是错误。
- 不改变缺省 `hidden=visible`、`created_at desc, id desc` 排序、`limit/offset` 分页与既有错误语义。
- 不增加 `workspacePath` 到 `RunSummary`；过滤已足够，UI 从页面上下文（客户端 + 工作区选择）拿到当前路径。
- 不提供队列位置/顺序字段、预计等待时间、优先级或调序；不改变调度与取消行为。

示例：

```bash
curl 'http://127.0.0.1:3101/api/v1/runs?state=queued&clientId=chenlong-mac-01&workspacePath=%2FUsers%2Fchenlong%2Fproject'
```

返回仍是现有 `Page<RunSummary>`：

```json
{
  "items": [
    {
      "runId": "019b6d7e-2bd3-7d61-8a20-4d3b0a4a9a01",
      "workflowId": "019a0000-0000-7000-8000-000000000001",
      "workflowName": "示例工作流",
      "workflowRevision": 4,
      "harnessId": "019a0000-0000-7000-8000-000000000002",
      "harnessName": "local-mac-01",
      "clientId": "chenlong-mac-01",
      "instanceId": "019a0000-0000-7000-8000-000000000003",
      "state": "queued",
      "outcome": null,
      "currentNodeId": "n1",
      "archiveState": "none",
      "hidden": false,
      "createdAt": "2026-12-23T08:00:00.000Z",
      "startedAt": "2026-12-23T08:00:00.000Z",
      "finishedAt": null,
      "intentPreview": "实现同工作区排队"
    }
  ],
  "total": 1,
  "limit": 200,
  "offset": 0
}
```

### 2.1 校验与错误

| 输入 | 结果 |
|---|---|
| `clientId=` / 含空白或控制字符 / 长度 >64 | `400 validation_error`，`details.field=clientId` |
| `workspacePath=relative/path` / 含控制字符 / 长度 >1024 | `400 validation_error`，`details.field=workspacePath` |
| 未传两个参数 | 与当前行为完全一致 |
| 两参数均合法但无匹配 | `200` 空页 |
| 重复传同一参数 | 取最后一个值（沿用 `queryValue`），或由后端按自身查询解析约定处理；不要求 400 |

### 2.2 建议实现落点（供编排侧自行决定）

- 编排侧 run-orchestrator（`src/components/run`）：
  - `RunQuery` / `RunListQuery` 增加 `clientId?`、`workspacePath?`；
  - `queries.ts` 的 `list` 透传；
  - `store-run-read.ts` 的 `listRuns` 在现有 WHERE 上追加 `client_id = $n`、`workspace_path = $n`，参数化查询，不拼接字符串；
  - 复用启动时的路径规范化规则（`ensureAbsolutePath`）校验 `workspacePath`。
- 编排侧 http-gateway（`src/components/http-gateway`）：
  - `routes/run.ts` 解析并校验两个可选查询参数；
  - `openapi.yaml` 的 API-44 增加参数与描述；
  - 更新 `http-gateway/spec.md` 的 API-44 与查询规则说明。
- 测试：`tests/components/http-gateway/run-queue.test.ts` 增加一个正例覆盖精确过滤、尾斜杠规范化、单条件过滤、`total` 与非法参数；`openapi.test.ts` 断言参数存在。
- 不需要迁移、不需要新增组件、不需要修改 `RunSummary`/`RunDetail`、不需要改 UI 以外的仓库。

## 3 UI 交接（后端完成后由 `agent-flow-ui` 实现）

- 新页面：`pages/run-queue.html` + `assets/js/pages/run-queue.js`，入口为工作区列表的「队列」与目录浏览页的「运行队列」，URL 携带 `clientId` 与 `workspacePath`。
- 队列请求：`GET /api/v1/runs?state=queued&clientId=<clientId>&workspacePath=<absolutePath>&limit=200`。
- 取消请求：`POST /api/v1/runs/{id}/cancel`；勾选多条时逐条调用，汇总成功/失败并保留失败项选择。
- 页面行为：显示当前工作区与排队数量；不显示队列位置/预计时间；按现有 5 秒节奏刷新，离开队列的运行自动消失，仍存在的运行保留勾选；切换工作区清空选择并忽略旧请求返回。
- 入口不做导航栏入口；从工作区列表、目录浏览页进入。未实现前不把入口作为用户能力发布。

## 4 被否决的方案

| 方案 | 否决理由 |
|---|---|
| UI 先取全部 `state=queued`，再逐条 `GET /runs/{id}` 过滤 `workspacePath` | N+1；队列页高频刷新会放大请求量，且列表与详情刷新不同步 |
| 只按 `clientId` 过滤 | 同一执行节点下不同工作区的排队运行会混在一起，不满足「当前工作区」 |
| 把 `workspacePath` 加到 `RunSummary` | 能解决筛选但增加列表 DTO 字段；本次只需要过滤，字段不是必需，避免扩大契约 |
| 新增工作区队列端点 | 现有列表接口已具备分页/过滤/排序能力，扩展现有过滤最小；新端点会重复一套列表契约 |
| 按 `workspaceId` 过滤 | run 绑定的是绝对路径而非登记工作区 ID；未登记路径与解除登记后路径仍需可查 |

## 5 验收清单（编排侧）

1. `GET /runs?state=queued&clientId=<client>&workspacePath=<workspace>` 只返回目标工作区的排队运行；同路径不同 client 不串数据。
2. `clientId` 单独、`workspacePath` 单独、两者组合均可用；与其他过滤、分页、排序按 AND 叠加；`total` 为过滤后总数。
3. `workspacePath` 尾斜杠等价于无尾斜杠；非法 `clientId` 与非绝对/超长 `workspacePath` 返回 `400 validation_error`，字段正确。
4. 旧行为不回归：缺省只返回未隐藏运行、`created_at desc`、`state` 可重复、`workflowId`/`hidden`/分页与错误码不变。
5. 不新增端点、不新增 `RunSummary` 字段、不做迁移；`bun run check` 通过；OpenAPI 与规格同步。
6. UI 按本提案实现后，`SCN-0031` 的 T1–T4 通过，真实接口可分页返回当前工作区队列。

## 6 发布顺序

1. 编排侧实现并验证 API-44 过滤（本文提案）。
2. 编排侧回传已部署版本与真实查询示例。
3. `agent-flow-ui` 实现队列页、入口与场景测试，`SCN-0031` 转 verified 后与 `REQ-0045` 一起交付。

在步骤 1 完成前，UI 不发布队列入口，也不使用带新参数的查询；旧客户端/旧 UI 不受影响。
