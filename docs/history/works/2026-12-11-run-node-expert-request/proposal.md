---
layer: history
module: instances
status: frozen
updated: 2026-12-11
---

# 编排侧接口提案：最初请求与节点历次提示词

> 目标仓库：`agent-flow-orchaster`。本文只描述改动，不在该仓库落代码。
> UI 需求：`REQ-0037`；UI 场景：`SCN-0021`。状态：已确认（2026-12-11；后端 `API-62` 与 `RunDetail.intentMarkdown` 已交付）。
> 后端已按本提案落地；UI 已接 live，未在 `intent.md` 或会话事件上做兜底。

## 0 结论

两处**加法**，都向后兼容，不需要数据库迁移：

1. `RunDetail` 增加 `intentMarkdown: string`，直接读已存在的 `workflow_run.intent_markdown`。
2. 新增 `GET /api/v1/runs/{id}/nodes/{nodeId}/prompts`，按实际下发顺序返回该节点每次 prompt（来自 `task.prompt`；同一 `visit` 可有多条，例如确认点续跑）。

不做：把 prompt 放进 `RunNodeView`（轮询负载爆炸）、让 run 组件直接读 `task` 表（越过调度器数据所有权）、把 prompt 另存一份到 run/artifact（制造第二真相）。

## 1 为什么需要

- `workflow_run.intent_markdown` 在启动时写入，是「最初请求」的唯一原文；当前 `RunDetail` 没有透出，UI 只能去 task-space 翻 `intent.md`，而该文件由 start 节点模型写盘，可能被后续改写或尚未生成。
- 编排侧每次派发都会调用 `composeNodePrompt` 生成 prompt 并写入 `task.prompt`；同一节点回退重跑会产生新的 `visit` 和新 prompt，但当前 HTTP 面只暴露 `taskId`，没有 prompt。排查「模型为什么没按流程走」只能下载会话日志或猜。
- 会话 preview 事件明确不含 prompt；rich SSE 的 `kind:"prompt"` 只在实时流出现且会截断，不能作为历史证据。

## 2 契约 A：`RunDetail.intentMarkdown`

### 2.1 DTO

```ts
export type RunDetail = RunSummary & {
  /** 启动时冻结的工作流图；工作流删除后仍可展示。 */
  graph: WorkflowGraph;
  workspacePath: string;
  taskSpacePath: string;
  /** 启动诉求原文；启动时冻结，start 节点 prompt 使用同一份内容。 */
  intentMarkdown: string;
  autoConfirm: boolean;
  finalMessage: string | null;
  error: { code: string; message: string } | null;
  nodes: RunNodeView[];
};
```

只加在 `RunDetail`，**不加** `RunSummary`：列表与 5 秒轮询不需要 payload 变重。

### 2.2 映射

`src/components/run/queries.ts` 的 `detailOf` 增加：

```ts
intentMarkdown: run.intent_markdown,
```

`run.intent_markdown` 由 `RUN_COLUMNS` 已有的 `intent_markdown` 读取，无新查询。

### 2.3 OpenAPI

`components/schemas/RunDetail` 的 `required` 增加 `intentMarkdown`，`properties` 增加：

```yaml
intentMarkdown:
  type: string
  description: 启动诉求原文；启动时冻结，start 节点 prompt 使用同一份内容。
```

### 2.4 兼容与边界

- 存量 `workflow_run` 行都有非空 `intent_markdown`（迁移 `0001_baseline.sql` 的 `not null` + 长度检查），无需回填。
- 响应可能达到 256 KiB（HTTP 入参上限）；只在详情返回，不进入列表、不进入 5 秒轮询之外的路径。
- 权限与 `GET /runs/{id}` 完全一致，不新增审计或脱敏规则；原文按现状返回。
- 旧客户端忽略新字段；新 UI 对字段缺失显示「当前后端未返回最初请求」，不读文件兜底。

## 3 契约 B：节点历次提示词

### 3.1 端点

