#!/usr/bin/env node
/**
 * 计划任务与定时触发器场景验证（Playwright WebKit + fake B1/B3）
 * 用法: node tools/verify-scheduled-tasks.js [SCN-0032|SCN-0033|SCN-0034]
 *
 * 覆盖 SCN-0032–SCN-0034：触发器、计划任务、详情/执行记录/立即执行。
 */

import assert from 'node:assert/strict';
import { startStaticServer, launchBrowser, openPage } from './test-harness.js';
import { MOCK } from '../assets/js/mock-data.js';
import { fakeB1 } from './fake-b1.js';
import { fakeB3 } from './fake-b3.js';
import {
  addTriggerFixture,
  addTaskFixture,
  addExecutionFixture,
  scheduleRequests,
  clearScheduleRequests,
  failNextSchedule,
  updateExecution
} from './fake-schedule.js';

let BASE = '';
let browser = null;

const T_MAIN = '10000000-0000-4000-8000-000000000101';
const T_SECOND = '10000000-0000-4000-8000-000000000102';
const T_ONCE = '10000000-0000-4000-8000-000000000103';
const TASK_MAIN = '30000000-0000-4000-8000-000000000101';
const TASK_TWO = '30000000-0000-4000-8000-000000000102';
const EXEC_PENDING = '40000000-0000-4000-8000-000000000101';
const EXEC_STARTED = '40000000-0000-4000-8000-000000000102';
const EXEC_FAILED = '40000000-0000-4000-8000-000000000103';
const EXEC_STARTING = '40000000-0000-4000-8000-000000000104';
const RUN_1 = '90000000-0000-4000-8000-000000000101';
const RUN_2 = '90000000-0000-4000-8000-000000000102';
const CLIENT = 'client-sched-01';
const WS_PATH = '/home/dev/projects/scheduled-app';
const WF_ID = 'w1';
const WF_NAME = '研发四阶段主流程';
const H_ID = 'h-build01';
const H_NAME = 'build-01';

function noErrors(ctx) {
  assert.deepEqual(ctx.errors, [], '页面运行错误: ' + ctx.errors.join(' | '));
}

function seedRefs() {
  MOCK.harnesses[0].clientId = CLIENT;
  MOCK.harnesses[0]._disabled = false;
}

function baseTrigger(overrides) {
  seedRefs();
  return addTriggerFixture(Object.assign({
    id: T_MAIN,
    name: '工作日早晨',
    config: { timezone: 'Asia/Shanghai', recurrence: { kind: 'weekly', weekdays: [1, 2, 3, 4, 5], time: '09:00' } },
    enabled: true,
    nextFireAt: '2026-12-27T01:00:00.000Z',
    revision: 3,
    createdAt: '2026-12-20T01:00:00.000Z',
    updatedAt: '2026-12-25T02:00:00.000Z'
  }, overrides || {}));
}

function baseTask(overrides) {
  return addTaskFixture(Object.assign({
    id: TASK_MAIN,
    name: '工作日设计评审',
    triggerId: T_MAIN,
    workflowId: WF_ID,
    harnessId: H_ID,
    workspacePath: WS_PATH,
    intentTemplate: '请评审 {{workspacePath}} 在 {{date}} {{time}}（{{datetime}}）的改动；未知宏 {{keep}}。',
    enabled: true,
    revision: 2,
    createdAt: '2026-12-20T01:00:00.000Z',
    updatedAt: '2026-12-25T02:00:00.000Z'
  }, overrides || {}));
}

function setupRefs() {
  seedRefs();
  fakeB1.addWorkspaceFixture(CLIENT, { name: 'scheduled-app', path: WS_PATH });
  fakeB1.addWorkspaceFixture(CLIENT, { name: 'other-app', path: '/home/dev/projects/other-app' });
}

async function open(browser, name, query, opts) {
  return openPage(browser, BASE, name, query || '', opts || {});
}

async function closeModalIfAny(page) {
  const count = await page.locator('.modal').count();
  if (!count) return;
  const cancel = page.locator('.modal .d-foot [data-mf-cancel]');
  if (await cancel.count()) await cancel.click();
  else await page.keyboard.press('Escape');
  await page.waitForTimeout(120);
}

/** 触发器表单：按字段填值。只填 kind 需要的字段（其他字段隐藏但值不会进 payload）。 */
async function fillTriggerForm(page, opt) {
  await page.locator('#tf-name').fill(opt.name);
  await page.locator('#tf-timezone').selectOption(opt.timeZone || 'Asia/Shanghai');
  await page.locator('#tf-kind').selectOption(opt.kind);
  if (opt.date) await page.locator('#tf-date').fill(opt.date);
  if (opt.anchorDate) await page.locator('#tf-anchor').fill(opt.anchorDate);
  if (opt.dayOfMonth != null) await page.locator('#tf-day').selectOption(String(opt.dayOfMonth));
  if (opt.weekdays) {
    for (const day of opt.weekdays) await page.locator('#tf-weekdays input[value="' + day + '"]').check();
  }
  await page.locator('#tf-hour').selectOption(opt.hour || '09');
  await page.locator('#tf-minute').selectOption(opt.minute || '00');
  if (opt.enabled === false) await page.locator('#tf-enabled').uncheck();
}

async function submitModal(page) {
  await page.locator('.modal .d-foot .btn.primary').click();
  await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 5000 });
  await page.waitForTimeout(220);
}

async function openTriggerAdd(page) {
  await page.locator('#trg-add').click();
  await page.locator('.modal').waitFor({ state: 'visible' });
}

async function createdTriggerBodies() {
  return scheduleRequests().filter(function (r) { return r.method === 'POST' && r.path === '/triggers'; });
}

/* ----------------------------- SCN-0032 ----------------------------- */

async function scn0032T1(browser) {
  const T = T_MAIN;
  const ctx = await open(browser, 'triggers', '', {
    setup: function () {
      seedRefs();
      addTriggerFixture({
        id: T, name: '工作日早晨',
        config: { timezone: 'Asia/Shanghai', recurrence: { kind: 'weekly', weekdays: [1, 2, 3, 4, 5], time: '09:00' } },
        enabled: true, nextFireAt: '2026-12-27T01:00:00.000Z', revision: 2,
        createdAt: '2026-12-20T01:00:00.000Z', updatedAt: '2026-12-25T02:00:00.000Z'
      });
      for (let i = 0; i < 54; i++) {
        addTriggerFixture({ name: '填充触发器 ' + i, enabled: i !== 0, updatedAt: '2026-12-20T00:00:00.000Z' });
      }
    },
    wait: 700
  });
  try {
    const labels = await ctx.page.locator('.sidebar .nav-item .lbl').allTextContents();
    assert.ok(labels.includes('触发器'), '导航有触发器入口: ' + labels.join('|'));
    assert.ok(labels.includes('计划任务'), '导航有计划任务入口');
    assert.equal(await ctx.page.locator('.sidebar .nav-item.active .lbl').textContent(), '触发器');

    assert.equal(await ctx.page.locator('#trg-list .trg-item').count(), 50, '首屏 50 条');
    const firstText = await ctx.page.locator('#trg-list .trg-item').first().innerText();
    assert.match(firstText, /工作日早晨/);
    assert.match(firstText, /每周一至周五 09:00/);
    assert.match(firstText, /Asia\/Shanghai/);
    assert.match(firstText, /2026-12-27 09:00（Asia\/Shanghai）/);
    assert.match(firstText, /2026-12-25 10:00/);
    assert.match(await ctx.page.locator('#trg-pager').innerText(), /共 55 条/);
    assert.equal(await ctx.page.locator('#page-body input[type="search"]').count(), 0, '没有搜索框');

    await ctx.page.locator('#trg-pager button[data-act="next"]').click();
    await ctx.page.waitForTimeout(350);
    assert.equal(await ctx.page.locator('#trg-list .trg-item').count(), 5, '第二页 5 条');
    assert.ok(scheduleRequests().some(function (r) { return r.method === 'GET' && r.path === '/triggers' && r.query.offset === '50'; }), '第二页带 offset=50');

    clearScheduleRequests();
    await ctx.page.locator('#trg-enabled').selectOption('false');
    await ctx.page.waitForTimeout(350);
    assert.equal(await ctx.page.locator('#trg-list .trg-item').count(), 1, '停用筛选只有 1 条');
    const filtered = scheduleRequests().filter(function (r) { return r.method === 'GET' && r.path === '/triggers'; });
    assert.ok(filtered.length >= 1);
    assert.equal(filtered[filtered.length - 1].query.enabled, 'false');
    assert.equal(filtered[filtered.length - 1].query.offset, '0', '筛选重置 offset');
    noErrors(ctx);
  } finally { await ctx.page.close(); }
}

