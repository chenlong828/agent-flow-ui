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
  return {
    calls: calls,
    restore: function () { globalThis.fetch = original; }
  };
}

test('计划任务数据服务：触发器列表只透传支持参数与布尔字面量', async () => {
  const c = captureFetch({ items: [], total: 0, limit: 50, offset: 0 });
  try {
    await createScheduleData().listTriggers({ enabled: false, limit: 50, offset: 100 });
    assert.equal(c.calls[0].init.method, 'GET');
    assert.equal(c.calls[0].url, '/api/v1/triggers?enabled=false&limit=50&offset=100');
  } finally { c.restore(); }
});

test('计划任务数据服务：任务列表查询编码 triggerId / workflowId / enabled / limit / offset', async () => {
  const c = captureFetch({ items: [], total: 0, limit: 50, offset: 0 });
  try {
    await createScheduleData().listTasks({ triggerId: 't 1', workflowId: 'w-1', enabled: true, limit: 200, offset: 50 });
    assert.equal(c.calls[0].url,
      '/api/v1/scheduled-tasks?triggerId=t+1&workflowId=w-1&enabled=true&limit=200&offset=50');
  } finally { c.restore(); }
});

test('计划任务数据服务：create 发 POST，update 用 PATCH 并带 If-Match；响应只有 id/revision', async () => {
  const c = captureFetch({ id: 't-1', revision: 2 });
  try {
    const created = await createScheduleData().createTrigger({ name: 'x', type: 'timer', config: { timezone: 'Asia/Shanghai', recurrence: { kind: 'daily', time: '09:00' } } });
    assert.deepEqual(created, { id: 't-1', revision: 2 });
    assert.equal(c.calls[0].url, '/api/v1/triggers');
    assert.equal(c.calls[0].init.method, 'POST');
    assert.deepEqual(JSON.parse(c.calls[0].init.body).config.recurrence, { kind: 'daily', time: '09:00' });

    await createScheduleData().updateTrigger('t/1', 3, { name: 'new' });
    assert.equal(c.calls[1].url, '/api/v1/triggers/t%2F1');
    assert.equal(c.calls[1].init.method, 'PATCH');
    assert.equal(c.calls[1].init.headers['If-Match'], '"3"');
    assert.deepEqual(JSON.parse(c.calls[1].init.body), { name: 'new' });
  } finally { c.restore(); }
});

test('计划任务数据服务：启停走独立 /enabled 端点并带 If-Match；删除带 If-Match', async () => {
  const c = captureFetch({ id: 't-1', revision: 4 });
  try {
    await createScheduleData().setTriggerEnabled('t-1', 3, false);
    assert.equal(c.calls[0].url, '/api/v1/triggers/t-1/enabled');
    assert.equal(c.calls[0].init.method, 'PATCH');
    assert.equal(c.calls[0].init.headers['If-Match'], '"3"');
    assert.deepEqual(JSON.parse(c.calls[0].init.body), { enabled: false });

    await createScheduleData().setTaskEnabled('s-1', 7, true);
    assert.equal(c.calls[1].url, '/api/v1/scheduled-tasks/s-1/enabled');
    assert.deepEqual(JSON.parse(c.calls[1].init.body), { enabled: true });

    await createScheduleData().deleteTrigger('t-1', 4);
    assert.equal(c.calls[2].init.method, 'DELETE');
    assert.equal(c.calls[2].init.headers['If-Match'], '"4"');
  } finally { c.restore(); }
});

test('计划任务数据服务：execute 省略 macroTime 时不发请求体，提供时只发 {macroTime}', async () => {
  const c = captureFetch({ runId: 'run-1' });
  try {
    const data = createScheduleData();
    const first = await data.executeTask('s-1');
    assert.deepEqual(first, { runId: 'run-1' });
    assert.equal(c.calls[0].url, '/api/v1/scheduled-tasks/s-1/execute');
    assert.equal(c.calls[0].init.method, 'POST');
    assert.equal(c.calls[0].init.body, undefined);
    assert.equal(c.calls[0].init.headers['If-Match'], undefined);

    await data.executeTask('s-1', '2026-12-24T09:00:00+08:00');
    assert.equal(c.calls[1].init.method, 'POST');
    assert.deepEqual(JSON.parse(c.calls[1].init.body), { macroTime: '2026-12-24T09:00:00+08:00' });
  } finally { c.restore(); }
});

test('计划任务数据服务：执行记录查询使用 limit/offset 并编码 taskId', async () => {
  const c = captureFetch({ items: [], total: 0, limit: 50, offset: 0 });
  try {
    await createScheduleData().listExecutions('s/1', { limit: 50, offset: 100 });
    assert.equal(c.calls[0].url, '/api/v1/scheduled-tasks/s%2F1/executions?limit=50&offset=100');
    assert.equal(c.calls[0].init.method, 'GET');
  } finally { c.restore(); }
});

test('计划任务数据服务：错误文案映射到 409 / 428 / 一次性过期 / 计划任务引用', () => {
  assert.equal(errorText({ status: 409, code: 'name_conflict' }), '名称已存在，请换一个名称');
  assert.match(errorText({ status: 409, code: 'revision_conflict', details: { currentRevision: 5 } }), /当前版本 5/);
  assert.equal(errorText({ status: 409, code: 'invalid_state', details: { reason: 'no_future_occurrence' } }),
    '该一次性触发时间已过，不能重新启用');
  assert.match(errorText({
    status: 409, code: 'referenced',
    details: { references: [{ type: 'scheduled_task', id: 's-1', name: '每天评审' }] }
  }), /每天评审/);
  assert.equal(errorText({ status: 428, code: 'precondition_required' }), '缺少版本条件，请刷新后重试');
  assert.equal(errorText({ status: 0 }), '无法连接后端，请检查 BFF 服务');
});

test('计划任务数据服务：fieldError 取 details.field 或 issues 的第一条', () => {
  assert.deepEqual(fieldError({
    code: 'validation_error',
    details: { field: 'config.recurrence.weekdays', reason: '星期不能重复' }
  }), { field: 'config.recurrence.weekdays', message: '星期不能重复' });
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
