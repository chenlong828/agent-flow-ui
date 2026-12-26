#!/usr/bin/env node
/**
 * SCN-0021 运行节点文件与执行会话审查（Playwright WebKit）
 * 用法: node tools/verify-node-observability.js
 *
 * 页面加载真实 ESM；B1 请求交给 tools/fake-b1.js，工作流图来自 tools/fake-b3.js。
 * SSE 用 window.EventSource 替身，便于断言建流/关流与事件注入。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startStaticServer, launchBrowser, openPage } from './test-harness.js';
import { MOCK } from '../assets/js/mock-data.js';
import { fakeB3, prepareUuidExperts } from './fake-b3.js';
import { addRunFixture } from './fake-b1.js';

let BASE = '';

const RUN_WAIT = 'aaaaaaaa-0000-4000-8000-000000000002';
const RUN_RUNNING = 'aaaaaaaa-0000-4000-8000-000000000003';
const RUN_ERROR = 'aaaaaaaa-0000-4000-8000-0000000000f1';
const RUN_HISTORY = 'aaaaaaaa-0000-4000-8000-000000000005';
const RUN_MANY = 'aaaaaaaa-0000-4000-8000-000000000007';
const RUN_PROMPT = 'aaaaaaaa-0000-4000-8000-000000000008';
const PIXEL_PNG = fs.readFileSync(new URL('../tests/fixtures/images/pixel.png', import.meta.url));
const WF = '11111111-1111-4111-8111-111111111111';
const HISTORY_WF = '99999999-9999-4999-8999-999999999999';

const HISTORY_GRAPH = {
  stages: [{ id: 's1', name: '多轮回退阶段', description: '演示重新进入与打回', layout: { x: 40, y: 40, width: 820, height: 260 } }],
  nodes: [
    { id: 'n1', type: 'start', name: '启动', stageId: 's1', expertId: null, layout: { x: 60, y: 120 } },
    { id: 'n2', type: 'agent', name: '开发实现', stageId: 's1', expertId: null, layout: { x: 280, y: 120 } },
    { id: 'n3', type: 'review', name: '代码评审', stageId: 's1', expertId: null, layout: { x: 500, y: 120 } },
    { id: 'n4', type: 'end', name: '收尾', stageId: null, expertId: null, layout: { x: 720, y: 120 } }
  ],
  edges: [
    { id: 'e1', from: 'n1', to: 'n2', kind: 'seq' },
    { id: 'e2', from: 'n2', to: 'n3', kind: 'seq' },
    { id: 'e3', from: 'n3', to: 'n4', kind: 'seq' },
    { id: 'e4', from: 'n3', to: 'n2', kind: 'rollback' }
  ],
  viewport: { x: 16, y: 12, zoom: 0.8 }
};

function historyWorkflow() {
  return { id: HISTORY_WF, name: '多轮回退演示', type: '研发主流程', revision: 2, graph: HISTORY_GRAPH };
}

function historyB3() {
  return {
    handle: async function (method, path, body, headers) {
      if (method === 'GET' && path === '/workflows/' + HISTORY_WF) return { status: 200, body: historyWorkflow() };
      return fakeB3.handle(method, path, body, headers);
    }
  };
}

function iso(min) {
  return new Date(Date.now() - min * 60000).toISOString();
}

function eventSourceStub() {
  window.__ES__ = { instances: [] };
  window.EventSource = function (url) {
    const inst = {
      url: url,
      closed: false,
      listeners: {},
      addEventListener: function (name, fn) {
        (inst.listeners[name] = inst.listeners[name] || []).push(fn);
      },
      emit: function (name, payload) {
        (inst.listeners[name] || []).forEach(function (fn) {
          fn({ data: JSON.stringify(payload) });
        });
      },
      close: function () { inst.closed = true; }
    };
    window.__ES__.instances.push(inst);
    return inst;
  };
}

function fixtures() {
  prepareUuidExperts();
  fakeB3.reset();
  MOCK.harnesses[0].clientId = 'client-stub-01';
}

function errorRun() {
  return {
    runId: RUN_ERROR,
    workflowId: WF,
    workflowRevision: 1,
    harnessId: 'h-1',
    clientId: 'client-stub-01',
    instanceId: 'bbbbbbbb-0000-4000-8000-0000000000f1',
    state: 'waiting_confirm',
    outcome: null,
    currentNodeId: 'n2',
    archiveState: 'none',
    createdAt: iso(5), startedAt: iso(5), finishedAt: null,
    workspacePath: '/tmp/fake/ws-error',
    taskSpacePath: '/tmp/fake/ws-error/.agent-flow/task/' + RUN_ERROR,
    autoConfirm: false, finalMessage: null, error: null,
    filesError: { status: 503, code: 'client_observability_unavailable' },
    nodes: [
      { nodeId: 'n1', nodeType: 'start', visit: 1, state: 'succeeded', taskId: 't-e1', verdict: null, message: '开始', error: null, dispatchedAt: iso(5), finishedAt: iso(4) },
      { nodeId: 'n2', nodeType: 'confirm', visit: 1, state: 'waiting_confirm', taskId: null, verdict: null, message: '请确认方案', error: null, dispatchedAt: null, finishedAt: null }
    ]
  };
}

function historyRun() {
  return {
    runId: RUN_HISTORY,
    workflowId: HISTORY_WF,
    workflowRevision: 2,
    harnessId: 'h-1',
    clientId: 'client-stub-01',
    instanceId: 'bbbbbbbb-0000-4000-8000-000000000005',
    state: 'running',
    outcome: null,
    currentNodeId: 'n2',
    archiveState: 'none',
    createdAt: iso(20), startedAt: iso(20), finishedAt: null,
    workspacePath: '/tmp/fake/ws-history',
    taskSpacePath: '/tmp/fake/ws-history/.agent-flow/task/' + RUN_HISTORY,
    autoConfirm: false, finalMessage: null, error: null,
    intentMarkdown: '# 启动意图\n\n完成多轮回退演示。\n',
    prompts: [
      { nodeId: 'n2', visit: 1, taskId: 't-h2', attempt: 1, state: 'done', prompt: '[agent-flow工作流任务]\n第 1 轮初始下发：实现接口。', createdAt: iso(19), dispatchedAt: iso(19), finishedAt: iso(17) },
      { nodeId: 'n2', visit: 1, taskId: 't-h2b', attempt: 1, state: 'done', prompt: '[agent-flow工作流任务]\n[人工确认]\n人的回答/意见：按最小改动继续。', createdAt: iso(18), dispatchedAt: iso(18), finishedAt: iso(17) },
      { nodeId: 'n2', visit: 2, taskId: 't-h4', attempt: 1, state: 'dispatched', prompt: '[agent-flow工作流任务]\n[本次进入] 第 2 轮修订。', createdAt: iso(2), dispatchedAt: iso(2), finishedAt: null }
    ],
    nodes: [
      { nodeId: 'n1', nodeType: 'start', visit: 1, state: 'succeeded', taskId: 't-h1', verdict: null, message: '流程启动', error: null, dispatchedAt: iso(20), finishedAt: iso(19) },
      { nodeId: 'n2', nodeType: 'agent', visit: 1, state: 'succeeded', taskId: 't-h2', verdict: null, message: '## 初版实现\n\n- 增加接口\n- 缺少幂等', error: null, dispatchedAt: iso(19), finishedAt: iso(17) },
      { nodeId: 'n3', nodeType: 'review', visit: 1, state: 'rejected', taskId: 't-h3', verdict: { decision: 'reject', reason: '缺少幂等处理' }, message: '## 评审不通过\n\n- 缺少幂等处理', error: null, dispatchedAt: iso(17), finishedAt: iso(16) },
      { nodeId: 'n2', nodeType: 'agent', visit: 2, state: 'dispatched', taskId: 't-h4', verdict: null, message: '## 第二轮修订\n\n- 已补充幂等键\n- 等待复审', error: null, dispatchedAt: iso(2), finishedAt: null }
    ]
  };
}

function promptErrorRun() {
  const graph = JSON.parse(JSON.stringify(HISTORY_GRAPH));
  graph.nodes.find(function (node) { return node.id === 'n2'; }).expertId = '00000000-0000-4000-8000-0000000000de';
  return {
    runId: RUN_PROMPT,
    workflowId: WF,
    workflowRevision: 1,
    harnessId: 'h-1',
    clientId: 'client-stub-01',
    instanceId: 'bbbbbbbb-0000-4000-8000-000000000008',
    state: 'running',
    outcome: null,
    currentNodeId: 'n2',
    archiveState: 'none',
    createdAt: iso(12), startedAt: iso(12), finishedAt: null,
    workspacePath: '/tmp/fake/ws-prompt',
    taskSpacePath: '/tmp/fake/ws-prompt/.agent-flow/task/' + RUN_PROMPT,
    autoConfirm: false, finalMessage: null, error: null,
    graph: graph,
    intentMarkdown: '# 启动意图\n\n验证提示词错误态。\n',
    promptsError: { status: 503, code: 'client_observability_unavailable', message: '执行节点观测面不可用' },
    promptsErrorOnce: true,
    prompts: [
      { nodeId: 'n2', visit: 1, taskId: 't-p1', attempt: 1, state: 'done', prompt: '[agent-flow工作流任务]\n重试后成功读取的提示词。', createdAt: iso(11), dispatchedAt: iso(11), finishedAt: iso(10) }
    ],
    nodes: [
      { nodeId: 'n1', nodeType: 'start', visit: 1, state: 'succeeded', taskId: 't-p0', verdict: null, message: '开始', error: null, expertName: null, dispatchedAt: iso(12), finishedAt: iso(12) },
      { nodeId: 'n2', nodeType: 'agent', visit: 1, state: 'dispatched', taskId: 't-p1', verdict: null, message: '## 执行中', error: null, expertName: '已删除专家', dispatchedAt: iso(11), finishedAt: null }
    ]
  };
}

function manyRun() {
  const start = new Date(Date.now() - 217000).toISOString();
  const end = new Date().toISOString();
  return {
    runId: RUN_MANY,
    workflowId: WF,
    workflowRevision: 1,
    harnessId: 'h-1',
    clientId: 'client-stub-01',
    instanceId: 'bbbbbbbb-0000-4000-8000-000000000007',
    state: 'done',
    outcome: 'succeeded',
    currentNodeId: 'n2',
    archiveState: 'stored',
    createdAt: start, startedAt: start, finishedAt: end,
    workspacePath: '/tmp/fake/ws-many',
    taskSpacePath: '/tmp/fake/ws-many/.agent-flow/task/' + RUN_MANY,
    autoConfirm: false, finalMessage: '完成', error: null,
    eventProfile: 'many',
    nodes: [
      { nodeId: 'n1', nodeType: 'start', visit: 1, state: 'succeeded', taskId: 't-m1', verdict: null, message: '开始', error: null, dispatchedAt: start, finishedAt: start },
      { nodeId: 'n2', nodeType: 'agent', visit: 1, state: 'succeeded', taskId: 't-m2', verdict: null, message: '完成', error: null, dispatchedAt: start, finishedAt: end },
      { nodeId: 'n3', nodeType: 'end', visit: 1, state: 'queued', taskId: null, verdict: null, message: '', error: null, dispatchedAt: null, finishedAt: null }
    ]
  };
}

function openRun(browser, runId, opts = {}) {
  return openPage(browser, BASE, 'instance-detail', 'id=' + runId, {
    b3: opts.b3 || fakeB3,
    setup: function () {
      fixtures();
      if (opts.fixture) addRunFixture(opts.fixture);
    },
    initScript: eventSourceStub,
    wait: 900
  });
}

function noErrors(ctx) {
  assert.deepEqual(ctx.errors, [], '页面运行错误: ' + ctx.errors.join(' | '));
}

async function openNode(page, nodeId) {
  await page.locator('.cv-node[data-node="' + nodeId + '"]').dblclick();
  await page.waitForSelector('.modal-screen #id-modal-body');
  await page.waitForTimeout(120);
}

async function clickTab(page, tab) {
  await page.locator('.modal-screen #id-tabs .tab[data-t="' + tab + '"]').click();
  await page.waitForTimeout(120);
}

/** 预览滚动位置比例：0=顶部，1=底部。 */
function previewRatio(locator) {
  return locator.evaluate(function (el) {
    const max = el.scrollHeight - el.clientHeight;
    return max > 0 ? el.scrollTop / max : 0;
  });
}