| 项 | 值 |
|---|---|
| 方法 / 路径 | `GET /api/v1/runs/{id}/nodes/{nodeId}/prompts` |
| 建议编号 | `API-62`（当前最大为 `API-61`） |
| 用途 | 运行观察者只读查看该节点每次实际下发的 prompt |
| 成功 | `200 RunNodePromptList` |
| 失败 | `400 BadRequest`（`nodeId` 形状非法）；`404 NotFound`（run 不存在 / 节点不在图快照）；`500` / `503` 沿用现有响应 |
| 幂等/并发 | 只读，不取 run 锁，不推进状态；可重复调用 |
| 冷热 | 冷（调试面，非轮询）；不受 5 秒轮询调用 |

### 3.2 响应

```json
{
  "runId": "aaaaaaaa-0000-4000-8000-000000000002",
  "nodeId": "n2",
  "items": [
    {
      "visit": 1,
      "taskId": "0190f1c2-...",
      "attempt": 1,
      "state": "done",
      "prompt": "[agent-flow工作流任务]\n本次任务执行相关记录的 task-space：/...\n…",
      "createdAt": "2026-12-11T05:12:22.000Z",
      "dispatchedAt": "2026-12-11T05:12:23.000Z",
      "finishedAt": "2026-12-11T05:24:08.000Z"
    },
    {
      "visit": 1,
      "taskId": "0190f1d0-...",
      "attempt": 1,
      "state": "done",
      "prompt": "[agent-flow工作流任务]\n…\n[人工确认]\n问题：是否允许修改契约？\n人工决定：通过\n人的回答/意见：允许，按最小改动…",
      "createdAt": "2026-12-11T05:25:41.000Z",
      "dispatchedAt": "2026-12-11T05:25:42.000Z",
      "finishedAt": "2026-12-11T05:38:10.000Z"
    },
    {
      "visit": 2,
      "taskId": "0190f1d8-...",
      "attempt": 1,
      "state": "done",
      "prompt": "[agent-flow工作流任务]\n…\n[本次进入] 节点「代码评审」判定 fail…",
      "createdAt": "2026-12-11T05:41:02.000Z",
      "dispatchedAt": "2026-12-11T05:41:03.000Z",
      "finishedAt": "2026-12-11T05:46:40.000Z"
    }
  ]
}
```

### 3.3 语义

- 一条 item = 该节点的一次实际下发（`task` 表中的一行），**不是**只看 `run_node.task_id` 的当前值。确认点人工回答会为同一 `visit` 再建一个 task 并替换 `run_node.task_id`；旧 task 仍保留，必须出现在列表里。
- `visit` 由 `run_node` 每一轮的当前 `task_id` 作为锚点，再按 task `createdAt` 的先后把两次锚点之间的 task 归到同一轮；因此同一 `visit` 可以有多条 item（初始下发 + 确认续跑），回退重跑则产生新的 `visit`。
- 排序：先 `visit` 升序，再 `createdAt` 升序；不按 `taskId`、不按当前节点状态重排。
- `prompt` 原样取 `task.prompt`，不在读取时重新 `composeNodePrompt`，避免与历史内容漂移；不摘要、不截断。
- `attempt` 取 `task.attempt`；`resume` 重开同一 task 时 attempt 递增、prompt 不变，item 仍只有一条，时间戳显示当前 attempt。
- `state` 取 `task.state`（`queued` / `dispatched` / `done`）；它是调度器视角的当下值，允许比 run 详情晚一拍，调试面接受。
- `confirm` 节点与尚未派发的节点没有 task，不产生 item；节点在图中但从未派发时返回 `items: []`，不是 404。
- 节点不在 `RunDetail.graph` 快照中 → 404（`not_found`），避免把拼错的 nodeId 当成空结果。
- 本轮**不提供** `visit` 查询参数、分页、搜索或下载；prompt 单条上限 1 MiB，通常远小于此；UI 在用户展开调试区时才请求一次。
- **run 归属**：同一 `instance_id` 上的串行运行会共享 instance，不能只按 `instance_id + node_id` 查全部 task；查询必须用本次 run 的时间窗（`run.created_at` 到 `run.finished_at`；active run 到 `now`）限定。同工作区并发运行由 `run_conflict` 阻止，时间窗不会与其他 run 重叠。


