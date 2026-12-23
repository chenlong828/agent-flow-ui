/**
 * 客户端工作区数据层（CMP-client-workspaces）
 *
 * 只做同源 HTTP 调用、查询参数编码与错误文案归一；工作区记录、目录与文件内容
 * 归编排侧与 client 所有，本模块不缓存、不落盘、不推断目录存在性。
 */

import { request } from '../shared/http.js';

const BASE = '/api/v1';

function clientPath(clientId) {
  return BASE + '/clients/' + encodeURIComponent(clientId);
}

function pathQuery(path) {
  return '?path=' + encodeURIComponent(path);
}

export function listWorkspaces(clientId, opts) {
  opts = opts || {};
  return request({
    method: 'GET',
    path: clientPath(clientId) + '/workspaces',
    signal: opts.signal
  });
}

export function registerWorkspace(clientId, body, opts) {
  opts = opts || {};
  return request({
    method: 'POST',
    path: clientPath(clientId) + '/workspaces',
    body: { name: body.name, path: body.path },
    signal: opts.signal
  });
}

export function unregisterWorkspace(clientId, workspaceId, opts) {
  opts = opts || {};
  return request({
    method: 'DELETE',
    path: clientPath(clientId) + '/workspaces/' + encodeURIComponent(workspaceId),
    signal: opts.signal
  });
}

export function listDirectory(clientId, opts) {
  opts = opts || {};
  const suffix = opts.path ? pathQuery(opts.path) : '';
  return request({
    method: 'GET',
    path: clientPath(clientId) + '/files' + suffix,
    signal: opts.signal
  });
}

export function readFile(clientId, path, opts) {
  opts = opts || {};
  return request({
    method: 'GET',
    path: clientPath(clientId) + '/files/content' + pathQuery(path),
    signal: opts.signal
  });
}

/** 只拼原始图片 URL；由浏览器直接加载，不在本层读取图片字节。 */
export function fileRawUrl(clientId, path) {
  return clientPath(clientId) + '/files/raw' + pathQuery(path);
}

export function createDirectory(clientId, path, opts) {
  opts = opts || {};
  return request({
    method: 'POST',
    path: clientPath(clientId) + '/directories',
    body: { path: path },
    signal: opts.signal
  });
}

export function workspaceConflictField(err) {
  if (!err || err.status !== 409 || err.code !== 'workspace_conflict') return null;
  const field = err.details && err.details.field;
  return field === 'name' || field === 'path' ? field : null;
}

const CODE_TEXT = {
  path_exists: '同名目录已存在',
  file_not_found: '文件或目录不存在。',
  parent_not_found: '父目录不存在，无法新建目录。',
  workspace_files_disabled: '该客户端未开启工作区文件能力。',
  file_permission_denied: '没有权限访问该路径。',
  payload_too_large: '名称或路径超过长度限制。',
  unauthorized: '执行节点鉴权失败，请检查客户端凭据。',
  network_error: '无法连接后端，请确认服务已启动后重试。'
};

const STATUS_TEXT = {
  401: '执行节点鉴权失败，请检查客户端凭据。',
  502: '执行节点响应异常或鉴权失败，请检查客户端配置。',
  503: '服务暂不可用，请稍后重试。',
  504: '客户端未响应（超时），请确认在线后重试。',
  0: '无法连接后端，请确认服务已启动后重试。'
};

function clientUnsupportedText(err) {
  const reason = err && err.details && err.details.reason;
  return reason === 'capability_missing'
    ? '该客户端未开启工作区文件能力，无法浏览目录。'
    : '该客户端尚未连接，无法浏览目录。请稍后重试；工作区登记与手动登记仍可用。';
}

function notFoundText(action) {
  if (action === 'unregister') return '工作区记录不存在或已解除，请刷新列表。';
  if (action === 'register') return '客户端节点不存在或未绑定 Harness，无法登记工作区。';
  if (action === 'browse' || action === 'read' || action === 'mkdir') return '客户端节点不存在或未绑定 Harness。';
  return '客户端节点不存在或未绑定 Harness，无法读取工作区。';
}

function workspaceConflictText(err) {
  return workspaceConflictField(err) === 'path' ? '该路径已登记为工作区' : '该节点下已有同名工作区';
}

function unsupportedText(action) {
  return action === 'browse' ? '该路径不是目录，无法浏览。' : '该目标不是普通文件，无法预览。';
}

/**
 * 工作区/目录操作错误文案。action 区分 404 的业务含义：
 * list/register/unregister 指工作区记录，browse/read/mkdir 指文件系统。
 */
export function errorText(err, action) {
  if (!err) return '操作失败';
  if (err.name === 'AbortError') return '请求已取消';
  const code = err.code;
  const status = err.status;

  if (code === 'client_unsupported') return clientUnsupportedText(err);
  if (code === 'workspace_conflict') return workspaceConflictText(err);
  if (code === 'not_found') return notFoundText(action);
  if (code === 'unsupported_file') return unsupportedText(action);
  if (CODE_TEXT[code]) return CODE_TEXT[code];
  if (STATUS_TEXT[status]) return STATUS_TEXT[status];
  if (status === 413) return '名称或路径超过长度限制。';
  if (status === 400) return err.message || '名称或路径格式不正确。';
  return err.message || '操作失败';
}
