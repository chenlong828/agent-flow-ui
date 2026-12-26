/**
 * 定时触发器 / 计划任务 / 自动执行记录的 fake B1（API-71–API-84）
 *
 * 只供 scenarios 的 Playwright 验证使用：内存数组、最小校验、记录请求与可注入失败。
 * 不计算真正的下次触发时间（nextFireAt 是服务端字段，测试只验证 UI 原样展示）。
 */

let triggers = [];
let tasks = [];
let executions = [];
let logs = [];
let failures = [];
let idSeq = 100;
let runSeq = 900;
let resetSeq = 0;

const BASE_NEXT = '2026-12-27T01:00:00.000Z';

function clone(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function err(status, code, message, details) {
  return { status: status, body: { error: { code: code || 'error', message: message || '请求失败', details: details || {} } } };
}

function notFound() { return err(404, 'not_found', '资源不存在'); }

function newId(prefix) {
  const n = String(++idSeq).padStart(12, '0');
  return (prefix || '10000000') + '-0000-4000-8000-' + n;
}

function bodyOf(req) { return clone(req.body); }

function header(headers, name) {
  const keys = Object.keys(headers || {});
  const hit = keys.find(function (key) { return key.toLowerCase() === name; });
  return hit ? headers[hit] : undefined;
}

function ifMatchValue(headers) {
  const raw = header(headers, 'if-match');
  if (raw === undefined || raw === null) return { missing: true };
  const m = /^"(\d+)"$/.exec(String(raw));
  if (!m) return { invalid: true };
  return { value: Number(m[1]) };
}

function checkIfMatch(headers, record) {
  const parsed = ifMatchValue(headers);
  if (parsed.missing) return err(428, 'precondition_required', '缺少 If-Match');
  if (parsed.invalid) return err(400, 'validation_error', 'If-Match 格式不正确', { field: 'If-Match' });
  if (parsed.value !== record.revision) return err(409, 'revision_conflict', '数据已被其他操作修改', { currentRevision: record.revision });
  return null;
}

function pagination(query) {
  let limit = 50;
  let offset = 0;
  if (query.limit !== undefined) limit = Number(Array.isArray(query.limit) ? query.limit[0] : query.limit);
  if (query.offset !== undefined) offset = Number(Array.isArray(query.offset) ? query.offset[0] : query.offset);
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) return { error: err(400, 'validation_error', 'limit 必须是 1–200 的整数', { field: 'limit' }) };
  if (!Number.isInteger(offset) || offset < 0) return { error: err(400, 'validation_error', 'offset 不能小于 0', { field: 'offset' }) };
  return { limit: limit, offset: offset };
}

function boolParam(value) {
  if (value === undefined || value === null) return { none: true };
  const v = Array.isArray(value) ? value[0] : value;
  if (v !== 'true' && v !== 'false') return { error: err(400, 'validation_error', '布尔查询只接受 true 或 false', { field: 'enabled' }) };
  return { value: v === 'true' };
}

function page(items, limit, offset) {
  return { items: items.slice(offset, offset + limit), total: items.length, limit: limit, offset: offset };
}

function findTrigger(id) { return triggers.find(function (t) { return t.id === id; }) || null; }
function findTask(id) { return tasks.find(function (t) { return t.id === id; }) || null; }

function nameTaken(list, name, selfId) {
  const lower = String(name || '').toLowerCase();
  return list.some(function (x) { return x.id !== selfId && String(x.name).toLowerCase() === lower; });
}

function takeFailure(method, path) {
  if (!failures.length) return null;
  const first = failures[0];
  if (first.method && first.method !== method) return null;
  if (first.include && path.indexOf(first.include) < 0) return null;
  failures.shift();
  return first;
}

function applyTriggerInput(record, body) {
  if (body.name !== undefined) record.name = body.name;
  if (body.config !== undefined) record.config = clone(body.config);
  if (body.enabled !== undefined) record.enabled = body.enabled === true;
  record.nextFireAt = record.enabled ? BASE_NEXT : null;
  record.updatedAt = new Date().toISOString();
}