### 3.4 OpenAPI

路径放在 `"/api/v1/runs/{id}/nodes/{nodeId}/session"` 之前或之后均可，保持 Run tag 分组：

```yaml
"/api/v1/runs/{id}/nodes/{nodeId}/prompts":
  parameters:
  - "$ref": "#/components/parameters/Actor"
  - "$ref": "#/components/parameters/RequestId"
  - "$ref": "#/components/parameters/Id"
  - "$ref": "#/components/parameters/NodeId"
  get:
    tags:
    - Run
    summary: API-62 查询节点历次提示词
    operationId: listRunNodePrompts
    x-api-id: API-62
    x-component-method: run.listNodePrompts
    description: 返回该节点在本 run 内每次实际下发的 prompt，按 visit 与实际下发顺序排列；同一 visit 可多条；只读，不含 sessionId/attemptId。
    responses:
      '200':
        description: 节点提示词列表。
        content:
          application/json:
            schema:
              "$ref": "#/components/schemas/RunNodePromptList"
      '400':
        "$ref": "#/components/responses/BadRequest"
      '404':
        "$ref": "#/components/responses/NotFound"
      '500':
        "$ref": "#/components/responses/InternalError"
      '503':
        "$ref": "#/components/responses/ServiceUnavailable"
```

Schema（放在 `RunNodeView` 附近）：

```yaml
RunNodePrompt:
  description: 节点一次实际下发的提示词。
  type: object
  required:
  - visit
  - taskId
  - attempt
  - state
  - prompt
  - createdAt
  - dispatchedAt
  - finishedAt
  properties:
    visit:
      type: integer
      minimum: 1
    taskId:
      type: string
      format: uuid
    attempt:
      type: integer
      minimum: 1
    state:
      type: string
      enum:
      - queued
      - dispatched
      - done
    prompt:
      type: string
    createdAt:
      type: string
      format: date-time
    dispatchedAt:
      type: string
      format: date-time
      nullable: true
    finishedAt:
      type: string
      format: date-time
      nullable: true
RunNodePromptList:
  description: 节点历次提示词列表；按 visit 升序。
  type: object
  required:
  - runId
  - nodeId
  - items
  properties:
    runId:
      type: string
      format: uuid
    nodeId:
      type: string
    items:
      type: array
      items:
        "$ref": "#/components/schemas/RunNodePrompt"
```

### 3.5 数据归属与实现落点

`task` 表归调度器；run 组件不直连 `task`。调度器提供只读的时间窗查询，run 用 `run_node` 的当前 task 锚点把 task 归到 `visit`。

1. `src/components/scheduler/types.ts` 增加：

```ts
export type TaskPromptView = {
  taskId: string;
  attempt: number;
  state: TaskState;
  prompt: string;
  createdAt: string;
  dispatchedAt: string | null;
  finishedAt: string | null;
};

export type SchedulerPromptRead = {
  /**
   * 调试只读：列出某 instance 某节点在 [from, to] 内创建的全部 task，
   * 包含被确认点续跑替换掉的旧 task；按 created_at 升序。
   */
  listTaskPrompts(input: {
    instanceId: string;
    nodeId: string;
    from: Date;
    to: Date;
  }): Promise<TaskPromptView[]>;
};
```

`SchedulerService` 不加这个方法；`SchedulerHandle = SchedulerService & SchedulerPresenceRead & SchedulerPromptRead`，与 `presence` 同一模式。现有 fake 需要补 `listTaskPrompts`。

2. `src/components/scheduler/store.ts` 增加一条只读查询（复用现有 `SELECT`）：

