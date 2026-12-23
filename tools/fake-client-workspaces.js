/**
 * 测试专用：客户端工作区与文件面的内存后端（API-63–API-68）。
 *
 * 路由由 tools/fake-b1.js 转交；夹具可注入工作区记录、文件树、presence 与单次错误。
 * 只服务测试，不进入生产代码。
 */

import { MOCK } from '../assets/js/mock-data.js';

const DEFAULT_HOME = '/home/dev';
const DEFAULT_MODIFIED_AT = '2026-12-19T00:00:00.000Z';

let workspacesByClient = new Map();
let filesystems = new Map();
let presence = new Map();
let failures = [];
let truncatedDirs = new Set();
let nextWorkspaceSeq = 0;

function reset() {
  workspacesByClient = new Map();
  filesystems = new Map();
  presence = new Map();
  failures = [];
  truncatedDirs = new Set();
  nextWorkspaceSeq = 0;
}

function err(status, code, message, details) {
  return { status, body: { error: { code, message, details: details || undefined } } };
}

function decodePart(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

function hasWhitespaceOrControl(value, pattern) {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
    if (pattern && pattern.test(value.charAt(i))) return true;
  }
  return false;
}

function isValidClientId(value) {
  return typeof value === 'string' && value.length >= 1 && value.length <= 64 &&
    !hasWhitespaceOrControl(value, /\s/);
}

