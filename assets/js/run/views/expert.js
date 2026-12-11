/**
 * CMP-run-expert（CMP-instances 内部只读视图）
 *
 * 节点弹层「专家」Tab：专家卡、按装配顺序的 Skill 列表、本次运行的最初请求，
 * 以及默认折叠的「调试 · 节点提示词」（按 visit / 下发时间列出编排侧实际下发的 prompt）。
 * 只读：Skill 打开共享面板的 readOnly 查看态；不编辑、不重跑、不导出。
 */

import { DF } from '../../ui.js';
import { errorText } from '../data.js';
import { renderMarkdown } from '../../shared/markdown.js';

const { esc, icon, tag } = DF;

const STATE_TEXT = { queued: '排队中', dispatched: '执行中', done: '已完成' };

function fmtDateTime(iso) {
  const ms = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(ms)) return '—';
  const d = new Date(ms);
  const p = function (n) { return String(n).padStart(2, '0'); };
  return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

function shortId(id) {
  return id ? String(id).slice(0, 8) : '—';
}

function shellHTML() {
  return '<div class="rx">' +
    '<div class="rx-card" data-role="expert"></div>' +
    '<section class="rx-sec">' +
      '<div class="rx-sec-h"><b>Skill 组合</b><span class="sub" data-role="skill-meta"></span></div>' +
      '<div data-role="skills"></div>' +
    '</section>' +
    '<section class="rx-sec">' +
      '<div class="rx-sec-h"><b>最初请求</b><span class="sub">启动时冻结，start 节点写入 intent.md 的同一份原文</span></div>' +
      '<div data-role="intent"></div>' +
    '</section>' +
    '<details class="rx-debug" data-role="debug">' +
      '<summary>调试 · 节点提示词 <span class="sub" data-role="debug-meta"></span></summary>' +
      '<div class="rx-debug-body" data-role="prompts"></div>' +
    '</details>' +
  '</div>';
}

function createContext(container, opts) {
  opts = opts || {};
  const state = {
    expertId: opts.expertId || null,
    expertName: typeof opts.expertName === 'string' ? opts.expertName.trim() : '',
    intentMarkdown: typeof opts.intentMarkdown === 'string' ? opts.intentMarkdown : null,
    visitCount: Number(opts.visitCount) || 0,
    expert: null,
    expertLoading: false,
    expertError: null,
    prompts: null,
    promptsLoading: false,
    promptsError: null,
    expertSeq: 0,
    promptSeq: 0,
    unmounted: false
  };
  container.innerHTML = shellHTML();
  return {
    container: container,
    opts: opts,
    state: state,
    els: {
      expert: container.querySelector('[data-role="expert"]'),
      skillMeta: container.querySelector('[data-role="skill-meta"]'),
      skills: container.querySelector('[data-role="skills"]'),
      intent: container.querySelector('[data-role="intent"]'),
      debug: container.querySelector('[data-role="debug"]'),
      debugMeta: container.querySelector('[data-role="debug-meta"]'),
      prompts: container.querySelector('[data-role="prompts"]')
    }
  };
}

function expertNameOf(ctx) {
  if (ctx.state.expert && ctx.state.expert.name) return ctx.state.expert.name;
  return ctx.state.expertName || '';
}

function skillListHTML(expert) {
  const skills = expert && Array.isArray(expert.skills) ? expert.skills : [];
  if (!skills.length) return '<div class="rx-empty">该专家未装配 Skill</div>';
  return '<div class="rx-skills">' + skills.map(function (skill, index) {
    return '<button type="button" class="rx-skill" data-skill="' + esc(skill.id) + '"' +
      ' title="查看 Skill · ' + esc(skill.name || skill.id) + '">' +
      '<span class="rx-skill-i">' + (index + 1) + '</span>' +
      '<span class="rx-skill-main">' +
        '<span class="rx-skill-name">' + esc(skill.name || skill.id) +
          (skill.categoryLabel ? tag(skill.categoryLabel, 'gray') : '') + '</span>' +
        (skill.description ? '<span class="rx-skill-desc">' + esc(skill.description) + '</span>' : '') +
      '</span>' +
      '<span class="rx-skill-go">' + icon('book', 14) + '查看</span>' +
    '</button>';
  }).join('') + '</div>';
}

