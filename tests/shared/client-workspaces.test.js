import test from 'node:test';
import assert from 'node:assert/strict';
import {
  listWorkspaces, registerWorkspace, unregisterWorkspace, listDirectory, readFile,
  createDirectory, fileRawUrl, errorText, workspaceConflictField
} from '../../assets/js/client-workspaces/data.js';
import {
  isValidAbsolutePosixPath, isValidDirectoryName, joinPath, basename, pathSegments
} from '../../assets/js/client-workspaces/paths.js';

test('工作区读写 URL 与请求体按 clientId/workspaceId 编码', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async function (target, options) {
    calls.push({ url: target, method: options.method, body: options.body });
    if (options.method === 'DELETE') return new Response(null, { status: 204 });
    if (target.endsWith('/files')) {
      return new Response(JSON.stringify({ home: '/home/dev', path: '/home/dev', entries: [], truncated: false }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (target.endsWith('/files/content?path=%2Fhome%2Fdev%2FREADME.md')) {
      return new Response(JSON.stringify({ path: '/home/dev/README.md', content: '#', binary: false, truncated: false }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (target.endsWith('/directories')) return new Response(JSON.stringify({ path: '/home/dev/new' }), { status: 201, headers: { 'Content-Type': 'application/json' } });
    if (options.method === 'POST') return new Response(JSON.stringify({ id: 'w1', clientId: 'client/1', name: 'app', path: '/home/dev/app' }), { status: 201, headers: { 'Content-Type': 'application/json' } });
    return new Response(JSON.stringify({ items: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  try {
    await listWorkspaces('client/1');
    await registerWorkspace('client/1', { name: 'app', path: '/home/dev/app' });
    await unregisterWorkspace('client/1', 'ws/2');
    await listDirectory('client/1', {});
    await listDirectory('client/1', { path: '/home/dev/projects' });
    await readFile('client/1', '/home/dev/README.md');
    await createDirectory('client/1', '/home/dev/new');
  } finally {
    globalThis.fetch = original;
  }

  assert.equal(calls[0].url, '/api/v1/clients/client%2F1/workspaces');
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[1].url, '/api/v1/clients/client%2F1/workspaces');
  assert.equal(calls[1].method, 'POST');
  assert.deepEqual(JSON.parse(calls[1].body), { name: 'app', path: '/home/dev/app' });
  assert.equal(calls[2].url, '/api/v1/clients/client%2F1/workspaces/ws%2F2');
  assert.equal(calls[2].method, 'DELETE');
  assert.equal(calls[3].url, '/api/v1/clients/client%2F1/files');
  assert.equal(calls[4].url, '/api/v1/clients/client%2F1/files?path=%2Fhome%2Fdev%2Fprojects');
  assert.equal(calls[5].url, '/api/v1/clients/client%2F1/files/content?path=%2Fhome%2Fdev%2FREADME.md');
  assert.equal(calls[6].url, '/api/v1/clients/client%2F1/directories');
  assert.deepEqual(JSON.parse(calls[6].body), { path: '/home/dev/new' });
  assert.equal(
    fileRawUrl('client/1', '/home/dev/logo 1.png'),
    '/api/v1/clients/client%2F1/files/raw?path=%2Fhome%2Fdev%2Flogo%201.png'
  );
});

test('错误文案覆盖客户端能力、冲突、文件系统与超时', () => {
  assert.match(errorText({ status: 409, code: 'client_unsupported', details: { reason: 'client_not_seen' } }, 'browse'), /尚未连接/);
  assert.match(errorText({ status: 409, code: 'client_unsupported', details: { reason: 'capability_missing' } }, 'browse'), /未开启工作区文件能力/);
  assert.match(errorText({ status: 409, code: 'workspace_conflict', details: { field: 'name' } }, 'register'), /同名工作区/);
  assert.match(errorText({ status: 409, code: 'workspace_conflict', details: { field: 'path' } }, 'register'), /路径已登记/);
  assert.match(errorText({ status: 404, code: 'not_found' }, 'list'), /未绑定 Harness/);
  assert.match(errorText({ status: 404, code: 'not_found' }, 'unregister'), /不存在或已解除/);
  assert.match(errorText({ status: 403, code: 'file_permission_denied' }, 'browse'), /没有权限/);
  assert.match(errorText({ status: 404, code: 'file_not_found' }, 'read'), /文件或目录不存在/);
  assert.match(errorText({ status: 404, code: 'parent_not_found' }, 'mkdir'), /父目录不存在/);
  assert.match(errorText({ status: 409, code: 'path_exists' }, 'mkdir'), /同名目录已存在/);
  assert.match(errorText({ status: 415, code: 'unsupported_file' }, 'read'), /不是普通文件/);
  assert.match(errorText({ status: 504 }, 'browse'), /超时/);
  assert.match(errorText({ status: 502 }, 'browse'), /执行节点响应异常/);
  assert.match(errorText({ status: 503 }, 'list'), /服务暂不可用/);
  assert.match(errorText({ status: 0, code: 'network_error' }, 'list'), /无法连接后端/);
});

test('workspace_conflict 仅暴露 name/path 两种字段', () => {
  assert.equal(workspaceConflictField({ status: 409, code: 'workspace_conflict', details: { field: 'path' } }), 'path');
  assert.equal(workspaceConflictField({ status: 409, code: 'workspace_conflict', details: { field: 'name' } }), 'name');
  assert.equal(workspaceConflictField({ status: 409, code: 'workspace_conflict', details: { field: 'other' } }), null);
  assert.equal(workspaceConflictField({ status: 409, code: 'path_exists' }), null);
});

test('绝对 POSIX 路径校验与后端口径一致', () => {
  assert.equal(isValidAbsolutePosixPath('/'), true);
  assert.equal(isValidAbsolutePosixPath('/home/dev'), true);
  assert.equal(isValidAbsolutePosixPath('/home/dev/a b'), true);
  assert.equal(isValidAbsolutePosixPath(''), false);
  assert.equal(isValidAbsolutePosixPath('home/dev'), false);
  assert.equal(isValidAbsolutePosixPath('/home/dev/'), false);
  assert.equal(isValidAbsolutePosixPath('/home//dev'), false);
  assert.equal(isValidAbsolutePosixPath('/home/./dev'), false);
  assert.equal(isValidAbsolutePosixPath('/home/../dev'), false);
  assert.equal(isValidAbsolutePosixPath('/home/dev\u0000x'), false);
  assert.equal(isValidAbsolutePosixPath('/' + 'a'.repeat(1024)), false);
  assert.equal(isValidDirectoryName('new-dir'), true);
  assert.equal(isValidDirectoryName('a/b'), false);
  assert.equal(isValidDirectoryName('..'), false);
  assert.equal(isValidDirectoryName(''), false);
  assert.equal(joinPath('/home/dev', 'new-dir'), '/home/dev/new-dir');
  assert.equal(joinPath('/', 'new-dir'), '/new-dir');
  assert.equal(joinPath('/home/dev', '../x'), null);
  assert.equal(basename('/home/dev/app/'), 'app');
  assert.deepEqual(pathSegments('/home/dev/app'), ['home', 'dev', 'app']);
  assert.deepEqual(pathSegments('/'), []);
});