async function scn0032T2(browser) {
  const ctx = await open(browser, 'triggers', '', { setup: seedRefs, wait: 600 });
  try {
    await openTriggerAdd(ctx.page);
    await fillTriggerForm(ctx.page, {
      name: '工作日早晨', kind: 'weekly', weekdays: [1, 2, 3, 4, 5], hour: '09', minute: '00'
    });
    await submitModal(ctx.page);
    const posts = await createdTriggerBodies();
    assert.equal(posts.length, 1);
    assert.deepEqual(posts[0].body, {
      name: '工作日早晨', type: 'timer',
      config: {
        timezone: 'Asia/Shanghai',
        recurrence: { kind: 'weekly', weekdays: [1, 2, 3, 4, 5], time: '09:00' }
      },
      enabled: true
    });
    assert.ok(scheduleRequests().some(function (r) { return r.method === 'GET' && r.path === '/triggers' && r.query.limit === '50'; }), '保存后重新 GET 列表');
    const row = ctx.page.locator('#trg-list .trg-item').first();
    const text = await row.innerText();
    assert.match(text, /工作日早晨/);
    assert.match(text, /2026-12-27 09:00（Asia\/Shanghai）/, '显示服务端 nextFireAt（触发时区）');
    assert.equal(await ctx.page.locator('.modal').count(), 0);
    noErrors(ctx);
  } finally { await ctx.page.close(); }
}

async function scn0032T3(browser) {
  const ctx = await open(browser, 'triggers', '', { setup: seedRefs, wait: 600 });
  try {
    await openTriggerAdd(ctx.page);
    await fillTriggerForm(ctx.page, { name: '一次性演练', kind: 'once', date: '2026-12-31', hour: '08', minute: '30' });
    assert.match(await ctx.page.locator('#tf-note').innerText(), /晚于保存时的当前时间/);
    assert.equal(await ctx.page.locator('#tf-weekdays').isVisible(), false, 'once 不显示星期');
    assert.equal(await ctx.page.locator('#tf-hour option').count(), 24, '时下拉 24 项');
    assert.equal(await ctx.page.locator('#tf-minute option').count(), 60, '分下拉 60 项');
    await submitModal(ctx.page);
    let posts = await createdTriggerBodies();
    assert.deepEqual(posts[0].body.config.recurrence, { kind: 'once', time: '08:30', date: '2026-12-31' });
    await openTriggerAdd(ctx.page);
    await fillTriggerForm(ctx.page, { name: '每天清理', kind: 'daily', hour: '07', minute: '05' });
    await submitModal(ctx.page);
    posts = await createdTriggerBodies();
    assert.deepEqual(posts[1].body.config.recurrence, { kind: 'daily', time: '07:05' });

    await openTriggerAdd(ctx.page);
    await fillTriggerForm(ctx.page, {
      name: '双周例会', kind: 'biweekly', weekdays: [1, 3], anchorDate: '2026-12-01', hour: '09', minute: '15'
    });
    assert.match(await ctx.page.locator('#tf-note').innerText(), /第一活跃周/);
    await submitModal(ctx.page);
    posts = await createdTriggerBodies();
    assert.deepEqual(posts[2].body.config.recurrence, {
      kind: 'biweekly', time: '09:15', weekdays: [1, 3], anchorDate: '2026-12-01'
    });

    await openTriggerAdd(ctx.page);
    await fillTriggerForm(ctx.page, {
      name: '月末对账', kind: 'monthly', dayOfMonth: 31, hour: '23', minute: '59'
    });
    assert.match(await ctx.page.locator('#tf-note').innerText(), /跳过该月，不顺延/);
    await submitModal(ctx.page);
    posts = await createdTriggerBodies();
    assert.deepEqual(posts[3].body.config.recurrence, { kind: 'monthly', time: '23:59', dayOfMonth: 31 });
    noErrors(ctx);
  } finally { await ctx.page.close(); }
}

async function scn0032T4(browser) {
  const ctx = await open(browser, 'triggers', '', { setup: function () { baseTrigger(); }, wait: 600 });
  const page = ctx.page;
  try {
    const row = page.locator('.trg-item[data-id="' + T_MAIN + '"]');
    clearScheduleRequests();
    await row.locator('button[data-act="edit"]').click();
    await page.locator('.modal').waitFor();
    await page.locator('#tf-name').fill('工作日上午');
    await submitModal(page);
    let logs = scheduleRequests();
    let patch = logs.find(function (r) { return r.method === 'PATCH' && r.path === '/triggers/' + T_MAIN; });
    assert.ok(patch, '有 PATCH');
    assert.deepEqual(patch.body, { name: '工作日上午' });
    assert.equal(patch.ifMatch, '"3"');
    assert.equal('config' in patch.body, false);
    assert.equal('enabled' in patch.body, false);
    assert.equal('type' in patch.body, false);

    clearScheduleRequests();
    await page.locator('.trg-item[data-id="' + T_MAIN + '"] button[data-act="edit"]').click();
    await page.locator('.modal').waitFor();
    await page.locator('#tf-minute').selectOption('30');
    await submitModal(page);
    logs = scheduleRequests();
    patch = logs.find(function (r) { return r.method === 'PATCH' && r.path === '/triggers/' + T_MAIN; });
    assert.ok(patch);
    assert.deepEqual(Object.keys(patch.body), ['config'], '只提交变化字段 config');
    assert.deepEqual(patch.body.config, {
      timezone: 'Asia/Shanghai', recurrence: { kind: 'weekly', weekdays: [1, 2, 3, 4, 5], time: '09:30' }
    });
    assert.equal(patch.ifMatch, '"4"', '使用最新 revision');

    clearScheduleRequests();
    await page.locator('.trg-item[data-id="' + T_MAIN + '"] button[data-act="toggle"]').click();
    assert.match(await page.locator('.modal').innerText(), /不会取消已有运行/);
    await page.locator('#mc-ok').click();
    await page.waitForTimeout(350);
    logs = scheduleRequests();
    const enabledReq = logs.find(function (r) { return r.method === 'PATCH' && r.path === '/triggers/' + T_MAIN + '/enabled'; });
    assert.ok(enabledReq, '启停走独立端点');
    assert.deepEqual(enabledReq.body, { enabled: false });
    assert.equal(enabledReq.ifMatch, '"5"');
    assert.match(await page.locator('.trg-item[data-id="' + T_MAIN + '"]').innerText(), /已停用/);
    assert.match(await page.locator('.trg-item[data-id="' + T_MAIN + '"]').innerText(), /已停用 · 无下一次触发/);
    assert.ok(scheduleRequests().some(function (r) { return r.method === 'GET' && r.path === '/triggers'; }), '写后重新 GET');

    clearScheduleRequests();
    await page.locator('.trg-item[data-id="' + T_MAIN + '"] button[data-act="toggle"]').click();
    await page.waitForTimeout(350);
    logs = scheduleRequests();
    assert.deepEqual(logs.find(function (r) { return r.path === '/triggers/' + T_MAIN + '/enabled'; }).body, { enabled: true });
    assert.match(await page.locator('.trg-item[data-id="' + T_MAIN + '"]').innerText(), /已启用/);
    noErrors(ctx);
  } finally { await ctx.page.close(); }
}