```ts
listByInstanceNodeBetween: (instanceId: string, nodeId: string, from: Date, to: Date) =>
  db.query<TaskRow>(
    `${SELECT}
      where t.instance_id = $1 and t.node_id = $2
        and t.created_at >= $3 and t.created_at <= $4
      order by t.created_at asc, t.id asc`,
    [instanceId, nodeId, from, to],
  ),
```

3. `src/components/scheduler/service.ts` 实现 `listTaskPrompts`：调用上面查询，映射为 `TaskPromptView`（`createdAt`/`dispatchedAt`/`finishedAt` 用 `toIso`/`toIsoOrNull`）。

4. `src/components/run/types.ts` 增加视图与 Service 方法：

```ts
/** 任务状态是调度器词表；HTTP 契约只暴露这三值，不把 TaskState 类型带进 run 的公开契约。 */
export type RunNodePromptState = "queued" | "dispatched" | "done";

export type RunNodePromptView = {
  visit: number;
  taskId: string;
  attempt: number;
  state: RunNodePromptState;
  prompt: string;
  createdAt: string;
  dispatchedAt: string | null;
  finishedAt: string | null;
};

export type RunNodePromptList = {
  runId: string;
  nodeId: string;
  items: RunNodePromptView[];
};

// RunService
listNodePrompts(input: { runId: string; nodeId: string }): Promise<RunNodePromptList>;
```

5. `src/components/run/queries.ts`：新增只读查询，不调用 `advance`、不取锁：

```ts
async listNodePrompts(input: { runId: string; nodeId: string }): Promise<RunNodePromptList> {
  const run = await runtime.loadRun(input.runId);
  if (nodeById(runtime.graphFor(run), input.nodeId) === null) {
    throw new NotFoundError("node", input.nodeId);
  }
  const rows = (await runtime.store.listNodes(runtime.deps.db, run.id))
    .filter((row) => row.node_id === input.nodeId)
    .sort((a, b) => a.visit - b.visit);
  const from = new Date(run.created_at);
  const to = run.finished_at === null ? runtime.deps.clock.now() : new Date(run.finished_at);
  const tasks = await runtime.deps.scheduler.listTaskPrompts({
    instanceId: run.instance_id,
    nodeId: input.nodeId,
    from,
    to,
  });
  // 对每个 visit 的当前 task 锚点，把 tasks 中位于上一锚点之后、本锚点之前的 task 归入该 visit；
  // 确认点续跑会替换当前 task，但旧 task 仍在 tasks 里，归入同一 visit。
  const items: RunNodePromptView[] = [];
  let cursor = 0;
  rows.forEach((row) => {
    if (row.task_id === null) return;
    const anchor = tasks.findIndex((task) => task.taskId === row.task_id);
    if (anchor < cursor) return;
    for (let i = cursor; i <= anchor; i += 1) {
      items.push({ visit: row.visit, ...tasks[i] });
    }
    cursor = anchor + 1;
  });
  // 竞态下锚点之后仍有 task：归到最后一轮，不丢弃。
  const lastVisit = rows.length > 0 ? rows[rows.length - 1].visit : null;
  if (lastVisit !== null) {
    for (let i = cursor; i < tasks.length; i += 1) {
      items.push({ visit: lastVisit, ...tasks[i] });
    }
  }
  return { runId: run.id, nodeId: input.nodeId, items };
}
```

说明：

- `listNodes` 先按 `visit` 升序；`tasks` 按 `createdAt` 升序。锚点算法不依赖 `run_node` 的行数等于 task 数。
- 时间窗是 run 级：同一 instance 上的串行运行共享 instance，不能只按 `instance_id + node_id` 查全部 task；`run.created_at` 到 `run.finished_at`（active 到 `now`）是本次 run 的 task 范围，同工作区并发运行由 `run_conflict` 阻止。
- 如果 `row.task_id` 指向的 task 已不存在（异常清理），跳过该锚点；`cursor` 不前移，后续锚点仍能覆盖。

