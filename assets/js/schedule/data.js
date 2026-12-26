/**
 * 计划任务与定时触发器数据服务（L1）
 *
 * 三页唯一的 API-71–API-84 读写入口：只做端点映射、查询编码、If-Match 与错误归一。
 * 不渲染、不弹 Toast、不推算 nextFireAt；状态机与触发由编排侧负责。
 */

import { request } from '../shared/http.js';
import { scheduledTaskReferenceText } from '../shared/reference-text.js';

const BASE = '/api/v1';
const TRIGGERS = BASE + '/triggers';
const TASKS = BASE + '/scheduled-tasks';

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

function triggerPath(id) {
  return TRIGGERS + '/' + encodeURIComponent(id);
}

function taskPath(id) {
  return TASKS + '/' + encodeURIComponent(id);
}

function listTriggers(params) {
  return request({ method: 'GET', path: TRIGGERS + queryString(params) });
}

function getTrigger(id) {
  return request({ method: 'GET', path: triggerPath(id) });
}

function createTrigger(input) {
  return request({ method: 'POST', path: TRIGGERS, body: input });
}

function updateTrigger(id, revision, input) {
  return request({ method: 'PATCH', path: triggerPath(id), body: input, ifMatch: revision });
}

function setTriggerEnabled(id, revision, enabled) {
  return request({ method: 'PATCH', path: triggerPath(id) + '/enabled', body: { enabled: enabled === true }, ifMatch: revision });
}

function deleteTrigger(id, revision) {
  return request({ method: 'DELETE', path: triggerPath(id), ifMatch: revision });
}

function listTasks(params) {
  return request({ method: 'GET', path: TASKS + queryString(params) });
}

function getTask(id) {
  return request({ method: 'GET', path: taskPath(id) });
}

function createTask(input) {
  return request({ method: 'POST', path: TASKS, body: input });
}

function updateTask(id, revision, input) {
  return request({ method: 'PATCH', path: taskPath(id), body: input, ifMatch: revision });
}

function setTaskEnabled(id, revision, enabled) {
  return request({ method: 'PATCH', path: taskPath(id) + '/enabled', body: { enabled: enabled === true }, ifMatch: revision });
}

function deleteTask(id, revision) {
  return request({ method: 'DELETE', path: taskPath(id), ifMatch: revision });
}

/** macroTime 省略时不能发空对象：后端接受空请求体，语义是使用服务端当前时间。 */
function executeTask(id, macroTime) {
  const opts = { method: 'POST', path: taskPath(id) + '/execute' };
  if (macroTime !== undefined && macroTime !== null && macroTime !== '') opts.body = { macroTime: macroTime };
  return request(opts);
}

function listExecutions(taskId, params) {
  return request({ method: 'GET', path: taskPath(taskId) + '/executions' + queryString(params) });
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
  if (err.code === 'referenced') return scheduledTaskReferenceText(err) || err.message || '仍被引用，不能删除';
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
    listTasks: listTasks,
    getTask: getTask,
    createTask: createTask,
    updateTask: updateTask,
    setTaskEnabled: setTaskEnabled,
    deleteTask: deleteTask,
    executeTask: executeTask,
    listExecutions: listExecutions
  };
}