async function scn0032T5(browser) {
  const ctx = await open(browser, 'triggers', '', {
    setup: function () {
      seedRefs();
      addTriggerFixture({
        id: T_ONCE, name: '过期一次性', enabled: false, nextFireAt: null,
        config: { timezone: 'Asia/Shanghai', recurrence: { kind: 'once', date: '2020-01-01', time: '09:00' } }
      });
    }, wait: 600
  });
  const page = ctx.page;
  try {
    const row = page.locator('.trg-item[data-id="' + T_ONCE + '"]');
    assert.match(await row.innerText(), /已停用 · 无下一次触发/);
    clearScheduleRequests();
    failNextSchedule({
      method: 'PATCH', include: '/enabled', status: 409, code: 'invalid_state', message: 'once 已过期',
      details: { reason: 'no_future_occurrence' }
    });
    await row.locator('button[data-act="toggle"]').click();
    await page.waitForTimeout(350);
    assert.match(await page.locator('.toast').last().innerText(), /该一次性触发时间已过，不能重新启用/);
    const enabledRequests = scheduleRequests().filter(function (r) { return r.path === '/triggers/' + T_ONCE + '/enabled'; });
    assert.equal(enabledRequests.length, 1, '不自动重试');
    assert.match(await row.innerText(), /已停用/);
    noErrors(ctx);
  } finally { await ctx.page.close(); }
}

async function scn0032T6(browser) {
  const ctx = await open(browser, 'triggers', '', {
    setup: function () {
      baseTrigger();
      addTriggerFixture({ id: T_SECOND, name: '另一个触发器', revision: 1 });
    }, wait: 600
  });
  const page = ctx.page;
  try {
    clearScheduleRequests();
    const row = page.locator('.trg-item[data-id="' + T_MAIN + '"]');
    await row.locator('button[data-act="edit"]').click();
    await page.locator('.modal').waitFor();
    await page.locator('#tf-name').fill('另一个触发器');
    await page.locator('.modal .d-foot .btn.primary').click();
    await page.waitForTimeout(350);
    assert.match(await page.locator('#tf-error').innerText(), /名称已存在/);
    assert.equal(await page.locator('#tf-name').inputValue(), '另一个触发器', '名称冲突保留输入');
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'tf-name', '焦点落在名称');
    assert.equal(await page.locator('.modal').count(), 1, '冲突后不关闭弹窗');

    clearScheduleRequests();
    failNextSchedule({
      method: 'PATCH', include: '/triggers/' + T_MAIN, status: 400, code: 'validation_error',
      message: '字段 config.timezone 不合法：必须是有效的 IANA 时区名',
      details: { field: 'config.timezone', reason: '必须是有效的 IANA 时区名' }
    });
    await page.locator('.modal .d-foot .btn.primary').click();
    await page.waitForTimeout(350);
    assert.match(await page.locator('#tf-error').innerText(), /IANA 时区/);
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'tf-timezone', '标到 config.timezone 字段');

    // 仍保留已输入的「另一个触发器」值；下一次提交注入 revision_conflict
    assert.equal(await page.locator('#tf-name').inputValue(), '另一个触发器');
    clearScheduleRequests();
    failNextSchedule({
      method: 'PATCH', include: '/triggers/' + T_MAIN, status: 409, code: 'revision_conflict',
      message: '数据已被其他操作修改', details: { currentRevision: 8 }
    });
    await page.locator('.modal .d-foot .btn.primary').click();
    await page.waitForTimeout(350);
    assert.match(await page.locator('#tf-error').innerText(), /当前版本 8/);
    assert.equal(await page.locator('#tf-name').inputValue(), '另一个触发器', '修订冲突保留输入');
    assert.equal(await page.locator('.modal').count(), 1);
    await closeModalIfAny(page);
    noErrors(ctx);
  } finally { await ctx.page.close(); }
}

async function scn0032T7(browser) {
  const ctx = await open(browser, 'triggers', '', {
    setup: function () {
      baseTrigger();
      baseTask();
    }, wait: 600
  });
  const page = ctx.page;
  try {
    const row = page.locator('.trg-item[data-id="' + T_MAIN + '"]');
    await row.locator('button[data-act="delete"]').click();
    assert.match(await page.locator('.modal').innerText(), /停用的计划任务也算引用/);
    await page.locator('#mc-ok').click();
    await page.waitForTimeout(350);
    const modal = page.locator('.modal');
    assert.equal(await modal.count(), 1, '409 打开引用弹层');
    const text = await modal.innerText();
    assert.match(text, /删除被阻止/);
    assert.match(text, /计划任务/);
    assert.match(text, /工作日设计评审/);
    const link = modal.locator('a[href="scheduled-task-detail.html?id=' + TASK_MAIN + '"]');
    assert.equal(await link.count(), 1, '可跳到计划任务详情');
    assert.equal(await page.locator('.trg-item[data-id="' + T_MAIN + '"]').count(), 1, '删除失败后触发器仍在');
    await page.locator('#ref-conflict-ok').click();
    assert.equal(await page.locator('.modal').count(), 0);
    noErrors(ctx);
  } finally { await ctx.page.close(); }
}


/* ----------------------------- SCN-0033 ----------------------------- */

function taskRow(page, id) { return page.locator('.st-item[data-id="' + id + '"]'); }

