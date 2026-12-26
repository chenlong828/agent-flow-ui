/**
 * 预定义任务、触发器与触发器任务绑定数据服务（L1）
 *
 * 全部页面唯一的 API-71–API-87 读写入口：只做端点映射、查询编码、If-Match 与错误归一。
 * 不渲染、不弹 Toast、不推算 nextFireAt；触发与运行由编排侧负责。
 */

import { request } from '../shared/http.js';
import { scheduleReferenceText } from '../shared/reference-text.js';

const BASE = '/api/v1';
const TRIGGERS = BASE + '/triggers';
const PREDEFINED = BASE + '/predefined-tasks';
const TRIGGER_TASKS = BASE + '/trigger-tasks';

export const EXECUTION_STATE = {
  pending: '待启动',
  starting: '启动中',
  started: '已启动',
  failed: '启动失败'
};

/** 页面只在存在这两个状态时轮询执行记录；started 不是运行完成。 */
export const ACTIVE_EXECUTION_STATES = ['pending', 'starting'];

function queryString(params) {
  const search = new URLSearchParams();
  Object.keys(params || {}).forEach(function (key) {
    const value = params[key];
    if (value === undefined || value === null || value === '') return;
    search.set(key, String(value));
  });
  const text = search.toString();
  return text ? '?' + text : '';
}

function idPath(base, id) {
  return base + '/' + encodeURIComponent(id);
}

function listTriggers(params) {
  return request({ method: 'GET', path: TRIGGERS + queryString(params) });
}

function getTrigger(id) {
  return request({ method: 'GET', path: idPath(TRIGGERS, id) });
}

function createTrigger(input) {
  return request({ method: 'POST', path: TRIGGERS, body: input });
}

function updateTrigger(id, revision, input) {
  return request({ method: 'PATCH', path: idPath(TRIGGERS, id), body: input, ifMatch: revision });
}

function setTriggerEnabled(id, revision, enabled) {
  return request({ method: 'PATCH', path: idPath(TRIGGERS, id) + '/enabled', body: { enabled: enabled === true }, ifMatch: revision });
}

function deleteTrigger(id, revision) {
  return request({ method: 'DELETE', path: idPath(TRIGGERS, id), ifMatch: revision });
}

function listPredefinedTasks(params) {
  return request({ method: 'GET', path: PREDEFINED + queryString(params) });
}

/**
 * 列表页/绑定选择器要按 ID 联查名称，后端没有按 ID 批量取接口；
 * 预定义任务列表可能分页，逐个 offset 拉全量（每页 200，最多 20 页）。
 */
async function listAllPredefinedTasks(params) {
  const out = [];
  const base = params || {};
  let offset = 0;
  for (let i = 0; i < 20; i++) {
    const page = await listPredefinedTasks(Object.assign({}, base, { limit: 200, offset: offset }));
    const items = Array.isArray(page.items) ? page.items : [];
    out.push.apply(out, items);
    const total = Number(page.total) || 0;
    offset += items.length;
    if (!items.length || offset >= total) break;
  }
  return out;
}

async function listAllTriggerTasks(triggerId) {
  const out = [];
  let offset = 0;
  for (let i = 0; i < 20; i++) {
    const page = await listTriggerTasks(triggerId, { limit: 200, offset: offset });
    const items = Array.isArray(page.items) ? page.items : [];
    out.push.apply(out, items);
    const total = Number(page.total) || 0;
    offset += items.length;
    if (!items.length || offset >= total) break;
  }
  return out;
}

function getPredefinedTask(id) {
  return request({ method: 'GET', path: idPath(PREDEFINED, id) });
}

function createPredefinedTask(input) {
  return request({ method: 'POST', path: PREDEFINED, body: input });
}

function updatePredefinedTask(id, revision, input) {
  return request({ method: 'PATCH', path: idPath(PREDEFINED, id), body: input, ifMatch: revision });
}

function deletePredefinedTask(id, revision) {
  return request({ method: 'DELETE', path: idPath(PREDEFINED, id), ifMatch: revision });
}

function listTriggerTasks(triggerId, params) {
  return request({ method: 'GET', path: idPath(TRIGGERS, triggerId) + '/tasks' + queryString(params) });
}

function createTriggerTask(triggerId, input) {
  return request({ method: 'POST', path: idPath(TRIGGERS, triggerId) + '/tasks', body: input });
}