function expertCardHTML(ctx) {
  const state = ctx.state;
  const name = expertNameOf(ctx);
  if (state.expertLoading && !state.expert) {
    return '<div class="rx-card-h"><span class="rx-dot" style="background:#cbd5e1"></span><b>' +
      esc(name || '正在读取专家…') + '</b><span class="sub">加载中…</span></div>';
  }
  if (state.expertError) {
    const notFound = state.expertError.status === 404;
    return '<div class="rx-card-h"><span class="rx-dot" style="background:#cbd5e1"></span><b>' +
      esc(name || '专家') + '</b>' + tag(notFound ? '专家已删除' : '专家信息不可用', notFound ? 'gray' : 'red') + '</div>' +
      '<div class="rx-note">' + (notFound
        ? '专家已删除或当前不可访问；Skill 组合无法读取。运行快照中的专家名保留。'
        : esc(errorText(state.expertError)) + ' <button type="button" class="btn sm" data-act="retry-expert">重试</button>') +
      '</div>';
  }
  if (!state.expertId) {
    return '<div class="rx-card-h"><span class="rx-dot" style="background:#cbd5e1"></span><b>' +
      esc(name || '未记录专家') + '</b>' + tag('无绑定', 'gray') + '</div>' +
      '<div class="rx-note">该节点没有绑定专家，或运行快照未记录 expertId；无法读取 Skill 组合。</div>';
  }
  const expert = state.expert;
  if (!expert) return '<div class="rx-card-h"><b>' + esc(name || '专家') + '</b></div>';
  const persona = Array.isArray(expert.persona) && expert.persona.length
    ? expert.persona.map(function (item) { return '<span class="rx-chip">' + esc(item) + '</span>'; }).join('')
    : '<span class="sub">—</span>';
  return '<div class="rx-card-h">' +
      '<span class="rx-dot" style="background:' + esc(expert.color || '#64748b') + '"></span>' +
      '<b>' + esc(expert.name) + '</b>' +
      (expert.enabled === false ? tag('已停用', 'amber') : '') +
      '<span class="sub">Skill ×' + esc(expert.skillCount == null ? (expert.skills || []).length : expert.skillCount) + '</span>' +
    '</div>' +
    (expert.role ? '<div class="rx-role">' + esc(expert.role) + '</div>' : '') +
    '<div class="rx-persona">性格：' + persona + '</div>' +
    (expert.duty
      ? '<details class="rx-duty"><summary>职责范围</summary><div class="md-body">' + renderMarkdown(expert.duty) + '</div></details>'
      : '');
}

function renderExpert(ctx) {
  const state = ctx.state;
  ctx.els.expert.innerHTML = expertCardHTML(ctx);
  ctx.els.skills.innerHTML = state.expert
    ? skillListHTML(state.expert)
    : state.expertError
      ? '<div class="rx-empty">Skill 组合不可用</div>'
      : state.expertLoading
        ? '<div class="rx-empty">正在加载 Skill 组合…</div>'
        : '<div class="rx-empty">' + (state.expertId ? '展开重试后读取 Skill 组合' : '无可读取的 Skill 组合') + '</div>';
  ctx.els.skillMeta.textContent = state.expert && Array.isArray(state.expert.skills)
    ? state.expert.skills.length + ' 个 · 按装配顺序'
    : '';
}

function renderIntent(ctx) {
  const value = ctx.state.intentMarkdown;
  if (value === null) {
    ctx.els.intent.innerHTML = '<div class="rx-note">当前后端未返回最初请求（旧后端或旧运行记录）。</div>';
    return;
  }
  if (!value.trim()) {
    ctx.els.intent.innerHTML = '<div class="rx-empty">本次运行的最初请求为空。</div>';
    return;
  }
  ctx.els.intent.innerHTML = '<div class="md-body rx-intent">' + renderMarkdown(value) + '</div>';
}

function promptItemsHTML(items) {
  const bar = '<div class="rx-debug-bar"><span class="sub">编排侧实际下发的原文，按轮次与下发时间排列；不截断。</span>' +
    '<button type="button" class="btn sm" data-act="refresh-prompts">' + icon('refresh', 12) + '刷新</button></div>';
  if (!items.length) return bar + '<div class="rx-empty">该节点尚未下发过提示词（confirm 节点或未派发节点）。</div>';
  const perVisit = Object.create(null);
  return bar + '<div class="rx-prompts">' + items.map(function (item, index) {
      perVisit[item.visit] = (perVisit[item.visit] || 0) + 1;
      const nth = perVisit[item.visit];
      const meta = 'attempt ' + esc(String(item.attempt)) + ' · ' + esc(STATE_TEXT[item.state] || item.state) +
        ' · ' + esc(fmtDateTime(item.createdAt));
      return '<div class="rx-prompt">' +
        '<div class="rx-prompt-h">' +
          '<b>第 ' + esc(String(item.visit)) + ' 轮 · 第 ' + nth + ' 次下发</b>' +
          '<span class="rx-prompt-meta">' + meta + '</span>' +
          '<span class="mono rx-prompt-task" title="' + esc(item.taskId) + '">' + esc(shortId(item.taskId)) + '</span>' +
          '<button type="button" class="btn sm" data-copy="' + index + '">' + icon('copy', 12) + '复制</button>' +
        '</div>' +
        '<pre class="rx-prompt-body">' + esc(item.prompt || '') + '</pre>' +
      '</div>';
    }).join('') + '</div>';
}