/* T1：页头任务文件 + 节点四 Tab + 文件根切换/Markdown */
async function scn0021T1(browser) {
  const ctx = await openRun(browser, RUN_WAIT);
  const page = ctx.page;
  try {
    await page.locator('#id-files').click();
    await page.waitForSelector('.modal-screen .rf');
    assert.match(await page.locator('.modal-screen .rf-list').innerText(), /intent\.md/);
    await page.locator('#id-files-close').click();
    assert.equal(await page.locator('.modal-screen').count(), 0);

    await openNode(page, 'n1');
    const tabs = await page.locator('.modal-screen #id-tabs .tab').allTextContents();
    assert.deepEqual(tabs, ['概要', '专家', '文件', '执行会话', '会话日志']);

    await clickTab(page, 'files');
    await page.waitForSelector('.modal-screen .rf-item');
    await page.locator('.modal-screen .rf-item', { hasText: 'intent.md' }).click();
    await page.waitForSelector('.modal-screen .md-body');
    assert.match(await page.locator('.modal-screen .md-body').innerText(), /启动意图/);

    await page.locator('.modal-screen .rf-root[data-root="workspace"]').click();
    await page.waitForSelector('.modal-screen .rf-item:has-text("README.md")');
    assert.match(await page.locator('.modal-screen .rf-list').innerText(), /README\.md/);
    await page.locator('.modal-screen .rf-root[data-root="task-space"]').click();
    await page.waitForSelector('.modal-screen .rf-item:has-text("intent.md")');
    await page.locator('.modal-screen .rf-item', { hasText: 'src' }).click();
    await page.waitForSelector('.modal-screen .rf-item:has-text("index.ts")');
    await page.locator('.modal-screen .rf-crumb', { hasText: '任务空间' }).click();
    await page.waitForSelector('.modal-screen .rf-item:has-text("intent.md")');

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T2：代码/二进制/截断 + 目录懒加载 + 选中文件跨 Tab 保持 */
async function scn0021T2(browser) {
  const ctx = await openRun(browser, RUN_WAIT);
  const page = ctx.page;
  try {
    await openNode(page, 'n1');
    await clickTab(page, 'files');
    await page.waitForSelector('.modal-screen .rf-item');

    await page.locator('.modal-screen .rf-item', { hasText: 'main.ts' }).click();
    await page.waitForSelector('.modal-screen .rf-pre');
    assert.equal((await page.locator('.modal-screen .rf-lang').innerText()).trim(), 'typescript');
    assert.match(await page.locator('.modal-screen .rf-pre').innerText(), /export function hello/);

    await page.locator('.modal-screen .rf-item', { hasText: 'archive.zip' }).click();
    await page.waitForSelector('.modal-screen .rf-preview .rf-empty');
    assert.match(await page.locator('.modal-screen .rf-preview').innerText(), /二进制文件/);

    await page.locator('.modal-screen .rf-item', { hasText: 'big.log' }).click();
    await page.waitForSelector('.modal-screen .rf-note');
    assert.match(await page.locator('.modal-screen .rf-preview').innerText(), /已截断/);

    await page.locator('.modal-screen .rf-item', { hasText: 'src' }).click();
    await page.waitForSelector('.modal-screen .rf-item:has-text("index.ts")');
    assert.match(await page.locator('.modal-screen .rf-crumbs').innerText(), /src/);

    await clickTab(page, 'summary');
    await clickTab(page, 'files');
    await page.waitForSelector('.modal-screen .rf-item');
    await page.waitForTimeout(250);
    assert.match(await page.locator('.modal-screen .rf-crumbs').innerText(), /src/, '目录应恢复到 src');
    assert.equal(await page.locator('.modal-screen .rf-item.on').count(), 0, 'src 目录下无选中文件');

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T3：会话详情、事件、SSE、raw、无 sessionId */
async function scn0021T3(browser) {
  const ctx = await openRun(browser, RUN_RUNNING);
  const page = ctx.page;
  const requests = [];
  page.on('request', function (req) { requests.push(req.url()); });
  try {
    await openNode(page, 'n2');
    await clickTab(page, 'session');
    await page.waitForSelector('.modal-screen .rs');
    await page.waitForSelector('.modal-screen .rs-ev');

    assert.match(await page.locator('.modal-screen .rs-head').innerText(), /\/tmp\/fake\/ws-history/);
    assert.equal(await page.locator('.modal-screen .rs-ev').count(), 3);
    assert.match(await page.locator('.modal-screen .rs-live').innerText(), /实时/);

    const streams = await page.evaluate(function () {
      return window.__ES__.instances.map(function (i) { return { url: i.url, closed: i.closed }; });
    });
    assert.equal(streams.length, 1);
    assert.match(streams[0].url, /\/runs\/[^/]+\/nodes\/n2\/session\/events\/stream\?visit=1/);

    /* rich 形状：没有 event/message/data.tool，必须经 normalizeEvent 后进入统计、筛选与合并。 */
    await page.evaluate(function () {
      const now = new Date().toISOString();
      window.__ES__.instances[0].emit('snapshot', {
        events: [
          { seq: 5, ts: now, kind: 'tool_call', toolCallId: 'c1', tool: { name: 'bash', status: 'in_progress', input: { command: 'ls' } } },
          { seq: 6, ts: now, kind: 'tool_result', toolCallId: 'c1', tool: { name: 'bash', status: 'completed', durationMs: 7, output: 'ok' } },
          { seq: 7, ts: now, kind: 'thought', messageId: 'm1', text: 'rich thought' },
          { seq: 8, ts: now, kind: 'usage', usage: { used: 9000, size: 1000000 } }
        ]
      });
    });
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.modal-screen .rs-ev').count(), 4, 'rich 工具 start/result 合并后应为 4 行');
    assert.equal(await page.locator('.modal-screen .rs-ev-tool').count(), 1);
    const toolText = await page.locator('.modal-screen .rs-ev-tool').innerText();
    assert.match(toolText, /bash/);
    assert.match(toolText, /completed/);
    assert.match(toolText, /7ms/, '应使用 rich 的 tool.durationMs');
    assert.match(await page.locator('.modal-screen .rs-stats').innerText(), /9,000/, 'rich usage 应进入 Token 统计');

    await page.locator('.modal-screen .rs-filter[data-filter="thought"]').click();
    await page.waitForTimeout(120);
    assert.equal(await page.locator('.modal-screen .rs-ev').count(), 5, '活动 + 思考 = 5 行');
    assert.match(await page.locator('.modal-screen .rs-events').innerText(), /rich thought/);

    await page.locator('.modal-screen .rs-filter[data-filter="usage"]').click();
    await page.waitForTimeout(120);
    assert.equal(await page.locator('.modal-screen .rs-ev').count(), 6, '再加用量 = 6 行');
    assert.match(await page.locator('.modal-screen .rs-events').innerText(), /9,000 \/ 1,000,000/);

    await page.locator('.modal-screen .rs-filter[data-preset="activity"]').click();
    await page.waitForTimeout(120);
    assert.equal(await page.locator('.modal-screen .rs-ev').count(), 4, '回到活动预设');

    await page.evaluate(function () {
      window.__ES__.instances[0].emit('end', { status: 'completed' });
    });
    await page.waitForTimeout(120);
    assert.match(await page.locator('.modal-screen .rs-live').innerText(), /已结束/);
    const closed = await page.evaluate(function () { return window.__ES__.instances[0].closed; });
    assert.equal(closed, true);

    const href = await page.locator('.modal-screen .rs-raw a').getAttribute('href');
    assert.match(href, /\/runs\/[^/]+\/nodes\/n2\/session\/raw\?visit=1/);

    const html = await page.content();
    assert.ok(!/sessionId/.test(html), 'DOM 不应出现 sessionId');
    assert.ok(!/attemptId/.test(html), 'DOM 不应出现 attemptId');
    assert.ok(!requests.some(function (u) { return /sessionId|3100|3101/.test(u); }), '请求不应出现 sessionId 或直连后端端口');

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T4：轮询/切 Tab/关闭的生命周期；文件状态不被轮询重置 */
async function scn0021T4(browser) {
  const ctx = await openRun(browser, RUN_RUNNING);
  const page = ctx.page;
  try {
    await openNode(page, 'n2');
    await clickTab(page, 'session');
    await page.waitForSelector('.modal-screen .rs-ev');
    assert.equal((await page.evaluate(function () { return window.__ES__.instances.length; })), 1);

    await page.waitForTimeout(5600);
    assert.equal((await page.evaluate(function () { return window.__ES__.instances.length; })), 1, '轮询不应重建 EventSource');

    await clickTab(page, 'summary');
    const closedAfterSwitch = await page.evaluate(function () { return window.__ES__.instances[0].closed; });
    assert.equal(closedAfterSwitch, true, '切走执行会话应关闭 EventSource');

    await clickTab(page, 'files');
    await page.waitForSelector('.modal-screen .rf-item');
    await page.locator('.modal-screen .rf-item', { hasText: 'src' }).click();
    await page.waitForSelector('.modal-screen .rf-item:has-text("index.ts")');
    await page.waitForTimeout(5600);
    assert.match(await page.locator('.modal-screen .rf-crumbs').innerText(), /src/, '轮询不应重置目录');
    assert.equal(await page.locator('.modal-screen .rf-item:has-text("index.ts")').count(), 1);

    await clickTab(page, 'session');
    await page.waitForTimeout(250);
    assert.equal((await page.evaluate(function () { return window.__ES__.instances.length; })), 2, '重新进入应新建 EventSource');

    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.modal-screen').count(), 0);
    const closedAfterClose = await page.evaluate(function () { return window.__ES__.instances[1].closed; });
    assert.equal(closedAfterClose, true, '关闭弹层应关闭 EventSource');

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T5：错误路径与隐私 */
async function scn0021T5(browser) {
  const ctx = await openRun(browser, RUN_ERROR, { fixture: errorRun() });
  const page = ctx.page;
  const requests = [];
  page.on('request', function (req) { requests.push(req.url()); });
  try {
    await page.locator('#id-files').click();
    await page.waitForSelector('.modal-screen .rf');
    await page.waitForSelector('.modal-screen .rf-list .rf-empty');
    assert.match(await page.locator('.modal-screen .rf-list .rf-empty').innerText(), /执行节点观测面不可用/);
    assert.equal(await page.locator('.modal-screen .rf-list .rf-empty [data-act="retry"]').count(), 1);
    await page.locator('#id-files-close').click();

    await openNode(page, 'n2');
    await clickTab(page, 'session');
    await page.waitForSelector('.modal-screen .rs');
    assert.match(await page.locator('.modal-screen .rs-empty').innerText(), /未关联会话/);
    assert.equal(await page.locator('.modal-screen .rs-ev').count(), 0);

    const html = await page.content();
    assert.ok(!/sessionId/.test(html), 'DOM 不应出现 sessionId');
    assert.ok(!requests.some(function (u) { return /sessionId|3100|3101/.test(u); }), '请求不应出现 sessionId 或直连后端端口');
    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T7：217 条事件的概览统计、分页、筛选与工具合并 */
async function scn0021T7(browser) {
  const ctx = await openRun(browser, RUN_MANY, { fixture: manyRun() });
  const page = ctx.page;
  try {
    await openNode(page, 'n2');
    await clickTab(page, 'session');
    await page.waitForSelector('.modal-screen .rs-stats');
    await page.waitForSelector('.modal-screen .rs-ev');
    const stats = await page.locator('.modal-screen .rs-stats').innerText();
    assert.match(stats, /217/);
    assert.match(stats, /66/);
    assert.match(stats, /116,257/);
    assert.equal(await page.locator('.modal-screen .rs-ev-tool').count(), 66, '默认活动视图应合并 66 次工具调用');
    assert.match(await page.locator('.modal-screen [data-role="count"]').innerText(), /217/, '应分页载入 217 条事件');

    /* 多选：在活动基础上加「用量」，再叠加「思考」，选中项按时间线合并输出。 */
    await page.locator('.modal-screen .rs-filter[data-filter="usage"]').click();
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.modal-screen .rs-ev').count(), 114, '活动 + 用量：180 条事件、工具合并后 114 行');
    assert.equal(await page.locator('.modal-screen .rs-filter[data-filter="usage"].on').count(), 1);
    assert.equal(await page.locator('.modal-screen .rs-ev-tool').count(), 66, '工具仍合并');

    await page.locator('.modal-screen .rs-filter[data-filter="thought"]').click();
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.modal-screen .rs-ev').count(), 151, '六类全选：217 条事件、工具合并后 151 行');
    assert.equal(await page.locator('.modal-screen .rs-filter[data-preset="all"].on').count(), 1, '六类全选时「全部」应高亮');

    await page.locator('.modal-screen .rs-filter[data-preset="activity"]').click();
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.modal-screen .rs-ev').count(), 72, '回到活动预设');
    assert.equal(await page.locator('.modal-screen .rs-ev-tool').count(), 66);
    assert.equal(await page.locator('.modal-screen .rs-filter[data-filter="usage"].on').count(), 0);

    await page.locator('.modal-screen .rs-filter[data-filter="tool"]').click();
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.modal-screen .rs-ev').count(), 6, '关掉工具后只剩消息/阶段/其他');
    assert.equal(await page.locator('.modal-screen .rs-ev-tool').count(), 0);

    await page.locator('.modal-screen .rs-filter[data-filter="tool"]').click();
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.modal-screen .rs-ev').count(), 72, '重新打开工具回到活动视图');

    await page.locator('.modal-screen .rs-search').fill('bash');
    await page.waitForTimeout(150);
    const rows = await page.locator('.modal-screen .rs-ev').allInnerTexts();
    assert.ok(rows.length > 0, '搜索 bash 应命中工具行');
    assert.ok(rows.every(function (t) { return /bash/.test(t); }), '搜索后所有行都应包含 bash');

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T6：轮次切换按 visit 重载执行会话 */
async function scn0021T6(browser) {
  const ctx = await openRun(browser, RUN_HISTORY, { fixture: historyRun(), b3: historyB3() });
  const page = ctx.page;
  try {
    await openNode(page, 'n2');
    await clickTab(page, 'session');
    await page.waitForSelector('.modal-screen .rs-ev');
    assert.match(await page.locator('.modal-screen .rs-title').innerText(), /第 2 轮/);
    let streams = await page.evaluate(function () { return window.__ES__.instances.map(function (i) { return i.url; }); });
    assert.equal(streams.length, 1);
    assert.match(streams[0], /visit=2/);

    await page.locator('.modal-screen .id-round-tab[data-visit="1"]').click();
    await page.waitForTimeout(300);
    assert.match(await page.locator('.modal-screen .rs-title').innerText(), /第 1 轮/);
    const firstClosed = await page.evaluate(function () { return window.__ES__.instances[0].closed; });
    assert.equal(firstClosed, true, '切轮次应关闭旧 EventSource');
    assert.equal((await page.evaluate(function () { return window.__ES__.instances.length; })), 1, '历史轮已结束，不应新建流');
    assert.match(await page.locator('.modal-screen .rs-head').innerText(), /已完成/);

    await page.locator('.modal-screen .id-round-tab[data-visit="2"]').click();
    await page.waitForTimeout(300);
    streams = await page.evaluate(function () { return window.__ES__.instances.map(function (i) { return i.url; }); });
    assert.equal(streams.length, 2);
    assert.match(streams[1], /visit=2/);

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T8：过滤器类别写入 localStorage；刷新保留，非法值回落活动 */
async function scn0021T8(browser) {
  const ctx = await openRun(browser, RUN_MANY, { fixture: manyRun() });
  const page = ctx.page;
  async function openSession() {
    await openNode(page, 'n2');
    await clickTab(page, 'session');
    await page.waitForSelector('.modal-screen .rs-ev');
    await page.waitForTimeout(150);
  }
  try {
    await openSession();
    await page.locator('.modal-screen .rs-filter[data-filter="usage"]').click();
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.modal-screen .rs-ev').count(), 114);
    const saved = await page.evaluate(function () { return localStorage.getItem('df-run-session-filter'); });
    assert.match(saved, /usage/, '类别集合应写入 localStorage');

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.cv-node');
    await openSession();
    assert.equal(await page.locator('.modal-screen .rs-filter[data-filter="usage"].on').count(), 1);
    assert.equal(await page.locator('.modal-screen .rs-ev').count(), 114, '刷新后保留上次选择');

    await page.evaluate(function () { localStorage.setItem('df-run-session-filter', 'not-json'); });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.cv-node');
    await openSession();
    assert.equal(await page.locator('.modal-screen .rs-ev').count(), 72, '非法 JSON 回落活动');
    assert.equal(await page.locator('.modal-screen .rs-filter[data-preset="activity"].on').count(), 1);

    await page.evaluate(function () {
      localStorage.setItem('df-run-session-filter', JSON.stringify({ v: 1, categories: ['bogus'] }));
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.cv-node');
    await openSession();
    assert.equal(await page.locator('.modal-screen .rs-ev').count(), 72, '未知类别回落活动');

    noErrors(ctx);
  } finally {
    await page.close();
  }
}


/* T9：专家 Tab、Skill 只读面板与最初请求 */
async function scn0021T9(browser) {
  const ctx = await openRun(browser, RUN_WAIT);
  const page = ctx.page;
  try {
    await openNode(page, 'n1');
    await clickTab(page, 'expert');
    await page.waitForSelector('.modal-screen .rx-card');
    await page.waitForSelector('.modal-screen .rx-skill');

    assert.match(await page.locator('.modal-screen .rx-card').innerText(), /需求分析专家/);
    assert.match(await page.locator('.modal-screen .rx').innerText(), /创建 hello\.txt/);
    const skills = await page.locator('.modal-screen .rx-skill-name').allTextContents();
    assert.ok(skills.length >= 3, 'e1 至少装配 3 个 Skill');
    assert.match(skills[0], /CRES 技能/);
    assert.match(await page.locator('.modal-screen [data-role="skill-meta"]').innerText(), /按装配顺序/);

    await page.locator('.modal-screen .rx-skill').first().click();
    await page.waitForSelector('.modal:not(.modal-screen)');
    await page.waitForSelector('.modal:not(.modal-screen) #sk-panel-root');
    await page.waitForTimeout(350);
    assert.equal(await page.locator('#skm-edit').count(), 0, 'readOnly 查看态不应出现编辑入口');
    assert.equal(await page.locator('#skm-close').count(), 1);
    assert.equal(await page.locator('.modal-screen').count(), 1, 'Skill 叠层不应关闭节点弹层');
    assert.match(await page.locator('.modal:not(.modal-screen)').innerText(), /CRES 技能/);

    await page.locator('#skm-close').click();
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.modal:not(.modal-screen)').count(), 0);
    assert.equal(await page.locator('.modal-screen').count(), 1, '关闭 Skill 面板后节点弹层仍在');
    assert.ok(await page.locator('.modal-screen #id-tabs .tab[data-t="expert"]').evaluate(function (el) {
      return el.classList.contains('active');
    }), '关闭 Skill 面板后应回到专家 Tab');

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T10：默认折叠的节点提示词调试，同一 visit 多次下发与跨轮次 */
async function scn0021T10(browser) {
  const ctx = await openRun(browser, RUN_HISTORY, { fixture: historyRun(), b3: historyB3() });
  const page = ctx.page;
  const requests = [];
  page.on('request', function (req) {
    if (/\/nodes\/n2\/prompts/.test(req.url())) requests.push(req.url());
  });
  try {
    await openNode(page, 'n2');
    await clickTab(page, 'expert');
    await page.waitForSelector('.modal-screen .rx-debug');
    assert.equal(await page.locator('.modal-screen .rx-prompt').count(), 0, '调试区默认折叠且不预加载');
    assert.equal(await page.locator('.modal-screen .rx-debug').evaluate(function (el) { return el.open; }), false);
    assert.equal(requests.length, 0, '未展开调试区不应请求提示词');

    await page.locator('.modal-screen .rx-debug > summary').click();
    await page.waitForSelector('.modal-screen .rx-prompt');
    await page.waitForFunction(function () {
      return document.querySelectorAll('.modal-screen .rx-prompt').length === 3;
    });
    const headers = await page.locator('.modal-screen .rx-prompt-h b').allTextContents();
    assert.deepEqual(headers, ['第 1 轮 · 第 1 次下发', '第 1 轮 · 第 2 次下发', '第 2 轮 · 第 1 次下发']);
    const prompts = await page.locator('.modal-screen .rx-prompts').innerText();
    assert.match(prompts, /初始下发/);
    assert.match(prompts, /人工确认/);
    assert.match(prompts, /第 2 轮修订/);
    assert.match(await page.locator('.modal-screen [data-role="debug-meta"]').innerText(), /3 条 · 2 轮/);

    await page.locator('.modal-screen [data-act="refresh-prompts"]').click();
    await page.waitForTimeout(350);
    assert.equal(await page.locator('.modal-screen .rx-prompt').count(), 3);
    assert.ok(requests.length >= 2, '刷新应重新请求提示词');
    assert.equal(await page.locator('.modal-screen').count(), 1);

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T11：文件视图当前目录绝对路径 */
async function scn0021T11(browser) {
  const ctx = await openRun(browser, RUN_WAIT);
  const page = ctx.page;
  const taskRoot = '/tmp/fake/ws-2/.agent-flow/task/' + RUN_WAIT;
  try {
    await page.locator('#id-files').click();
    await page.waitForSelector('.modal-screen .rf-abs-v');
    assert.equal((await page.locator('.modal-screen .rf-abs-v').innerText()).trim(), taskRoot);
    await page.locator('#id-files-close').click();

    await openNode(page, 'n1');
    await clickTab(page, 'files');
    await page.waitForSelector('.modal-screen .rf-item');
    assert.equal((await page.locator('.modal-screen .rf-abs-v').innerText()).trim(), taskRoot);

    await page.locator('.modal-screen .rf-item', { hasText: 'src' }).click();
    await page.waitForSelector('.modal-screen .rf-item:has-text("index.ts")');
    assert.equal((await page.locator('.modal-screen .rf-abs-v').innerText()).trim(), taskRoot + '/src');

    await page.locator('.modal-screen .rf-root[data-root="workspace"]').click();
    await page.waitForSelector('.modal-screen .rf-item:has-text("README.md")');
    assert.equal((await page.locator('.modal-screen .rf-abs-v').innerText()).trim(), '/tmp/fake/ws-2');

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T12：执行会话概览紧凑化，宽/窄屏六项指标仍全部可见 */
async function scn0021T12(browser) {
  const ctx = await openRun(browser, RUN_MANY, { fixture: manyRun() });
  const page = ctx.page;
  try {
    await openNode(page, 'n2');
    await clickTab(page, 'session');
    await page.waitForSelector('.modal-screen .rs-stats .rs-stat');
    assert.equal(await page.locator('.modal-screen .rs-stat').count(), 6);
    assert.deepEqual(await page.locator('.modal-screen .rs-stat .rs-k').allTextContents(),
      ['时长', '事件', '工具调用', 'Token', '思考 / 消息', '归档']);

    const wideStats = await page.locator('.modal-screen .rs-stats').boundingBox();
    const wideEvents = await page.locator('.modal-screen .rs-events').boundingBox();
    assert.ok(wideStats && wideStats.height <= 80, '1440 宽屏概览高度应 <= 80px，实际 ' + (wideStats && wideStats.height));
    assert.ok(wideEvents && wideEvents.height >= 380, '宽屏事件区高度应 >= 380px，实际 ' + (wideEvents && wideEvents.height));

    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(250);
    assert.equal(await page.locator('.modal-screen .rs-stat').count(), 6);
    const narrowStats = await page.locator('.modal-screen .rs-stats').boundingBox();
    const narrowEvents = await page.locator('.modal-screen .rs-events').boundingBox();
    assert.ok(narrowStats && narrowStats.height <= 150, '1024 窄屏概览最多两行，实际 ' + (narrowStats && narrowStats.height));
    assert.ok(narrowEvents && narrowEvents.height >= 220, '窄屏事件区仍应保留 >= 220px，实际 ' + (narrowEvents && narrowEvents.height));

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T13：提示词接口失败可重试；专家已删除只显示快照名，不回显裸 UUID */
async function scn0021T13(browser) {
  const ctx = await openRun(browser, RUN_PROMPT, { fixture: promptErrorRun() });
  const page = ctx.page;
  try {
    await openNode(page, 'n2');
    await clickTab(page, 'expert');
    await page.waitForSelector('.modal-screen .rx-card');
    await page.waitForTimeout(300);
    const card = await page.locator('.modal-screen .rx-card').innerText();
    assert.match(card, /已删除专家/);
    assert.match(card, /专家已删除/);
    assert.ok(!/00000000-0000-4000-8000-0000000000de/.test(card), '不应回显专家 UUID');
    assert.match(await page.locator('.modal-screen .rx').innerText(), /Skill 组合不可用/);

    await page.locator('.modal-screen .rx-debug > summary').click();
    await page.waitForSelector('.modal-screen [data-act="retry-prompts"]');
    assert.match(await page.locator('.modal-screen .rx-debug-body').innerText(), /观测面不可用/);
    assert.equal(await page.locator('.modal-screen .rx-prompt').count(), 0);

    await page.locator('.modal-screen [data-act="retry-prompts"]').click();
    await page.waitForSelector('.modal-screen .rx-prompt');
    assert.match(await page.locator('.modal-screen .rx-prompts').innerText(), /重试后成功读取的提示词/);

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T14：节点文件 Tab 的全窗口阅读：100% 视口、滚动保持、列表折叠、全窗口内换文件、Esc 只退阅读层 */
async function scn0021T14(browser) {
  const ctx = await openRun(browser, RUN_WAIT);
  const page = ctx.page;
  try {
    await openNode(page, 'n1');
    await clickTab(page, 'files');
    await page.waitForSelector('.modal-screen .rf-item');
    await page.locator('.modal-screen .rf-item', { hasText: 'big.log' }).click();
    await page.waitForSelector('.modal-screen .rf-pre');
    assert.equal((await page.locator('.modal-screen .rf-reader-open').innerText()).trim(), '全屏阅读');
    assert.equal(await page.locator('.modal-screen .rf-reader-open').isVisible(), true, '选中可读文件后入口应可见');

    const preview = page.locator('.modal-screen .rf-preview');
    await preview.evaluate(function (el) {
      el.scrollTop = Math.round((el.scrollHeight - el.clientHeight) * 0.6);
    });
    const before = await previewRatio(preview);
    assert.ok(before > 0.5, '长文件应能滚动至 60%，实际比例 ' + before);

    await page.locator('.modal-screen .rf-reader-open').click();
    await page.waitForSelector('.modal.id-fullmode');
    await page.waitForTimeout(260);
    const full = await page.locator('.modal.id-fullmode').boundingBox();
    const viewport = page.viewportSize();
    assert.ok(full && Math.abs(full.x) <= 1 && Math.abs(full.y) <= 1, '全窗口应从视口左上开始');
    assert.ok(full && Math.abs(full.width - viewport.width) <= 2 && Math.abs(full.height - viewport.height) <= 2,
      '全窗口应覆盖 100% 视口，实际 ' + (full && full.width + '×' + full.height));
    assert.equal(await page.locator('.modal-screen').count(), 1, '全窗口不应新开弹层');
    assert.equal(await page.locator('.modal.id-fullmode #id-tabs').isVisible(), false, '节点弹层 Tab 应隐藏');
    assert.equal(await page.locator('.modal.id-fullmode .d-foot').isVisible(), false, '节点弹层页脚应隐藏');
    assert.equal(await page.locator('.modal.id-fullmode .rf.in-reader').count(), 1, '文件视图应进入阅读态');
    assert.equal(await page.evaluate(function () { return document.body.style.overflow; }), 'hidden', '全窗口期间页面滚动应锁定');

    const fullPreview = page.locator('.modal.id-fullmode .rf-preview');
    const during = await previewRatio(fullPreview);
    assert.ok(Math.abs(during - before) <= 0.05, '进入全窗口后阅读位置应保持，进入前 ' + before + ' / 进入后 ' + during);

    await page.locator('.modal.id-fullmode [data-act="toggle-list"]').click();
    assert.equal(await page.locator('.modal.id-fullmode .rf-list').isVisible(), false, '折叠后左侧列表应隐藏');
    assert.equal((await page.locator('.modal.id-fullmode [data-act="toggle-list"]').innerText()).trim(), '展开文件列表');
    await page.locator('.modal.id-fullmode [data-act="toggle-list"]').click();
    assert.equal(await page.locator('.modal.id-fullmode .rf-list').isVisible(), true, '再次点击后左侧列表应恢复');

    await page.keyboard.press('Escape');
    await page.waitForFunction(function () { return !document.querySelector('.modal.id-fullmode'); });
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.modal-screen').count(), 1, 'Esc 后节点弹层应保留');
    assert.equal(await page.locator('.modal-screen #id-tabs').isVisible(), true, 'Esc 后节点 Tab 应恢复');
    assert.equal(await page.locator('.modal-screen .rf.in-reader').count(), 0, 'Esc 后文件视图应退出阅读态');
    assert.equal(await page.evaluate(function () { return document.body.style.overflow; }), '', '退出后页面滚动应恢复');
    const after = await previewRatio(page.locator('.modal-screen .rf-preview'));
    assert.ok(Math.abs(after - during) <= 0.05, '退出全窗口后阅读位置应保持，退出前 ' + during + ' / 退出后 ' + after);
    assert.match(await page.locator('.modal-screen .rf-preview').innerText(), /line 200/, '退出后应仍预览 big.log');

    await page.locator('.modal-screen .rf-reader-open').click();
    await page.waitForSelector('.modal.id-fullmode');
    await page.waitForTimeout(200);
    await page.locator('.modal.id-fullmode .rf-item', { hasText: 'src' }).click();
    await page.waitForSelector('.modal.id-fullmode .rf-item:has-text("index.ts")');
    await page.locator('.modal.id-fullmode .rf-item', { hasText: 'index.ts' }).click();
    await page.waitForSelector('.modal.id-fullmode .rf-pre');
    assert.match(await page.locator('.modal.id-fullmode .rf-pre').innerText(), /import \{ hello \}/, '全窗口内换文件应生效');
    assert.match(await page.locator('.modal.id-fullmode .rf-crumbs').innerText(), /src/, '全窗口内应进入 src');
    await page.locator('.modal.id-fullmode [data-act="exit-reader"]').click();
    await page.waitForFunction(function () { return !document.querySelector('.modal.id-fullmode'); });
    assert.equal(await page.locator('.modal-screen .rf.in-reader').count(), 0);
    assert.match(await page.locator('.modal-screen .rf-crumbs').innerText(), /src/, '退出后目录应保持 src');
    assert.match(await page.locator('.modal-screen .rf-pre').innerText(), /import \{ hello \}/, '退出后选中文件应保持 index.ts');
    assert.equal(await page.locator('.modal-screen .rf-reader-open').isVisible(), true, '退出后入口按钮应恢复');

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T15：二进制/未选中无入口；页头任务文件可全窗口；不重取目录；关闭弹层清理阅读态并恢复页面滚动 */
async function scn0021T15(browser) {
  const ctx = await openRun(browser, RUN_WAIT);
  const page = ctx.page;
  const requests = [];
  page.on('request', function (req) { requests.push(req.url()); });
  const listCount = function () {
    return requests.filter(function (url) { return /\/runs\/[^/]+\/files(\?|$)/.test(url); }).length;
  };
  try {
    await page.locator('#id-files').click();
    await page.waitForSelector('.modal-screen .rf-item');
    assert.equal(await page.locator('.modal-screen .rf-reader-open').isVisible(), false, '未选中文件不应出现入口');

    await page.locator('.modal-screen .rf-item', { hasText: 'archive.zip' }).click();
    await page.waitForSelector('.modal-screen .rf-preview .rf-empty');
    assert.match(await page.locator('.modal-screen .rf-preview').innerText(), /二进制文件/);
    assert.equal(await page.locator('.modal-screen .rf-reader-open').isVisible(), false, '二进制文件不应出现入口');

    await page.locator('.modal-screen .rf-item', { hasText: 'big.log' }).click();
    await page.waitForSelector('.modal-screen .rf-note');
    assert.equal(await page.locator('.modal-screen .rf-reader-open').isVisible(), true, '截断的文本仍可全窗口阅读');

    const listBefore = listCount();
    await page.locator('.modal-screen .rf-reader-open').click();
    await page.waitForSelector('.modal.id-fullmode');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.modal-screen').count(), 1, '页头任务文件仍只有一个弹层');
    assert.equal(await page.locator('.modal.id-fullmode .d-head').isVisible(), true, '全窗口保留弹层标题与关闭');
    const full = await page.locator('.modal.id-fullmode').boundingBox();
    const viewport = page.viewportSize();
    assert.ok(full && Math.abs(full.width - viewport.width) <= 2 && Math.abs(full.height - viewport.height) <= 2,
      '页头入口同样覆盖 100% 视口，实际 ' + (full && full.width + '×' + full.height));

    await page.locator('.modal.id-fullmode [data-act="exit-reader"]').click();
    await page.waitForFunction(function () { return !document.querySelector('.modal.id-fullmode'); });
    assert.equal(await page.locator('.modal-screen #id-files-close').isVisible(), true, '退出后页脚关闭应恢复');
    assert.equal(listCount(), listBefore, '进出全窗口不应重取当前目录');

    await page.locator('.modal-screen .rf-reader-open').click();
    await page.waitForSelector('.modal.id-fullmode');
    await page.waitForTimeout(200);
    await page.locator('.modal.id-fullmode .d-head .x').click();
    await page.waitForFunction(function () { return !document.querySelector('.modal-screen'); });
    assert.equal(await page.locator('.modal.id-fullmode').count(), 0, '关闭弹层后不应残留全窗口');
    assert.equal(await page.evaluate(function () { return document.body.style.overflow; }), '', '关闭弹层后页面滚动应恢复');

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T16：代码高亮 + 行号；Markdown mermaid 围栏与独立 .mmd 文件渲染 */
async function scn0021T16(browser) {
  const ctx = await openRun(browser, RUN_WAIT);
  const page = ctx.page;
  try {
    await openNode(page, 'n1');
    await clickTab(page, 'files');
    await page.waitForSelector('.modal-screen .rf-item');

    await page.locator('.modal-screen .rf-item', { hasText: 'main.ts' }).click();
    await page.waitForSelector('.modal-screen .rf-code code.hljs');
    await page.waitForSelector('.modal-screen .rf-code .hljs-keyword');
    assert.equal(await page.locator('.modal-screen .rf-gutter').textContent(), '1\n2\n3\n4');
    assert.match(await page.locator('.modal-screen .rf-code').innerText(), /export function hello/);

    await page.locator('.modal-screen .rf-item', { hasText: 'flow.md' }).click();
    await page.waitForSelector('.modal-screen .md-mermaid[data-mermaid-state="done"] svg');
    await page.waitForSelector('.modal-screen .md-body pre.md-code code.hljs');
    assert.match(await page.locator('.modal-screen .md-body .hljs-keyword').first().innerText(), /const/);

    await page.locator('.modal-screen .rf-item', { hasText: 'diagram.mmd' }).click();
    await page.waitForSelector('.modal-screen .rf-mermaid[data-mermaid-state="done"] svg');
    assert.equal((await page.locator('.modal-screen .rf-lang').innerText()).trim(), 'mermaid');
    assert.match(await page.locator('.modal-screen .rf-preview').innerText(), /打开 diagram\.mmd/);

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T17：Mermaid 语法错误保留源码并提示；纯文本预览不因高亮加载而报错 */
async function scn0021T17(browser) {
  const ctx = await openRun(browser, RUN_WAIT);
  const page = ctx.page;
  try {
    await openNode(page, 'n1');
    await clickTab(page, 'files');
    await page.waitForSelector('.modal-screen .rf-item');

    await page.locator('.modal-screen .rf-item', { hasText: 'broken.mmd' }).click();
    await page.waitForSelector('.modal-screen [data-mermaid-state="error"]');
    assert.match(await page.locator('.modal-screen .mermaid-error').innerText(), /Mermaid 图语法错误/);
    assert.match(await page.locator('.modal-screen .md-mermaid-src').innerText(), /flowchart TD/);
    assert.match(await page.locator('.modal-screen .md-mermaid-src').innerText(), /A\[未闭合/);
    assert.equal(await page.locator('.modal-screen .md-mermaid svg').count(), 0, '语法错误不应留下空图或半成品 SVG');

    await page.locator('.modal-screen .rf-item', { hasText: 'big.log' }).click();
    await page.waitForSelector('.modal-screen .rf-code code[data-lang="text"]');
    await page.waitForFunction(function () {
      const code = document.querySelector('.modal-screen .rf-code code');
      return code && code.dataset.hlState === 'plain';
    });
    assert.match(await page.locator('.modal-screen .rf-gutter').textContent(), /^1\n2\n3/);

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T18：真实 PNG 图片用同源 raw URL 直接展示，不进入全屏阅读 */
async function scn0021T18(browser) {
  const ctx = await openRun(browser, RUN_WAIT);
  const page = ctx.page;
  const requests = [];
  page.on('request', function (req) { requests.push(req.url()); });
  try {
    await openNode(page, 'n1');
    await clickTab(page, 'files');
    await page.waitForSelector('.modal-screen .rf-item');

    await page.locator('.modal-screen .rf-item', { hasText: 'logo.png' }).click();
    await page.waitForSelector('.modal-screen .rf-image[data-image-state="done"] img');
    const image = await page.locator('.modal-screen .rf-image img').evaluate(function (el) {
      return { width: el.naturalWidth, height: el.naturalHeight, src: el.getAttribute('src') };
    });
    assert.equal(image.width, 2);
    assert.equal(image.height, 2);
    assert.match(image.src, /\/api\/v1\/runs\/[^/]+\/files\/raw\?root=task-space&path=logo\.png$/);
    assert.ok(requests.some(function (url) { return /\/files\/raw\?root=task-space&path=logo\.png$/.test(url); }),
      '图片应由同源 raw URL 请求，而不是 base64/JS 读取');
    assert.equal(await page.locator('.modal-screen .rf-reader-open').isVisible(), false, '图片不在本次全屏阅读范围内');

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T19：图片 415/413/409 分别给出错误文案，失败后其他图片仍可预览 */
async function scn0021T19(browser) {
  const ctx = await openRun(browser, RUN_WAIT);
  const page = ctx.page;
  try {
    await openNode(page, 'n1');
    await clickTab(page, 'files');
    await page.waitForSelector('.modal-screen .rf-item');

    const cases = [
      ['not-image.png', /不支持的图片格式/],
      ['huge.png', /图片超过 8 MiB 预览上限/],
      ['upgrade.png', /执行节点暂不支持图片预览/],
      ['missing.png', /图片文件不存在或已被移除/]
    ];
    for (const [name, pattern] of cases) {
      await page.locator('.modal-screen .rf-item', { hasText: name }).click();
      await page.waitForSelector('.modal-screen .rf-image[data-image-state="error"]');
      assert.match(await page.locator('.modal-screen .rf-image-error').innerText(), pattern);
    }

    await page.locator('.modal-screen .rf-item', { hasText: 'logo.png' }).click();
    await page.waitForSelector('.modal-screen .rf-image[data-image-state="done"] img');
    const width = await page.locator('.modal-screen .rf-image img').evaluate(function (el) { return el.naturalWidth; });
    assert.equal(width, 2);

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

async function waitDownload(page, selector) {
  const waiting = page.waitForEvent('download');
  await page.locator(selector).click();
  return waiting;
}

/* T20：当前文本/图片文件可下载，文件名与内容正确 */
async function scn0021T20(browser) {
  const ctx = await openRun(browser, RUN_WAIT);
  const page = ctx.page;
  try {
    await openNode(page, 'n1');
    await clickTab(page, 'files');
    await page.waitForSelector('.modal-screen .rf-item');

    await page.locator('.modal-screen .rf-item', { hasText: 'intent.md' }).click();
    await page.waitForSelector('.modal-screen .md-body');
    const textDownload = await waitDownload(page, '.modal-screen [data-act="download-file"]');
    assert.equal(textDownload.suggestedFilename(), 'intent.md');
    const textPath = await textDownload.path();
    assert.ok(textPath, '文本下载应生成临时文件');
    assert.match(fs.readFileSync(textPath, 'utf8'), /# 启动意图/);

    await page.locator('.modal-screen .rf-item', { hasText: 'logo.png' }).click();
    await page.waitForSelector('.modal-screen .rf-image[data-image-state="done"] img');
    const imageDownload = await waitDownload(page, '.modal-screen [data-act="download-file"]');
    assert.equal(imageDownload.suggestedFilename(), 'logo.png');
    const imagePath = await imageDownload.path();
    assert.deepEqual(fs.readFileSync(imagePath), PIXEL_PNG, '图片下载应保持原始字节');

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* T21：二进制/截断文件下载禁用；无效图片下载给出错误且不产生文件 */
async function scn0021T21(browser) {
  const ctx = await openRun(browser, RUN_WAIT);
  const page = ctx.page;
  const downloads = [];
  page.on('download', function (item) { downloads.push(item); });
  try {
    await openNode(page, 'n1');
    await clickTab(page, 'files');
    await page.waitForSelector('.modal-screen .rf-item');

    await page.locator('.modal-screen .rf-item', { hasText: 'archive.zip' }).click();
    await page.waitForSelector('.modal-screen .rf-preview .rf-empty');
    assert.equal(await page.locator('.modal-screen [data-act="download-file"]').isDisabled(), true, '二进制文件不应可下载');
    assert.match(await page.locator('.modal-screen [data-act="download-file"]').getAttribute('title'), /二进制/);

    await page.locator('.modal-screen .rf-item', { hasText: 'big.log' }).click();
    await page.waitForSelector('.modal-screen .rf-note');
    assert.equal(await page.locator('.modal-screen [data-act="download-file"]').isDisabled(), true, '截断文本不应下载不完整内容');
    assert.match(await page.locator('.modal-screen [data-act="download-file"]').getAttribute('title'), /超过 1 MiB/);

    await page.locator('.modal-screen .rf-item', { hasText: 'not-image.png' }).click();
    await page.waitForSelector('.modal-screen .rf-image[data-image-state="error"]');
    assert.equal(await page.locator('.modal-screen [data-act="download-file"]').isDisabled(), false, '图片下载按钮应由 raw 端点校验后报错');
    const toastWait = page.waitForSelector('.toast');
    await page.locator('.modal-screen [data-act="download-file"]').click();
    await toastWait;
    assert.match(await page.locator('.toast').last().innerText(), /不支持的图片格式/);
    assert.equal(downloads.length, 0, '无效图片下载不应产生文件');

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

const TESTS = [
  ['SCN-0021-T1', '正', '页头任务文件与节点四 Tab、文件根切换与 Markdown', scn0021T1],
  ['SCN-0021-T2', '正', '代码/二进制/截断、目录懒加载与跨 Tab 保持', scn0021T2],
  ['SCN-0021-T3', '正', '会话详情、事件、SSE 追加/关闭与 raw 链接', scn0021T3],
  ['SCN-0021-T4', '正', '轮询不重置面板；切 Tab/关闭弹层关闭 EventSource', scn0021T4],
  ['SCN-0021-T5', '反', '会话未关联与观测面不可用的错误路径、无 sessionId', scn0021T5],
  ['SCN-0021-T6', '正', '轮次切换按 visit 重载执行会话与流', scn0021T6],
  ['SCN-0021-T7', '正', '217 条事件的多选筛选、概览统计、分页与工具合并', scn0021T7],
  ['SCN-0021-T8', '正', '过滤器偏好 localStorage 持久化与非法值回落', scn0021T8],
  ['SCN-0021-T9', '正', '专家 Tab、Skill 只读面板联动与最初请求', scn0021T9],
  ['SCN-0021-T10', '正', '默认折叠的节点提示词调试：同轮多次、跨轮次与刷新', scn0021T10],
  ['SCN-0021-T11', '正', '文件视图当前目录绝对路径随根/目录切换', scn0021T11],
  ['SCN-0021-T12', '正', '执行会话概览紧凑化，宽/窄屏六项指标可见', scn0021T12],
  ['SCN-0021-T13', '反', '提示词接口失败重试；专家删除只显示快照名', scn0021T13],
  ['SCN-0021-T14', '正', '节点文件全窗口阅读：100% 视口、滚动保持、列表折叠与 Esc 只退阅读层', scn0021T14],
  ['SCN-0021-T15', '反', '二进制/未选中无入口；页头入口不重取目录；关闭弹层清理阅读态', scn0021T15],
  ['SCN-0021-T16', '正', '代码高亮与行号；Markdown mermaid 围栏与 .mmd 文件渲染', scn0021T16],
  ['SCN-0021-T17', '反', 'Mermaid 语法错误保留源码并提示；纯文本预览不因高亮报错', scn0021T17],
  ['SCN-0021-T18', '正', '真实 PNG 图片用同源 raw URL 直接展示', scn0021T18],
  ['SCN-0021-T19', '反', '图片 415/413/409/404 错误文案与失败后恢复预览', scn0021T19],
  ['SCN-0021-T20', '正', '当前 Markdown 与图片可下载，文件名/文本/字节正确', scn0021T20],
  ['SCN-0021-T21', '反', '二进制/截断文件下载禁用；无效图片下载报错且不产生文件', scn0021T21]
];

(async () => {
  const staticServer = await startStaticServer();
  BASE = staticServer.base;
  const browser = await launchBrowser();
  let pass = 0;
  let fail = 0;
  console.log('\nSCN-0021 运行节点文件与执行会话审查');
  for (const [id, kind, label, fn] of TESTS) {
    try {
      await fn(browser);
      pass++;
      console.log(`  ✓ ${id} [${kind}] ${label}`);
    } catch (err) {
      fail++;
      console.log(`  ✗ ${id} [${kind}] ${label}`);
      console.log('    ' + String(err && err.stack || err).split('\n').slice(0, 6).join('\n    '));
    }
  }
  await browser.close();
  await staticServer.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