async function scn0033T1(browser) {
  const MISSING_ID = '30000000-0000-4000-8000-000000000191';
  const ctx = await open(browser, 'scheduled-tasks', '', {
    setup: function () {
      baseTrigger();
      baseTask();
      addTaskFixture({
        id: MISSING_ID, name: '未知关联任务', triggerId: 'missing-trigger-id',
        workflowId: 'missing-workflow-id', harnessId: 'missing-harness-id',
        workspacePath: '/tmp/missing', intentTemplate: '不应出现在列表', enabled: true,
        revision: 1, updatedAt: '2026-12-20T00:00:00.000Z'
      });
    }, wait: 700
  });
  const page = ctx.page;
  try {
    assert.equal(await page.locator('.sidebar .nav-item.active .lbl').textContent(), '计划任务');
    assert.equal(await page.locator('.st-item').count(), 2);
    const txt = await taskRow(page, TASK_MAIN).innerText();
    assert.match(txt, /工作日设计评审/);
    assert.match(txt, /工作日早晨/);
    assert.match(txt, /研发四阶段主流程/);
    assert.match(txt, /build-01/);
    assert.match(txt, /\/home\/dev\/projects\/scheduled-app/);
    assert.match(txt, /2026-12-27 09:00（Asia\/Shanghai）/);
    assert.match(txt, /2026-12-25 10:00/);
    assert.ok(!txt.includes('{{workspacePath}}'), '列表不显示 intent 模板正文');
    assert.equal(await taskRow(page, TASK_MAIN).locator('a.sched-name').getAttribute('href'),
      'scheduled-task-detail.html?id=' + TASK_MAIN);
    const missingTxt = await taskRow(page, MISSING_ID).innerText();
    assert.ok(missingTxt.includes('missing-trigger-id'), '查不到触发器名时显示 ID');
    assert.ok(missingTxt.includes('missing-workflow-id'));
    assert.ok(missingTxt.includes('missing-harness-id'));
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0033T2(browser) {
  const T_DISABLED = '10000000-0000-4000-8000-000000000201';
  const T_NULL = '10000000-0000-4000-8000-000000000202';
  const TA = TASK_MAIN;
  const TB = '30000000-0000-4000-8000-000000000202';
  const TC = '30000000-0000-4000-8000-000000000203';
  const TD = '30000000-0000-4000-8000-000000000204';
  const TE = '30000000-0000-4000-8000-000000000205';
  const ctx = await open(browser, 'scheduled-tasks', '', {
    setup: function () {
      baseTrigger();
      addTriggerFixture({
        id: T_DISABLED, name: '已停用触发器', enabled: false, nextFireAt: null,
        config: { timezone: 'Asia/Shanghai', recurrence: { kind: 'daily', time: '09:00' } }
      });
      addTriggerFixture({
        id: T_NULL, name: '无下一次触发器', enabled: true, nextFireAt: null,
        config: { timezone: 'Asia/Shanghai', recurrence: { kind: 'daily', time: '09:00' } }
      });
      baseTask();
      addTaskFixture({ id: TB, name: '任务停用', triggerId: T_MAIN, workflowId: WF_ID, harnessId: H_ID, workspacePath: WS_PATH, intentTemplate: 'x', enabled: false });
      addTaskFixture({ id: TC, name: '触发器停用', triggerId: T_DISABLED, workflowId: WF_ID, harnessId: H_ID, workspacePath: WS_PATH, intentTemplate: 'x', enabled: true });
      addTaskFixture({ id: TD, name: '两者都停用', triggerId: T_DISABLED, workflowId: WF_ID, harnessId: H_ID, workspacePath: WS_PATH, intentTemplate: 'x', enabled: false });
      addTaskFixture({ id: TE, name: '没有下一次', triggerId: T_NULL, workflowId: WF_ID, harnessId: H_ID, workspacePath: WS_PATH, intentTemplate: 'x', enabled: true });
    }, wait: 700
  });
  const page = ctx.page;
  try {
    let txt = await taskRow(page, TA).innerText();
    assert.match(txt, /2026-12-27 09:00（Asia\/Shanghai）/);
    txt = await taskRow(page, TB).innerText();
    assert.match(txt, /任务已停用/);
    assert.ok(!txt.includes('2026-12-27 09:00'), '任务停用时不显示 nextFireAt 时间');
    txt = await taskRow(page, TC).innerText();
    assert.match(txt, /触发器已停用/);
    txt = await taskRow(page, TD).innerText();
    assert.match(txt, /任务与触发器均已停用/);
    txt = await taskRow(page, TE).innerText();
    assert.match(txt, /无下一次触发/);
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0033T3(browser) {
  const ctx = await open(browser, 'scheduled-tasks', '', {
    setup: function () {
      baseTrigger();
      for (let i = 0; i < 55; i++) {
        addTaskFixture({ id: '30000000-0000-4000-8000-' + String(300 + i).padStart(12, '0'), name: '批量任务 ' + i, triggerId: T_MAIN, workflowId: WF_ID, harnessId: H_ID, workspacePath: WS_PATH, intentTemplate: 'x', enabled: i !== 0 });
      }
    }, wait: 800
  });
  const page = ctx.page;
  try {
    assert.equal(await page.locator('.st-item').count(), 50);
    assert.match(await page.locator('#st-pager').innerText(), /共 55 条/);
    await page.locator('#st-pager button[data-act="next"]').click();
    await page.waitForTimeout(350);
    assert.equal(await page.locator('.st-item').count(), 5);
    assert.ok(scheduleRequests().some(function (r) { return r.method === 'GET' && r.path === '/scheduled-tasks' && r.query.offset === '50'; }));

    clearScheduleRequests();
    await page.locator('#st-trigger-filter').selectOption(T_MAIN);
    await page.waitForTimeout(350);
    let tasksReqs = scheduleRequests().filter(function (r) { return r.path === '/scheduled-tasks'; });
    assert.ok(tasksReqs.some(function (r) { return r.query.triggerId === T_MAIN && r.query.offset === '0'; }), '触发器筛选');
    assert.equal(await page.locator('#st-pager').innerText().then(function (t) { return /共 55 条/.test(t); }), true);

    clearScheduleRequests();
    await page.locator('#st-workflow-filter').selectOption(WF_ID);
    await page.waitForTimeout(350);
    tasksReqs = scheduleRequests().filter(function (r) { return r.path === '/scheduled-tasks'; });
    assert.ok(tasksReqs.some(function (r) { return r.query.triggerId === T_MAIN && r.query.workflowId === WF_ID; }), '工作流筛选');

    clearScheduleRequests();
    await page.locator('#st-enabled').selectOption('false');
    await page.waitForTimeout(350);
    tasksReqs = scheduleRequests().filter(function (r) { return r.path === '/scheduled-tasks'; });
    assert.ok(tasksReqs.some(function (r) { return r.query.enabled === 'false' && r.query.offset === '0'; }), '启停筛选 + 重置 offset');
    assert.equal(await page.locator('.st-item').count(), 1);
    assert.match(await page.locator('.st-item').innerText(), /批量任务 0/);
    assert.ok(tasksReqs.every(function (r) { return r.query.q === undefined && r.query.sort === undefined; }), '不传 q / sort');
    assert.equal(await page.locator('#page-body input[type="search"]').count(), 0, '页面无搜索框');
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0033T4(browser) {
  const T_OFF = '10000000-0000-4000-8000-000000000301';
  const ctx = await open(browser, 'scheduled-tasks', '', {
    setup: function () {
      setupRefs();
      baseTrigger();
      addTriggerFixture({ id: T_OFF, name: '停用触发器', enabled: false, nextFireAt: null });
    }, wait: 700
  });
  const page = ctx.page;
  try {
    await page.locator('#st-add').click();
    await page.locator('.modal').waitFor();
    await page.locator('#stf-name').fill('定时评审任务');
    await page.locator('#stf-trigger').selectOption(T_OFF);
    assert.match(await page.locator('#stf-warn').innerText(), /已停用/);
    assert.equal(await page.locator('.modal .d-foot .btn.primary').isDisabled(), false, '停用选择只提示不阻挡');
    await page.locator('#stf-trigger').selectOption(T_MAIN);
    await page.locator('#stf-workflow').selectOption(WF_ID);
    await page.locator('#stf-harness').selectOption(H_ID);
    assert.equal(await page.locator('#stf-warn').isVisible(), false, '选择启用触发器后提示消失');
    await page.locator('#stf-ws-path-toggle').click();
    await page.locator('.ws-reg-item').first().waitFor({ state: 'visible', timeout: 3000 });
    assert.match(await page.locator('#stf-ws-path-pop').innerText(), /已登记工作区/);
    assert.match(await page.locator('#stf-ws-path-pop').innerText(), /scheduled-app/);
    await page.locator('.ws-reg-item[data-reg-path="' + WS_PATH + '"]').click();
    assert.equal(await page.locator('#stf-ws-path').inputValue(), WS_PATH, '点选工作区回填路径');
    const template = '请评审 {{workspacePath}} 在 {{date}} 的改动；未知 {{unknown}}';
    await page.locator('#stf-intent').fill(template);
    assert.match(await page.locator('#stf-bytes').innerText(), /262144/);
    await page.locator('#stf-preview-wrap summary').click();
    assert.match(await page.locator('#stf-preview-wrap').innerText(), /仅预览，最终以后端渲染为准/);
    await submitModal(page);

    const posts = scheduleRequests().filter(function (r) { return r.method === 'POST' && r.path === '/scheduled-tasks'; });
    assert.equal(posts.length, 1);
    assert.deepEqual(posts[0].body, {
      name: '定时评审任务', triggerId: T_MAIN, workflowId: WF_ID, harnessId: H_ID,
      workspacePath: WS_PATH, intentTemplate: template, enabled: true
    });
    const row = page.locator('.st-item').first();
    assert.match(await row.innerText(), /定时评审任务/);
    assert.match(await row.innerText(), /工作日早晨/);
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0033T5(browser) {
  const ctx = await open(browser, 'scheduled-tasks', '', {
    setup: function () { baseTrigger(); baseTask(); }, wait: 700
  });
  const page = ctx.page;
  try {
    clearScheduleRequests();
    await taskRow(page, TASK_MAIN).locator('button[data-act="edit"]').click();
    await page.locator('.modal').waitFor();
    let logs = scheduleRequests();
    assert.ok(logs.some(function (r) { return r.method === 'GET' && r.path === '/scheduled-tasks/' + TASK_MAIN; }), '编辑前 GET 详情');
    assert.equal(await page.locator('#stf-intent').inputValue(),
      '请评审 {{workspacePath}} 在 {{date}} {{time}}（{{datetime}}）的改动；未知宏 {{keep}}。', '详情模板回填');
    await page.locator('#stf-name').fill('工作日评审（改）');
    await submitModal(page);
    logs = scheduleRequests();
    const patch = logs.find(function (r) { return r.method === 'PATCH' && r.path === '/scheduled-tasks/' + TASK_MAIN; });
    assert.ok(patch);
    assert.deepEqual(patch.body, { name: '工作日评审（改）' });
    assert.equal(patch.ifMatch, '"2"');
    assert.equal('enabled' in patch.body, false);
    assert.match(await taskRow(page, TASK_MAIN).innerText(), /工作日评审（改）/);

    clearScheduleRequests();
    await taskRow(page, TASK_MAIN).locator('button[data-act="edit"]').click();
    await page.locator('.modal').waitFor();
    await page.locator('.modal .d-foot .btn.primary').click();
    await page.waitForTimeout(250);
    assert.match(await page.locator('.toast').last().innerText(), /没有需要保存的更改/);
    assert.equal(scheduleRequests().filter(function (r) { return r.method === 'PATCH'; }).length, 0, '未改字段不发空 PATCH');
    await closeModalIfAny(page);
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0033T6(browser) {
  const ctx = await open(browser, 'scheduled-tasks', '', {
    setup: function () { baseTrigger(); baseTask(); }, wait: 700
  });
  const page = ctx.page;
  try {
    clearScheduleRequests();
    await taskRow(page, TASK_MAIN).locator('button[data-act="more"]').click();
    await page.locator('.menu .mi', { hasText: '停用' }).click();
    assert.match(await page.locator('.modal').innerText(), /已有运行不受影响/);
    await page.locator('#mc-ok').click();
    await page.waitForTimeout(400);
    let logs = scheduleRequests();
    let enabledReq = logs.find(function (r) { return r.method === 'PATCH' && r.path === '/scheduled-tasks/' + TASK_MAIN + '/enabled'; });
    assert.ok(enabledReq);
    assert.deepEqual(enabledReq.body, { enabled: false });
    assert.equal(enabledReq.ifMatch, '"2"');
    assert.match(await taskRow(page, TASK_MAIN).innerText(), /已停用/);

    await taskRow(page, TASK_MAIN).locator('button[data-act="more"]').click();
    assert.match(await page.locator('.menu').innerText(), /启用/);
    await page.locator('.menu .mi', { hasText: '删除' }).click();
    await page.waitForTimeout(100);
    assert.match(await page.locator('.modal').innerText(), /不会取消已启动或等待中的运行/);
    assert.match(await page.locator('.modal').innerText(), /执行记录/);
    await page.locator('#mc-ok').click();
    await page.waitForTimeout(400);
    logs = scheduleRequests();
    const del = logs.find(function (r) { return r.method === 'DELETE' && r.path === '/scheduled-tasks/' + TASK_MAIN; });
    assert.ok(del);
    assert.equal(del.ifMatch, '"3"');
    assert.equal(await taskRow(page, TASK_MAIN).count(), 0);
    assert.match(await page.locator('#page-body').innerText(), /还没有计划任务/);
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0033T7(browser) {
  const TASK_B = '30000000-0000-4000-8000-000000000402';
  const ctx = await open(browser, 'scheduled-tasks', '', {
    setup: function () {
      baseTrigger(); baseTask();
      addTaskFixture({ id: TASK_B, name: '另一个计划任务', triggerId: T_MAIN, workflowId: WF_ID, harnessId: H_ID, workspacePath: WS_PATH, intentTemplate: 'x' });
    }, wait: 700
  });
  const page = ctx.page;
  try {
    await taskRow(page, TASK_MAIN).locator('button[data-act="edit"]').click();
    await page.locator('.modal').waitFor();
    await page.locator('#stf-name').fill('另一个计划任务');
    await page.locator('.modal .d-foot .btn.primary').click();
    await page.waitForTimeout(350);
    assert.match(await page.locator('#stf-error').innerText(), /名称已存在/);
    assert.equal(await page.locator('#stf-name').inputValue(), '另一个计划任务');
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'stf-name');

    clearScheduleRequests();
    failNextSchedule({
      method: 'PATCH', include: '/scheduled-tasks/' + TASK_MAIN, status: 400, code: 'validation_error',
      message: '字段 workspacePath 不合法：必须是规范化的 POSIX 绝对路径',
      details: { field: 'workspacePath', reason: '必须是规范化的 POSIX 绝对路径' }
    });
    await page.locator('.modal .d-foot .btn.primary').click();
    await page.waitForTimeout(350);
    assert.match(await page.locator('#stf-error').innerText(), /workspacePath/);
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'stf-ws-path');

    clearScheduleRequests();
    failNextSchedule({
      method: 'PATCH', include: '/scheduled-tasks/' + TASK_MAIN, status: 409, code: 'revision_conflict',
      message: '数据已被其他操作修改', details: { currentRevision: 9 }
    });
    await page.locator('.modal .d-foot .btn.primary').click();
    await page.waitForTimeout(350);
    assert.match(await page.locator('#stf-error').innerText(), /当前版本 9/);
    assert.equal(await page.locator('#stf-name').inputValue(), '另一个计划任务');
    assert.equal(await page.locator('.modal').count(), 1);
    await closeModalIfAny(page);
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0033T8(browser) {
  const ctx = await open(browser, 'harnesses', '', {
    setup: function () {
      baseTrigger(); baseTask();
      MOCK.harnesses[0]._runRefs = [{ type: 'scheduled_task', id: TASK_MAIN, name: '工作日设计评审' }];
    }, wait: 600
  });
  try {
    await ctx.page.locator('[data-act="del"][data-id="' + H_ID + '"]').click();
    await ctx.page.locator('#mc-ok').click();
    await ctx.page.waitForTimeout(450);
    let modal = ctx.page.locator('.modal');
    assert.equal(await modal.count(), 1);
    let text = await modal.innerText();
    assert.match(text, /计划任务/);
    assert.match(text, /工作日设计评审/);
    assert.equal(await modal.locator('a[href="scheduled-task-detail.html?id=' + TASK_MAIN + '"]').count(), 1, 'Harness 引用可跳计划任务');
    assert.equal(await ctx.page.locator('[data-act="del"][data-id="' + H_ID + '"]').count(), 1, 'Harness 仍保留');
    await ctx.page.locator('#ref-conflict-ok').click();
    noErrors(ctx);
  } finally { await ctx.page.close(); }

  const b3 = {
    handle: async function (method, path, body, headers) {
      if (method === 'DELETE' && /^\/workflows\/11111111-1111-4111-8111-111111111111(?:\?|$)/.test(path)) {
        return { status: 409, body: { error: { code: 'referenced', message: '资产仍被引用，不能删除', details: {
          asset: { type: 'workflow', id: 'w1', name: '研发四阶段主流程' },
          references: [{ type: 'scheduled_task', id: TASK_MAIN, name: '工作日设计评审' }]
        } } } };
      }
      return fakeB3.handle(method, path, body, headers);
    }
  };
  const wctx = await open(browser, 'workflow-list', '', {
    b3: b3,
    setup: function () { fakeB3.reset(); baseTrigger(); baseTask(); },
    wait: 800
  });
  try {
    const card = wctx.page.locator('.wl-card', { hasText: '研发四阶段主流程' }).first();
    await card.locator('[data-act="more"]').click();
    await wctx.page.locator('.menu .mi', { hasText: '删除' }).click();
    await wctx.page.locator('#mc-ok').click();
    await wctx.page.waitForTimeout(500);
    const modal = wctx.page.locator('.modal');
    assert.equal(await modal.count(), 1);
    const text = await modal.innerText();
    assert.match(text, /计划任务/);
    assert.match(text, /工作日设计评审/);
    assert.equal(await modal.locator('a[href="scheduled-task-detail.html?id=' + TASK_MAIN + '"]').count(), 1, '工作流引用可跳计划任务');
    assert.equal(await wctx.page.locator('.wl-card', { hasText: '研发四阶段主流程' }).count(), 1, '工作流仍保留');
    await wctx.page.locator('#ref-conflict-ok').click();
    noErrors(wctx);
  } finally { await wctx.page.close(); }
}


/* ----------------------------- SCN-0034 ----------------------------- */

function execRequests(taskId) {
  return scheduleRequests().filter(function (r) {
    return r.method === 'GET' && r.path === '/scheduled-tasks/' + taskId + '/executions';
  });
}

function execution(id, overrides) {
  return addExecutionFixture(Object.assign({
    id: id, taskId: TASK_MAIN, triggerId: T_MAIN,
    scheduledFor: '2026-12-28T01:00:00.000Z', state: 'started', attempts: 1,
    runId: RUN_1, error: null, createdAt: '2026-12-28T01:00:01.000Z', startedAt: '2026-12-28T01:00:02.000Z'
  }, overrides || {}));
}

async function scn0034T1(browser) {
  const ctx = await open(browser, 'scheduled-task-detail', 'id=' + TASK_MAIN, {
    setup: function () { baseTrigger(); baseTask(); }, wait: 700
  });
  const page = ctx.page;
  try {
    assert.equal(await page.locator('.page-header h1').innerText(), '工作日设计评审');
    assert.equal(await page.locator('#st-intent').textContent(),
      '请评审 {{workspacePath}} 在 {{date}} {{time}}（{{datetime}}）的改动；未知宏 {{keep}}。', '原文模板逐字显示');
    const bodyText = await page.locator('#page-body').innerText();
    for (const macro of ['{{date}}', '{{time}}', '{{datetime}}', '{{workspacePath}}']) {
      assert.ok(bodyText.includes(macro), '宏说明出现 ' + macro);
    }
    assert.match(bodyText, /触发时区本地日期/);
    assert.match(bodyText, /仅预览，最终以后端渲染为准/);
    assert.match(bodyText, /工作日早晨/);
    assert.match(bodyText, /研发四阶段主流程/);
    assert.match(bodyText, /build-01/);
    assert.match(bodyText, /\/home\/dev\/projects\/scheduled-app/);
    assert.match(bodyText, /2026-12-27 09:00（Asia\/Shanghai）/);
    assert.equal(await page.locator('.page-header .acts #st-detail-edit').count(), 1);
    assert.equal(await page.locator('.page-header .acts #st-detail-execute').count(), 1);
    assert.equal(await page.locator('.page-header .acts #st-detail-delete').count(), 1);
    assert.equal(await page.locator('a[href="scheduled-tasks.html"]').count() >= 1, true, '有返回列表入口');
    assert.equal(await page.getByText('重试此记录').count(), 0, '没有执行记录重试按钮');
    assert.equal(await page.locator('#page-body select').count(), 0, '执行记录没有状态筛选');
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0034T2(browser) {
  const EXEC_UNKNOWN = '40000000-0000-4000-8000-000000000105';
  const ctx = await open(browser, 'scheduled-task-detail', 'id=' + TASK_MAIN, {
    setup: function () {
      baseTrigger(); baseTask();
      execution(EXEC_PENDING, { scheduledFor: '2026-12-30T01:00:00.000Z', state: 'pending', attempts: 0, runId: null, startedAt: null });
      execution(EXEC_STARTING, { scheduledFor: '2026-12-29T01:00:00.000Z', state: 'starting', attempts: 1, runId: null, startedAt: null });
      execution(EXEC_STARTED, { scheduledFor: '2026-12-28T01:00:00.000Z', state: 'started', attempts: 1, runId: RUN_1, startedAt: '2026-12-28T01:00:02.000Z' });
      execution(EXEC_FAILED, { scheduledFor: '2026-12-27T01:00:00.000Z', state: 'failed', attempts: 2, runId: null, startedAt: null, error: { code: 'workspace_missing', message: '工作区不存在' } });
      execution(EXEC_UNKNOWN, { scheduledFor: '2026-12-26T01:00:00.000Z', state: 'failed', attempts: 2, runId: null, startedAt: null, error: { code: 'start_unknown', message: '启动结果无法确认' } });
    }, wait: 700
  });
  const page = ctx.page;
  try {
    const items = page.locator('.ex-item');
    assert.equal(await items.count(), 5);
    const ids = await items.evaluateAll(function (nodes) { return nodes.map(function (n) { return n.getAttribute('data-id'); }); });
    assert.deepEqual(ids, [EXEC_PENDING, EXEC_STARTING, EXEC_STARTED, EXEC_FAILED, EXEC_UNKNOWN], '按 scheduledFor 倒序');

    const pendingText = await page.locator('.ex-item[data-id="' + EXEC_PENDING + '"]').innerText();
    assert.match(pendingText, /待启动/);
    assert.match(pendingText, /0 次/);
    const startingText = await page.locator('.ex-item[data-id="' + EXEC_STARTING + '"]').innerText();
    assert.match(startingText, /启动中/);
    const startedText = await page.locator('.ex-item[data-id="' + EXEC_STARTED + '"]').innerText();
    assert.match(startedText, /已启动/);
    assert.match(startedText, /运行已创建，不等于运行完成/);
    assert.match(startedText, /2026-12-28 09:00（Asia\/Shanghai）/);
    assert.equal(await page.locator('.ex-item[data-id="' + EXEC_STARTED + '"] a[href="instance-detail.html?id=' + RUN_1 + '"]').count(), 1);
    const failedText = await page.locator('.ex-item[data-id="' + EXEC_FAILED + '"]').innerText();
    assert.match(failedText, /启动失败/);
    assert.match(failedText, /2 次/);
    assert.match(failedText, /工作区不存在/);
    assert.match(failedText, /workspace_missing/);
    const unknownText = await page.locator('.ex-item[data-id="' + EXEC_UNKNOWN + '"]').innerText();
    assert.match(unknownText, /启动结果无法确认/);
    assert.match(unknownText, /可能已创建运行/);
    assert.equal(execRequests(TASK_MAIN)[0].query.limit, '50');
    assert.equal(execRequests(TASK_MAIN)[0].query.offset, '0');
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0034T3(browser) {
  const PENDING_ONE = EXEC_PENDING;
  const ctx = await open(browser, 'scheduled-task-detail', 'id=' + TASK_MAIN, {
    setup: function () {
      baseTrigger(); baseTask();
      execution(PENDING_ONE, { scheduledFor: '2026-12-30T01:00:00.000Z', state: 'pending', attempts: 0, runId: null, startedAt: null });
      execution(EXEC_STARTED, { scheduledFor: '2026-12-28T01:00:00.000Z', state: 'started', attempts: 1, runId: RUN_1 });
    }, wait: 500
  });
  const page = ctx.page;
  try {
    const before = execRequests(TASK_MAIN).length;
    assert.equal(before, 1, '初次加载一次执行记录');
    updateExecution(PENDING_ONE, { state: 'started', attempts: 1, runId: RUN_2, startedAt: '2026-12-30T01:00:03.000Z' });
    await page.locator('.ex-item[data-id="' + PENDING_ONE + '"][data-state="started"]').waitFor({ timeout: 5000 });
    assert.equal(await page.locator('.ex-item[data-id="' + PENDING_ONE + '"] a[href="instance-detail.html?id=' + RUN_2 + '"]').count(), 1);
    assert.ok(execRequests(TASK_MAIN).length >= 2, '3 秒后自动轮询');
    const after = execRequests(TASK_MAIN).length;
    await page.waitForTimeout(3300);
    assert.equal(execRequests(TASK_MAIN).length, after, '没有 pending/starting 后停止轮询');
    await page.locator('[data-act="exec-refresh"]').click();
    await page.waitForTimeout(300);
    assert.ok(execRequests(TASK_MAIN).length > after, '手动刷新仍可重载');
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0034T4(browser) {
  const RUN_PREFIX = 'instance-detail.html?id=';
  const ctx = await open(browser, 'scheduled-task-detail', 'id=' + TASK_MAIN, {
    setup: function () {
      baseTrigger();
      baseTask({ enabled: false });
      execution(EXEC_STARTED, { scheduledFor: '2026-12-28T01:00:00.000Z', state: 'started', attempts: 1, runId: RUN_1 });
    }, wait: 700
  });
  const page = ctx.page;
  try {
    clearScheduleRequests();
    await page.locator('#st-detail-execute').click();
    await page.locator('.modal').waitFor();
    const modalText = await page.locator('.modal').innerText();
    assert.match(modalText, /现有运行队列/);
    assert.match(modalText, /人工节点/);
    assert.match(modalText, /不会出现在自动执行记录中/);
    assert.equal(await page.locator('#exec-macro-wrap').isVisible(), false, '宏时间默认收起');
    await page.locator('#exec-macro-enabled').check();
    assert.equal(await page.locator('#exec-macro-wrap').isVisible(), true);
    await page.locator('.modal .d-foot .btn.primary').click();
    await page.waitForTimeout(200);
    assert.match(await page.locator('#exec-error').innerText(), /请填写宏时间/);
    assert.equal(scheduleRequests().filter(function (r) { return r.path === '/scheduled-tasks/' + TASK_MAIN + '/execute'; }).length, 0, '空宏时间不发请求');

    await page.locator('#exec-macro-time').fill('2026-12-24T09:00:00+08:00');
    await page.locator('.modal .d-foot .btn.primary').click();
    await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 5000 });
    await page.waitForTimeout(250);
    let executions = scheduleRequests().filter(function (r) { return r.path === '/scheduled-tasks/' + TASK_MAIN + '/execute'; });
    assert.equal(executions.length, 1);
    assert.deepEqual(executions[0].body, { macroTime: '2026-12-24T09:00:00+08:00' });
    assert.equal(executions[0].ifMatch, undefined);
    assert.equal(await page.locator('#run-created-notice').count(), 1);
    assert.match(await page.locator('#run-created-notice').innerText(), /本次手动执行不计入自动执行记录/);
    const firstRunHref = await page.locator('#open-created-run').getAttribute('href');
    assert.ok(firstRunHref.startsWith(RUN_PREFIX));
    assert.equal(await page.locator('.ex-item').count(), 1, '立即执行不增加执行记录');

    await page.locator('#st-detail-execute').click();
    await page.locator('.modal').waitFor();
    assert.equal(await page.locator('#exec-macro-enabled').isChecked(), false);
    await page.locator('.modal .d-foot .btn.primary').click();
    await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 5000 });
    await page.waitForTimeout(250);
    executions = scheduleRequests().filter(function (r) { return r.path === '/scheduled-tasks/' + TASK_MAIN + '/execute'; });
    assert.equal(executions.length, 2);
    assert.equal(executions[1].body, undefined, '不勾选宏时间时不发请求体');
    assert.equal(await page.locator('.ex-item').count(), 1, '第二次手动执行也不入记录');
    assert.match(await page.locator('#run-created-notice').innerText(), /本次手动执行不计入自动执行记录/);
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0034T5(browser) {
  const ctx = await open(browser, 'scheduled-task-detail', 'id=' + TASK_MAIN, {
    setup: function () {
      baseTrigger(); baseTask();
      execution(EXEC_STARTED, { scheduledFor: '2026-12-28T01:00:00.000Z', state: 'started', attempts: 1, runId: RUN_1 });
    }, wait: 700
  });
  const page = ctx.page;
  try {
    clearScheduleRequests();
    await page.locator('#st-detail-execute').click();
    await page.locator('.modal').waitFor();
    failNextSchedule({
      method: 'POST', include: '/execute', status: 409, code: 'invalid_state',
      message: '工作流无法启动：缺少必填专家', details: { reason: 'expert_missing' }
    });
    await page.locator('.modal .d-foot .btn.primary').click();
    await page.waitForTimeout(400);
    assert.match(await page.locator('#exec-error').innerText(), /缺少必填专家/);
    assert.equal(await page.locator('.modal').count(), 1, '失败后确认框仍在，展示错误');
    assert.equal(scheduleRequests().filter(function (r) { return r.path === '/scheduled-tasks/' + TASK_MAIN + '/execute'; }).length, 1, '失败不自动重试');
    assert.equal(await page.locator('.ex-item').count(), 1, '失败不新增执行记录');
    await page.locator('.modal .d-foot [data-mf-cancel]').click();
    await page.waitForTimeout(150);

    clearScheduleRequests();
    failNextSchedule({ method: 'GET', include: '/executions', status: 503, code: 'service_unavailable', message: '记录服务不可用' });
    await page.locator('[data-act="exec-refresh"]').click();
    await page.waitForTimeout(350);
    assert.match(await page.locator('#page-body').innerText(), /自动执行记录加载失败/);
    assert.equal(await page.locator('#st-intent').count(), 1, '加载失败不清空详情');
    assert.equal(await page.locator('[data-act="exec-retry"]').count(), 1);
    await page.locator('[data-act="exec-retry"]').click();
    await page.waitForTimeout(350);
    assert.equal(await page.locator('.ex-item').count(), 1, '重试后重新显示执行记录');
    noErrors(ctx);
  } finally { await page.close(); }
}

async function scn0034T6(browser) {
  const noId = await open(browser, 'scheduled-task-detail', '', { wait: 500 });
  try {
    const text = await noId.page.locator('#page-body').innerText();
    assert.match(text, /缺少计划任务 ID/);
    assert.match(text, /请从计划任务列表进入详情/);
    assert.equal(await noId.page.locator('a[href="scheduled-tasks.html"]').count() >= 1, true);
    assert.equal(scheduleRequests().filter(function (r) { return r.path.indexOf('/scheduled-tasks') === 0; }).length, 0, '缺 id 不请求计划任务 API');
    noErrors(noId);
  } finally { await noId.page.close(); }

  const missing = '30000000-0000-4000-8000-000000009999';
  const ctx = await open(browser, 'scheduled-task-detail', 'id=' + missing, {
    setup: function () { baseTrigger(); baseTask(); }, wait: 600
  });
  try {
    const text = await ctx.page.locator('#page-body').innerText();
    assert.match(text, /计划任务不存在或已删除/);
    assert.match(text, /返回计划任务列表/);
    assert.equal(await ctx.page.locator('.ex-item').count(), 0);
    assert.equal(scheduleRequests().filter(function (r) { return r.path.indexOf('/executions') >= 0; }).length, 0, '404 不请求执行记录');
    noErrors(ctx);
  } finally { await ctx.page.close(); }
}

/* ----------------------------- runner ----------------------------- */

const CASES = [
  ['SCN-0032-T1', '触发器列表：导航、字段、启用筛选与分页', scn0032T1],
  ['SCN-0032-T2', '新建 weekly 触发器：POST 负载与 nextFireAt', scn0032T2],
  ['SCN-0032-T3', '五种周期表单：提交字段与语义提示', scn0032T3],
  ['SCN-0032-T4', '编辑 PATCH 差异 + If-Match、启停独立端点、写后重读', scn0032T4],
  ['SCN-0032-T5', '停用无下一次；过期一次性启用 409 文案', scn0032T5],
  ['SCN-0032-T6', '验证错误、名称冲突、修订冲突保留输入', scn0032T6],
  ['SCN-0032-T7', '删除被计划任务引用：references 展示与跳转', scn0032T7],
  ['SCN-0033-T1', '计划任务列表：名称联查、缺失显示 ID、不含模板', scn0033T1],
  ['SCN-0033-T2', '下一次自动触发：双方启用才显示时间，否则显示原因', scn0033T2],
  ['SCN-0033-T3', '触发器/工作流/启停筛选与分页，无搜索框', scn0033T3],
  ['SCN-0033-T4', '新建弹窗：工作区选择器、intent 原文、停用提示与 POST 负载', scn0033T4],
  ['SCN-0033-T5', '编辑先 GET 详情、PATCH 只带变化字段并带 If-Match', scn0033T5],
  ['SCN-0033-T6', '启停与删除：/enabled、If-Match、不取消已有运行', scn0033T6],
  ['SCN-0033-T7', '计划任务 400 / 名称冲突 / 修订冲突保留输入', scn0033T7],
  ['SCN-0033-T8', '工作流/Harness 删除冲突展示计划任务引用并可跳转', scn0033T8],
  ['SCN-0034-T1', '详情：完整 intent 原文、宏说明、信息与入口', scn0034T1],
  ['SCN-0034-T2', '执行记录四态、attempts、错误、运行链接与 start_unknown', scn0034T2],
  ['SCN-0034-T3', 'pending/starting 3 秒轮询并在消失后停止', scn0034T3],
  ['SCN-0034-T4', '立即执行：可选宏时间、空请求体、停用任务可执行、不入记录', scn0034T4],
  ['SCN-0034-T5', '立即执行失败不入记录；执行记录加载失败与重试', scn0034T5],
  ['SCN-0034-T6', '缺 id 与 404 的错误态、返回入口且不请求执行记录', scn0034T6]
];

const wanted = new Set(process.argv.slice(2));
let passed = 0;
let failed = 0;

(async () => {
  const server = await startStaticServer();
  BASE = server.base;
  browser = await launchBrowser();
  try {
    for (const [id, label, fn] of CASES) {
      if (wanted.size && !wanted.has(id.split('-').slice(0, 2).join('-')) && !wanted.has(id)) continue;
      try {
        await fn(browser);
        passed++;
        console.log('  ✓ ' + id + ' ' + label);
      } catch (err) {
        failed++;
        console.log('  ✕ ' + id + ' ' + label);
        console.log('    ' + (err && err.stack ? err.stack.split('\n').slice(0, 12).join('\n    ') : err));
      }
    }
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
  console.log('\n' + passed + ' passed / ' + failed + ' failed');
  process.exit(failed ? 1 : 0);
})();
