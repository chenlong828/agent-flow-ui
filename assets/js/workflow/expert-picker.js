/**
 * 专家绑定视图与选择弹层（工作流编辑器）
 *
 * 只负责「节点绑定专家」这一块的视图与局部交互：不发请求、不碰工作流图。
 * 专家详情由调用方注入 loadDetail，选中结果以 Promise 回传，写回 node.expertId 由页面负责。
 * 数据契约：列表项来自 `GET /experts`（id/name/color/role/persona/enabled），
 *          详情来自 `GET /experts/{id}`（duty/skills[]）。
 */

import { DF } from '../ui.js';
import { renderMarkdown } from '../shared/markdown.js';

const { esc, icon, tag } = DF;

function firstChar(name) {
  const text = String(name || '').trim();
  return text ? text.charAt(0) : '？';
}

function dotOf(expert) {
  return '<span class="expert-dot" style="background:' + esc(expert.color || '#64748b') + '">' + esc(firstChar(expert.name)) + '</span>';
}

/** 属性弹层里的专家卡片：已绑定 / 未绑定 / 不在当前列表 / 列表加载失败。 */
export function expertCard(expert, opts) {
  const o = opts || {};
  if (o.loadError) {
    return '<div class="xcard xcard-err">' + icon('warn', 14) +
      '<span class="xcard-err-t">' + esc(o.loadError) + '</span>' +
      '<button class="btn sm" id="if-expert-retry">重试</button></div>';
  }
  if (!expert) {
    const missing = !!o.missingId;
    const title = missing ? '专家不在当前列表' : '未绑定专家';
    const sub = missing ? '已绑定的专家 id：' + o.missingId : (o.requires ? '该节点类型必须绑定专家' : '');
    return '<div class="xcard ' + (missing ? 'xcard-warn' : 'xcard-empty') + '">' +
      '<div class="xcard-main"><div class="xcard-name">' + title + '</div>' +
      (sub ? '<div class="xcard-role" title="' + esc(sub) + '">' + esc(sub) + '</div>' : '') + '</div>' +
      '<button class="btn' + (missing ? ' sm' : ' primary sm') + '" id="if-expert-pick">' +
      (missing ? '重新选择' : '选择专家') + '</button></div>';
  }
  return '<div class="xcard">' + dotOf(expert) +
    '<div class="xcard-main"><div class="xcard-name">' + esc(expert.name) +
    (expert.enabled === false ? tag('已停用', 'amber') : '') + '</div>' +
    '<div class="xcard-role" title="' + esc(expert.role || '') + '">' + esc(expert.role || '未填写角色定位') + '</div></div>' +
    '<button class="btn sm" id="if-expert-pick">更换</button></div>';
}

function rowHtml(expert, st) {
  const marks = (expert.enabled === false ? tag('已停用', 'amber') : '') +
    (expert.id === st.currentId ? tag('当前', 'blue') : '');
  return '<button type="button" class="xp-row' + (expert.id === st.selectedId ? ' on' : '') + '"' +
    ' role="option" aria-selected="' + (expert.id === st.selectedId) + '" data-xp-id="' + esc(expert.id) + '">' +
    dotOf(expert) +
    '<span class="xp-row-main"><span class="xp-row-name">' + esc(expert.name) + marks + '</span>' +
    '<span class="xp-row-role">' + esc(expert.role || '未填写角色定位') + '</span></span></button>';
}

function personaHtml(expert) {
  const list = expert.persona || [];
  if (!list.length) return '';
  return '<div class="xp-d-sec"><div class="t">性格</div><div class="chips">' +
    list.map(function (p) { return '<span class="chip">' + esc(p) + '</span>'; }).join('') + '</div></div>';
}

function dutyHtml(detail) {
  if (!detail.duty) return '<div class="xp-d-sec"><div class="t">职责</div><div class="xp-d-none">未填写职责描述</div></div>';
  return '<div class="xp-d-sec"><div class="t">职责</div><div class="xp-md">' + renderMarkdown(detail.duty) + '</div></div>';
}