6. `src/components/run/service.ts` 暴露 `listNodePrompts: queries.listNodePrompts`。

7. `src/components/http-gateway/routes/run.ts`：

```ts
if (segments.length === 5 && segments[4] === "prompts") {
  return runNodePrompts(ctx, runService, runId, nodeId);
}
```

```ts
async function runNodePrompts(
  ctx: RouteContext,
  runService: RunService,
  runId: string,
  nodeId: string,
): Promise<Response> {
  if (ctx.request.method !== "GET") throw new NotFoundError("路径", ctx.path);
  return json(await runService.listNodePrompts({ runId, nodeId }));
}
```

### 3.6 为什么不用这些方案

| 方案 | 否决理由 |
|---|---|
| 只 join `run_node.task_id` 取当前 task | 确认点会为同一 visit 再建 task 并替换 `task_id`，初始 prompt 会丢；用户要的是「全部提示词」 |
| 按 `instance_id + node_id` 查全部 task | 同一 instance 会被同一工作区的多次运行复用，会把历史 run 的 prompt 混进来；必须加 run 时间窗 |
| `RunNodeView` 增加 `prompt` | 每次 `GET /runs/{id}` 与 5 秒轮询都会重复携带最多 N×1 MiB 的 prompt；详情页不是调试面 |
| run 组件直接 `select task.prompt` | `task` 归调度器；绕过端口会让调度器的列/状态语义与 run 耦合 |
| 复用会话 SSE 的 `kind:"prompt"` rich 事件 | 只在实时流出现，历史事件接口明确不含 prompt，且客户端侧会截断 |
| 派发时把 prompt 另存到 run/artifact | 制造第二真相；已有 `task.prompt` 是唯一权威；还要处理保留策略 |
| 给 `task` 增加 `run_id`/`visit` 列 | 能更直接地归属，但本轮需要迁移且把 run 概念带进调度器；时间窗 + 锚点已能覆盖当前模型，列为未来演进 |

## 4 后端测试清单

在 `agent-flow-orchaster` 现有测试栈内补：

**service.test.ts**

- `get(runId)` 返回 `intentMarkdown`，与 `start` 入参逐字一致；列表不返回该字段（类型/响应形状）。
- 回退重跑：`listNodePrompts` 返回 `visit: [1, 2]`，第 2 条 prompt 含进入原因块；两条 prompt 不同。
- **确认点续跑**：同一 `visit` 先初始下发、再人工确认续跑；`listNodePrompts` 返回 **2 条同 visit** 的 item，第 1 条是初始 prompt，第 2 条含 `[人工确认]` 与人的回答/意见；第 1 条不因 `task_id` 被替换而丢失。
- 超时续跑：同一 task 的 `attempt` 递增，`listNodePrompts` 仍只有一条该 visit，`prompt` 不变。
- 同一 instance 上连续两次 run（不同 runId）：第二次 run 的 `listNodePrompts` 不包含第一次 run 的 task。
- `confirm` 节点：`items` 为空（没有 task）。
- 图中不存在的 nodeId：抛 `NotFoundError`；run 不存在：`NotFoundError`。
- 只读：调用前后 run/node 状态、`updated_at`、任务状态不变。

**http-gateway/run-observability.test.ts（或新 run-prompts.test.ts）**

- `GET .../prompts` 200，字段齐全、`items[].visit` 非降序、同 visit 内 `createdAt` 升序、`prompt` 原文一致。
- 404：run 不存在、node 不在图；200 空列表：node 存在但未派发。
- `POST .../prompts` 走 404（与现有路由方法的约定一致）。
- 响应不出现 `sessionId`/`attemptId`。

**scheduler/service.test.ts**

