import test from 'node:test';
import assert from 'node:assert/strict';
import { createLaunchPrefs } from '../../assets/js/run/launch-prefs.js';

function memoryStorage(seed) {
  const map = new Map();
  Object.keys(seed || {}).forEach(function (key) { map.set(key, seed[key]); });
  return {
    getItem: function (key) { return map.has(key) ? map.get(key) : null; },
    setItem: function (key, value) { map.set(key, String(value)); },
    removeItem: function (key) { map.delete(key); },
    raw: map
  };
}

function stored(storage, key) {
  return JSON.parse(storage.raw.get(key));
}

test('工作区历史按执行节点隔离，同路径去重置顶并封顶 10 条', function () {
  const storage = memoryStorage();
  const prefs = createLaunchPrefs(storage);
  for (let i = 0; i < 10; i++) prefs.rememberWorkspacePath('client-a', '/tmp/ws-' + i);
  prefs.rememberWorkspacePath('client-b', '/tmp/other');
  prefs.rememberWorkspacePath('client-a', '/tmp/ws-3');

  assert.equal(prefs.latestWorkspacePath('client-a'), '/tmp/ws-3');
  assert.equal(prefs.workspacePaths('client-a').length, 10);
  assert.deepEqual(prefs.workspacePaths('client-but'), []);
  assert.deepEqual(prefs.workspacePaths('client-b'), ['/tmp/other']);
  assert.deepEqual(stored(storage, 'df-launch-workspace-paths').byClient['client-b'], ['/tmp/other']);
});

test('工作区历史只接受绝对路径，删除单条不影响其他执行节点', function () {
  const storage = memoryStorage();
  const prefs = createLaunchPrefs(storage);
  prefs.rememberWorkspacePath('client-a', '/tmp/ws-1');
  prefs.rememberWorkspacePath('client-a', 'relative/path');
  prefs.rememberWorkspacePath('', '/tmp/ws-no-client');
  prefs.rememberWorkspacePath('client-b', '/tmp/ws-b');

  assert.deepEqual(prefs.workspacePaths('client-a'), ['/tmp/ws-1']);
  prefs.forgetWorkspacePath('client-a', '/tmp/ws-1');
  assert.deepEqual(prefs.workspacePaths('client-a'), []);
  assert.deepEqual(prefs.workspacePaths('client-b'), ['/tmp/ws-b']);
  assert.equal(stored(storage, 'df-launch-workspace-paths').byClient['client-a'], undefined);
});

test('损坏或版本不符的工作区历史按空历史处理', function () {
  assert.deepEqual(createLaunchPrefs(memoryStorage({ 'df-launch-workspace-paths': 'not-json' })).workspacePaths('client-a'), []);
  assert.deepEqual(createLaunchPrefs(memoryStorage({
    'df-launch-workspace-paths': JSON.stringify({ v: 2, byClient: { 'client-a': ['/tmp/ws'] } })
  })).workspacePaths('client-a'), []);
  assert.deepEqual(createLaunchPrefs(memoryStorage({
    'df-launch-workspace-paths': JSON.stringify({ v: 1, byClient: { 'client-a': ['/tmp/ws', 'relative', 42, '/tmp/ws'] } })
  })).workspacePaths('client-a'), ['/tmp/ws']);
});

test('最近工作流按成功发起排序，未记录项保持接口原顺序', function () {
  const storage = memoryStorage();
  const prefs = createLaunchPrefs(storage);
  const wfs = [{ id: 'w1', name: '一' }, { id: 'w2', name: '二' }, { id: 'w3', name: '三' }];

  prefs.rememberWorkflow('w3');
  prefs.rememberWorkflow('w2');
  assert.deepEqual(prefs.orderWorkflows(wfs).map(function (w) { return w.id; }), ['w2', 'w3', 'w1']);
  assert.deepEqual(prefs.orderWorkflows(wfs).map(function (w) { return w.name; }), ['二', '三', '一']);
});

test('最近工作流去重、封顶 10 条，损坏数据不阻塞排序', function () {
  const storage = memoryStorage();
  const prefs = createLaunchPrefs(storage);
  for (let i = 0; i < 12; i++) prefs.rememberWorkflow('w' + i);
  prefs.rememberWorkflow('w5');
  assert.deepEqual(prefs.recentWorkflowIds().slice(0, 3), ['w5', 'w11', 'w10']);
  assert.equal(prefs.recentWorkflowIds().length, 10);

  const broken = createLaunchPrefs(memoryStorage({
    'df-launch-recent-workflows': JSON.stringify({ v: 1, ids: ['w2', 42, null, 'w2', ''] })
  }));
  assert.deepEqual(broken.recentWorkflowIds(), ['w2']);
  assert.deepEqual(broken.orderWorkflows([{ id: 'w1' }, { id: 'w2' }]).map(function (w) { return w.id; }), ['w2', 'w1']);
});

test('启动意图：勾选时保存正文与勾选态，未勾选只改勾选态并保留上次正文', function () {
  const storage = memoryStorage();
  const prefs = createLaunchPrefs(storage);

  prefs.saveIntent('## 目标\n\n- 调试 A', true);
  assert.deepEqual(prefs.readIntent(), { remember: true, markdown: '## 目标\n\n- 调试 A' });

  prefs.saveIntent('## 目标\n\n- 调试 B', false);
  assert.deepEqual(prefs.readIntent(), { remember: false, markdown: '## 目标\n\n- 调试 A' });
  assert.equal(stored(storage, 'df-launch-intent').remember, false);
});

test('损坏的启动意图记录回落未勾选与空正文', function () {
  assert.deepEqual(
    createLaunchPrefs(memoryStorage({ 'df-launch-intent': 'not-json' })).readIntent(),
    { remember: false, markdown: '' }
  );
  assert.deepEqual(
    createLaunchPrefs(memoryStorage({
      'df-launch-intent': JSON.stringify({ v: 1, remember: 'yes', markdown: 42 })
    })).readIntent(),
    { remember: false, markdown: '' }
  );
});

test('存储不可用或写入抛错时读写静默降级，不阻塞发起', function () {
  const nullPrefs = createLaunchPrefs(null);
  assert.deepEqual(nullPrefs.workspacePaths('client-a'), []);
  assert.equal(nullPrefs.latestWorkspacePath('client-a'), '');
  nullPrefs.rememberWorkspacePath('client-a', '/tmp/ws');
  nullPrefs.rememberWorkflow('w1');
  nullPrefs.saveIntent('x', true);
  assert.deepEqual(nullPrefs.readIntent(), { remember: false, markdown: '' });

  const broken = {
    getItem: function () { throw new Error('denied'); },
    setItem: function () { throw new Error('quota'); }
  };
  const brokenPrefs = createLaunchPrefs(broken);
  assert.deepEqual(brokenPrefs.workspacePaths('client-a'), []);
  brokenPrefs.rememberWorkspacePath('client-a', '/tmp/ws');
  brokenPrefs.rememberWorkflow('w1');
  brokenPrefs.saveIntent('x', true);
});
