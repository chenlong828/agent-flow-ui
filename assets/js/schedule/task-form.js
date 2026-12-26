/**
 * 计划任务新建 / 编辑弹窗（列表页与详情页共用）
 *
 * 编辑必须传入通过 GET /scheduled-tasks/{id} 取到的 ScheduledTaskView（含完整
 * intentTemplate 与 revision）。提交时只 PATCH 变化的字段；不发送 enabled。
 */

import { DF } from '../ui.js';
import { createScheduleData, errorText, fieldError } from './data.js';
import {
  workspacePathError,
  intentTemplateError,
  intentByteLength,
  MAX_INTENT_BYTES,
  previewIntent
} from './model.js';
import { workspacePickerHtml, mountWorkspacePicker } from '../shared/workspace-picker.js';

const { esc } = DF;
const data = createScheduleData();

function optionHtml(value, label, selected) {
  return '<option value="' + esc(value) + '"' + (selected ? ' selected' : '') + '>' + esc(label) + '</option>';
}

function selectHtml(id, items, selected, placeholder, labelFn) {
  let html = '<select class="inp" id="' + id + '">' + optionHtml('', placeholder, !selected) +
    items.map(function (item) {
      return optionHtml(item.id, labelFn(item), item.id === selected);
    }).join('');
  if (selected && !items.some(function (item) { return item.id === selected; })) {
    html += optionHtml(selected, selected + '（未在当前列表中找到）', true);
  }
  return html + '</select>';
}

function disabledWarningHtml(triggerId, harnessId, triggers, harnesses) {
  const messages = [];
  const trigger = triggers.find(function (t) { return t.id === triggerId; });
  const harness = harnesses.find(function (h) { return h.id === harnessId; });
  if (trigger && trigger.enabled === false) messages.push('所选触发器当前已停用：保存后不会自动触发（任务仍可立即执行）。');
  if (harness && harness.enabled === false) messages.push('所选 Harness 当前已停用，触发时可能无法启动运行。');
  if (harness && !harness.clientId) messages.push('所选 Harness 尚未绑定执行节点，触发时可能无法启动运行。');
  return messages.map(function (m) { return '<div>' + esc(m) + '</div>'; }).join('');
}

function taskFormHtml(ctx) {
  const initial = ctx.initial;
  const triggers = ctx.triggers;
  const workflows = ctx.workflows;
  const harnesses = ctx.harnesses;
  return '<div class="notice warn stf-error" id="stf-error" hidden></div>' +
    DF.field('名称',
      '<input class="inp" id="stf-name" maxlength="80" value="' + esc(initial.name) + '" placeholder="给计划任务起一个名字" autocomplete="off">',
      { required: true, hint: '1–80 字；名称大小写不敏感且全局唯一' }) +
    DF.field('触发器',
      selectHtml('stf-trigger', triggers, initial.triggerId, '请选择触发器', function (t) {
        return t.name + (t.enabled === false ? '（已停用）' : '');
      }) +
        (triggers.length ? '' : '<div class="hint">还没有触发器：<a href="triggers.html">去「触发器」页创建</a></div>'),
      { required: true, hint: '一个计划任务只绑定一个触发器；一个触发器可绑定多个计划任务。' }) +
    DF.field('工作流',
      selectHtml('stf-workflow', workflows, initial.workflowId, '请选择工作流', function (w) { return w.name; }),
      { required: true, hint: '只保存工作流 ID；触发时使用当时的工作流。' }) +
    DF.field('Harness',
      selectHtml('stf-harness', harnesses, initial.harnessId, '请选择 Harness', function (h) {
        return h.name + (h.clientId ? ' · ' + h.clientId : ' · 未绑定执行节点') + (h.enabled === false ? ' · 已停用' : '');
      }),
      { required: true, hint: '执行节点；未绑定执行节点或已停用时仍可保存，但到点可能无法启动运行。' }) +
    DF.field('工作区路径',
      workspacePickerHtml('stf-ws', initial.workspacePath),
      { required: true, hint: '绝对路径；下拉可选当前 Harness 的已登记工作区或本机最近路径，也可手输。只校验路径形状，不检查目录存在性或 Harness 绑定一致性。' }) +
    DF.field('Intent 模板',
      '<div class="stf-macro-bar">' +
        '<span class="stf-macro-title">插入宏</span>' +
        [['{{date}}', '本地日期'], ['{{time}}', '本地时间'], ['{{datetime}}', '带偏移时间'], ['{{workspacePath}}', '工作区路径']].map(function (m) {
          return '<button type="button" class="stf-macro" data-macro="' + esc(m[0]) + '" title="' + esc(m[1]) + '">' + esc(m[0]) + '</button>';
        }).join('') +
      '</div>' +
      '<textarea class="inp mono stf-intent" id="stf-intent" rows="10" spellcheck="false" placeholder="输入意图模板，可用四个宏…">' + esc(ctx.template) + '</textarea>' +
      '<div class="stf-intent-meta"><span id="stf-bytes"></span><span class="sub">仅识别四个大小写敏感、无空格的宏；其他 {{...}} 原样保留。</span></div>' +
      '<details class="stf-preview" id="stf-preview-wrap"><summary>本地预览 <span class="sub">仅预览，最终以后端渲染为准</span></summary>' +
        '<div class="sub" id="stf-preview-zone"></div><pre id="stf-preview"></pre></details>',
      { required: true, hint: '原文保存，不在前端渲染后回写；UTF-8 字节数 ≤262144。最终以后端渲染为准。' }) +
    (ctx.editing ? '' : '<label class="sched-check"><input type="checkbox" id="stf-enabled"' + (initial.enabled ? ' checked' : '') + '> 创建后启用（默认启用）</label>') +
    '<div class="notice warn" id="stf-warn" hidden></div>';
}