function setTriggerTaskEnabled(id, revision, enabled) {
  return request({
    method: 'PATCH',
    path: idPath(TRIGGER_TASKS, id) + '/enabled',
    body: { enabled: enabled === true },
    ifMatch: revision
  });
}

function deleteTriggerTask(id, revision) {
  return request({ method: 'DELETE', path: idPath(TRIGGER_TASKS, id), ifMatch: revision });
}

/** macroTime 省略时不能发空对象：绑定 execute 接受空请求体，语义是使用服务端当前时间。 */
function executeTriggerTask(id, macroTime) {
  const opts = { method: 'POST', path: idPath(TRIGGER_TASKS, id) + '/execute' };
  if (macroTime !== undefined && macroTime !== null && macroTime !== '') opts.body = { macroTime: macroTime };
  return request(opts);
}

function listTriggerExecutions(id, params) {
  return request({ method: 'GET', path: idPath(TRIGGER_TASKS, id) + '/executions' + queryString(params) });
}

/** 从校验错误中取第一条字段错误；页面用它标字段并保留输入。 */
export function fieldError(err) {
  if (!err) return null;
  const details = err.details || {};
  if (Array.isArray(details.issues) && details.issues.length) {
    const issue = details.issues[0] || {};
    const field = issue.path !== undefined ? String(issue.path) : (issue.field || details.field || '');
    return { field: field, message: issue.message || issue.reason || err.message || '字段不合法' };
  }
  if (details.field) {
    return { field: String(details.field), message: details.reason || err.message || '字段不合法' };
  }
  if (Array.isArray(details.fieldErrors) && details.fieldErrors.length) {
    const first = details.fieldErrors[0] || {};
    return { field: first.field || first.path || '', message: first.reason || first.message || err.message || '字段不合法' };
  }
  return null;
}

function conflictErrorText(err) {
  if (err.code === 'name_conflict') return '名称已存在，请换一个名称';
  if (err.code === 'revision_conflict') {
    const current = err.details && err.details.currentRevision;
    return '数据已被其他操作修改' + (current !== undefined && current !== null ? '（当前版本 ' + current + '）' : '') + '，请刷新后重试';
  }
  if (err.code === 'invalid_state') {
    if (err.details && err.details.reason === 'no_future_occurrence') return '该一次性触发时间已过，不能重新启用';
    return err.message || '当前状态不允许该操作';
  }
  if (err.code === 'referenced') return scheduleReferenceText(err) || err.message || '仍被引用，不能删除';
  return err.message || '操作冲突，请刷新后重试';
}

export function errorText(err) {
  if (!err) return '未知错误';
  if (err.status === 0) return '无法连接后端，请检查 BFF 服务';
  if (err.status === 400) return err.message || '提交内容不合法，请修正后重试';
  if (err.status === 404) return '目标不存在或已被删除，请刷新后重试';
  if (err.status === 409) return conflictErrorText(err);
  if (err.status === 413) return err.message || '请求内容超过大小限制';
  if (err.status === 428) return '缺少版本条件，请刷新后重试';
  if (err.status === 502 || err.status === 503) return '后端服务暂不可用，请稍后重试';
  if (err.status === 504) return '请求超时，请稍后重试';
  return err.message || ('请求失败（HTTP ' + err.status + '）');
}

/** 三页共用的数据入口集合（无状态，可直接模块级调用）。 */
export function createScheduleData() {
  return {
    listTriggers: listTriggers,
    getTrigger: getTrigger,
    createTrigger: createTrigger,
    updateTrigger: updateTrigger,
    setTriggerEnabled: setTriggerEnabled,
    deleteTrigger: deleteTrigger,
    listPredefinedTasks: listPredefinedTasks,
    listAllPredefinedTasks: listAllPredefinedTasks,
    getPredefinedTask: getPredefinedTask,
    createPredefinedTask: createPredefinedTask,
    updatePredefinedTask: updatePredefinedTask,
    deletePredefinedTask: deletePredefinedTask,
    listTriggerTasks: listTriggerTasks,
    listAllTriggerTasks: listAllTriggerTasks,
    createTriggerTask: createTriggerTask,
    setTriggerTaskEnabled: setTriggerTaskEnabled,
    deleteTriggerTask: deleteTriggerTask,
    executeTriggerTask: executeTriggerTask,
    listTriggerExecutions: listTriggerExecutions
  };
}
