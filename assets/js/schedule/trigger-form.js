/**
 * 触发器新建 / 编辑弹窗与字段校验（触发器列表页、触发器详情页共用）
 */
import { DF } from '../ui.js';
import { createScheduleData, errorText, fieldError } from './data.js';
import { RECURRENCE_KINDS, WEEKDAYS, recurrenceNote, sameTimerConfig } from './model.js';
import { browserTimeZone, timeZoneOptionsHtml } from './timezones.js';

const { esc } = DF;
const data = createScheduleData();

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
    DF.field('时区', '<select class="inp" id="tf-timezone">' + timeZoneOptionsHtml(tz) + '</select>',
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

export function openTriggerForm(trigger, opts) {
  opts = opts || {};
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
        if (opts.onSaved) opts.onSaved(editing ? 'edit' : 'create');
      }).catch(function (err) {
        busy = false;
        if (okBtn) okBtn.disabled = false;
        if (err && err.status === 404) {
          close();
          DF.toast(errorText(err), 'err');
          if (opts.onSaved) opts.onSaved('missing');
          return;
        }
        const fe = fieldError(err);
        const field = err.code === 'name_conflict' ? 'name' : (fe ? fe.field : null);
        showFormError(bodyEl, errorText(err), field);
      });
    }
  });
}
