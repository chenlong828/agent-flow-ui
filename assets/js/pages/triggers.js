/**
 * 定时触发器列表（CMP-schedules）
 *
 * 数据源：API-72 GET /api/v1/triggers（enabled 筛选 + limit/offset）。
 * 只读服务端 nextFireAt；编辑只 PATCH 变化字段，启停走 /enabled。
 */

import { DF } from '../ui.js';
import { createScheduleData, errorText, fieldError } from '../schedule/data.js';
import {
  RECURRENCE_KINDS,
  WEEKDAYS,
  recurrenceSummary,
  recurrenceNote,
  triggerNextFireText,
  formatZoned,
  sameTimerConfig
} from '../schedule/model.js';
import { openReferenceConflict } from '../shared/reference-dialog.js';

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

function browserTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

function timeZoneChoices(selected) {
  const browserTz = browserTimeZone();
  let zones = [];
  try {
    if (typeof Intl.supportedValuesOf === 'function') zones = Intl.supportedValuesOf('timeZone');
  } catch { zones = []; }
  if (!Array.isArray(zones) || !zones.length) {
    zones = ['UTC', 'Asia/Shanghai', 'Asia/Tokyo', 'Asia/Singapore', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles'];
  }
  const all = Array.from(new Set(zones.concat([browserTz])));
  if (selected && all.indexOf(selected) < 0) all.push(selected);
  return all.sort().map(function (z) {
    return '<option value="' + esc(z) + '"' + (z === selected ? ' selected' : '') + '>' +
      esc(z + (z === browserTz ? '（当前浏览器时区）' : '')) + '</option>';
  }).join('');
}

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
      '<span class="sched-name">' + esc(t.name) + '</span>' +
      (t.enabled ? tag('已启用', 'green') : tag('已停用', 'gray')) +
      '<span class="sched-acts">' +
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
      html: '<div class="sub">先创建触发器，再在「计划任务」里绑定它。</div>',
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

function showFormError(bodyEl, message, field) {
  const box = bodyEl.querySelector('#tf-error');
  if (!box) { DF.toast(message, 'err'); return; }
  box.textContent = message;
  box.hidden = false;
  const map = {
    name: '#tf-name', 'config.timezone': '#tf-timezone', 'config.recurrence.kind': '#tf-kind',
    'config.recurrence.date': '#tf-date', 'config.recurrence.time': '#tf-hour', 'config.recurrence.anchorDate': '#tf-anchor',
    'config.recurrence.dayOfMonth': '#tf-day', 'config.recurrence.weekdays': '#tf-weekdays'
  };
  const selector = field ? map[field] : null;
  const el = selector ? bodyEl.querySelector(selector) : null;
  if (el) { el.focus(); if (el.classList) el.classList.add('tf-invalid'); }
}

function triggerFormHtml(trigger) {
  const tz = trigger ? trigger.config.timezone : browserTimeZone();
  const rec = trigger ? trigger.config.recurrence : { kind: 'daily', time: '09:00' };
  const kind = rec.kind || 'daily';
  const time = rec.time || '09:00';
  const parts = time.split(':');
  const hour = parts[0] || '09';
  const minute = parts[1] || '00';
  const selectedDays = Array.isArray(rec.weekdays) ? rec.weekdays : [];
  const hours = Array.from({ length: 24 }, function (_, i) { return String(i).padStart(2, '0'); });
  const minutes = Array.from({ length: 60 }, function (_, i) { return String(i).padStart(2, '0'); });
  const days = Array.from({ length: 31 }, function (_, i) { return i + 1; });

  return '<div class="notice warn" id="tf-error" hidden></div>' +
    DF.field('名称', '<input class="inp" id="tf-name" maxlength="80" value="' + esc(trigger ? trigger.name : '') + '" placeholder="例如：工作日早晨" autocomplete="off">',
      { required: true, hint: '1–80 字；名称大小写不敏感，全表唯一' }) +
    DF.field('时区', '<select class="inp" id="tf-timezone">' + timeZoneChoices(tz) + '</select>',
      { required: true, hint: '按此时区解释下面的日期与时刻；默认取当前浏览器时区，必须由你确认或修改。' }) +
    DF.field('周期类型', '<select class="inp" id="tf-kind">' +
      RECURRENCE_KINDS.map(function (it) { return '<option value="' + esc(it.kind) + '"' + (it.kind === kind ? ' selected' : '') + '>' + esc(it.label) + '</option>'; }).join('') +
      '</select>', { required: true, hint: '本期只有定时器一种触发类型' }) +
    '<div class="tf-sub" data-when="once">' +
      DF.field('日期', '<input type="date" class="inp" id="tf-date" value="' + esc(rec.date || '') + '">', { required: true }) +
    '</div>' +
    '<div class="tf-sub" data-when="weekly biweekly">' +
      DF.field('星期', '<div class="tf-weekdays" id="tf-weekdays">' +
        WEEKDAYS.map(function (d) {
          return '<label class="tf-weekday"><input type="checkbox" data-weekday value="' + d.value + '"' +
            (selectedDays.indexOf(d.value) >= 0 ? ' checked' : '') + '> ' + esc(d.label) + '</label>';
        }).join('') + '</div>', { required: true, hint: '可多选；提交为 1=周一 … 7=周日，不重复' }) +
    '</div>' +
    '<div class="tf-sub" data-when="biweekly">' +
      DF.field('起始周日期', '<input type="date" class="inp" id="tf-anchor" value="' + esc(rec.anchorDate || '') + '">', { required: true }) +
    '</div>' +
    '<div class="tf-sub" data-when="monthly">' +
      DF.field('每月几日', '<select class="inp" id="tf-day">' +
        days.map(function (d) { return '<option value="' + d + '"' + (Number(rec.dayOfMonth) === d ? ' selected' : '') + '>' + d + ' 日</option>'; }).join('') +
        '</select>', { required: true }) +
    '</div>' +
    DF.field('时刻', '<div class="tf-time"><select class="inp" id="tf-hour">' +
      hours.map(function (h) { return '<option value="' + h + '"' + (h === hour ? ' selected' : '') + '>' + h + '</option>'; }).join('') +
      '</select><span>:</span><select class="inp" id="tf-minute">' +
      minutes.map(function (m) { return '<option value="' + m + '"' + (m === minute ? ' selected' : '') + '>' + m + '</option>'; }).join('') +
      '</select><span class="sub">24 小时制</span></div>', { required: true, hint: '按所选时区的本地时刻解释' }) +
    '<div class="tf-note hint" id="tf-note"></div>' +
    (trigger ? '' : '<label class="sched-check"><input type="checkbox" id="tf-enabled" checked> 创建后启用（默认启用）</label>');
}

function applyKind(bodyEl) {
  const kind = bodyEl.querySelector('#tf-kind').value;
  bodyEl.querySelectorAll('.tf-sub').forEach(function (el) {
    const when = (el.getAttribute('data-when') || '').split(' ');
    el.hidden = when.indexOf(kind) < 0;
  });
  const note = bodyEl.querySelector('#tf-note');
  const text = recurrenceNote({ kind: kind });
  note.textContent = text;
  note.hidden = !text;
}

function readTriggerForm(bodyEl) {
  const kind = bodyEl.querySelector('#tf-kind').value;
  const rec = { kind: kind, time: bodyEl.querySelector('#tf-hour').value + ':' + bodyEl.querySelector('#tf-minute').value };
  if (kind === 'once') rec.date = bodyEl.querySelector('#tf-date').value;
  if (kind === 'weekly' || kind === 'biweekly') {
    rec.weekdays = Array.from(bodyEl.querySelectorAll('[data-weekday]:checked')).map(function (el) { return Number(el.value); });
  }
  if (kind === 'biweekly') rec.anchorDate = bodyEl.querySelector('#tf-anchor').value;
  if (kind === 'monthly') rec.dayOfMonth = Number(bodyEl.querySelector('#tf-day').value);
  const out = {
    name: bodyEl.querySelector('#tf-name').value.trim(),
    config: { timezone: bodyEl.querySelector('#tf-timezone').value, recurrence: rec }
  };
  if (bodyEl.querySelector('#tf-enabled')) out.enabled = bodyEl.querySelector('#tf-enabled').checked;
  return out;
}

function validateTriggerForm(bodyEl) {
  const draft = readTriggerForm(bodyEl);
  const rec = draft.config.recurrence;
  if (!draft.name) return { message: '请填写名称', field: 'name', draft: draft };
  if (draft.name.length > 80) return { message: '名称不能超过 80 个字', field: 'name', draft: draft };
  if (!draft.config.timezone) return { message: '请选择时区', field: 'config.timezone', draft: draft };
  if (!rec.time || !/^\d{2}:\d{2}$/.test(rec.time)) return { message: '请选择时刻', field: 'config.recurrence.time', draft: draft };
  if (rec.kind === 'once' && !rec.date) return { message: '请选择日期', field: 'config.recurrence.date', draft: draft };
  if ((rec.kind === 'weekly' || rec.kind === 'biweekly') && !rec.weekdays.length) {
    return { message: '请至少选择一个星期', field: 'config.recurrence.weekdays', draft: draft };
  }
  if (rec.kind === 'biweekly' && !rec.anchorDate) return { message: '请选择起始周日期', field: 'config.recurrence.anchorDate', draft: draft };
  if (rec.kind === 'monthly' && !(rec.dayOfMonth >= 1 && rec.dayOfMonth <= 31)) return { message: '每月几日必须是 1–31', field: 'config.recurrence.dayOfMonth', draft: draft };
  return null;
}

function openTriggerForm(trigger) {
  const editing = Boolean(trigger);
  let okBtn = null;
  let busy = false;
  DF.modal.form({
    title: editing ? '编辑触发器' : '新建触发器',
    width: 620,
    body: triggerFormHtml(trigger),
    okText: editing ? '保存' : '创建',
    onMount(bodyEl, close, button) {
      okBtn = button;
      bodyEl.querySelector('#tf-kind').addEventListener('change', function () { applyKind(bodyEl); });
      applyKind(bodyEl);
    },
    onOk(bodyEl, close) {
      if (busy) return;
      bodyEl.querySelectorAll('.tf-invalid').forEach(function (el) { el.classList.remove('tf-invalid'); });
      const invalid = validateTriggerForm(bodyEl);
      if (invalid) { showFormError(bodyEl, invalid.message, invalid.field); return; }
      const draft = readTriggerForm(bodyEl);
      let payload;
      if (editing) {
        payload = {};
        if (draft.name !== trigger.name) payload.name = draft.name;
        const sameConfig = sameTimerConfig(trigger.config, draft.config);
        if (!sameConfig) payload.config = draft.config;
        if (!Object.keys(payload).length) { DF.toast('没有需要保存的更改', 'warn'); return; }
      } else {
        payload = { name: draft.name, type: 'timer', config: draft.config, enabled: draft.enabled === true };
      }
      busy = true;
      if (okBtn) okBtn.disabled = true;
      const request = editing ? data.updateTrigger(trigger.id, trigger.revision, payload) : data.createTrigger(payload);
      request.then(function () {
        busy = false;
        if (okBtn) okBtn.disabled = false;
        close();
        DF.toast(editing ? '触发器已保存' : '触发器已创建', 'ok');
        load(editing ? false : true);
      }).catch(function (err) {
        busy = false;
        if (okBtn) okBtn.disabled = false;
        if (err && err.status === 404) {
          close();
          DF.toast(errorText(err), 'err');
          load(false);
          return;
        }
        const fe = fieldError(err);
        const field = err.code === 'name_conflict' ? 'name' : (fe ? fe.field : null);
        showFormError(bodyEl, errorText(err), field);
      });
    }
  });
}

function editTrigger(id) {
  data.getTrigger(id).then(function (fresh) {
    openTriggerForm(fresh);
  }).catch(function (err) {
    DF.toast(errorText(err), 'err');
    load(false);
  });
}

function toggleTrigger(trigger) {
  const next = !trigger.enabled;
  const run = function () {
    data.setTriggerEnabled(trigger.id, trigger.revision, next).then(function () {
      DF.toast(next ? '触发器已启用' : '触发器已停用', 'ok');
      load(false);
    }).catch(function (err) { DF.toast(errorText(err), 'err'); });
  };
  if (next) { run(); return; }
  DF.modal.confirm({
    title: '停用触发器',
    html: '停用「' + esc(trigger.name) + '」后，所有绑定它的计划任务都不会再自动触发；<b>不会取消已有运行</b>。',
    okText: '停用',
    danger: false
  }).then(function (ok) { if (ok) run(); });
}

function deleteTrigger(trigger) {
  DF.modal.confirm({
    title: '删除触发器',
    danger: true,
    okText: '删除',
    html: '删除「' + esc(trigger.name) + '」？<br>仍被计划任务引用时不能删除，<b>停用的计划任务也算引用</b>。删除前需先解除或删除全部绑定任务。'
  }).then(function (ok) {
    if (!ok) return;
    data.deleteTrigger(trigger.id, trigger.revision).then(function () {
      DF.toast('已删除触发器', 'ok');
      load(false);
    }).catch(function (err) {
      if (!openReferenceConflict(err)) DF.toast(errorText(err), 'err');
    });
  });
}

function onBodyClick(e) {
  const el = e.target.closest('[data-act]');
  if (!el || !body.contains(el)) return;
  const act = el.getAttribute('data-act');
  const id = el.getAttribute('data-id');
  if (act === 'add') { openTriggerForm(null); return; }
  if (act === 'refresh' || act === 'retry') { load(false); return; }
  if (act === 'prev') { state.offset = Math.max(0, state.offset - state.limit); load(false); return; }
  if (act === 'next') { state.offset = state.offset + state.limit; load(false); return; }
  const trigger = id ? findTrigger(id) : null;
  if (!trigger) return;
  if (act === 'edit') editTrigger(trigger.id);
  if (act === 'toggle') toggleTrigger(trigger);
  if (act === 'delete') deleteTrigger(trigger);
}

function init() {
  body = DF.renderShell({
    pendingCount: 0,
    active: 'triggers',
    breadcrumb: [{ label: '运行与运营' }, { label: '触发器' }],
    title: '触发器',
    subtitle: '描述何时触发；一个触发器可绑定多个计划任务',
    actions: '<button class="btn primary" id="trg-add">' + icon('plus', 14) + '新建触发器</button>'
  });
  document.getElementById('trg-add').addEventListener('click', function () { openTriggerForm(null); });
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