function skillsHtml(detail) {
  const list = detail.skills || [];
  const rows = list.length
    ? list.map(function (s) {
      return '<div class="xp-d-skill"><div class="n">' + esc(s.name) + (s.categoryLabel ? tag(s.categoryLabel, 'gray') : '') + '</div>' +
        (s.description ? '<div class="d">' + esc(s.description) + '</div>' : '') + '</div>';
    }).join('')
    : '<div class="xp-d-none">未组合 Skill</div>';
  return '<div class="xp-d-sec"><div class="t">技能组合（' + list.length + '）</div>' + rows + '</div>';
}

function detailHtml(s) {
  const st = s.st;
  const expert = st.selectedId ? s.byId.get(st.selectedId) : null;
  if (!expert) return '<div class="xp-empty">从左侧选择一位专家，查看职责与技能组合</div>';
  const head = '<div class="xp-d-head">' + dotOf(expert) +
    '<div class="xp-d-head-main"><div class="xp-d-name">' + esc(expert.name) +
    (expert.enabled === false ? tag('已停用', 'amber') : '') + '</div>' +
    '<div class="xp-d-role">' + esc(expert.role || '未填写角色定位') + '</div></div></div>';
  if (st.detailErr) {
    return head + '<div class="xp-d-err">' + icon('warn', 14) +
      '<span>专家详情加载失败：' + esc(st.detailErr) + '</span>' +
      '<button class="btn sm" id="xp-retry">重试</button></div>';
  }
  if (!st.detail) return head + '<div class="xp-empty">正在加载专家详情…</div>';
  return head + personaHtml(expert) + dutyHtml(st.detail) + skillsHtml(st.detail);
}

function shellHtml() {
  return '<div class="xp-search">' + DF.searchBox('xp-q', '搜索名称 / 角色定位 / 性格；↑↓ 切换，Enter 绑定') + '</div>' +
    '<div class="xp-cols"><div class="xp-list" id="xp-list" role="listbox" aria-label="专家列表"></div>' +
    '<div class="xp-detail" id="xp-detail"></div></div>';
}

function requestErrorText(err) {
  if (!err) return '未知错误';
  if (err.status === 404) return '专家不存在或已删除';
  return err.message || ('请求失败（' + (err.status || '网络错误') + '）');
}

/** 弹层内状态：列表项、当前选择、详情与请求序号；els 保存挂载后的 DOM 引用。 */
function newSession(opt) {
  const experts = (opt.experts || []).slice();
  const byId = new Map(experts.map(function (e) { return [e.id, e]; }));
  return {
    o: opt,
    experts: experts,
    byId: byId,
    cache: new Map(),
    els: { modal: null, body: null },
    st: {
      currentId: opt.currentId || null,
      query: '',
      selectedId: byId.has(opt.currentId) ? opt.currentId : null,
      detail: null,
      detailErr: '',
      detailSeq: 0
    },
    handle: null,
    chosenId: null,
    closed: false,
    settle: null
  };
}

function visible(s) {
  const q = s.st.query.toLowerCase();
  if (!q) return s.experts;
  return s.experts.filter(function (e) {
    return [e.name, e.role].concat(e.persona || []).join(' ').toLowerCase().indexOf(q) >= 0;
  });
}

function paintList(s) {
  const host = s.els.body && s.els.body.querySelector('#xp-list');
  if (!host) return;
  if (!s.experts.length) {
    host.innerHTML = '<div class="xp-empty">还没有可用专家。<a href="experts.html" target="_blank" rel="noopener">去专家管理创建</a></div>';
    return;
  }
  const list = visible(s);
  if (!list.length) {
    host.innerHTML = '<div class="xp-empty">没有匹配「' + esc(s.st.query) + '」的专家</div>';
    return;
  }
  host.innerHTML = list.map(function (e) { return rowHtml(e, s.st); }).join('');
}

function paintDetail(s) {
  const host = s.els.body && s.els.body.querySelector('#xp-detail');
  if (host) host.innerHTML = detailHtml(s);
}

function paintFoot(s) {
  const ok = s.els.modal && s.els.modal.querySelector('#xp-ok');
  if (ok) ok.disabled = !s.st.selectedId;
}

