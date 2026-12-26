/**
 * 定时触发器列表（CMP-schedules）
 *
 * 数据源：API-72 GET /api/v1/triggers（enabled 筛选 + limit/offset）。
 * 只读服务端 nextFireAt；编辑只 PATCH 变化字段，启停走 /enabled。
 */

import { DF } from '../ui.js';
import { createScheduleData, errorText } from '../schedule/data.js';
import { recurrenceSummary, triggerNextFireText, formatZoned } from '../schedule/model.js';
import { openTriggerForm } from '../schedule/trigger-form.js';
import { toggleTrigger, deleteTrigger } from '../schedule/trigger-actions.js';

const { esc, icon, tag } = DF;
const data = createScheduleData();
const PAGE_SIZE = 50;
const state = {
  items: [],
  total: 0,
  limit: PAGE_SIZE,
  offset: 0,
  enabled: '',
  loading: true,
  error: null,
  seq: 0
};
let body = null;

function fmtUpdated(trigger) {
  const tz = trigger && trigger.config && trigger.config.timezone;
  if (!trigger.updatedAt) return '—';
  return tz ? formatZoned(trigger.updatedAt, tz) : String(trigger.updatedAt).slice(0, 16).replace('T', ' ');
}

function rowHtml(t) {
  const rec = t.config && t.config.recurrence ? t.config.recurrence : {};
  const tz = t.config && t.config.timezone ? t.config.timezone : '';
  return '<div class="sched-item trg-item" data-id="' + esc(t.id) + '">' +
    '<div class="sched-item-head">' +
      '<a class="sched-name" href="trigger-detail.html?id=' + encodeURIComponent(t.id) + '">' + esc(t.name) + '</a>' +
      (t.enabled ? tag('已启用', 'green') : tag('已停用', 'gray')) +
      '<span class="sched-acts">' +
        '<a class="btn sm" href="trigger-detail.html?id=' + encodeURIComponent(t.id) + '">详情</a>' +
        '<button type="button" class="btn sm" data-act="edit" data-id="' + esc(t.id) + '">编辑</button>' +
        '<button type="button" class="btn sm" data-act="toggle" data-id="' + esc(t.id) + '">' + (t.enabled ? '停用' : '启用') + '</button>' +
        '<button type="button" class="btn sm danger" data-act="delete" data-id="' + esc(t.id) + '">删除</button>' +
      '</span>' +
    '</div>' +
    '<div class="sched-item-meta">' +
      '<span class="sched-meta"><span class="sched-k">周期</span>' + esc(recurrenceSummary(rec)) + '</span>' +
      '<span class="sched-meta"><span class="sched-k">时区</span>' + esc(tz || '—') + '</span>' +
      '<span class="sched-meta"><span class="sched-k">下一次触发</span>' + esc(triggerNextFireText(t)) + '</span>' +
      '<span class="sched-meta"><span class="sched-k">更新时间</span>' + esc(fmtUpdated(t)) + '</span>' +
    '</div>' +
  '</div>';
}

function pagerHtml() {
  const from = state.total ? state.offset + 1 : 0;
  const to = Math.min(state.offset + state.items.length, state.total);
  return '<div class="sched-pager" id="trg-pager">' +
    '<span>共 ' + state.total + ' 条' + (state.total ? ' · 第 ' + from + '–' + to + ' 条' : '') + '</span>' +
    '<button type="button" class="btn sm" data-act="prev"' + (state.offset <= 0 ? ' disabled' : '') + '>上一页</button>' +
    '<button type="button" class="btn sm" data-act="next"' + (state.offset + state.items.length >= state.total ? ' disabled' : '') + '>下一页</button>' +
    '</div>';
}