function mountTaskFormBody(ctx, body, button) {
  ctx.okBtn = button;
  const triggerSel = body.querySelector('#stf-trigger');
  const harnessSel = body.querySelector('#stf-harness');
  const pathInput = body.querySelector('#stf-ws-path');
  const intent = body.querySelector('#stf-intent');
  const bytes = body.querySelector('#stf-bytes');
  const preview = body.querySelector('#stf-preview');
  const previewZone = body.querySelector('#stf-preview-zone');
  const warn = body.querySelector('#stf-warn');

  ctx.disposePicker = mountWorkspacePicker({
    body: body,
    harnesses: ctx.harnesses,
    harnessSelect: harnessSel,
    prefs: ctx.opts.prefs,
    prefix: 'stf-ws'
  });

  function selectedTrigger() {
    return ctx.triggers.find(function (t) { return t.id === triggerSel.value; });
  }

  function updateWarn() {
    const html = disabledWarningHtml(triggerSel.value, harnessSel.value, ctx.triggers, ctx.harnesses);
    warn.innerHTML = html;
    warn.hidden = !html;
  }

  function updateCount() {
    const n = intentByteLength(intent.value);
    bytes.textContent = n + ' / ' + MAX_INTENT_BYTES + ' 字节';
    bytes.classList.toggle('over', n > MAX_INTENT_BYTES);
  }

  function updatePreview() {
    const trigger = selectedTrigger();
    if (!trigger) {
      previewZone.textContent = '选择触发器后按其时区预览。';
      preview.textContent = '';
      return;
    }
    previewZone.textContent = '按触发器时区 ' + trigger.config.timezone + ' 预览（仅预览，最终以后端渲染为准）';
    preview.textContent = previewIntent(intent.value, {
      timeZone: trigger.config.timezone,
      at: new Date(),
      workspacePath: pathInput.value.trim()
    });
  }

  triggerSel.addEventListener('change', function () { updateWarn(); updatePreview(); });
  harnessSel.addEventListener('change', updateWarn);
  intent.addEventListener('input', function () { updateCount(); if (body.querySelector('#stf-preview-wrap').open) updatePreview(); });
  pathInput.addEventListener('input', function () { if (body.querySelector('#stf-preview-wrap').open) updatePreview(); });
  body.querySelector('#stf-preview-wrap').addEventListener('toggle', updatePreview);

  body.querySelectorAll('.stf-macro').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const text = btn.getAttribute('data-macro') || '';
      const start = intent.selectionStart == null ? intent.value.length : intent.selectionStart;
      const end = intent.selectionEnd == null ? intent.value.length : intent.selectionEnd;
      intent.value = intent.value.slice(0, start) + text + intent.value.slice(end);
      intent.selectionStart = intent.selectionEnd = start + text.length;
      intent.focus();
      updateCount();
      if (body.querySelector('#stf-preview-wrap').open) updatePreview();
    });
  });

  updateWarn();
  updateCount();
}

function showTaskFormError(body, message, selector) {
  const box = body.querySelector('#stf-error');
  box.textContent = message;
  box.hidden = false;
  if (selector) {
    const el = body.querySelector(selector);
    if (el) {
      el.focus();
      if (el.classList) el.classList.add('stf-invalid');
    }
  }
}

function readTaskDraft(body) {
  return {
    name: body.querySelector('#stf-name').value.trim(),
    triggerId: body.querySelector('#stf-trigger').value,
    workflowId: body.querySelector('#stf-workflow').value,
    harnessId: body.querySelector('#stf-harness').value,
    workspacePath: body.querySelector('#stf-ws-path').value.trim(),
    intentTemplate: body.querySelector('#stf-intent').value
  };
}