function hasControl(value) {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function pathValid(value) {
  if (typeof value !== 'string' || value.length < 1 || value.length > 1024) return false;
  if (value.charAt(0) !== '/' || hasControl(value)) return false;
  if (value === '/') return true;
  if (value.charAt(value.length - 1) === '/') return false;
  return value.slice(1).split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

function parentOf(path) {
  if (path === '/') return '/';
  const idx = path.lastIndexOf('/');
  return idx <= 0 ? '/' : path.slice(0, idx);
}

function baseName(path) {
  if (path === '/') return '';
  return path.slice(path.lastIndexOf('/') + 1);
}

function childOf(path, parent) {
  if (path === parent) return '';
  const prefix = parent === '/' ? '/' : parent + '/';
  if (path.indexOf(prefix) !== 0) return '';
  const name = path.slice(prefix.length);
  return name.indexOf('/') < 0 ? name : '';
}

function boundHarness(clientId) {
  return (MOCK.harnesses || []).find((h) => h.clientId === clientId) || null;
}

function fsFor(clientId) {
  let fs = filesystems.get(clientId);
  if (!fs) {
    fs = { home: DEFAULT_HOME, dirs: new Set([DEFAULT_HOME]), files: new Map() };
    filesystems.set(clientId, fs);
  }
  return fs;
}

function presenceOf(clientId) {
  return presence.get(clientId) || { seen: true, workspaceFiles: true };
}

function workspaceList(clientId) {
  let list = workspacesByClient.get(clientId);
  if (!list) {
    list = [];
    workspacesByClient.set(clientId, list);
  }
  return list;
}

function publicWorkspace(ws) {
  return {
    id: ws.id, clientId: ws.clientId, name: ws.name, path: ws.path,
    createdAt: ws.createdAt, createdBy: ws.createdBy
  };
}

function takeFailure(kind, clientId, context) {
  const idx = failures.findIndex((item) => item.kind === kind &&
    (!item.clientId || item.clientId === clientId) &&
    (item.context === undefined || item.context === context));
  if (idx < 0) return null;
  const item = failures.splice(idx, 1)[0];
  return err(item.status, item.code, item.message || '注入错误', item.details);
}

function routeKind(method, parts) {
  if (parts[2] === 'workspaces' && parts.length === 3) {
    if (method === 'GET') return 'workspaces';
    if (method === 'POST') return 'register';
  }
  if (parts[2] === 'workspaces' && parts.length === 4 && method === 'DELETE') return 'unregister';
  if (parts[2] === 'files' && parts.length === 3 && method === 'GET') return 'browse';
  if (parts[2] === 'files' && parts[3] === 'content' && parts.length === 4 && method === 'GET') return 'read';
  if (parts[2] === 'files' && parts[3] === 'raw' && parts.length === 4 && method === 'GET') return 'raw';
  if (parts[2] === 'directories' && parts.length === 3 && method === 'POST') return 'mkdir';
  return null;
}

function fileEntry(name, type, sizeBytes, modifiedAt) {
  return { name, type, sizeBytes, modifiedAt };
}

function entryList(fs, current) {
  const dirs = [];
  const files = [];
  fs.dirs.forEach((dir) => {
    const name = childOf(dir, current);
    if (name) dirs.push(fileEntry(name, 'dir', null, DEFAULT_MODIFIED_AT));
  });
  fs.files.forEach((file, path) => {
    const name = childOf(path, current);
    if (name) files.push(fileEntry(name, 'file', file.sizeBytes, file.modifiedAt));
  });
  dirs.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  files.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return dirs.concat(files);
}

function handleWorkspaces(method, clientId, parts, body) {
  const list = workspaceList(clientId);
  if (parts.length === 3 && method === 'GET') {
    return { status: 200, body: { items: list.slice().sort((a, b) => {
      const at = Date.parse(a.createdAt) || 0;
      const bt = Date.parse(b.createdAt) || 0;
      return at - bt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    }).map(publicWorkspace) } };
  }
  if (parts.length === 3 && method === 'POST') {
    if (!body || typeof body !== 'object') return err(400, 'validation_error', '请求体不合法');
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 80 || hasControl(name)) {
      return err(400, 'validation_error', '名称需为 1–80 个字符', { field: 'name' });
    }
    if (!pathValid(body.path)) return err(400, 'validation_error', '路径必须是绝对的规范化 POSIX 路径', { field: 'path' });
    if (list.some((w) => w.name === name)) return err(409, 'workspace_conflict', '名称已存在', { field: 'name' });
    if (list.some((w) => w.path === body.path)) return err(409, 'workspace_conflict', '路径已登记', { field: 'path' });
    const ws = {
      id: 'ws-fake-' + String(++nextWorkspaceSeq),
      clientId,
      name,
      path: body.path,
      createdAt: new Date(Date.now() + nextWorkspaceSeq).toISOString(),
      createdBy: null
    };
    list.push(ws);
    return { status: 201, body: publicWorkspace(ws) };
  }
  if (parts.length === 4 && method === 'DELETE') {
    const id = decodePart(parts[3]);
    const idx = list.findIndex((w) => w.id === id);
    if (idx < 0) return err(404, 'not_found', '工作区不存在');
    list.splice(idx, 1);
    return { status: 204, body: null };
  }
  return err(405, 'method_not_allowed', '不支持');
}

function handleFiles(method, clientId, parts, query, body) {
  const fs = fsFor(clientId);
  const hasPathParam = Object.prototype.hasOwnProperty.call(query || {}, 'path');
  const rawPath = hasPathParam ? query.path : undefined;

  if (parts.length === 3 && method === 'GET') {
    const current = rawPath === undefined ? fs.home : rawPath;
    if (!pathValid(current)) return err(400, 'validation_error', '路径不合法');
    if (!fs.dirs.has(current)) {
      if (fs.files.has(current)) return err(415, 'unsupported_file', '目标不是目录');
      return err(404, 'file_not_found', '目录不存在');
    }
    return {
      status: 200,
      body: { home: fs.home, path: current, entries: entryList(fs, current), truncated: truncatedDirs.has(clientId + ':' + current) }
    };
  }
  if (parts.length === 4 && parts[3] === 'content' && method === 'GET') {
    if (!hasPathParam || !rawPath) return err(400, 'validation_error', '缺少路径');
    if (!pathValid(rawPath)) return err(400, 'validation_error', '路径不合法');
    if (fs.dirs.has(rawPath)) return err(415, 'unsupported_file', '目标是目录');
    const file = fs.files.get(rawPath);
    if (!file) return err(404, 'file_not_found', '文件不存在');
    const binary = file.binary === true;
    return {
      status: 200,
      body: {
        path: rawPath,
        name: baseName(rawPath),
        sizeBytes: file.sizeBytes,
        modifiedAt: file.modifiedAt,
        content: binary ? null : file.content,
        encoding: binary ? null : 'utf-8',
        binary,
        truncated: file.truncated === true
      }
    };
  }
  if (parts.length === 4 && parts[3] === 'raw' && method === 'GET') {
    if (!hasPathParam || !rawPath) return err(400, 'validation_error', '缺少路径');
    if (!pathValid(rawPath)) return err(400, 'validation_error', '路径不合法');
    if (fs.dirs.has(rawPath)) return err(415, 'unsupported_file', '目标是目录');
    const file = fs.files.get(rawPath);
    if (!file) return err(404, 'file_not_found', '文件不存在');
    if (!file.bytes || !file.mime || !String(file.mime).startsWith('image/')) {
      return err(415, 'unsupported_file', '不支持的图片格式', { reason: 'unsupported_image_format' });
    }
    return {
      status: 200,
      body: file.bytes,
      headers: {
        'Content-Type': file.mime,
        'Content-Length': String(file.bytes.length),
        'Content-Disposition': "inline; filename*=UTF-8''" + encodeURIComponent(baseName(rawPath)),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      }
    };
  }
  if (parts.length === 3 && parts[2] === 'directories' && method === 'POST') {
    if (!body || typeof body.path !== 'string' || !pathValid(body.path)) {
      return err(400, 'validation_error', '路径不合法');
    }
    if (fs.dirs.has(body.path) || fs.files.has(body.path)) {
      return err(409, 'path_exists', '目录已存在');
    }
    const parent = parentOf(body.path);
    if (!fs.dirs.has(parent)) return err(404, 'parent_not_found', '父目录不存在');
    fs.dirs.add(body.path);
    return { status: 201, body: { path: body.path } };
  }
  return err(405, 'method_not_allowed', '不支持');
}

function operationFor(method, parts) {
  if (parts[2] === 'files' && parts.length === 3) return 'browse';
  if (parts[2] === 'files' && parts[3] === 'content') return 'read';
  if (parts[2] === 'files' && parts[3] === 'raw') return 'raw';
  if (parts[2] === 'directories') return 'mkdir';
  if (parts[2] === 'workspaces' && parts.length === 4) return 'unregister';
  if (parts[2] === 'workspaces' && method === 'POST') return 'register';
  if (parts[2] === 'workspaces' && method === 'GET') return 'workspaces';
  return 'unknown';
}

/** 处理 /clients/{clientId}/...；返回 {status, body}；路径不存在等由调用方归一。 */
export function handleClientWorkspaces(method, parts, query, body) {
  const clientId = decodePart(parts[1] || '');
  if (!boundHarness(clientId)) return err(404, 'not_found', '客户端节点不存在或未绑定 Harness');

  const kind = routeKind(method, parts);
  if (!kind) return err(404, 'not_found', '资源不存在');
  if (kind === 'workspaces' || kind === 'register' || kind === 'unregister') {
    const injected = takeFailure(operationFor(method, parts), clientId, kind === 'unregister' ? decodePart(parts[3] || '') : undefined);
    if (injected) return injected;
    return handleWorkspaces(method, clientId, parts, body);
  }

  const p = presenceOf(clientId);
  if (!p.seen) return err(409, 'client_unsupported', '客户端尚未连接', { reason: 'client_not_seen' });
  if (!p.workspaceFiles) return err(409, 'client_unsupported', '客户端未开启工作区文件能力', { reason: 'capability_missing' });

  const injected = takeFailure(kind, clientId, Object.prototype.hasOwnProperty.call(query || {}, 'path') ? query.path : undefined);
  if (injected) return injected;
  return handleFiles(method, clientId, parts, query, body);
}

/* ---------------- 测试夹具 ---------------- */

export function addWorkspaceFixture(clientId, data) {
  const list = workspaceList(clientId);
  const ws = {
    id: data.id || 'ws-fake-' + String(++nextWorkspaceSeq),
    clientId,
    name: data.name,
    path: data.path,
    createdAt: data.createdAt || new Date(Date.now() + nextWorkspaceSeq).toISOString(),
    createdBy: data.createdBy === undefined ? null : data.createdBy
  };
  list.push(ws);
  return publicWorkspace(ws);
}

export function seedClientFs(clientId, spec) {
  spec = spec || {};
  const home = spec.home || DEFAULT_HOME;
  const dirs = new Set([home]);
  (spec.dirs || []).forEach((dir) => { if (pathValid(dir)) dirs.add(dir); });
  const files = new Map();
  Object.keys(spec.files || {}).forEach((path) => {
    const raw = spec.files[path] || {};
    const content = raw.content === undefined ? '' : String(raw.content);
    files.set(path, {
      content,
      sizeBytes: raw.sizeBytes != null ? raw.sizeBytes : Buffer.byteLength(content, 'utf8'),
      modifiedAt: raw.modifiedAt || DEFAULT_MODIFIED_AT,
      binary: raw.binary === true,
      truncated: raw.truncated === true,
      bytes: Buffer.isBuffer(raw.bytes) ? raw.bytes : null,
      mime: typeof raw.mime === 'string' ? raw.mime : null
    });
  });
  filesystems.set(clientId, { home, dirs, files });
}

export function setClientPresence(clientId, value) {
  presence.set(clientId, {
    seen: value && value.seen === false ? false : true,
    workspaceFiles: value && value.workspaceFiles === false ? false : true
  });
}

export function setDirectoryTruncated(clientId, path) {
  truncatedDirs.add(clientId + ':' + path);
}

export function failNextClientOp(kind, spec) {
  spec = spec || {};
  failures.push({
    kind,
    clientId: spec.clientId,
    context: spec.context,
    status: spec.status || 500,
    code: spec.code || 'internal_error',
    message: spec.message || '注入错误',
    details: spec.details
  });
}

export function resetClientWorkspaces() {
  reset();
}

export function clientWorkspaceSnapshot(clientId) {
  return {
    workspaces: workspaceList(clientId).map(publicWorkspace),
    files: Array.from(fsFor(clientId).files.keys()),
    dirs: Array.from(fsFor(clientId).dirs)
  };
}

export { isValidClientId };
