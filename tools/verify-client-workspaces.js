#!/usr/bin/env node
/**
 * 客户端节点与工作区场景验证（Playwright WebKit + fake B1）
 * 用法: node tools/verify-client-workspaces.js [SCN-0028|SCN-0029|SCN-0030]
 *
 * 覆盖 SCN-0028 / SCN-0029 / SCN-0030：节点详情与绑定、工作区注册与文件浏览、
 * 发起运行时选择已登记工作区。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startStaticServer, launchBrowser, openPage } from './test-harness.js';
import { MOCK } from '../assets/js/mock-data.js';
import { fakeB1 } from './fake-b1.js';
import { fakeB3, prepareUuidExperts } from './fake-b3.js';
import { clientWorkspaceSnapshot } from './fake-client-workspaces.js';

const CLIENT = 'client-stub-01';
const CLIENT2 = 'client-02';
const CLIENT3 = 'client-empty';
const HOME = '/home/dev';
const PROJECTS = '/home/dev/projects';
const APP = '/home/dev/projects/app';
const SRC = '/home/dev/projects/app/src';
const PIXEL_PNG = fs.readFileSync(new URL('../tests/fixtures/images/pixel.png', import.meta.url));
let BASE = '';

function noErrors(ctx) {
  assert.deepEqual(ctx.errors, [], '页面运行错误: ' + ctx.errors.join(' | '));
}

function seedFiles(clientId) {
  fakeB1.seedClientFs(clientId, {
    home: HOME,
    dirs: [PROJECTS, APP, SRC],
    files: {
      [APP + '/README.md']: { content: '# App\n\nreadme first\n' },
      [APP + '/index.ts']: { content: "export const x = 1;\n" },
      [APP + '/flow.md']: { content: '# 预览示例\n\n```mermaid\nflowchart TD\n  A[读取文件] --> B[渲染]\n```\n\n```ts\nconst answer: number = 42;\n```\n' },
      [APP + '/diagram.mmd']: { content: 'sequenceDiagram\n  User->>Preview: 打开 diagram.mmd\n' },
      [APP + '/broken.mmd']: { content: 'flowchart TD\n  A[未闭合' },
      [APP + '/logo.png']: { content: '', binary: true, bytes: PIXEL_PNG, mime: 'image/png', sizeBytes: PIXEL_PNG.length },
      [APP + '/not-image.png']: { content: 'not an image', binary: true, bytes: Buffer.from('not an image'), mime: 'text/plain', sizeBytes: 12 },
      [APP + '/locked.png']: { content: '', binary: true, bytes: PIXEL_PNG, mime: 'image/png', sizeBytes: PIXEL_PNG.length },
      [APP + '/archive.zip']: { content: 'PK', binary: true, sizeBytes: 127 },
      [APP + '/big.log']: { content: 'line 1\n', truncated: true, sizeBytes: 2097152 },
      [SRC + '/main.ts']: { content: "import './index';\n" }
    }
  });
}

function setupBound() {
  MOCK.harnesses[0].clientId = CLIENT;
  fakeB1.addWorkspaceFixture(CLIENT, { name: 'app', path: APP });
  fakeB1.addWorkspaceFixture(CLIENT, { name: 'lib', path: PROJECTS + '/lib' });
  seedFiles(CLIENT);
}
function setupBoundWithOne() {
  MOCK.harnesses[0].clientId = CLIENT;
  fakeB1.addWorkspaceFixture(CLIENT, { name: 'app', path: APP });
  seedFiles(CLIENT);
}
function setupUnboundWithWorkspace() {
  fakeB1.addWorkspaceFixture(CLIENT, { name: 'app', path: APP });
  seedFiles(CLIENT);
}
function setupTwoClients() {
  MOCK.harnesses[0].clientId = CLIENT;
  MOCK.harnesses[1].clientId = CLIENT2;
  MOCK.harnesses[2].clientId = CLIENT3;
  fakeB1.addWorkspaceFixture(CLIENT, { name: 'app', path: APP });
  fakeB1.addWorkspaceFixture(CLIENT, { name: 'lib', path: PROJECTS + '/lib' });
  fakeB1.addWorkspaceFixture(CLIENT2, { name: 'second', path: HOME + '/second' });
  seedFiles(CLIENT);
}
function setupOffline() {
  setupBound();
  fakeB1.setClientPresence(CLIENT, { seen: false });
}
function setupNoCapability() {
  setupBound();
  fakeB1.setClientPresence(CLIENT, { workspaceFiles: false });
}
function setupRun(forceClient) {
  prepareUuidExperts();
  fakeB3.reset();
  MOCK.harnesses[0].clientId = forceClient || CLIENT;
  MOCK.harnesses[1].clientId = CLIENT2;
  fakeB1.addWorkspaceFixture(CLIENT, { name: 'app', path: APP });
  fakeB1.addWorkspaceFixture(CLIENT, { name: 'lib', path: PROJECTS + '/lib' });
  fakeB1.addWorkspaceFixture(CLIENT2, { name: 'second', path: HOME + '/second' });
}
function launchEditorInit() {
  window.__AGENTFLOW_SKILL_MD__ = {
    mount: function (target, opts) {
      var ta = document.createElement('textarea');
      ta.id = 'stub-intent';
      ta.value = opts.markdown || '';
      ta.addEventListener('input', function () { if (opts.onChange) opts.onChange(ta.value); });
      target.appendChild(ta);
      return Promise.resolve({
        getMarkdown: function () { return ta.value; },
        setMarkdown: function (v) { ta.value = v; },
        destroy: function () { return Promise.resolve(); }
      });
    }
  };
}

async function openWorkspacePage(browser, query, setup) {
  return openPage(browser, BASE, 'client-workspaces', query, { setup, wait: 700 });
}
async function openExplorer(browser, query, setup) {
  return openPage(browser, BASE, 'client-workspace-explorer', query, { setup, wait: 900 });
}
async function openDetail(browser, id, setup) {
  return openPage(browser, BASE, 'harness-detail', 'id=' + encodeURIComponent(id), { setup, wait: 800 });
}
async function openInstances(browser, setup) {
  return openPage(browser, BASE, 'instances', '', {
    setup: setup,
    b3: fakeB3,
    initScript: launchEditorInit,
    wait: 900
  });
}
async function waitForText(page, selector, text, timeout) {
  await page.waitForFunction(function (arg) {
    const el = document.querySelector(arg.selector);
    return !!el && (el.textContent || '').indexOf(arg.text) >= 0;
  }, { selector: selector, text: text }, { timeout: timeout || 5000 });
}
async function apiRequestUrls(page, part) {
  return page.evaluate(function (needle) {
    return performance.getEntriesByType('resource').map(function (r) { return r.name; })
      .filter(function (url) { return url.indexOf(needle) >= 0; });
  }, part);
}

/* ----------------------------- SCN-0028 ----------------------------- */
async function scn0028T1(browser) {
  const ctx = await openPage(browser, BASE, 'harnesses', '', { setup: setupBound, wait: 700 });
  const page = ctx.page;
  try {
    await page.locator('[data-act="detail"][data-id="h-build01"]').first().click();
    await page.waitForURL(/harness-detail\.html\?id=h-build01/, { timeout: 5000 });
    await page.waitForSelector('.hd-ws .tbl');
    assert.equal(await page.locator('.drawer').count(), 0, '节点详情不得再使用抽屉');
    assert.equal((await page.locator('.page-header h1').innerText()).trim(), 'build-01');
    const body = await page.locator('#page-body').innerText();
    assert.match(body, /client-stub-01/);
    assert.match(body, /\/home\/dev\/projects\/app/);
    const manage = page.locator('a', { hasText: '管理工作区' }).first();
    assert.match(await manage.getAttribute('href'), /client-workspaces\.html\?clientId=client-stub-01/);
    const row = page.locator('.hd-ws tbody tr', { hasText: 'app' }).first();
    assert.equal((await row.locator('a[data-ws-open]').getAttribute('href')).includes('client-workspace-explorer.html?clientId=client-stub-01&path='), true);
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0028T2(browser) {
  const ctx = await openPage(browser, BASE, 'harness-detail', 'id=h-build01', {
    setup: setupUnboundWithWorkspace, wait: 700
  });
  const page = ctx.page;
  try {
    assert.match(await page.locator('#page-body').innerText(), /未绑定 client/);
    await page.locator('[data-act="bind-client"]').first().click();
    assert.equal(await page.locator('#hd-bind-token').getAttribute('type'), 'password');
    await page.locator('#hd-bind-id').fill(CLIENT);
    await page.locator('#hd-bind-token').fill('tok-bind-test');
    await page.locator('[data-foot="save"]').click();
    await page.waitForSelector('.modal', { state: 'detached', timeout: 5000 });
    await page.waitForSelector('.hd-ws .tbl');
    const body = await page.locator('#page-body').innerText();
    assert.match(body, /client-stub-01/);
    assert.match(body, /凭据已设置/);
    assert.match(body, /\/home\/dev\/projects\/app/);
    assert.equal(body.includes('tok-bind-test'), false, '凭据不得在页面回显');
    assert.equal(MOCK.harnesses[0].clientId, CLIENT);
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0028T3(browser) {
  const ctx = await openPage(browser, BASE, 'harness-detail', 'id=h-build01', { setup: setupBound, wait: 700 });
  const page = ctx.page;
  try {
    await page.locator('[data-act="bind-client"][data-rebind="1"]').click();
    assert.match(await page.locator('.modal').innerText(), /换绑 client/);
    assert.equal(await page.locator('#hd-bind-id').inputValue(), CLIENT);
    assert.equal(await page.locator('#hd-bind-token').inputValue(), '');
    await page.locator('[data-foot="cancel"]').click();
    await page.locator('[data-act="unbind-client"]').click();
    assert.match(await page.locator('.modal').innerText(), /工作区记录不会删除/);
    await page.locator('#mc-ok').click();
    await page.waitForSelector('.hd-bind-v', { state: 'detached', timeout: 5000 });
    assert.match(await page.locator('#page-body').innerText(), /未绑定 client/);
    assert.equal(clientWorkspaceSnapshot(CLIENT).workspaces.length, 2, '解绑不得删除工作区记录');
    await page.locator('[data-act="bind-client"]').first().click();
    await page.locator('#hd-bind-id').fill(CLIENT);
    await page.locator('#hd-bind-token').fill('tok-rebind');
    await page.locator('[data-foot="save"]').click();
    await page.waitForSelector('.hd-bind-v');
    await page.waitForSelector('.hd-ws .tbl');
    assert.match(await page.locator('.hd-ws').innerText(), /app/);
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0028T4(browser) {
  const ctx = await openPage(browser, BASE, 'harness-detail', 'id=h-build02', {
    setup: function () { MOCK.harnesses[0].clientId = CLIENT; },
    wait: 700
  });
  const page = ctx.page;
  try {
    await page.locator('[data-act="bind-client"]').first().click();
    await page.locator('#hd-bind-id').fill(CLIENT);
    await page.locator('[data-foot="save"]').click();
    await page.waitForFunction(function () {
      return (document.querySelector('#hd-bind-err') || {}).textContent.indexOf('凭据需为') >= 0;
    });
    await page.locator('#hd-bind-token').fill('tok-conflict');
    await page.locator('[data-foot="save"]').click();
    await page.waitForFunction(function () { return !!document.querySelector('#hd-bind-err') && document.querySelector('#hd-bind-err').textContent.trim().length > 0; });
    assert.match(await page.locator('.modal').innerText(), /clientId 已被其他节点绑定/);
    assert.equal((await page.locator('.modal').innerText()).includes('tok-conflict'), false);
    noErrors(ctx);
  } finally { await page.close(); }

  const fail = await openPage(browser, BASE, 'harness-detail', 'id=h-build02', {
    setup: function () {
      MOCK.harnesses[1].clientId = CLIENT2;
      fakeB1.failNextClientOp('workspaces', { status: 503, code: 'service_unavailable', message: '工作区服务暂不可用' });
    },
    wait: 800
  });
  try {
    await fail.page.waitForSelector('.hd-ws .warn-box');
    assert.match(await fail.page.locator('.hd-ws').innerText(), /服务暂不可用/);
    assert.equal(await fail.page.locator('.hd-grid2').count(), 1, '工作区失败不应拖垮节点详情');
    noErrors(fail);
  } finally { await fail.page.close(); }
}

async function scn0028T5(browser) {
  const ctx = await openPage(browser, BASE, 'harness-detail', 'id=h-build01', { setup: setupBound, wait: 700 });
  const page = ctx.page;
  try {
    await page.locator('#hd-del').click();
    assert.match(await page.locator('.modal').innerText(), /工作区记录不会随节点删除/);
    await page.locator('#mc-no').click();
    await page.locator('[data-act="unbind-client"]').click();
    assert.match(await page.locator('.modal').innerText(), /工作区记录不会删除/);
    await page.locator('#mc-no').click();
    assert.match(await page.locator('.page-header h1').innerText(), /build-01/);

    await page.locator('#hd-del').click();
    await page.locator('#mc-ok').click();
    await page.waitForURL(/harnesses\.html/, { timeout: 5000 });
    assert.equal(MOCK.harnesses.some(function (h) { return h.id === 'h-build01'; }), false);
    assert.equal(clientWorkspaceSnapshot(CLIENT).workspaces.length, 2, '删除节点不得删除工作区记录');
    noErrors(ctx);
  } finally { await page.close(); }
}

/* ----------------------------- SCN-0029 ----------------------------- */
async function scn0029T1(browser) {
  const empty = await openWorkspacePage(browser, '', null);
  try {
    const text = await empty.page.locator('#page-body').innerText();
    assert.match(text, /还没有绑定 client 的客户端节点/);
    assert.equal(await empty.page.locator('#cws-add').isDisabled(), true);
    noErrors(empty);
  } finally { await empty.page.close(); }

  const ctx = await openWorkspacePage(browser, '', setupTwoClients);
  const page = ctx.page;
  try {
    await page.waitForSelector('#cws-client');
    assert.equal(await page.locator('#cws-client').inputValue(), CLIENT, '未带 clientId 时默认选中第一个可用客户端节点');
    assert.match(page.url(), /clientId=client-stub-01/, '默认选择同步到 URL');
    await page.waitForSelector('#cws-list-box .tbl');
    await waitForText(page, '#cws-list-box', 'app');
    assert.equal(await page.locator('.cws-client-head').count(), 1, '默认选中后显示该节点的工作区');
    assert.equal(await page.locator('#cws-add').isDisabled(), false);
    const options = await page.locator('#cws-client option').allTextContents();
    assert.ok(options.some(function (x) { return x.includes('build-01'); }));
    assert.ok(options.some(function (x) { return x.includes('agent-07'); }));
    assert.equal((await page.locator('#page-body').innerText()).includes('全部客户端'), false);

    const paths = await page.locator('#cws-list-box .cws-path').allTextContents();
    assert.deepEqual(paths, [APP, PROJECTS + '/lib']);
    assert.equal(await page.locator('#cws-add').isDisabled(), false);
    assert.equal((await apiRequestUrls(page, '/workspaces')).length, 1);

    await page.locator('#cws-q').fill('lib');
    await page.waitForFunction(function () { return document.querySelectorAll('#cws-list-box tbody tr').length === 1; });
    assert.match(await page.locator('#cws-list-box').innerText(), /lib/);
    assert.match(await page.locator('#cws-match-count').innerText(), /匹配 1 \/ 2/);
    await page.locator('#cws-q').fill('zzz');
    await waitForText(page, '#cws-list-box', '没有匹配');
    await page.locator('[data-act="clear-search"]').click();
    await page.waitForFunction(function () { return document.querySelectorAll('#cws-list-box tbody tr').length === 2; });
    assert.equal(await page.locator('#cws-q').inputValue(), '');

    await page.selectOption('#cws-client', CLIENT2);
    await page.waitForSelector('#cws-list-box .cws-path');
    await waitForText(page, '#cws-list-box', 'second');
    const second = await page.locator('#cws-list-box').innerText();
    assert.equal(second.includes('app'), false, '切换 client 不得混入上一个 client 的数据');
    assert.match(second, /client-02|second/);

    await page.selectOption('#cws-client', CLIENT3);
    await waitForText(page, '#cws-list-box', '该节点暂无已登记工作区');
    assert.equal((await page.locator('#cws-list-box').innerText()).includes('app'), false);

    await page.selectOption('#cws-client', '');
    await waitForText(page, '#cws-content', '选择一个客户端节点');
    assert.equal(await page.locator('.cws-client-head').count(), 0, '手动清空后不显示工作区');
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0029T2(browser) {
  const ctx = await openExplorer(browser, 'clientId=' + CLIENT + '&path=' + encodeURIComponent(APP), function () {
    setupBound();
    fakeB1.setDirectoryTruncated(CLIENT, APP);
  });
  const page = ctx.page;
  try {
    await page.waitForSelector('.rf-item');
    assert.equal(await page.locator('.rf-item', { hasText: 'src' }).count(), 1);
    assert.equal(await page.locator('.rf-item', { hasText: 'README.md' }).count(), 1);
    assert.match(await page.locator('.rf-list').innerText(), /目录条目超过 2000 条/);

    await page.locator('.rf-item', { hasText: 'README.md' }).click();
    await page.waitForSelector('.rf-md');
    assert.match(await page.locator('.rf-preview').innerText(), /App/);
    assert.equal(await page.locator('.rf-reader-open').isVisible(), true);

    await page.locator('.rf-item', { hasText: 'src' }).click();
    await page.waitForSelector('.rf-item:has-text("main.ts")');
    assert.match(await page.locator('.rf-crumbs').innerText(), /src/);
    assert.equal(await page.locator('#cw-location').inputValue(), SRC);
    await page.locator('.rf-crumb', { hasText: 'app' }).click();
    await page.waitForSelector('.rf-item:has-text("README.md")');

    await page.locator('.rf-item', { hasText: 'index.ts' }).click();
    await page.waitForSelector('.rf-pre');
    assert.equal((await page.locator('.rf-lang').innerText()).trim(), 'typescript');
    assert.match(await page.locator('.rf-pre').innerText(), /export const x/);

    await page.locator('.rf-item', { hasText: 'archive.zip' }).click();
    await page.waitForSelector('.rf-preview .rf-empty');
    assert.match(await page.locator('.rf-preview').innerText(), /二进制文件/);
    assert.equal(await page.locator('.rf-reader-open').isVisible(), false);

    await page.locator('.rf-item', { hasText: 'big.log' }).click();
    await page.waitForSelector('.rf-preview .rf-note');
    assert.match(await page.locator('.rf-preview').innerText(), /已截断/);
    assert.equal(await page.locator('.rf-reader-open').isVisible(), true);

    await page.locator('.rf-crumb', { hasText: 'app' }).click();
    await page.waitForSelector('.rf-item:has-text("README.md")');
    await page.locator('.rf-item', { hasText: 'README.md' }).click();
    await page.waitForSelector('.rf-md');
    await page.locator('.rf-reader-open').click();
    await page.waitForSelector('.rf.in-reader');
    assert.equal(await page.evaluate(function () { return document.body.classList.contains('cw-reading'); }), true);
    assert.equal(await page.locator('.rf.in-reader').evaluate(function (el) { return getComputedStyle(el).position; }), 'fixed');
    await page.locator('[data-act="toggle-list"]').click();
    assert.equal(await page.locator('.rf-list').isVisible(), false);
    await page.keyboard.press('Escape');
    await page.waitForFunction(function () { return !document.querySelector('.rf.in-reader'); });
    assert.equal(await page.evaluate(function () { return document.body.classList.contains('cw-reading'); }), false);
    assert.equal(await page.locator('.rf-list').isVisible(), true);
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0029T3(browser) {
  const ctx = await openExplorer(browser, 'clientId=' + CLIENT, function () {
    MOCK.harnesses[0].clientId = CLIENT;
    seedFiles(CLIENT);
  });
  const page = ctx.page;
  try {
    await page.waitForSelector('.rf-item');
    await page.locator('#cw-mkdir').click();
    await page.locator('#cw-mkdir-name').fill('new-dir');
    await page.locator('#cw-mkdir-save').click();
    await page.waitForFunction(function () {
      return document.querySelector('#cw-location').value === '/home/dev/new-dir';
    });
    await waitForText(page, '.rf-list', '目录为空');

    await page.locator('#cw-register').click();
    await page.locator('#cw-reg-name').fill('NewDir');
    await page.locator('#cw-reg-save').click();
    await page.waitForFunction(function () {
      return document.querySelector('#cw-register').textContent.trim() === '已登记';
    });
    assert.match(await page.locator('#cw-ws-state').innerText(), /已登记为「NewDir」/);
    assert.equal(clientWorkspaceSnapshot(CLIENT).workspaces.length, 1);

    await page.goto(BASE + '/pages/client-workspaces.html?clientId=' + encodeURIComponent(CLIENT), { waitUntil: 'networkidle' });
    await page.waitForSelector('#cws-list-box .tbl');
    assert.match(await page.locator('#cws-list-box').innerText(), /NewDir/);
    await page.locator('#cws-add').click();
    await page.locator('#cws-reg-name').fill('NewDir');
    await page.locator('#cws-reg-path').fill(PROJECTS);
    await page.locator('#cws-reg-save').click();
    await page.waitForFunction(function () { return (document.querySelector('[data-err="name"]') || {}).textContent.indexOf('同名工作区') >= 0; });
    await page.locator('#cws-reg-name').fill('Another');
    await page.locator('#cws-reg-path').fill('/home/dev/new-dir');
    await page.locator('#cws-reg-save').click();
    await page.waitForFunction(function () { return (document.querySelector('[data-err="path"]') || {}).textContent.indexOf('路径已登记') >= 0; });
    await page.locator('#cws-reg-cancel').click();

    const row = page.locator('#cws-list-box tbody tr', { hasText: 'NewDir' }).first();
    await row.locator('[data-act="unregister"]').click();
    assert.match(await page.locator('.modal').innerText(), /不删除 client 上的目录/);
    await page.locator('#mc-ok').click();
    await page.waitForFunction(function () { return !document.querySelector('#cws-list-box tbody tr'); });
    assert.equal(clientWorkspaceSnapshot(CLIENT).workspaces.length, 0);
    assert.ok(clientWorkspaceSnapshot(CLIENT).dirs.includes('/home/dev/new-dir'), '解除登记不得删除目录');
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0029T4(browser) {
  const offline = await openExplorer(browser, 'clientId=' + CLIENT + '&path=' + encodeURIComponent(APP), setupOffline);
  try {
    await offline.page.waitForSelector('.rf-list .rf-empty');
    const text = await offline.page.locator('.rf-list').innerText();
    assert.match(text, /尚未连接/);
    assert.equal(text.includes('目录为空'), false);
    noErrors(offline);
  } finally { await offline.page.close(); }

  const noCap = await openExplorer(browser, 'clientId=' + CLIENT, setupNoCapability);
  try {
    await noCap.page.waitForSelector('.rf-list .rf-empty');
    assert.match(await noCap.page.locator('.rf-list').innerText(), /未开启工作区文件能力/);
    noErrors(noCap);
  } finally { await noCap.page.close(); }

  const ctx = await openExplorer(browser, 'clientId=' + CLIENT + '&path=' + encodeURIComponent(APP), setupBound);
  const page = ctx.page;
  try {
    await page.waitForSelector('.rf-item');
    await page.locator('#cw-location').fill(HOME + '/missing');
    await page.locator('#cw-go').click();
    await page.waitForSelector('.rf-list .rf-empty');
    assert.match(await page.locator('.rf-list').innerText(), /文件或目录不存在/);

    const before = (await apiRequestUrls(page, '/files')).length;
    await page.locator('#cw-location').fill('relative/path');
    await page.locator('#cw-go').click();
    assert.match(await page.locator('#cw-loc-err').innerText(), /绝对/);
    const after = (await apiRequestUrls(page, '/files')).length;
    assert.equal(after, before, '非法路径不得发起文件请求');

    await page.locator('#cw-location').fill(PROJECTS);
    fakeB1.failNextClientOp('browse', { status: 403, code: 'file_permission_denied', message: 'no permission' });
    await page.locator('#cw-go').click();
    await waitForText(page, '.rf-list', '没有权限');

    await page.locator('#cw-location').fill(HOME);
    await page.locator('#cw-go').click();
    await page.waitForSelector('.rf-item:has-text("projects")');
    await page.locator('#cw-mkdir').click();
    await page.locator('#cw-mkdir-name').fill('projects');
    await page.locator('#cw-mkdir-save').click();
    await page.waitForFunction(function () { return (document.querySelector('#cw-mkdir-name') ? document.querySelector('[data-err="name"]').textContent : '').indexOf('同名目录已存在') >= 0; });
    await page.locator('#cw-mkdir-cancel').click();

    await page.locator('#cw-mkdir').click();
    await page.locator('#cw-mkdir-name').fill('new-dir-2');
    fakeB1.failNextClientOp('mkdir', { status: 404, code: 'parent_not_found', message: 'parent missing' });
    await page.locator('#cw-mkdir-save').click();
    await page.waitForFunction(function () { return (document.querySelector('[data-err="form"]') || {}).textContent.indexOf('父目录不存在') >= 0; });
    await page.locator('#cw-mkdir-cancel').click();
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0029T5(browser) {
  const ctx = await openWorkspacePage(browser, 'clientId=' + CLIENT, function () {
    setupBound();
    fakeB1.setClientPresence(CLIENT, { seen: false });
  });
  const page = ctx.page;
  try {
    await page.waitForSelector('#cws-list-box .tbl');
    const optionText = await page.locator('#cws-client option').allTextContents();
    assert.equal(optionText.some(function (x) { return x.includes('build-02'); }), false, '未绑定 client 的节点不进选择器');
    assert.match(await page.locator('#cws-list-box').innerText(), /app/);

    await page.locator('#cws-add').click();
    await page.locator('#cws-reg-name').fill('offline-ws');
    await page.locator('#cws-reg-path').fill(HOME + '/offline-ws');
    await page.locator('#cws-reg-save').click();
    await page.waitForFunction(function () {
      return (document.querySelector('#cws-list-box') || {}).textContent.indexOf('offline-ws') >= 0;
    });
    assert.equal((await page.locator('#cws-list-box').innerText()).includes('app'), true);

    const row = page.locator('#cws-list-box tbody tr', { hasText: 'offline-ws' }).first();
    await row.locator('[data-act="unregister"]').click();
    await page.locator('#mc-ok').click();
    await page.waitForFunction(function () {
      return (document.querySelector('#cws-list-box') || {}).textContent.indexOf('offline-ws') < 0;
    });

    await page.goto(BASE + '/pages/client-workspace-explorer.html?clientId=' + encodeURIComponent(CLIENT), { waitUntil: 'networkidle' });
    await page.waitForSelector('.rf-list .rf-empty');
    assert.match(await page.locator('.rf-list').innerText(), /尚未连接/);
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0029T6(browser) {
  const ctx = await openExplorer(browser, 'clientId=' + CLIENT + '&path=' + encodeURIComponent(APP), setupBound);
  const page = ctx.page;
  try {
    await page.waitForSelector('.rf-item');
    await page.locator('.rf-item', { hasText: 'index.ts' }).click();
    await page.waitForSelector('.rf-code code.hljs');
    await page.waitForSelector('.rf-code .hljs-keyword');
    assert.equal(await page.locator('.rf-gutter').textContent(), '1\n2');

    await page.locator('.rf-item', { hasText: 'flow.md' }).click();
    await page.waitForSelector('.md-mermaid[data-mermaid-state="done"] svg');
    await page.waitForSelector('.md-body pre.md-code code.hljs');

    await page.locator('.rf-item', { hasText: 'diagram.mmd' }).click();
    await page.waitForSelector('.rf-mermaid[data-mermaid-state="done"] svg');
    assert.equal((await page.locator('.rf-lang').innerText()).trim(), 'mermaid');
    noErrors(ctx);
  } finally {
    await page.close();
  }
}

async function scn0029T7(browser) {
  const ctx = await openExplorer(browser, 'clientId=' + CLIENT + '&path=' + encodeURIComponent(APP), setupBound);
  const page = ctx.page;
  try {
    await page.waitForSelector('.rf-item');
    await page.locator('.rf-item', { hasText: 'broken.mmd' }).click();
    await page.waitForSelector('[data-mermaid-state="error"]');
    assert.match(await page.locator('.mermaid-error').innerText(), /Mermaid 图语法错误/);
    assert.match(await page.locator('.md-mermaid-src').innerText(), /flowchart TD/);
    assert.equal(await page.locator('.md-mermaid svg').count(), 0);

    await page.locator('.rf-item', { hasText: 'big.log' }).click();
    await page.waitForSelector('.rf-code code[data-lang="text"]');
    await page.waitForFunction(function () {
      const code = document.querySelector('.rf-code code');
      return code && code.dataset.hlState === 'plain';
    });
    noErrors(ctx);
  } finally {
    await page.close();
  }
}

async function scn0029T8(browser) {
  const ctx = await openExplorer(browser, 'clientId=' + CLIENT + '&path=' + encodeURIComponent(APP), setupBound);
  const page = ctx.page;
  try {
    await page.waitForSelector('.rf-item');
    await page.locator('.rf-item', { hasText: 'logo.png' }).click();
    await page.waitForSelector('.rf-image[data-image-state="done"] img');
    const image = await page.locator('.rf-image img').evaluate(function (el) {
      return { width: el.naturalWidth, height: el.naturalHeight, src: el.getAttribute('src') };
    });
    assert.equal(image.width, 2);
    assert.equal(image.height, 2);
    assert.match(image.src, /\/api\/v1\/clients\/client-stub-01\/files\/raw\?path=%2Fhome%2Fdev%2Fprojects%2Fapp%2Flogo\.png$/);
    assert.equal(await page.locator('.rf-reader-open').isVisible(), false, '图片不在本次全屏阅读范围内');
    noErrors(ctx);
  } finally {
    await page.close();
  }
}

async function scn0029T9(browser) {
  const ctx = await openExplorer(browser, 'clientId=' + CLIENT + '&path=' + encodeURIComponent(APP), setupBound);
  const page = ctx.page;
  try {
    await page.waitForSelector('.rf-item');
    await page.locator('.rf-item', { hasText: 'not-image.png' }).click();
    await page.waitForSelector('[data-image-state="error"]');
    assert.match(await page.locator('.rf-image-error').innerText(), /不支持的图片格式/);

    const lockedFailure = {
      context: APP + '/locked.png',
      status: 403,
      code: 'workspace_files_disabled',
      message: '工作区文件面未开启'
    };
    /* img 首次失败后，前端会再取一次错误响应做诊断；测试里把两次请求都注入同一错误。 */
    fakeB1.failNextClientOp('raw', lockedFailure);
    fakeB1.failNextClientOp('raw', lockedFailure);
    await page.locator('.rf-item', { hasText: 'locked.png' }).click();
    await page.waitForSelector('[data-image-state="error"]');
    assert.match(await page.locator('.rf-image-error').innerText(), /工作区文件面未开启/);

    await page.locator('.rf-item', { hasText: 'logo.png' }).click();
    await page.waitForSelector('[data-image-state="done"] img');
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

async function scn0029T10(browser) {
  const ctx = await openExplorer(browser, 'clientId=' + CLIENT + '&path=' + encodeURIComponent(APP), setupBound);
  const page = ctx.page;
  try {
    await page.waitForSelector('.rf-item');
    await page.locator('.rf-item', { hasText: 'README.md' }).click();
    await page.waitForSelector('.rf-md');
    const textDownload = await waitDownload(page, '[data-act="download-file"]');
    assert.equal(textDownload.suggestedFilename(), 'README.md');
    assert.match(fs.readFileSync(await textDownload.path(), 'utf8'), /# App/);

    await page.locator('.rf-item', { hasText: 'logo.png' }).click();
    await page.waitForSelector('.rf-image[data-image-state="done"] img');
    const imageDownload = await waitDownload(page, '[data-act="download-file"]');
    assert.equal(imageDownload.suggestedFilename(), 'logo.png');
    assert.deepEqual(fs.readFileSync(await imageDownload.path()), PIXEL_PNG);

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

async function scn0029T11(browser) {
  const ctx = await openExplorer(browser, 'clientId=' + CLIENT + '&path=' + encodeURIComponent(APP), setupBound);
  const page = ctx.page;
  const downloads = [];
  page.on('download', function (item) { downloads.push(item); });
  try {
    await page.waitForSelector('.rf-item');
    await page.locator('.rf-item', { hasText: 'archive.zip' }).click();
    await page.waitForSelector('.rf-preview .rf-empty');
    assert.equal(await page.locator('[data-act="download-file"]').isDisabled(), true);
    assert.match(await page.locator('[data-act="download-file"]').getAttribute('title'), /二进制/);

    await page.locator('.rf-item', { hasText: 'big.log' }).click();
    await page.waitForSelector('.rf-note');
    assert.equal(await page.locator('[data-act="download-file"]').isDisabled(), true);
    assert.match(await page.locator('[data-act="download-file"]').getAttribute('title'), /超过 1 MiB/);

    await page.locator('.rf-item', { hasText: 'not-image.png' }).click();
    await page.waitForSelector('[data-image-state="error"]');
    const toastWait = page.waitForSelector('.toast');
    await page.locator('[data-act="download-file"]').click();
    await toastWait;
    assert.match(await page.locator('.toast').last().innerText(), /不支持的图片格式/);
    assert.equal(downloads.length, 0);

    noErrors(ctx);
  } finally {
    await page.close();
  }
}

/* ----------------------------- SCN-0030 ----------------------------- */
async function scn0030T1(browser) {
  const ctx = await openInstances(browser, setupRun);
  const page = ctx.page;
  try {
    await page.locator('#in-launch').click();
    await page.locator('#stub-intent').waitFor({ timeout: 5000 });
    assert.equal(await page.locator('#rn-path').inputValue(), '');
    await page.locator('#rn-path-toggle').click();
    await page.waitForSelector('.ws-reg-item');
    assert.match(await page.locator('#rn-path-pop').innerText(), /app/);
    await page.locator('.ws-reg-item').first().click();
    assert.equal(await page.locator('#rn-path').inputValue(), APP);
    await page.fill('#stub-intent', '## 选择已登记工作区\n\n- 发起');
    await page.locator('.modal .d-foot .btn.primary').click();
    await page.waitForURL(/instance-detail\.html\?id=/, { timeout: 8000 });
    await page.waitForTimeout(400);
    const sent = fakeB1.lastStartRequest();
    assert.equal(sent.body.workspacePath, APP);
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0030T2(browser) {
  const ctx = await openInstances(browser, setupRun);
  const page = ctx.page;
  try {
    await page.evaluate(function (seed) {
      localStorage.setItem('df-launch-workspace-paths', JSON.stringify({ v: 1, byClient: seed }));
    }, {
      [CLIENT]: ['/tmp/client-one/latest', '/tmp/client-one/older'],
      [CLIENT2]: ['/tmp/client-two/latest']
    });
    await page.locator('#in-launch').click();
    await page.locator('#stub-intent').waitFor({ timeout: 5000 });
    assert.equal(await page.locator('#rn-path').inputValue(), '/tmp/client-one/latest');
    await page.locator('#rn-path-toggle').click();
    await page.waitForSelector('.ws-reg-item');
    assert.match(await page.locator('#rn-path-pop').innerText(), /app/);
    assert.match(await page.locator('#rn-path-pop').innerText(), /\/tmp\/client-one\/latest/);
    assert.equal((await page.locator('#rn-path-pop').innerText()).includes('/tmp/client-two/latest'), false);

    const harnessValues = await page.locator('#rn-harness option').evaluateAll(function (opts) {
      return opts.map(function (o) { return o.value; });
    });
    const h2 = harnessValues.find(function (v) { return v === 'h-build02'; });
    assert.ok(h2, '应有第二个可用 Harness');
    await page.selectOption('#rn-harness', 'h-build02');
    await page.waitForTimeout(500);
    if (await page.locator('#rn-path-pop').isHidden()) await page.locator('#rn-path-toggle').click();
    await page.waitForSelector('.ws-reg-item');
    await waitForText(page, '#rn-path-pop', 'second');
    const pop = await page.locator('#rn-path-pop').innerText();
    assert.match(pop, /\/tmp\/client-two\/latest/);
    assert.equal(pop.includes('/tmp/client-one/latest'), false, '切换 Harness 不得混入上一个 client 的数据');
    assert.equal(await page.locator('#rn-path').inputValue(), '/tmp/client-two/latest');

    await page.locator('.ws-path-item', { hasText: '/tmp/client-two/latest' }).locator('.ws-path-del').click();
    await page.waitForFunction(function () {
      return document.querySelectorAll('.ws-path-item').length === 0;
    });
    const saved = await page.evaluate(function () { return JSON.parse(localStorage.getItem('df-launch-workspace-paths')); });
    assert.equal((saved.byClient[CLIENT2] || []).length, 0);
    await page.fill('#rn-path', '/tmp/manual-path');
    assert.equal(await page.locator('#rn-path').inputValue(), '/tmp/manual-path');
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0030T3(browser) {
  const ctx = await openInstances(browser, setupRun);
  const page = ctx.page;
  const posts = [];
  try {
    page.on('request', function (req) {
      if (req.method() !== 'POST') return;
      if (/\/api\/v1\/clients\/[^/]+\/workspaces$/.test(new URL(req.url()).pathname)) posts.push(req.url());
    });
    await page.locator('#in-launch').click();
    await page.locator('#stub-intent').waitFor({ timeout: 5000 });
    await page.locator('#rn-path-toggle').click();
    await page.waitForSelector('.ws-reg-item');
    assert.match(await page.locator('#rn-path-pop').innerText(), /已登记工作区/);
    await page.fill('#rn-path', '/tmp/manual-unregistered');
    await page.fill('#stub-intent', '## 手动路径\n\n- 不登记');
    await page.locator('.modal .d-foot .btn.primary').click();
    await page.waitForURL(/instance-detail\.html\?id=/, { timeout: 8000 });
    await page.waitForTimeout(400);
    assert.equal(posts.length, 0, '提交未登记路径不应自动登记工作区');
    assert.equal(fakeB1.lastStartRequest().body.workspacePath, '/tmp/manual-unregistered');
    const saved = await page.evaluate(function () { return JSON.parse(localStorage.getItem('df-launch-workspace-paths')); });
    assert.equal(saved.byClient[CLIENT][0], '/tmp/manual-unregistered');
    assert.equal(clientWorkspaceSnapshot(CLIENT).workspaces.length, 2, '未登记路径不得写入工作区注册表');
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0030T4(browser) {
  const fail = await openInstances(browser, function () {
    setupRun();
    fakeB1.failNextClientOp('workspaces', { status: 503, code: 'service_unavailable', message: '工作区服务暂不可用' });
  });
  try {
    await fail.page.evaluate(function (seed) {
      localStorage.setItem('df-launch-workspace-paths', JSON.stringify({ v: 1, byClient: seed }));
    }, { [CLIENT]: ['/tmp/failure-history'] });
    await fail.page.locator('#in-launch').click();
    await fail.page.locator('#stub-intent').waitFor({ timeout: 5000 });
    await fail.page.locator('#rn-path-toggle').click();
    await fail.page.waitForSelector('.ws-reg-error');
    assert.match(await fail.page.locator('#rn-path-pop').innerText(), /服务暂不可用|已登记工作区加载失败/);
    assert.equal(await fail.page.locator('.ws-reg-retry').count(), 1);
    assert.equal(await fail.page.locator('.ws-path-item').count(), 1, '已登记工作区失败不得阻塞本机历史');
    await fail.page.locator('#rn-path-toggle').click();
    assert.equal(await fail.page.locator('#rn-path-pop').isHidden(), true);
    await fail.page.fill('#rn-path', '/tmp/manual-after-failure');
    assert.equal(await fail.page.locator('#rn-path').inputValue(), '/tmp/manual-after-failure');
    await fail.page.fill('#stub-intent', '## 列表加载失败仍可发起\n\n- 手动路径');
    await fail.page.locator('.modal .d-foot .btn.primary').click();
    await fail.page.waitForURL(/instance-detail\.html\?id=/, { timeout: 8000 });
    await fail.page.waitForTimeout(400);
    assert.equal(fakeB1.lastStartRequest().body.workspacePath, '/tmp/manual-after-failure');
    noErrors(fail);
  } finally { await fail.page.close(); }

  const empty = await openInstances(browser, function () {
    prepareUuidExperts();
    fakeB3.reset();
    MOCK.harnesses[0].clientId = CLIENT;
  });
  try {
    await empty.page.locator('#in-launch').click();
    await empty.page.locator('#stub-intent').waitFor({ timeout: 5000 });
    await empty.page.locator('#rn-path-toggle').click();
    await waitForText(empty.page, '#rn-path-pop', '该节点暂无已登记工作区');
    assert.equal(await empty.page.locator('.ws-reg-link').count(), 1);
    noErrors(empty);
  } finally { await empty.page.close(); }

  const noHarness = await openInstances(browser, function () {
    prepareUuidExperts();
    fakeB3.reset();
  });
  try {
    await noHarness.page.locator('#in-launch').click();
    await noHarness.page.locator('#stub-intent').waitFor({ timeout: 5000 });
    assert.equal(await noHarness.page.locator('.modal .d-foot .btn.primary').isDisabled(), true);
    noErrors(noHarness);
  } finally { await noHarness.page.close(); }
}

const CASES = [
  ['SCN-0028-T1', scn0028T1],
  ['SCN-0028-T2', scn0028T2],
  ['SCN-0028-T3', scn0028T3],
  ['SCN-0028-T4', scn0028T4],
  ['SCN-0028-T5', scn0028T5],
  ['SCN-0029-T1', scn0029T1],
  ['SCN-0029-T2', scn0029T2],
  ['SCN-0029-T3', scn0029T3],
  ['SCN-0029-T4', scn0029T4],
  ['SCN-0029-T5', scn0029T5],
  ['SCN-0029-T6', scn0029T6],
  ['SCN-0029-T7', scn0029T7],
  ['SCN-0029-T8', scn0029T8],
  ['SCN-0029-T9', scn0029T9],
  ['SCN-0029-T10', scn0029T10],
  ['SCN-0029-T11', scn0029T11],
  ['SCN-0030-T1', scn0030T1],
  ['SCN-0030-T2', scn0030T2],
  ['SCN-0030-T3', scn0030T3],
  ['SCN-0030-T4', scn0030T4]
];

(async () => {
  const only = process.argv[2] || '';
  const server = await startStaticServer();
  BASE = server.base;
  const browser = await launchBrowser();
  let pass = 0;
  let fail = 0;
  try {
    for (const [id, run] of CASES) {
      if (only && !id.startsWith(only)) continue;
      try {
        await run(browser);
        pass++;
        console.log('✓ ' + id);
      } catch (err) {
        fail++;
        console.log('✕ ' + id + ' — ' + (err && err.message ? err.message : err));
        if (err && err.stack) console.log(err.stack.split('\n').slice(0, 4).join('\n'));
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
  console.log('\n结果: ' + pass + ' 通过, ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})().catch(function (err) {
  console.error('脚本失败:', err);
  process.exit(1);
});
