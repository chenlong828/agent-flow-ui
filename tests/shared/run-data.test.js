import test from 'node:test';
import assert from 'node:assert/strict';
import { createRunData, errorText, visibilityErrorText, RUN_STATE, ACTIVE_STATES } from '../../assets/js/run/data.js';

test('观测面错误码映射为可操作文案', () => {
  assert.match(errorText({ status: 404, code: 'session_not_linked' }), /未关联会话/);
  assert.match(errorText({ status: 410, code: 'run_gone' }), /已按保留策略清理/);
  assert.match(errorText({ status: 409, code: 'session_archive_not_ready' }), /归档尚未完成/);
  assert.match(errorText({ status: 400, code: 'path_escape' }), /路径非法/);
  assert.match(errorText({ status: 504, code: 'client_observability_unavailable' }), /观测面不可用/);
  assert.match(errorText({ status: 401, code: 'client_observability_unauthorized' }), /鉴权失败/);
  assert.match(errorText({ status: 504 }), /超时/);
  assert.match(errorText({ status: 0 }), /无法连接后端/);
});

test('session URL 构造器编码 runId/nodeId 并带 visit', () => {
  const runs = createRunData();
  const stream = runs.sessionStreamUrl('r/1', 'n 1', { visit: 2 });
  assert.equal(stream, '/api/v1/runs/r%2F1/nodes/n%201/session/events/stream?visit=2');
  const raw = runs.sessionRawUrl('r/1', 'n 1', { visit: 1 });
  assert.equal(raw, '/api/v1/runs/r%2F1/nodes/n%201/session/raw?visit=1');
});

test('文件原始图片 URL 编码 runId 与相对路径', () => {
  const runs = createRunData();
  assert.equal(
    runs.fileRawUrl('r/1', { root: 'workspace', path: 'reports/logo 1.png' }),
    '/api/v1/runs/r%2F1/files/raw?root=workspace&path=reports%2Flogo+1.png'
  );
});

test('节点提示词 URL 编码 runId/nodeId 并走 GET', async () => {
  const original = globalThis.fetch;
  let captured = null;
  globalThis.fetch = async function (url, init) {
    captured = { url: url, init: init };
    return new Response(JSON.stringify({ runId: 'r/1', nodeId: 'n 1', items: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };
  try {
    const page = await createRunData().listNodePrompts('r/1', 'n 1');
    assert.equal(captured.url, '/api/v1/runs/r%2F1/nodes/n%201/prompts');
    assert.equal(captured.init.method, 'GET');
    assert.deepEqual(page, { runId: 'r/1', nodeId: 'n 1', items: [] });
  } finally {
    globalThis.fetch = original;
  }
});

test('setVisibility 发 PATCH /runs 并提交 runIds 与 hidden', async () => {
  const original = globalThis.fetch;
  let captured = null;
  globalThis.fetch = async function (url, init) {
    captured = { url: url, init: init };
    return new Response(JSON.stringify({ hidden: true, updated: 2 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };
  try {
    const result = await createRunData().setVisibility(['run-a', 'run-b'], true);
    assert.equal(captured.url, '/api/v1/runs');
    assert.equal(captured.init.method, 'PATCH');
    assert.equal(captured.init.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(captured.init.body), { runIds: ['run-a', 'run-b'], hidden: true });
    assert.deepEqual(result, { hidden: true, updated: 2 });
  } finally {
    globalThis.fetch = original;
  }
});

test('运行列表支持重复 state 与工作区过滤参数', async () => {
  const original = globalThis.fetch;
  let url = null;
  globalThis.fetch = async function (target) {
    url = target;
    return new Response(JSON.stringify({ items: [], total: 0, limit: 200, offset: 0 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };
  try {
    await createRunData().list({
      state: ['running', 'queued'],
      clientId: 'client-a',
      workspacePath: '/work/project',
      sort: 'queue',
      limit: 200
    });
    assert.equal(url, '/api/v1/runs?state=running&state=queued&clientId=client-a&workspacePath=%2Fwork%2Fproject&sort=queue&limit=200');
  } finally {
    globalThis.fetch = original;
  }
});

test('运行列表透传 hidden 过滤参数', async () => {
  const original = globalThis.fetch;
  let url = null;
  globalThis.fetch = async function (target) {
    url = target;
    return new Response(JSON.stringify({ items: [], total: 0, limit: 20, offset: 0 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };
  try {
    await createRunData().list({ hidden: 'all', limit: 20, offset: 0 });
    assert.equal(url, '/api/v1/runs?hidden=all&limit=20&offset=0');
  } finally {
    globalThis.fetch = original;
  }
});

test('可见性错误按 run_not_done / 404 / 400 / 503 给可操作文案', () => {
  assert.equal(
    visibilityErrorText({ status: 409, code: 'invalid_state', details: { reason: 'run_not_done' } }),
    '运行尚未结束，不能隐藏'
  );
  assert.equal(visibilityErrorText({ status: 404, code: 'not_found' }), '运行不存在或已被清理');
  assert.equal(visibilityErrorText({ status: 400, code: 'validation_error' }), '隐藏参数不合法，请刷新后重试');
  assert.equal(visibilityErrorText({ status: 503 }), '服务暂不可用，请稍后重试');
});

test('queued 是活动运行态，旧 run_conflict 文案不再命中', () => {
  assert.equal(RUN_STATE.queued, '排队中');
  assert.equal(ACTIVE_STATES.includes('queued'), true);
  assert.equal(ACTIVE_STATES.includes('done'), false);
  assert.equal(errorText({ status: 409, code: 'invalid_state' }), '当前状态不允许该操作');
  assert.equal(errorText({ status: 409, code: 'binding_conflict' }), '执行节点已被占用，请刷新后重试');
  assert.equal(errorText({ status: 409, code: 'run_conflict', message: '后端返回的启动冲突' }), '后端返回的启动冲突');
  assert.notEqual(
    errorText({ status: 409, code: 'run_conflict', message: '后端返回的启动冲突' }),
    '同一工作区已有进行中的运行，请先结束它'
  );
});