function validateTaskDraft(draft) {
  if (!draft.name) return { message: '请填写名称', selector: '#stf-name' };
  if (draft.name.length > 80) return { message: '名称不能超过 80 个字', selector: '#stf-name' };
  if (!draft.triggerId) return { message: '请选择触发器', selector: '#stf-trigger' };
  if (!draft.workflowId) return { message: '请选择工作流', selector: '#stf-workflow' };
  if (!draft.harnessId) return { message: '请选择 Harness', selector: '#stf-harness' };
  const pathProblem = workspacePathError(draft.workspacePath);
  if (pathProblem) return { message: pathProblem, selector: '#stf-ws-path' };
  const intentProblem = intentTemplateError(draft.intentTemplate);
  if (intentProblem) return { message: intentProblem, selector: '#stf-intent' };
  return null;
}

function submitTaskForm(ctx, body, close) {
  if (ctx.busy) return;
  body.querySelectorAll('.stf-invalid').forEach(function (el) { el.classList.remove('stf-invalid'); });
  const draft = readTaskDraft(body);
  const invalid = validateTaskDraft(draft);
  if (invalid) { showTaskFormError(body, invalid.message, invalid.selector); return; }

  let payload = draft;
  if (ctx.editing) {
    payload = {};
    Object.keys(draft).forEach(function (key) {
      if (draft[key] !== ctx.task[key]) payload[key] = draft[key];
    });
    if (!Object.keys(payload).length) {
      DF.toast('没有需要保存的更改', 'warn');
      return;
    }
  } else {
    payload = Object.assign({}, draft, { enabled: body.querySelector('#stf-enabled').checked });
  }

  ctx.busy = true;
  if (ctx.okBtn) ctx.okBtn.disabled = true;
  const request = ctx.editing
    ? data.updateTask(ctx.task.id, ctx.task.revision, payload)
    : data.createTask(payload);
  request.then(function (result) {
    ctx.busy = false;
    if (ctx.okBtn) ctx.okBtn.disabled = false;
    close();
    DF.toast(ctx.editing ? '计划任务已保存' : '计划任务已创建', 'ok');
    if (ctx.opts.onSaved) ctx.opts.onSaved(result);
  }).catch(function (err) {
    ctx.busy = false;
    if (ctx.okBtn) ctx.okBtn.disabled = false;
    if (err && err.status === 404) {
      close();
      DF.toast(errorText(err), 'err');
      if (ctx.opts.onSaved) ctx.opts.onSaved();
      return;
    }
    const field = err.code === 'name_conflict' ? { field: 'name' } : fieldError(err);
    const selectors = {
      name: '#stf-name', triggerId: '#stf-trigger', workflowId: '#stf-workflow',
      harnessId: '#stf-harness', workspacePath: '#stf-ws-path', intentTemplate: '#stf-intent'
    };
    showTaskFormError(body, errorText(err), field ? selectors[field.field] : null);
  });
}

/**
 * @param {{task:object|null, triggers:Array, workflows:Array, harnesses:Array,
 *          prefs:object, onSaved:function}} opts
 */
export function openTaskForm(opts) {
  opts = opts || {};
  const task = opts.task || null;
  const editing = Boolean(task);
  const triggers = opts.triggers || [];
  const workflows = opts.workflows || [];
  const harnesses = opts.harnesses || [];
  const initial = {
    name: editing ? task.name : '',
    triggerId: editing ? task.triggerId : (triggers.length === 1 ? triggers[0].id : ''),
    workflowId: editing ? task.workflowId : '',
    harnessId: editing ? task.harnessId : '',
    workspacePath: editing ? task.workspacePath : '',
    enabled: editing ? task.enabled : true
  };
  const ctx = {
    opts: opts, task: task, editing: editing, triggers: triggers, workflows: workflows,
    harnesses: harnesses, initial: initial, template: editing ? (task.intentTemplate || '') : '',
    disposePicker: null, okBtn: null, busy: false
  };
  DF.modal.form({
    title: editing ? '编辑计划任务' : '新建计划任务',
    width: 760,
    body: taskFormHtml(ctx),
    okText: editing ? '保存' : '创建',
    onMount(body, _close, button) { mountTaskFormBody(ctx, body, button); },
    onOk(body, close) { submitTaskForm(ctx, body, close); },
    onClose() {
      if (ctx.disposePicker) { ctx.disposePicker(); ctx.disposePicker = null; }
    }
  });
}