function renderPrompts(ctx) {
  const state = ctx.state;
  if (state.promptsLoading) {
    ctx.els.debugMeta.textContent = '加载中…';
    ctx.els.prompts.innerHTML = '<div class="rx-empty">正在读取节点提示词…</div>';
    return;
  }
  if (state.promptsError) {
    ctx.els.debugMeta.textContent = '加载失败';
    ctx.els.prompts.innerHTML = '<div class="rx-note">' + esc(errorText(state.promptsError)) +
      ' <button type="button" class="btn sm" data-act="retry-prompts">重试</button></div>';
    return;
  }
  if (state.prompts === null) {
    ctx.els.debugMeta.textContent = state.visitCount > 1 ? '共 ' + state.visitCount + ' 轮 · 展开加载' : '展开加载';
    ctx.els.prompts.innerHTML = '<div class="rx-empty">展开后读取该节点历次下发的提示词。</div>';
    return;
  }
  ctx.els.debugMeta.textContent = state.prompts.length + ' 条 · ' + state.visitCount + ' 轮';
  ctx.els.prompts.innerHTML = promptItemsHTML(state.prompts);
}

function scrollDebug(ctx) {
  if (!ctx.els.debug.open) return;
  ctx.els.debug.scrollIntoView({ block: 'nearest' });
}

function loadExpert(ctx) {
  const state = ctx.state;
  if (!state.expertId) { renderExpert(ctx); return; }
  const seq = ++state.expertSeq;
  state.expertLoading = true;
  state.expertError = null;
  renderExpert(ctx);
  Promise.resolve(ctx.opts.loadExpert ? ctx.opts.loadExpert(state.expertId) : null)
    .then(function (expert) {
      if (state.unmounted || seq !== state.expertSeq) return;
      state.expert = expert || null;
      state.expertLoading = false;
      renderExpert(ctx);
    })
    .catch(function (err) {
      if (state.unmounted || seq !== state.expertSeq) return;
      state.expertLoading = false;
      state.expertError = err || { message: '专家详情加载失败' };
      renderExpert(ctx);
    });
}

function loadPrompts(ctx) {
  const state = ctx.state;
  if (!ctx.opts.loadPrompts || state.promptsLoading) return;
  const seq = ++state.promptSeq;
  state.promptsLoading = true;
  state.promptsError = null;
  renderPrompts(ctx);
  Promise.resolve(ctx.opts.loadPrompts())
    .then(function (page) {
      if (state.unmounted || seq !== state.promptSeq) return;
      const items = page && Array.isArray(page.items) ? page.items.slice() : [];
      items.sort(function (a, b) {
        if (a.visit !== b.visit) return a.visit - b.visit;
        return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
      });
      state.prompts = items;
      state.promptsLoading = false;
      renderPrompts(ctx);
      scrollDebug(ctx);
    })
    .catch(function (err) {
      if (state.unmounted || seq !== state.promptSeq) return;
      state.promptsLoading = false;
      state.promptsError = err || { message: '节点提示词加载失败' };
      renderPrompts(ctx);
      scrollDebug(ctx);
    });
}

function openSkill(ctx, id) {
  if (!id) return;
  if (typeof ctx.opts.openSkill !== 'function') { DF.toast('Skill 面板不可用', 'err'); return; }
  ctx.opts.openSkill(id);
}

function bindEvents(ctx) {
  const state = ctx.state;
  ctx.container.addEventListener('click', function (e) {
    if (e.target.closest('[data-act="retry-expert"]')) { loadExpert(ctx); return; }
    if (e.target.closest('[data-act="retry-prompts"]')) { loadPrompts(ctx); return; }
    if (e.target.closest('[data-act="refresh-prompts"]')) { loadPrompts(ctx); return; }
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      const index = Number(copy.dataset.copy);
      const item = state.prompts && state.prompts[index];
      if (item) DF.copyText(item.prompt || '');
      return;
    }
    const skill = e.target.closest('[data-skill]');
    if (skill) openSkill(ctx, skill.dataset.skill);
  });
  ctx.els.debug.addEventListener('toggle', function () {
    if (!ctx.els.debug.open) return;
    if (state.prompts !== null) { scrollDebug(ctx); return; }
    if (!state.promptsLoading) loadPrompts(ctx);
  });
}

export function mountRunExpert(container, opts) {
  const ctx = createContext(container, opts);
  bindEvents(ctx);
  renderIntent(ctx);
  renderPrompts(ctx);
  loadExpert(ctx);
  return {
    unmount: function () {
      ctx.state.unmounted = true;
      ctx.state.expertSeq++;
      ctx.state.promptSeq++;
      container.innerHTML = '';
    },
    setVisitCount: function (count) {
      ctx.state.visitCount = Number(count) || 0;
      renderPrompts(ctx);
    }
  };
}