- `listTaskPrompts` 返回 `taskId/attempt/state/prompt/createdAt/dispatchedAt/finishedAt`；按 `createdAt` 升序；时间窗外与别的 node 的 task 不返回。
- 不存在 task 的 instance/node 返回空数组；非法 `instanceId`/`nodeId` 抛校验错误（若沿用 `ensureUuid`/`ensureClientId` 的校验习惯）。

**openapi 测试**

- `RunDetail.required` 含 `intentMarkdown`；路径与 `RunNodePromptList` schema 可解析；`x-api-id: API-62`。

## 5 UI 对接契约（本仓库，待后端合并后执行）

### 5.1 弹层结构

Tab 顺序：概要 / **专家** / 文件 / 执行会话 / 会话日志。

```
专家
┌──────────────────────────────────────────────────────────────┐
│ [色块] 专家名  [已停用]                                       │
│ 角色：一句话定位       性格：标签 · 标签                      │
│ ▸ 职责范围（Markdown，默认折叠）                              │
├─ Skill 组合（按装配顺序）                                     │
│  1  [分类] Skill 名称            一句话描述…        [查看]    │
│  2  …                                                         │
├─ 最初请求                                                     │
│  Markdown 原文（最大高度内滚动，不截断内容）                  │
├─ ▸ 调试 · 节点提示词（默认折叠；展开时懒加载）                │
│   第 1 轮 · 第 1 次下发 · attempt 1 · done · 05-12 22:22     │
│   [完整 prompt 原文，等宽、内部滚动、可复制]                  │
│   第 1 轮 · 第 2 次下发（人工确认后续跑）· 05-12 22:25       │
│   [完整 prompt 原文]                                          │
│   第 2 轮 · 第 1 次下发 · done · 05-31 02:31                 │
│   [完整 prompt 原文]                                          │
└──────────────────────────────────────────────────────────────┘
```

- 点 Skill 行：动态加载共享 Skill 面板（查看态），叠在节点弹层之上；关闭后节点弹层保持原 Tab、轮次与滚动位置。面板传 `readOnly: true`，隐藏「编辑」入口、只保留下载/关闭，进入不了编辑态，也不写草稿。
- 专家详情取 live `GET /experts/{id}`；若专家在运行后被编辑，Skill 列表可能与历史 prompt 不一致，`prompt` 原文是当时下发内容的唯一证据，UI 在调试区标题旁注明「提示词为下发时原文」。
- 最初请求与提示词都只读；不提供编辑、重跑、导出。调试区提供「刷新」按钮，**不随 5 秒轮询自动请求**，避免把大响应放进轮询。

| 后端事实 | UI 消费 |
|---|---|
| `RunDetail.intentMarkdown` | 节点弹层「专家」Tab 的「最初请求」，Markdown 渲染；字段缺失显示「当前后端未返回最初请求」 |
| `GET .../prompts` | 「专家」Tab 内默认折叠的「调试 · 节点提示词」；展开时懒加载，按 `visit` 升序、同 `visit` 按 `createdAt` 升序逐条展示 `prompt` 原文；同一 `visit` 多条时标注「第 k 次下发」，附 attempt/任务 ID/时间 |
| `GET /experts/{id}` + `SKPM` | 专家卡与 Skill 列表；Skill 以 `readOnly` 查看态打开，不出现编辑入口 |
| `RunDetail.taskSpacePath` / `workspacePath` | 文件视图当前目录绝对路径（前端拼接，不需要新接口） |
| 无 | 会话概览紧凑化（纯 CSS/布局，不需要新接口） |

UI 数据层 `CMP-run-data` 只加一个只读方法：

```js
listNodePrompts(runId, nodeId) // GET /api/v1/runs/{runId}/nodes/{nodeId}/prompts
```

不缓存响应；调试区每次展开/重试都重新请求。`intentMarkdown` 随 `RunDetail` 一起返回，不另加请求。

UI 不在 `intent.md` 与会话事件之间做兜底：「最初请求」只有 `intentMarkdown` 一个来源；提示词只有 prompts 端点一个来源。后端未就绪时显示明确占位与「后端未提供」说明。