function loadDetail(s, expertId) {
  s.st.detailSeq += 1;
  const seq = s.st.detailSeq;
  if (!expertId) { s.st.detail = null; s.st.detailErr = ''; paintDetail(s); return; }
  if (s.cache.has(expertId)) {
    s.st.detail = s.cache.get(expertId);
    s.st.detailErr = '';
    paintDetail(s);
    return;
  }
  s.st.detail = null;
  s.st.detailErr = '';
  paintDetail(s);
  Promise.resolve(s.o.loadDetail(expertId)).then(function (dto) {
    if (seq !== s.st.detailSeq || s.closed) return;
    s.cache.set(expertId, dto);
    s.st.detail = dto;
    paintDetail(s);
  }, function (err) {
    if (seq !== s.st.detailSeq || s.closed) return;
    s.st.detailErr = requestErrorText(err);
    paintDetail(s);
  });
}

function selectExpert(s, expertId) {
  s.st.selectedId = expertId;
  paintList(s);
  paintFoot(s);
  loadDetail(s, expertId);
}

function moveSelection(s, step) {
  const list = visible(s);
  if (!list.length) return;
  const idx = list.findIndex(function (e) { return e.id === s.st.selectedId; });
  const next = idx < 0 ? (step > 0 ? 0 : list.length - 1) : Math.max(0, Math.min(list.length - 1, idx + step));
  selectExpert(s, list[next].id);
}

function confirmPick(s) {
  if (!s.st.selectedId) return;
  s.chosenId = s.st.selectedId;
  if (s.handle) s.handle.close();
}

function onKeyDown(s, ev) {
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault();
    moveSelection(s, ev.key === 'ArrowDown' ? 1 : -1);
  } else if (ev.key === 'Enter' && ev.target && ev.target.id === 'xp-q') {
    ev.preventDefault();
    confirmPick(s);
  }
}

function bindPicker(s) {
  const q = s.els.body.querySelector('#xp-q');
  q.oninput = function () {
    s.st.query = q.value.trim();
    /* 选中项被搜索过滤掉时同步清空：避免「看不见的选中项」还能被确认绑定 */
    if (s.st.selectedId && !visible(s).some(function (e) { return e.id === s.st.selectedId; })) {
      s.st.selectedId = null;
      s.st.detail = null;
      s.st.detailErr = '';
      s.st.detailSeq += 1;
      paintDetail(s);
      paintFoot(s);
    }
    paintList(s);
  };
  s.els.body.querySelector('#xp-list').onclick = function (ev) {
    const row = ev.target.closest('[data-xp-id]');
    if (row) selectExpert(s, row.getAttribute('data-xp-id'));
  };
  s.els.body.querySelector('#xp-detail').onclick = function (ev) {
    if (ev.target.closest('#xp-retry')) loadDetail(s, s.st.selectedId);
  };
  s.els.modal.querySelector('#xp-ok').onclick = function () { confirmPick(s); };
  s.els.modal.querySelector('#xp-cancel').onclick = function () { if (s.handle) s.handle.close(); };
  s.els.modal.addEventListener('keydown', function (ev) { onKeyDown(s, ev); });
}

function finish(s) {
  if (s.closed) return;
  s.closed = true;
  if (s.settle) s.settle(s.chosenId);
}

/**
 * 打开专家选择弹层。
 * @param {{experts: Array, currentId?: string|null, loadDetail: function(string): Promise}} opt
 * @returns {Promise<string|null>} 选中并确认的专家 id；取消/关闭为 null
 */
export function openExpertPicker(opt) {
  const s = newSession(opt || {});
  const picked = new Promise(function (resolve) { s.settle = resolve; });
  s.handle = DF.modal.open({
    title: '选择专家',
    width: 900,
    height: 640,
    closeOnEsc: true,
    body: shellHtml(),
    footer: '<button class="btn" id="xp-cancel">取消</button>' +
      '<button class="btn primary" id="xp-ok" disabled>' + icon('check', 14) + '绑定此专家</button>',
    onMount: function (body) {
      s.els.body = body;
      s.els.modal = body.closest('.modal');
      body.classList.add('xp-body');
      bindPicker(s);
      paintList(s);
      paintDetail(s);
      paintFoot(s);
      if (s.st.selectedId) loadDetail(s, s.st.selectedId);
      const q = body.querySelector('#xp-q');
      if (q) q.focus();
    },
    onClose: function () { finish(s); }
  });
  return picked;
}