function renderBody() {
  if (!body) return;
  if (state.loading && !state.items.length) {
    body.innerHTML = '<div class="loading">正在加载触发器…</div>';
    return;
  }
  if (state.error) {
    body.innerHTML = '<div class="notice warn">触发器列表加载失败：' + esc(errorText(state.error)) +
      ' <button type="button" class="btn sm" data-act="retry">重试</button></div>';
    return;
  }
  const toolbar =
    '<div class="sched-toolbar">' +
      '<label class="sched-field"><span class="sched-k">状态</span>' +
        '<select class="inp" id="trg-enabled">' +
          '<option value=""' + (state.enabled === '' ? ' selected' : '') + '>全部状态</option>' +
          '<option value="true"' + (state.enabled === 'true' ? ' selected' : '') + '>已启用</option>' +
          '<option value="false"' + (state.enabled === 'false' ? ' selected' : '') + '>已停用</option>' +
        '</select></label>' +
      '<span class="sp"></span>' +
      '<span class="sub">按更新时间倒序 · 仅支持启用状态筛选，无关键字搜索</span>' +
      '<button type="button" class="btn sm" data-act="refresh">' + icon('refresh', 13) + '刷新</button>' +
    '</div>';
  let content;
  if (!state.items.length) {
    content = DF.empty({
      icon: 'calendar',
      title: state.enabled === '' ? '还没有触发器' : '没有符合筛选的触发器',
      html: '<div class="sub">先创建触发器，再到触发器详情里绑定预定义任务。</div>',
      action: { id: 'trg-empty-add', label: '新建触发器', icon: 'plus', primary: true, act: 'add' }
    });
  } else {
    content = '<div class="sched-list" id="trg-list">' + state.items.map(rowHtml).join('') + '</div>' + pagerHtml();
  }
  body.innerHTML = toolbar + content;
}

function load(reset) {
  if (reset) state.offset = 0;
  const seq = ++state.seq;
  state.loading = true;
  state.error = null;
  renderBody();
  const params = { limit: state.limit, offset: state.offset };
  if (state.enabled !== '') params.enabled = state.enabled;
  return data.listTriggers(params).then(function (page) {
    if (seq !== state.seq) return;
    state.items = Array.isArray(page.items) ? page.items : [];
    state.total = Number(page.total) || 0;
    state.limit = Number(page.limit) || PAGE_SIZE;
    state.offset = Number(page.offset) || 0;
    state.loading = false;
    state.error = null;
    if (!state.items.length && state.total > 0 && state.offset > 0) {
      state.offset = Math.max(0, state.offset - state.limit);
      load(false);
      return;
    }
    renderBody();
  }).catch(function (err) {
    if (seq !== state.seq) return;
    state.loading = false;
    state.error = err;
    renderBody();
  });
}

function findTrigger(id) {
  return state.items.find(function (t) { return t.id === id; }) || null;
}

function editTrigger(id) {
  data.getTrigger(id).then(function (fresh) {
    openTriggerForm(fresh, { onSaved: function () { load(false); } });
  }).catch(function (err) {
    DF.toast(errorText(err), 'err');
    load(false);
  });
}

function onBodyClick(e) {
  const el = e.target.closest('[data-act]');
  if (!el || !body.contains(el)) return;
  const act = el.getAttribute('data-act');
  const id = el.getAttribute('data-id');
  if (act === 'add') { openTriggerForm(null, { onSaved: function () { load(true); } }); return; }
  if (act === 'refresh' || act === 'retry') { load(false); return; }
  if (act === 'prev') { state.offset = Math.max(0, state.offset - state.limit); load(false); return; }
  if (act === 'next') { state.offset = state.offset + state.limit; load(false); return; }
  const trigger = id ? findTrigger(id) : null;
  if (!trigger) return;
  if (act === 'edit') editTrigger(trigger.id);
  if (act === 'toggle') toggleTrigger(trigger, function () { load(false); });
  if (act === 'delete') deleteTrigger(trigger, function () { load(false); });
}

function init() {
  body = DF.renderShell({
    pendingCount: 0,
    active: 'triggers',
    breadcrumb: [{ label: '运行与运营' }, { label: '触发器' }],
    title: '触发器',
    subtitle: '描述何时触发；在触发器详情里绑定多个预定义任务',
    actions: '<button class="btn primary" id="trg-add">' + icon('plus', 14) + '新建触发器</button>'
  });
  document.getElementById('trg-add').addEventListener('click', function () { openTriggerForm(null, { onSaved: function () { load(true); } }); });
  body.addEventListener('click', onBodyClick);
  body.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'trg-enabled') {
      state.enabled = e.target.value;
      load(true);
    }
  });
  load(true);
}

init();
