---
layer: history
module: instances
status: frozen
updated: 2026-12-22
---

# 工序结果：同工作区多运行排队与人工等待调度（UI）

## 1 结论

`REQ-0042` 已交付：UI 识别 `RunState.queued` 并将其纳入活动态；列表与详情显示「排队中」，详情提供排队横幅、终止入口并继续轮询；人工确认或超时续跑返回 `queued` 时按响应更新页面并提示「已提交，排队等待执行位」；`waiting_resume` 不再声称占用工作区；终止只作用于目标运行；旧 `409 run_conflict` 错误映射已移除。

## 2 实现与文件

- `CMP-run-data`：`assets/js/run/data.js` 增加 `RUN_STATE.queued`，`ACTIVE_STATES` 加入 `queued`，删除 `run_conflict` 文案分支。
- `CMP-instances`：`assets/js/pages/instances.js` 的「进行中」Tab 纳入 `queued`，统一终止确认文案与启动成功提示；`assets/js/pages/instance-detail.js` 新增排队横幅、确认/续跑按响应状态提示、更新 `waiting_resume` 文案与终止确认；`pages/instance-detail.html` 增加中性排队横幅样式。
- 节点弹层：`assets/js/run/node-view.js` 的等待继续卡改为 `继续后节点进入「待执行」，取得工作区执行位后再变为「运行中」。`。
- 测试夹具与场景：`tools/fake-b1.js` 支持 `resumeQueued` / `decisionQueued` 与带消息的启动失败注入；`tools/verify-m1-scenarios.js` 新增 `SCN-0004` T27–T32，更新 T5 启动提示与 T9 文案断言；`tests/shared/run-data.test.js` 断言 queued 活动态与旧文案移除。
- 文档：`REQ-0042`、`SCN-0004`、`CMP-instances` / `CMP-run-data` 规格、`architecture.md`、`roadmap.md`（M32）、README 与场景索引同步。

## 3 验收对照

| 验收 | 落点与结果 |
|---|---|
| `queued` 进入「进行中」、标签「排队中」、有终止且不去重 | `SCN-0004-T27` 通过 |
| 详情排队横幅、无确认/继续入口、有终止、轮询后自动转运行中 | `SCN-0004-T28` 通过 |
| 人工确认后返回 `queued` 的提示与横幅 | `SCN-0004-T29` 通过 |
| 超时续跑后返回 `queued` 的提示、旧 `taskId` 与节点待执行 | `SCN-0004-T30` 通过 |
| 终止只结束目标运行，不影响同工作区其他运行 | `SCN-0004-T31` 通过 |
| 旧 `run_conflict` 映射移除、启动失败保留弹窗 | `SCN-0004-T32` 通过 |
| `waiting_resume` 新文案与节点继续卡文案 | `SCN-0004-T9` 与规格同步 |
| 启动成功提示 | `SCN-0004-T5` 通过 |

## 4 验证记录

| 项 | 结果 |
|---|---|
| `node tools/verify-m1-scenarios.js SCN-0004` | 32 passed / 0 failed（2026-12-22） |
| `npm run test:gate` | PASS（syntax/style/docs/index/deps/architecture/scenario-trace；`tests/shared` 44/44、contract 8/8、BFF 17/17） |
| `npm run test:scenarios` | 112 passed / 0 failed（2026-12-22） |
| `npm run test:smoke` | 16/16 页面通过 |
| `npm run test:observability` | 15 passed / 0 failed（SCN-0021） |
| `npm run test:workflow` | 38 条纯逻辑 + SCN-0018 15/15 + SCN-0019 28/28 |

## 5 边界与残留

- 后端不提供队列位置、预计等待时间、排队顺序、手动调序、优先级或分段耗时；UI 不展示也不推算，等待不设失败阈值。
- 启动接口只返回 `{runId}`，UI 不预判新运行进入 `queued` 还是已推进首节点；详情按查询到的状态展示。
- 同工作区多条未结束运行是合法数据，列表不去重、不按状态重排；排序沿用后端 `created_at desc`。
- `queued` 节点的 `taskId` 可能为空或保留旧任务，按钮显隐只依据 run/node 的 `state`。