function triggerResource(parts, method, query, body, headers) {
  const id = parts[1] ? decodeURIComponent(parts[1]) : null;
  const sub = parts[2] || '';
  if (method === 'GET' && parts.length === 1) {
    const pg = pagination(query);
    if (pg.error) return pg.error;
    const enabled = boolParam(query.enabled);
    if (enabled.error) return enabled.error;
    let items = triggers.slice();
    if (!enabled.none) items = items.filter(function (t) { return t.enabled === enabled.value; });
    items.sort(function (a, b) { return String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')); });
    return { status: 200, body: page(items, pg.limit, pg.offset) };
  }
  if (method === 'POST' && parts.length === 1) {
    if (!body || typeof body !== 'object') return err(400, 'validation_error', '请求体不合法', { field: 'body' });
    if (!body.name) return err(400, 'validation_error', '名称不能为空', { field: 'name', reason: '不能为空' });
    if (nameTaken(triggers, body.name, null)) return err(409, 'name_conflict', '名称已存在', { field: 'name' });
    if (body.type !== 'timer') return err(400, 'validation_error', 'type 只能是 timer', { field: 'type' });
    if (!body.config || !body.config.timezone || !body.config.recurrence) return err(400, 'validation_error', 'config 不合法', { field: 'config' });
    const now = new Date().toISOString();
    const record = {
      id: newId('10000000'), name: body.name, type: 'timer', config: clone(body.config),
      enabled: body.enabled === undefined ? true : body.enabled === true,
      nextFireAt: null, revision: 1, createdAt: now, updatedAt: now
    };
    record.nextFireAt = record.enabled ? BASE_NEXT : null;
    triggers.push(record);
    return { status: 201, body: { id: record.id, revision: record.revision }, headers: { Location: '/api/v1/triggers/' + record.id } };
  }
  const record = id ? findTrigger(id) : null;
  if (!record) return notFound();
  if (method === 'GET' && parts.length === 2) return { status: 200, body: clone(record) };
  if (method === 'PATCH' && sub === 'enabled') {
    const conflict = checkIfMatch(headers, record);
    if (conflict) return conflict;
    if (!body || typeof body.enabled !== 'boolean') return err(400, 'validation_error', 'enabled 必须是布尔值', { field: 'enabled' });
    record.enabled = body.enabled;
    record.nextFireAt = record.enabled ? BASE_NEXT : null;
    record.revision += 1;
    record.updatedAt = new Date().toISOString();
    return { status: 200, body: { id: record.id, revision: record.revision } };
  }
  if (method === 'PATCH' && parts.length === 2) {
    const conflict = checkIfMatch(headers, record);
    if (conflict) return conflict;
    if (!body || !Object.keys(body).length) return err(400, 'validation_error', '至少更新一个字段', { field: 'body' });
    if ('enabled' in body) return err(400, 'validation_error', '更新不能携带 enabled', { field: 'enabled' });
    if ('type' in body) return err(400, 'validation_error', 'type 不能更新', { field: 'type' });
    if (body.name !== undefined && nameTaken(triggers, body.name, record.id)) return err(409, 'name_conflict', '名称已存在', { field: 'name' });
    applyTriggerInput(record, body);
    record.revision += 1;
    return { status: 200, body: { id: record.id, revision: record.revision } };
  }
  if (method === 'DELETE' && parts.length === 2) {
    const conflict = checkIfMatch(headers, record);
    if (conflict) return conflict;
    const refs = tasks.filter(function (t) { return t.triggerId === record.id; }).map(function (t) {
      return { type: 'scheduled_task', id: t.id, name: t.name };
    });
    if (refs.length) {
      return err(409, 'referenced', '资产仍被引用，不能删除', {
        asset: { type: 'trigger', id: record.id, name: record.name }, references: refs
      });
    }
    triggers = triggers.filter(function (t) { return t.id !== record.id; });
    return { status: 204, body: null };
  }
  return err(405, 'method_not_allowed', '不支持的方法');
}

function taskPayload(record) {
  return {
    id: record.id, name: record.name, triggerId: record.triggerId, workflowId: record.workflowId,
    harnessId: record.harnessId, workspacePath: record.workspacePath, enabled: record.enabled,
    revision: record.revision, createdAt: record.createdAt, updatedAt: record.updatedAt
  };
}

function taskView(record) {
  return Object.assign(taskPayload(record), { intentTemplate: record.intentTemplate });
}

function taskResource(parts, method, query, body, headers) {
  const id = parts[1] ? decodeURIComponent(parts[1]) : null;
  const sub = parts[2] || '';
  if (method === 'GET' && parts.length === 1) {
    const pg = pagination(query);
    if (pg.error) return pg.error;
    const enabled = boolParam(query.enabled);
    if (enabled.error) return enabled.error;
    let items = tasks.slice();
    if (!enabled.none) items = items.filter(function (t) { return t.enabled === enabled.value; });
    if (query.triggerId) items = items.filter(function (t) { return t.triggerId === query.triggerId; });
    if (query.workflowId) items = items.filter(function (t) { return t.workflowId === query.workflowId; });
    items.sort(function (a, b) { return String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')); });
    const p = page(items, pg.limit, pg.offset);
    p.items = p.items.map(taskPayload);
    return { status: 200, body: p };
  }
  if (method === 'POST' && parts.length === 1) {
    if (!body || typeof body !== 'object') return err(400, 'validation_error', '请求体不合法', { field: 'body' });
    if (!body.name) return err(400, 'validation_error', '名称不能为空', { field: 'name', reason: '不能为空' });
    if (nameTaken(tasks, body.name, null)) return err(409, 'name_conflict', '名称已存在', { field: 'name' });
    if (!body.triggerId) return err(400, 'validation_error', '请选择触发器', { field: 'triggerId' });
    if (!findTrigger(body.triggerId)) return err(404, 'not_found', '触发器不存在', { resource: 'trigger', id: body.triggerId });
    if (!body.workflowId) return err(400, 'validation_error', '请选择工作流', { field: 'workflowId' });
    if (!body.harnessId) return err(400, 'validation_error', '请选择 Harness', { field: 'harnessId' });
    if (!body.workspacePath) return err(400, 'validation_error', '工作区路径不能为空', { field: 'workspacePath' });
    if (!body.intentTemplate || !String(body.intentTemplate).trim()) return err(400, 'validation_error', '意图模板不能为空', { field: 'intentTemplate' });
    const now = new Date().toISOString();
    const record = {
      id: newId('30000000'), name: body.name, triggerId: body.triggerId, workflowId: body.workflowId,
      harnessId: body.harnessId, workspacePath: body.workspacePath, intentTemplate: body.intentTemplate,
      enabled: body.enabled === undefined ? true : body.enabled === true, revision: 1, createdAt: now, updatedAt: now
    };
    tasks.push(record);
    return { status: 201, body: { id: record.id, revision: record.revision }, headers: { Location: '/api/v1/scheduled-tasks/' + record.id } };
  }
  const record = id ? findTask(id) : null;
  if (!record) return notFound();
  if (method === 'GET' && parts.length === 2) return { status: 200, body: taskView(record) };
  if (method === 'POST' && sub === 'execute') {
    if (body && body.macroTime !== undefined) {
      if (typeof body.macroTime !== 'string' || Number.isNaN(Date.parse(body.macroTime))) {
        return err(400, 'validation_error', 'macroTime 必须是 RFC 3339 时间', { field: 'macroTime' });
      }
    }
    const runId = '90000000-0000-4000-8000-' + String(++runSeq).padStart(12, '0');
    return { status: 201, body: { runId: runId }, headers: { Location: '/api/v1/runs/' + runId } };
  }
  if (method === 'GET' && sub === 'executions') {
    if (parts.length !== 3) return notFound();
    const pg = pagination(query);
    if (pg.error) return pg.error;
    const list = executions.filter(function (e) { return e.taskId === record.id; })
      .slice().sort(function (a, b) { return String(b.scheduledFor || '').localeCompare(String(a.scheduledFor || '')); });
    return { status: 200, body: page(list, pg.limit, pg.offset) };
  }
  if (method === 'PATCH' && sub === 'enabled') {
    const conflict = checkIfMatch(headers, record);
    if (conflict) return conflict;
    if (!body || typeof body.enabled !== 'boolean') return err(400, 'validation_error', 'enabled 必须是布尔值', { field: 'enabled' });
    record.enabled = body.enabled;
    record.revision += 1;
    record.updatedAt = new Date().toISOString();
    return { status: 200, body: { id: record.id, revision: record.revision } };
  }
  if (method === 'PATCH' && parts.length === 2) {
    const conflict = checkIfMatch(headers, record);
    if (conflict) return conflict;
    if (!body || !Object.keys(body).length) return err(400, 'validation_error', '至少更新一个字段', { field: 'body' });
    if ('enabled' in body) return err(400, 'validation_error', '更新不能携带 enabled', { field: 'enabled' });
    if (body.name !== undefined && nameTaken(tasks, body.name, record.id)) return err(409, 'name_conflict', '名称已存在', { field: 'name' });
    ['name', 'triggerId', 'workflowId', 'harnessId', 'workspacePath', 'intentTemplate'].forEach(function (key) {
      if (body[key] !== undefined) record[key] = body[key];
    });
    record.revision += 1;
    record.updatedAt = new Date().toISOString();
    return { status: 200, body: { id: record.id, revision: record.revision } };
  }
  if (method === 'DELETE' && parts.length === 2) {
    const conflict = checkIfMatch(headers, record);
    if (conflict) return conflict;
    tasks = tasks.filter(function (t) { return t.id !== record.id; });
    executions = executions.filter(function (e) { return e.taskId !== record.id; });
    return { status: 204, body: null };
  }
  return err(405, 'method_not_allowed', '不支持的方法');
}

export function handleSchedule(method, parts, query, body, headers) {
  const path = '/' + parts.join('/');
  const entry = { method: method, path: path, query: clone(query || {}), body: clone(body), ifMatch: header(headers, 'if-match') };
  logs.push(entry);
  const failed = takeFailure(method, path);
  if (failed) return failed.response || err(failed.status || 500, failed.code || 'internal_error', failed.message || '注入失败', failed.details || {});
  if (parts[0] === 'triggers') return triggerResource(parts, method, query || {}, body, headers);
  if (parts[0] === 'scheduled-tasks') return taskResource(parts, method, query || {}, body, headers);
  return notFound();
}

export function addTriggerFixture(overrides) {
  const now = new Date().toISOString();
  const record = Object.assign({
    id: newId('10000000'), name: '触发器 ' + (++resetSeq), type: 'timer',
    config: { timezone: 'Asia/Shanghai', recurrence: { kind: 'daily', time: '09:00' } },
    enabled: true, nextFireAt: BASE_NEXT, revision: 1, createdAt: now, updatedAt: now
  }, overrides || {});
  triggers.push(record);
  return record;
}

export function addTaskFixture(overrides) {
  const now = new Date().toISOString();
  const record = Object.assign({
    id: newId('30000000'), name: '计划任务 ' + (++resetSeq), triggerId: null, workflowId: null,
    harnessId: null, workspacePath: '/tmp/fake/workspace', intentTemplate: '默认意图 {{date}}',
    enabled: true, revision: 1, createdAt: now, updatedAt: now
  }, overrides || {});
  tasks.push(record);
  return record;
}

export function addExecutionFixture(overrides) {
  const now = new Date().toISOString();
  const record = Object.assign({
    id: newId('40000000'), taskId: null, triggerId: null,
    scheduledFor: now, state: 'started', attempts: 1, runId: null, error: null,
    createdAt: now, startedAt: null
  }, overrides || {});
  executions.push(record);
  return record;
}

export function scheduleRequests() { return logs.slice(); }
export function clearScheduleRequests() { logs = []; }
export function failNextSchedule(failure) { failures.push(failure || {}); }

export function resetSchedule() {
  triggers = [];
  tasks = [];
  executions = [];
  logs = [];
  failures = [];
  idSeq = 100;
  runSeq = 900;
  resetSeq = 0;
}

/** 测试用：直接改执行记录的状态（轮询场景）。 */
export function updateExecution(id, patch) {
  const item = executions.find(function (e) { return e.id === id; });
  if (!item) return null;
  Object.assign(item, patch || {});
  return item;
}

/** 测试用：拿一条记录（构造错误场景后断言仍保留）。 */
export function scheduleSnapshot() {
  return { triggers: clone(triggers), tasks: clone(tasks), executions: clone(executions) };
}