## 6 文档与发布影响

后端仓库（按该项目 doc-layout）：

- `docs/design/components/run/spec.md`：`RunDetail` DTO、`RunService` 方法表、验证计划。
- `docs/design/components/scheduler/spec.md`：`SchedulerPromptRead.listTaskPrompts` 只读端口、时间窗查询与 fake 要求。
- `docs/design/components/http-gateway/spec.md`：API 表新增 `API-62`、DTO 段补 `RunNodePrompt*`、`RunDetail` 字段。
- `src/components/http-gateway/openapi.yaml`：路径、schema、`RunDetail.intentMarkdown`。
- 需求 / 场景 / 工序：按后端仓库惯例登记本次改动（新增 REQ/SCN 或在既有运行编排场景追加断言），与本提案的 DTO 保持一致。

UI 仓库：

- `docs/requirements/REQ-0037-run-node-expert-request.md`
- `docs/history/works/2026-12-11-run-node-expert-request/brief.md`
- `docs/design/scenarios/operations/instances/inspect-node-observability/scenario.md`（新增 T9–T12）
- `docs/design/scenarios/assets/expert-registry/open-skill-panel/scenario.md`（`SCN-0025`：面板 `readOnly` 查看态）
- `docs/design/components/{instances,run-files,run-session,run-data,skills,ui-shell}/spec.md`

## 7 风险与开放问题

- **响应体积**：prompt 单条上限 1 MiB；节点多次进入时总响应可能达到数 MiB。UI 懒加载且不落缓存；若后续出现超多轮节点，再评估 `visit` 过滤或分页。本轮不加。
- **同一 visit 多条 prompt**：确认点 `pass`/`reject` 会为同一 visit 新建 task 并替换 `run_node.task_id`；UI 不得按 `taskId` 去重或只展示当前 task，必须把同一 visit 的所有下发按时间完整列出。
- **状态时序**：`listTaskPrompts` 读调度器 task 的当下状态，可能比 run 详情的节点状态晚一拍；调试面接受，不在读取时做状态推断。
- **确认点与 run_node 锚点**：`run_node.task_id` 只保留该 visit 最后一次下发；本端点用 run 时间窗 + 每轮当前 task 锚点，把被替换的 task 归入同一 visit。如果未来锚点不再保留，或同一 visit 的 task 顺序无法由 `createdAt` 判定，应改为在 task 上持久化 `visit`（见上一节备选方案）。
- **敏感内容**：prompt 可能包含路径、任务说明与人工意见；端点权限与 run 详情一致，不新增脱敏。若后端后续引入鉴权策略，本端点随 run 详情一起受控。
- **run 时间窗**：任务归属依赖 `run.created_at` → `run.finished_at`（active 到 now）与数据库时钟；同一工作区并发运行由 `run_conflict` 阻止，若未来允许同一 instance 并发 run，需要改为在 task 上持久化 `run_id`/`visit`。
- **命名待确认**：端点名 `prompts`、schema 名 `RunNodePrompt*`、API 编号 `API-62` 均可由后端评审调整；调整后同步本文件与 `REQ-0037`。

## 8 交付检查清单（后端）

- [ ] `RunDetail.intentMarkdown` 在 DTO、`detailOf`、OpenAPI 三处一致。
- [ ] `SchedulerPromptRead.listTaskPrompts` 有实现、有 fake、有契约测试。
- [ ] `RunService.listNodePrompts` 只读、按 visit 与 createdAt 升序、同一 visit 多条不丢、空列表与 404 语义符合本文。
- [ ] 路由 `GET /runs/{id}/nodes/{nodeId}/prompts` 与 `API-62` 一致。
- [ ] 后端 `typecheck` + 相关测试 + openapi 测试通过。
- [ ] 后端文档与 REQ/SCN 更新，和本提案无冲突。
- [ ] UI 对接确认：字段名/端点/错误码冻结后，UI 再开工 T-0037-03。
