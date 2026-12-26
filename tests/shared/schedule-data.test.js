import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createScheduleData,
  errorText,
  fieldError,
  EXECUTION_STATE,
  ACTIVE_EXECUTION_STATES
} from '../../assets/js/schedule/data.js';

function captureFetch(reply) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async function (url, init) {
    calls.push({ url: url, init: init });
    const body = reply && reply.error ? { error: reply.error } : (reply || {});
    return new Response(JSON.stringify(body), {
      status: reply && reply.status ? reply.status : 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };
  return { calls: calls, restore: function () { globalThis.fetch = original; } };
}

test('触发器列表只透传 enabled / limit / offset 并编码布尔值', async () => {
  const c = captureFetch({ items: [], total: 0, limit: 50, offset: 0 });
  try {
    await createScheduleData().listTriggers({ enabled: false, limit: 50, offset: 100 });
    assert.equal(c.calls[0].init.method, 'GET');
    assert.equal(c.calls[0].url, '/api/v1/triggers?enabled=false&limit=50&offset=100');
  } finally { c.restore(); }
});

test('预定义任务列表编码 workflowId / harnessId / limit / offset', async () => {
  const c = captureFetch({ items: [], total: 0, limit: 50, offset: 0 });
  try {
    await createScheduleData().listPredefinedTasks({ workflowId: 'w 1', harnessId: 'h-1', limit: 200, offset: 50 });
    assert.equal(c.calls[0].url, '/api/v1/predefined-tasks?workflowId=w+1&harnessId=h-1&limit=200&offset=50');
  } finally { c.restore(); }
});

test('创建触发器 / 预定义任务：POST 正确路径，创建返回 id + revision', async () => {
  const c = captureFetch({ id: 'x-1', revision: 1 });
  try {
    const data = createScheduleData();
    const trigger = await data.createTrigger({
      name: '工作日早晨', type: 'timer',
      config: { timezone: 'Asia/Shanghai', recurrence: { kind: 'daily', time: '09:00' } }
    });
    assert.deepEqual(trigger, { id: 'x-1', revision: 1 });
    assert.equal(c.calls[0].url, '/api/v1/triggers');
    assert.equal(c.calls[0].init.method, 'POST');
    assert.deepEqual(JSON.parse(c.calls[0].init.body).config.recurrence, { kind: 'daily', time: '09:00' });

    await data.createPredefinedTask({
      name: '评审', workflowId: 'w1', harnessId: 'h1', workspacePath: '/a', intentTemplate: 'x'
    });
    assert.equal(c.calls[1].url, '/api/v1/predefined-tasks');
    const body = JSON.parse(c.calls[1].init.body);
    assert.equal(body.name, '评审');
    assert.equal('triggerId' in body, false);
    assert.equal('enabled' in body, false);
    assert.equal('autoConfirm' in body, false);
  } finally { c.restore(); }
});

test('触发器 / 预定义任务 / 绑定更新带 If-Match，绑定启停与解绑用绑定 revision', async () => {
  const c = captureFetch({ id: 't-1', revision: 4 });
  try {
    const data = createScheduleData();
    await data.updateTrigger('t/1', 3, { name: 'new' });
    assert.equal(c.calls[0].url, '/api/v1/triggers/t%2F1');
    assert.equal(c.calls[0].init.method, 'PATCH');
    assert.equal(c.calls[0].init.headers['If-Match'], '"3"');
    assert.deepEqual(JSON.parse(c.calls[0].init.body), { name: 'new' });

    await data.updatePredefinedTask('p-1', 2, { workflowId: 'w2' });
    assert.equal(c.calls[1].url, '/api/v1/predefined-tasks/p-1');
    assert.equal(c.calls[1].init.headers['If-Match'], '"2"');

    await data.setTriggerEnabled('t-1', 5, false);
    assert.equal(c.calls[2].url, '/api/v1/triggers/t-1/enabled');
    assert.deepEqual(JSON.parse(c.calls[2].init.body), { enabled: false });

    await data.setTriggerTaskEnabled('b-1', 7, true);
    assert.equal(c.calls[3].url, '/api/v1/trigger-tasks/b-1/enabled');
    assert.equal(c.calls[3].init.method, 'PATCH');
    assert.equal(c.calls[3].init.headers['If-Match'], '"7"');
    assert.deepEqual(JSON.parse(c.calls[3].init.body), { enabled: true });

    await data.deleteTriggerTask('b-1', 8);
    assert.equal(c.calls[4].init.method, 'DELETE');
    assert.equal(c.calls[4].init.headers['If-Match'], '"8"');

    await data.deletePredefinedTask('p-1', 3);
    assert.equal(c.calls[5].init.method, 'DELETE');
    assert.equal(c.calls[5].init.headers['If-Match'], '"3"');
  } finally { c.restore(); }
});

test('trigger-tasks：列表与创建绑定走 /triggers/{id}/tasks', async () => {
  const c = captureFetch({ items: [], total: 0, limit: 50, offset: 0 });
  try {
    const data = createScheduleData();
    await data.listTriggerTasks('tr/1', { limit: 50, offset: 100 });
    assert.equal(c.calls[0].url, '/api/v1/triggers/tr%2F1/tasks?limit=50&offset=100');

    await data.createTriggerTask('tr-1', { predefinedTaskId: 'p-1' });
    assert.equal(c.calls[1].url, '/api/v1/triggers/tr-1/tasks');
    assert.equal(c.calls[1].init.method, 'POST');
    assert.deepEqual(JSON.parse(c.calls[1].init.body), { predefinedTaskId: 'p-1' });
    assert.equal(c.calls[1].init.headers['If-Match'], undefined);
  } finally { c.restore(); }
});

test('绑定 execute 省略 macroTime 不发请求体；有值时只发 {macroTime} 且不带 If-Match', async () => {
  const c = captureFetch({ runId: 'run-1' });
  try {
    const data = createScheduleData();
    const first = await data.executeTriggerTask('b-1');
    assert.deepEqual(first, { runId: 'run-1' });
    assert.equal(c.calls[0].url, '/api/v1/trigger-tasks/b-1/execute');
    assert.equal(c.calls[0].init.method, 'POST');
    assert.equal(c.calls[0].init.body, undefined);
    assert.equal(c.calls[0].init.headers['If-Match'], undefined);

    await data.executeTriggerTask('b-1', '2026-12-24T09:00:00+08:00');
    assert.deepEqual(JSON.parse(c.calls[1].init.body), { macroTime: '2026-12-24T09:00:00+08:00' });
  } finally { c.restore(); }
});

test('执行记录查询走 /trigger-tasks/{id}/executions 并编码分页参数', async () => {
  const c = captureFetch({ items: [], total: 0, limit: 50, offset: 0 });
  try {
    await createScheduleData().listTriggerExecutions('b/1', { limit: 50, offset: 100 });
    assert.equal(c.calls[0].url, '/api/v1/trigger-tasks/b%2F1/executions?limit=50&offset=100');
    assert.equal(c.calls[0].init.method, 'GET');
  } finally { c.restore(); }
});

test('listAllPredefinedTasks / listAllTriggerTasks 按 total 拉全量分页', async () => {
  const original = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async function (url) {
    urls.push(url);
    const isSecond = /offset=200/.test(url);
    const all = [];
    for (let i = 0; i < 250; i++) all.push({ id: 'p' + i, name: '任务' + i });
    const isBinding = /\/tasks/.test(url);
    const items = isBinding ? all.slice(0, 250).map(function (x) { return { id: 'b' + x.id }; }) : all;
    const offset = isSecond ? 200 : 0;
    return new Response(JSON.stringify({ items: items.slice(offset, offset + 200), total: 250, limit: 200, offset: offset }), {
      status: 200, headers: { 'Content-Type': 'application/json' }
    });
  };
  try {
    const data = createScheduleData();
    const predefs = await data.listAllPredefinedTasks();
    assert.equal(predefs.length, 250);
    assert.equal(urls[0], '/api/v1/predefined-tasks?limit=200&offset=0');
    assert.equal(urls[1], '/api/v1/predefined-tasks?limit=200&offset=200');
    const bindings = await data.listAllTriggerTasks('tr-1');
    assert.equal(bindings.length, 250);
    assert.ok(urls.some(function (u) { return u.includes('/triggers/tr-1/tasks') && u.includes('offset=200'); }));
  } finally { globalThis.fetch = original; }
});

test('错误文案映射 409 / 428 / 一次性过期 / 预定义任务与触发器引用', () => {
  assert.equal(errorText({ status: 409, code: 'name_conflict' }), '名称已存在，请换一个名称');
  assert.match(errorText({ status: 409, code: 'revision_conflict', details: { currentRevision: 5 } }), /当前版本 5/);
  assert.equal(errorText({ status: 409, code: 'invalid_state', details: { reason: 'no_future_occurrence' } }),
    '该一次性触发时间已过，不能重新启用');
  assert.match(errorText({
    status: 409, code: 'referenced',
    details: { asset: { type: 'trigger' }, references: [{ type: 'predefined_task', id: 'p-1', name: '每天评审' }] }
  }), /每天评审/);
  assert.match(errorText({
    status: 409, code: 'referenced',
    details: { asset: { type: 'predefined_task' }, references: [{ type: 'trigger', id: 'tr-1', name: '工作日' }] }
  }), /工作日/);
  assert.equal(errorText({ status: 428, code: 'precondition_required' }), '缺少版本条件，请刷新后重试');
  assert.equal(errorText({ status: 0 }), '无法连接后端，请检查 BFF 服务');
});

test('fieldError 取 details.field 或 issues 的第一条（含 predefinedTaskId）', () => {
  assert.deepEqual(fieldError({
    code: 'validation_error',
    details: { field: 'predefinedTaskId', reason: '该触发器已绑定此预定义任务' }
  }), { field: 'predefinedTaskId', message: '该触发器已绑定此预定义任务' });
  assert.deepEqual(fieldError({
    code: 'validation_error',
    details: { issues: [{ path: 'workspacePath', message: '路径不合法' }] }
  }), { field: 'workspacePath', message: '路径不合法' });
  assert.equal(fieldError({ code: 'revision_conflict' }), null);
});

test('执行状态词表与活动状态只包含 pending / starting', () => {
  assert.deepEqual(EXECUTION_STATE, { pending: '待启动', starting: '启动中', started: '已启动', failed: '启动失败' });
  assert.deepEqual(ACTIVE_EXECUTION_STATES, ['pending', 'starting']);
});
