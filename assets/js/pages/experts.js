/**
 * AgentFlow 原型 · 专家管理 · 列表页 + 详情弹窗
 * 数据契约: API（assets/js/api.js）——页面状态只保存 B1 DTO，渲染直接读 DTO。
 * 规格: docs/design/components/experts/spec.md（卡片列表 / 五区详情 / 新建弹窗 / 空态）
 */

import { DF } from '../ui.js';
import { API } from '../api.js';
import { SKPM } from './skill-panel-modal.js';
import { createWorkflowData } from '../workflow/data.js';
import { mountMarkdown, destroyMarkdown } from '../shared/markdown-editor.js';
import { renderMarkdown } from '../shared/markdown.js';


  var PALETTE = ['#2563eb', '#7c3aed', '#16a34a', '#ea580c', '#0d9488', '#dc2626', '#4f46e5', '#0ea5e9'];
  var CAT_COLOR = { '编码': 'blue', '检索': 'teal', '审视': 'orange', '测试': 'green' };

  /* 列表状态：items 直接保存 ExpertListItem / ExpertDetail DTO */
  var state = {
    items: [], loading: true, error: null, q: '', status: 'all',
    workflows: [], wfIds: [], wfLoading: false, wfError: ''
  };
  var wfData = createWorkflowData();
  var body = null;
  var listSeq = 0;
  var busy = {};
  /* 工作流整体包（API-59/API-60）：一次一条工作流导出，导入一次一个 zip。 */
  var BUNDLE_MAX_BYTES = 512 * 1024 * 1024;
  var bundleBusy = false;

  /* 详情运行态：d.dto 为 ExpertDetail DTO；d.draft 仅为编辑草稿（由 DTO 派生） */
  var d = null;
  var dSeq = 0;
  var pickerRestoring = false;

  /* ========== 数据辅助 ========== */
  /* API 在无 fetch 的环境会同步抛错：转成 rejection 走统一错误态，不吞错。 */
  function apiCall(fn) {
    try { return fn(); } catch (err) { return Promise.reject(err); }
  }

  function findItem(id) {
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].id === id) return state.items[i];
    }
    return null;
  }

  function replaceItem(dto) {
    if (!dto) return;
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].id === dto.id) { state.items[i] = dto; return; }
    }
    state.items.push(dto);
  }

  function dropItem(id) {
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].id === id) { state.items.splice(i, 1); return; }
    }
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    return state.items.filter(function (e) {
      if (state.status === 'on' && !e.enabled) return false;
      if (state.status === 'off' && e.enabled) return false;
      if (!q) return true;
      return (e.name || '').toLowerCase().indexOf(q) > -1 || (e.role || '').toLowerCase().indexOf(q) > -1;
    });
  }

  function categoryColor(s) {
    return CAT_COLOR[s.categoryLabel] || CAT_COLOR[s.categoryCode] || 'gray';
  }

  function categoryLabel(s) {
    return s.categoryLabel || s.categoryCode || 'Skill';
  }

  /* ========== 流程筛选 ========== */
  function wfName(id) {
    for (var i = 0; i < state.workflows.length; i++) {
      if (state.workflows[i].id === id) return state.workflows[i].name;
    }
    return '未知流程';
  }

  function wfButtonHtml() {
    var n = state.wfIds.length;
    var label = n ? '流程：' + wfName(state.wfIds[0]) + (n > 1 ? ' +' + (n - 1) : '') : '流程：全部';
    var disabled = state.wfLoading || !!state.wfError || !state.workflows.length;
    return '<button class="btn" id="ex-wf-btn"' + (disabled ? ' disabled' : '') +
        ' title="' + DF.esc(state.wfError || (state.wfLoading ? '正在加载流程…' : '只显示所选流程节点绑定过的专家')) + '">' +
        DF.esc(label) + '</button>' +
      (n ? '<button class="btn sm" id="ex-wf-clear">清除流程筛选</button>' : '') +
      (state.wfError ? '<span class="ex-sub" id="ex-wf-err">' + DF.esc(state.wfError) + '，暂时无法按流程筛选</span>' : '');
  }

  function render() {
    body.innerHTML =
      '<div class="toolbar">' +
        DF.searchBox('ex-q', '搜索专家名称 / 角色定位', state.q) +
        '<select class="inp" id="ex-status" style="width:110px">' +
          '<option value="all"' + (state.status === 'all' ? ' selected' : '') + '>全部状态</option>' +
          '<option value="on"' + (state.status === 'on' ? ' selected' : '') + '>启用</option>' +
          '<option value="off"' + (state.status === 'off' ? ' selected' : '') + '>停用</option>' +
        '</select>' +
        wfButtonHtml() +
      '</div>' +
      '<div id="ex-grid"></div>';
    document.getElementById('ex-q').addEventListener('input', function (e) {
      state.q = e.target.value;
      renderGrid();
    });
    document.getElementById('ex-status').addEventListener('change', function (e) {
      state.status = e.target.value;
      renderGrid();
    });
    var wfBtn = document.getElementById('ex-wf-btn');
    if (wfBtn) wfBtn.onclick = openWorkflowFilter;
    var wfClear = document.getElementById('ex-wf-clear');
    if (wfClear) wfClear.onclick = function () { applyWorkflowFilter([]); };
    renderGrid();
  }

  /* 勾选弹窗：不勾选 = 全部；允许清空（与 DF.modal.picker 的「至少选一项」不同） */
  function openWorkflowFilter() {
    if (state.wfError || state.wfLoading || !state.workflows.length) return;
    var rows = state.workflows.map(function (w) {
      var checked = state.wfIds.indexOf(w.id) > -1;
      return '<label class="df-pick-row"><input type="checkbox" value="' + DF.esc(w.id) + '"' + (checked ? ' checked' : '') + '>' +
        '<span style="font-weight:600;font-size:13px">' + DF.esc(w.name) + '</span></label>';
    }).join('');
    DF.modal.form({
      title: '按流程筛选专家',
      width: 540,
      body: '<div class="hint" style="margin-bottom:8px">只显示所选流程节点绑定过的专家；多个流程取并集，不勾选 = 全部专家。</div>' + rows,
      okText: '应用',
      onOk: function (b, close) {
        var ids = Array.prototype.map.call(b.querySelectorAll('input[type="checkbox"]:checked'), function (el) { return el.value; });
        close();
        applyWorkflowFilter(ids);
      }
    });
  }

  function applyWorkflowFilter(ids) {
    state.wfIds = (ids || []).slice();
    var q = state.wfIds.map(function (id) { return 'workflowId=' + encodeURIComponent(id); }).join('&');
    try { history.replaceState(null, '', 'experts.html' + (q ? '?' + q : '')); } catch { /* file:// 等环境忽略 */ }
    render();
    loadExperts();
  }

  function loadWorkflows() {
    state.wfLoading = true;
    state.wfError = '';
    syncBundleButtons();
    apiCall(function () { return wfData.list({ limit: 200 }); }).then(function (page) {
      state.workflows = ((page && page.items) || []).map(function (w) { return { id: w.id, name: w.name }; });
      state.wfLoading = false;
      render();
      syncBundleButtons();
    }, function () {
      state.wfLoading = false;
      state.wfError = '流程列表加载失败';
      render();
      syncBundleButtons();
    });
  }

  /* 导出依赖流程列表：加载中/失败/为空时禁用，导入不受影响。 */
  function syncBundleButtons() {
    var btn = document.getElementById('ex-export');
    if (!btn) return;
    var disabled = state.wfLoading || !!state.wfError || !state.workflows.length;
    btn.disabled = disabled;
    btn.title = state.wfError ? '流程列表加载失败，暂时无法导出'
      : state.wfLoading ? '正在加载流程列表…'
      : !state.workflows.length ? '没有可导出的工作流'
      : '选择一条工作流，导出其专家与 Skill 整体包';
  }

  function renderGrid() {
    var grid = document.getElementById('ex-grid');
    if (!grid) return;
    if (state.error) {
      grid.innerHTML = DF.empty({
        icon: 'warn', iconSize: 36, title: API.errorText(state.error),
        action: { id: 'ex-retry', act: 'retry', label: '重试', icon: 'refresh' }
      });
      var retry = grid.querySelector('[data-act="retry"]');
      if (retry) retry.onclick = loadExperts;
      return;
    }
    if (state.loading && !state.items.length) {
      grid.innerHTML = DF.empty({ icon: 'user', iconSize: 36, title: '正在加载专家…' });
      return;
    }
    if (!state.items.length) {
      if (state.wfIds.length) {
        grid.innerHTML = DF.empty({
          icon: 'file', iconSize: 36, title: '所选流程下没有绑定专家',
          action: { id: 'ex-wf-empty-clear', label: '清除流程筛选', icon: 'x' }
        });
        var clearBtn = grid.querySelector('#ex-wf-empty-clear');
        if (clearBtn) clearBtn.onclick = function () { applyWorkflowFilter([]); };
        return;
      }
      grid.innerHTML = emptyHtml('注册第一位专家，组合 Skill 形成执行角色', true);
      bindEmpty(grid);
      return;
    }
    var list = filtered();
    if (!list.length) {
      grid.innerHTML = emptyHtml('未找到匹配的专家', false);
      return;
    }
    grid.innerHTML = '<div class="card-grid">' + list.map(cardHtml).join('') + '</div>';
    bindGrid(grid);
  }

  function emptyHtml(msg, withNew) {
    return DF.empty({
      icon: 'user', iconSize: 36, title: msg,
      action: withNew ? { id: 'ex-empty-new', label: '新建专家', icon: 'plus', primary: true } : null
    });
  }

  function bindEmpty(grid) {
    var btn = grid.querySelector('#ex-empty-new');
    if (btn) btn.onclick = openNewModal;
  }

  function cardHtml(e) {
    var skills = e.skills || [];
    var shown = skills.slice(0, 3);
    var count = e.skillCount || 0;
    var more = count - shown.length;
    var color = e.color || '#64748b';
    return '<div class="item-card" data-id="' + DF.esc(e.id) + '">' +
      '<div class="ic-head">' +
        '<span class="expert-dot" style="background:' + DF.esc(color) + '">' + DF.esc(String(e.name || '？').charAt(0)) + '</span>' +
        '<span class="ic-title">' + DF.esc(e.name) + '</span>' +
        '<span style="margin-left:auto">' + DF.tag(e.enabled ? '启用' : '停用', e.enabled ? 'green' : 'gray') + '</span>' +
      '</div>' +
      '<div class="ic-desc" title="' + DF.esc(e.role) + '">' + DF.esc(e.role || '—') + '</div>' +
      '<div class="chips">' + (e.persona || []).map(function (p) {
        return '<span class="tag gray">' + DF.esc(p) + '</span>';
      }).join('') + '</div>' +
      '<div class="chips">' +
        (count > 0 ? '<span class="chip" style="color:var(--t-3)">Skill</span>' : '<span class="ex-sub">未组合 Skill</span>') +
        shown.map(function (s) {
          return '<span class="chip ex-skill" data-anchor="skill" title="' + DF.esc(s.name) + '">' + DF.esc(s.name) + '</span>';
        }).join('') +
        (more > 0 ? '<span class="chip ex-skill" data-anchor="skill" title="共 ' + count + ' 个 Skill">+' + more + '</span>' : '') +
      '</div>' +
      '<div class="ex-sub" title="Skill 数取 DTO skillCount；引用数来自 refCount，B1 未提供引用方明细">Skill ×' + count +
        ' · 引用 ' + (e.refCount || 0) + ' 处</div>' +
      '<div class="ic-foot">' +
        '<button class="btn sm" data-act="detail">详情</button>' +
        '<span style="margin-left:auto;display:inline-flex;align-items:center;gap:8px">' +
          '<span class="ex-sub">' + (e.enabled ? '启用中' : '已停用') + '</span>' +
          '<label class="switch" title="' + (e.enabled ? '点击停用' : '点击启用') + '">' +
            '<input type="checkbox" data-act="toggle"' + (e.enabled ? ' checked' : '') + '><i></i></label>' +
        '</span>' +
      '</div>' +
    '</div>';
  }

  function bindGrid(grid) {
    grid.onclick = function (ev) {
      var card = ev.target.closest('.item-card');
      if (!card) return;
      var id = card.getAttribute('data-id');
      if (ev.target.closest('.ex-skill')) { openDrawer(id, { anchor: 'skill' }); return; }
      if (ev.target.closest('[data-act="detail"]')) { openDrawer(id); return; }
    };
    grid.onchange = function (ev) {
      if (ev.target.getAttribute && ev.target.getAttribute('data-act') === 'toggle') {
        var card = ev.target.closest('.item-card');
        if (card) toggleExpert(card.getAttribute('data-id'));
      }
    };
  }

  /* ========== 列表加载 ========== */
  function loadExperts() {
    var seq = ++listSeq;
    state.loading = true;
    state.error = null;
    renderGrid();
    var query = { limit: 200 };
    if (state.wfIds.length) query.workflowId = state.wfIds.slice();
    apiCall(function () { return API.list('expert', query); }).then(function (page) {
      if (seq !== listSeq) return;
      state.items = (page && page.items) || [];
      state.loading = false;
      renderGrid();
    }, function (err) {
      if (seq !== listSeq) return;
      state.loading = false;
      state.error = err;
      renderGrid();
    });
  }

  /* ========== 启用/停用 ========== */
  function toggleExpert(id) {
    var item = findItem(id);
    if (!item) { renderGrid(); return; }
    if (busy[id]) { renderGrid(); return; }
    var next = !item.enabled;
    if (!next) {
      DF.modal.confirm({
        title: '停用专家',
        message: '确定停用专家「' + item.name + '」？停用后引用该专家的节点将无法调度。',
        danger: true,
        okText: '停用'
      }).then(function (ok) {
        if (!ok) { renderGrid(); return; }
        applyToggle(id, false);
      });
      return;
    }
    applyToggle(id, true);
  }

  function applyToggle(id, enabled) {
    var item = findItem(id);
    if (!item) return;
    busy[id] = true;
    var rev = API.revision('expert', id);
    apiCall(function () { return API.setEnabled('expert', id, enabled, rev); }).then(function (dto) {
      delete busy[id];
      replaceItem(dto);
      renderGrid();
      DF.toast((enabled ? '已启用「' : '已停用「') + dto.name + '」', enabled ? 'ok' : 'warn');
    }, function (err) {
      delete busy[id];
      renderGrid();
      DF.toast('操作失败：' + API.errorText(err), 'err');
      if (err && (err.status === 409 || err.status === 404 || err.status === 428)) loadExperts();
    });
  }

  /* 职责范围是 Markdown：查看态用共享渲染器，编辑态用共享 Milkdown 适配层（与 Skill 正文同一入口） */
  var dutyEditor = null;
  var dutySeq = 0;

  function destroyDutyEditor() {
    dutySeq++;
    if (dutyEditor) { destroyMarkdown(dutyEditor); dutyEditor = null; }
  }

  function mountDutyEditor() {
    var cur = d;
    var el = cur && cur.bodyEl ? cur.bodyEl.querySelector('#ex-duty-editor') : null;
    if (!el || !cur.edit || !cur.draft) return;
    destroyDutyEditor();
    var token = dutySeq;
    mountMarkdown(el, {
      markdown: cur.draft.duty || '',
      editable: true,
      onChange: function (md) {
        if (!d || d !== cur || !d.draft) return;
        d.draft.duty = md;
      }
    }).then(function (handle) {
      if (token !== dutySeq) { destroyMarkdown(handle); return; }
      dutyEditor = handle;
    }).catch(function (err) {
      if (token !== dutySeq) return;
      el.innerHTML = '<div class="notice">' + DF.icon('warn', 14) +
        '<span>职责编辑器初始化失败：' + DF.esc(err && err.message ? err.message : '未知错误') + '</span></div>';
    });
  }

  /* ========== 详情弹窗（查看/编辑） ========== */
  function openDrawer(id, opts) {
    opts = opts || {};
    var st = {
      id: id, dto: null, loading: true, error: null,
      edit: !!opts.edit, draft: null, seq: ++dSeq, anchor: opts.anchor || null, bodyEl: null
    };
    d = st;
    showDrawer(st);
    loadDetail(st);
  }

  function showDrawer(st) {
    d = st;
    st.bodyEl = null;
    var initial = st.loading
      ? loadingBodyHtml()
      : (st.error ? detailErrorHtml() : drawerBodyHtml());
    DF.modal.open({
      title: '专家详情' + (st.dto ? ' · ' + st.dto.name : ''),
      width: '80vw',
      height: '90vh',
      resizable: true,
      body: initial,
      footer: drawerFooterHtml(),
      onMount: function (b) {
        st.bodyEl = b;
        bindDrawerBody(b);
        // 关闭 Skill 弹层后恢复专家弹层时不会重新拉详情，这里补挂职责编辑器
        if (st.edit && st.dto && !st.loading && !st.error) mountDutyEditor();
        var modalEl = b.closest('.modal');
        var foot = modalEl ? modalEl.querySelector('.d-foot') : null;
        if (foot) bindFooter(foot);
      },
      onClose: function () { destroyDutyEditor(); if (d === st) d = null; }
    });
  }

  function loadDetail(st) {
    var seq = st.seq;
    apiCall(function () { return API.get('expert', st.id); }).then(function (dto) {
      if (d !== st || st.seq !== seq) return;
      st.dto = dto;
      st.loading = false;
      st.error = null;
      if (st.edit) snapshotDraft(st);
      updateDetailTitle();
      refreshDrawer();
      if (st.anchor === 'skill') { scrollToSkill(); st.anchor = null; }
    }, function (err) {
      if (d !== st || st.seq !== seq) return;
      st.loading = false;
      st.error = err;
      updateDetailTitle();
      refreshDrawer();
    });
  }

  function reloadDetail() {
    if (!d) return;
    var st = d;
    st.loading = true;
    st.error = null;
    st.edit = false;
    st.draft = null;
    st.seq = ++dSeq;
    refreshDrawer();
    loadDetail(st);
  }

  function updateDetailTitle() {
    var head = document.querySelector('.modal .d-head');
    if (!head) return;
    var title = '专家详情' + (d && d.dto ? ' · ' + d.dto.name : '');
    var node = head.firstChild;
    if (node && node.nodeType === 3) node.nodeValue = title;
  }

  function scrollToSkill() {
    var el = document.getElementById('ex-sec-skill');
    if (!el) return;
    el.classList.add('ex-flash');
    setTimeout(function () { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 80);
  }

  function loadingBodyHtml() {
    return '<div class="ex-sub" style="padding:24px 0">正在加载专家详情…</div>';
  }

  function detailErrorHtml() {
    return '<div class="notice">' + DF.icon('warn', 14) +
        '<span>加载专家详情失败：' + DF.esc(API.errorText(d && d.error)) + '</span></div>' +
      '<div style="margin-top:12px"><button class="btn" id="ex-dretry" data-act="retry">' +
        DF.icon('refresh', 14) + '重试</button></div>';
  }

  function refreshDrawer() {
    if (!d || !d.bodyEl) return;
    destroyDutyEditor();
    d.bodyEl.innerHTML = d.loading
      ? loadingBodyHtml()
      : (d.error ? detailErrorHtml() : drawerBodyHtml());
    bindDrawerBody(d.bodyEl);
    if (d.edit && !d.loading && !d.error) mountDutyEditor();
    var modalEl = d.bodyEl.closest('.modal');
    var foot = modalEl ? modalEl.querySelector('.d-foot') : null;
    if (foot) {
      foot.innerHTML = drawerFooterHtml();
      bindFooter(foot);
    }
  }

  function drawerFooterHtml() {
    if (!d || d.loading || d.error || !d.dto) {
      return '<button class="btn" id="ex-dclose">关闭</button>';
    }
    if (d.edit) {
      return '<button class="btn" id="ex-cancel">取消</button>' +
        '<button class="btn primary" id="ex-save">保存</button>';
    }
    return '<button class="btn danger" id="ex-delete">' + DF.icon('trash', 14) + '删除</button>' +
      '<button class="btn" id="ex-dclose">关闭</button>' +
      '<button class="btn primary" id="ex-edit">' + DF.icon('edit', 14) + '编辑</button>';
  }

  function bindFooter(foot) {
    if (!foot) return;
    var edit = foot.querySelector('#ex-edit');
    if (edit) edit.onclick = enterEdit;
    var dc = foot.querySelector('#ex-dclose');
    if (dc) dc.onclick = function () { DF.modal.close(); };
    var cancel = foot.querySelector('#ex-cancel');
    if (cancel) cancel.onclick = function () {
      if (!d || !d.dto) return;
      d.edit = false;
      d.draft = null;
      refreshDrawer();
    };
    var save = foot.querySelector('#ex-save');
    if (save) save.onclick = saveDraft;
    var del = foot.querySelector('#ex-delete');
    if (del) del.onclick = deleteExpert;
  }

  function enterEdit() {
    if (!d || !d.dto) return;
    d.edit = true;
    snapshotDraft(d);
    refreshDrawer();
  }

  /* 编辑草稿从详情 DTO 派生；装配顺序取自 skills[].id / tools[].id */
  function snapshotDraft(st) {
    var dto = st.dto;
    if (!dto) return;
    st.draft = {
      name: dto.name || '',
      color: dto.color || PALETTE[0],
      role: dto.role || '',
      duty: dto.duty || '',
      persona: (dto.persona || []).slice(),
      skills: (dto.skills || []).map(function (s) {
        return {
          id: s.id, name: s.name,
          categoryCode: s.categoryCode, categoryLabel: s.categoryLabel,
          description: s.description
        };
      })
    };
  }

  function drawerBodyHtml() {
    var dto = d.dto;
    var edit = d.edit;
    var src = edit ? d.draft : dto;
    var refCount = dto.refCount || 0;
    var h = '';
    h += '<div class="notice">' + DF.icon('warn', 14) +
      '<span>专家 = 固定人格与职责（Markdown）+ 按任务组合的 Skill；评审专家绑定到评审节点时承担独立否决视角，不是独立实体。</span></div>';
    h += '<div class="kv" style="margin-bottom:2px"><span class="k">状态</span><span style="display:flex;align-items:center;gap:8px">' +
      DF.tag(dto.enabled ? '启用' : '停用', dto.enabled ? 'green' : 'gray') +
      '<span class="ex-sub">被引用 ' + refCount + ' 处 · B1 未提供引用方明细</span></span></div>';
    h += '<div class="kv" style="margin-bottom:2px"><span class="k">角色定位</span><span class="ex-pre">' + DF.esc(dto.role || '—') + '</span></div>';

    /* ① 角色描述 */
    h += '<div class="section-title" id="ex-sec-role">① 角色描述<span class="line"></span></div>';
    if (edit) {
      h += '<div class="field"><label>职责范围</label>' +
        '<div class="ex-md-editor sk-md-body" id="ex-duty-editor"></div>' +
        '<div class="hint">Markdown；建议按「主要职责 / 技能配合顺序 / 重点验证顺序 / 对承担任务的解读」四节写。</div></div>';
      h += '<div class="field"><label>性格描述</label><div class="chips">' + personaChipsEdit(src.persona) + '</div></div>';
    } else {
      h += '<div class="kv"><span class="k">职责范围</span><div class="ex-md sk-md-body" id="ex-duty-view">' +
        (String(src.duty || '').trim() ? renderMarkdown(src.duty) : '<span class="ex-sub">—</span>') + '</div></div>';
      h += '<div class="kv" style="margin-top:8px"><span class="k">性格描述</span><span><span class="chips" style="display:inline-flex">' +
        (src.persona || []).map(function (p) {
          return '<span class="tag gray">' + DF.esc(p) + '</span>';
        }).join('') +
        (!(src.persona || []).length ? '<span class="ex-sub">—</span>' : '') + '</span></span></div>';
    }

    /* ② Skill 组合（有序） */
    h += '<div class="section-title ex-sec" id="ex-sec-skill">② Skill 组合<span class="line"></span>' +
      (edit ? '<button class="btn sm" data-act="skill-add">' + DF.icon('plus', 12) + '从 Skill 库添加</button>' : '') + '</div>';
    var skills = src.skills || [];
    if (!skills.length) {
      h += '<div class="ex-sub" style="margin-bottom:6px">尚未组合 Skill' + (edit ? '，可从 Skill 库添加' : '') + '。</div>';
    }
    skills.forEach(function (s, i) {
      h += '<div class="ex-skill-item" data-sopen="' + DF.esc(s.id) + '" title="点击查看 / 编辑 Skill 全文">' +
        '<span class="ex-idx">' + (i + 1) + '</span>' +
        '<div style="flex:1;min-width:0"><div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">' +
          '<b style="font-size:13px">' + DF.esc(s.name) + '</b>' + DF.tag(categoryLabel(s), categoryColor(s)) + '</div>' +
          '<div class="ex-sum" title="' + DF.esc(s.description || '') + '">' + DF.esc(s.description || '') + '</div></div>' +
        (edit ? '' : '<span class="ex-skill-open-hint">查看 ›</span>') +
        (edit
          ? '<button class="ex-move" data-smove="up" data-sid="' + DF.esc(s.id) + '" title="上移"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
            '<button class="ex-move" data-smove="down" data-sid="' + DF.esc(s.id) + '" title="下移"' + (i === skills.length - 1 ? ' disabled' : '') + '>↓</button>' +
            '<i class="ex-x" data-sremove="' + DF.esc(s.id) + '" title="移除">×</i>'
          : '') +
        '</div>';
    });

    return h;
  }

  /* 专家弹层里的 Skill 行 → 打开共享 Skill 面板弹层（查看/编辑/保存同一套实现） */
  function openSkillPanelModal(sid) {
    var cur = d;
    if (!cur || !sid) return;
    SKPM.open({
      id: sid,
      onSaved: function (skill) { patchSkillSummary(cur, skill); },
      onClose: function () {
        // Skill 弹层关闭后回到专家详情弹层；专家草稿在 d.draft 里，不丢
        if (cur && d !== cur) showDrawer(cur);
      }
    });
  }

  /* Skill 保存后只回填摘要字段，不覆盖专家草稿的其他输入 */
  function patchSkillSummary(cur, skill) {
    if (!cur || !skill) return;
    function patch(list) {
      (list || []).forEach(function (s) {
        if (s.id !== skill.id) return;
        s.name = skill.name;
        s.description = skill.description;
        s.categoryCode = skill.categoryCode;
        s.categoryLabel = skill.categoryLabel;
        s.enabled = skill.enabled;
      });
    }
    if (cur.dto) patch(cur.dto.skills);
    if (cur.draft) patch(cur.draft.skills);
    state.items.forEach(function (it) { if (it.id === cur.id) patch(it.skills); });
    renderGrid();
  }

  function personaChipsEdit(list) {
    return (list || []).map(function (p) {
      return '<span class="chip">' + DF.esc(p) + '<i class="x" data-pdel="' + DF.esc(p) + '" title="移除">×</i></span>';
    }).join('') +
      '<span style="display:inline-flex;gap:6px;align-items:center">' +
        '<input class="inp inp-sm" id="ex-persona-inp" placeholder="添加性格词，回车确认" style="width:160px">' +
        '<button class="btn sm" data-act="persona-add">添加</button></span>';
  }

  function bindDrawerBody(b) {
    // 职责范围是 Markdown 编辑器，输入同步走 mountDutyEditor 的 onChange，这里只处理纯文本字段
    b.oninput = function () {};
    b.onclick = function (ev) {
      if (!d) return;
      var t = ev.target;
      if (t.closest('#ex-dretry') || t.closest('[data-act="retry"]')) { reloadDetail(); return; }
      // 查看态与编辑态都可点 Skill 行打开全文弹层；上移/下移/移除按钮在下面先命中
      if (!t.closest('[data-smove]') && !t.closest('[data-sremove]')) {
        var openRow = t.closest('[data-sopen]');
        if (openRow) { openSkillPanelModal(openRow.getAttribute('data-sopen')); return; }
      }
      if (!d.edit || !d.draft) return;
      var pdel = t.closest('[data-pdel]');
      if (pdel) {
        var v = pdel.getAttribute('data-pdel');
        d.draft.persona = d.draft.persona.filter(function (x) { return x !== v; });
        refreshDrawer();
        return;
      }
      if (t.closest('[data-act="persona-add"]')) { addPersona(b); return; }
      var sm = t.closest('[data-smove]');
      if (sm) { moveSkill(sm.getAttribute('data-smove'), sm.getAttribute('data-sid')); return; }
      var srm = t.closest('[data-sremove]');
      if (srm) {
        var sid = srm.getAttribute('data-sremove');
        d.draft.skills = d.draft.skills.filter(function (s) { return s.id !== sid; });
        refreshDrawer();
        return;
      }
      if (t.closest('[data-act="skill-add"]')) { openSkillPicker(); return; }
    };
    b.onkeydown = function (ev) {
      if (d && d.edit && d.draft && ev.target.id === 'ex-persona-inp' && ev.key === 'Enter') {
        ev.preventDefault();
        addPersona(b);
      }
    };
  }

  function addPersona(b) {
    if (!d || !d.draft) return;
    var inp = b.querySelector('#ex-persona-inp');
    if (!inp) return;
    var v = (inp.value || '').trim();
    if (!v) { DF.toast('请输入性格词', 'warn'); return; }
    if (d.draft.persona.indexOf(v) > -1) { DF.toast('性格词已存在', 'warn'); return; }
    d.draft.persona.push(v);
    refreshDrawer();
    var ni = d.bodyEl ? d.bodyEl.querySelector('#ex-persona-inp') : null;
    if (ni) ni.focus();
  }

  function moveSkill(dir, sid) {
    if (!d || !d.draft) return;
    var arr = d.draft.skills;
    var ids = arr.map(function (s) { return s.id; });
    var i = ids.indexOf(sid);
    var j = dir === 'up' ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= arr.length) return;
    arr.splice(j, 0, arr.splice(i, 1)[0]);
    refreshDrawer();
  }

  function saveDraft() {
    if (!d || !d.dto || !d.draft) return;
    var st = d;
    var dto = st.dto;
    var rev = dto.revision != null ? dto.revision : API.revision('expert', st.id);
    // 后端已把 skillOrder/verifyOrder/notes 合并进 duty；tools/refs/toolIds 过渡期接受但忽略：只提交新结构
    var body = {
      name: st.draft.name,
      color: st.draft.color,
      role: st.draft.role,
      persona: st.draft.persona.slice(),
      duty: st.draft.duty,
      skillIds: st.draft.skills.map(function (s) { return s.id; })
    };
    var modalEl = st.bodyEl ? st.bodyEl.closest('.modal') : null;
    var saveBtn = modalEl ? modalEl.querySelector('#ex-save') : null;
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '保存中…'; }
    apiCall(function () { return API.patch('expert', st.id, body, rev); }).then(function (saved) {
      replaceItem(saved);
      renderGrid();
      if (d !== st) {
        DF.toast('已保存专家「' + saved.name + '」', 'ok');
        return;
      }
      st.dto = saved;
      st.edit = false;
      st.draft = null;
      refreshDrawer();
      DF.toast('已保存专家「' + saved.name + '」', 'ok');
    }, function (err) {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = '保存'; }
      DF.toast('保存失败：' + API.errorText(err), 'err');
      if (err && (err.status === 409 || err.status === 428 || err.status === 404)) reloadDetail();
    });
  }

  function deleteExpert() {
    if (!d || !d.dto) return;
    var dto = d.dto;
    var id = dto.id;
    var rev = API.revision('expert', id);
    if (rev == null) rev = dto.revision;
    DF.modal.confirm({
      title: '删除专家',
      message: '确定删除专家「' + dto.name + '」？该操作不可恢复。被当前工作流或未结束的运行引用时不能删除。',
      danger: true,
      okText: '删除'
    }).then(function (ok) {
      if (!ok) { openDrawer(id); return; }
      apiCall(function () { return API.remove('expert', id, rev); }).then(function () {
        dropItem(id);
        renderGrid();
        DF.toast('已删除专家「' + dto.name + '」', 'ok');
      }, function (err) {
        DF.toast('删除失败：' + API.errorText(err), 'err');
        loadExperts();
      });
    });
  }

  /* ========== 挑选弹窗（DF.modal.form + 复选行；关闭后恢复详情弹窗） ========== */
  function openPickerDialog(opt) {
    var cur = d;
    if (!cur || !cur.edit || !cur.draft) return;
    var rows = opt.items.map(function (it) {
      return '<label class="df-pick-row"><input type="checkbox" value="' + DF.esc(it.id) + '">' +
        '<span' + (it.mono ? ' class="mono"' : '') + ' style="font-weight:600;font-size:13px">' + DF.esc(it.name) + '</span>' +
        (it.tag ? DF.tag(it.tag, it.tagColor) : '') +
        '<span class="df-pick-sum" title="' + DF.esc(it.description || '') + '">' + DF.esc(it.description || '') + '</span></label>';
    }).join('');
    DF.modal.form({
      title: opt.title,
      width: 540,
      body: '<div>' + rows + '</div>',
      okText: opt.okText || '添加所选',
      onOk: function (b, close) {
        var boxes = b.querySelectorAll('input[type="checkbox"]:checked');
        var ids = [];
        for (var i = 0; i < boxes.length; i++) ids.push(boxes[i].value);
        if (!ids.length) { DF.toast(opt.noneText || '请先勾选要添加的项', 'warn'); return; }
        var picked = opt.items.filter(function (it) { return ids.indexOf(it.id) >= 0; });
        opt.onPick(picked);
        close();
      },
      onClose: function () {
        if (pickerRestoring) return;
        pickerRestoring = true;
        if (cur) showDrawer(cur);
        pickerRestoring = false;
      }
    });
  }

  function openSkillPicker() {
    if (!d || !d.edit || !d.draft) return;
    var cur = d;
    apiCall(function () { return API.list('skill', { limit: 200 }); }).then(function (page) {
      if (d !== cur || !cur.edit || !cur.draft) return;
      var taken = {};
      cur.draft.skills.forEach(function (s) { taken[s.id] = true; });
      var items = ((page && page.items) || []).filter(function (s) {
        return !taken[s.id];
      }).map(function (s) {
        return {
          id: s.id, name: s.name,
          tag: categoryLabel(s), tagColor: categoryColor(s),
          description: s.description || '',
          categoryCode: s.categoryCode, categoryLabel: s.categoryLabel
        };
      });
      if (!items.length) { DF.toast('Skill 库中的 Skill 均已加入', 'warn'); return; }
      openPickerDialog({
        title: '从 Skill 库添加',
        items: items,
        noneText: '请先勾选要添加的 Skill',
        onPick: function (picked) {
          picked.forEach(function (it) {
            cur.draft.skills.push({
              id: it.id, name: it.name,
              categoryCode: it.categoryCode, categoryLabel: it.categoryLabel,
              description: it.description
            });
          });
          DF.toast('已添加 ' + picked.length + ' 个 Skill', 'ok');
        }
      });
    }, function (err) {
      DF.toast('加载 Skill 库失败：' + API.errorText(err), 'err');
    });
  }

  /* ========== 工作流整体包：按工作流导出 / 导入专家与 Skill ========== */
  function bundleErrorText(err) {
    if (!err) return '操作失败';
    if (err.status === 0) return '无法连接后端，请检查 BFF 服务';
    if (err.status === 404) return '工作流不存在或已被删除，请刷新列表';
    if (err.status === 409) return err.message || '名称冲突，请改名后重试';
    if (err.status === 413) {
      var d = err.details || {};
      var limit = d.limit ? String(d.limit) : '';
      var value = d.limitValue != null ? String(d.limitValue) : '';
      return '整体包超过限额' + (limit ? '（' + limit + (value ? ' ' + value : '') + '）' : '');
    }
    if (err.status === 415) return '上传方式不支持，请通过浏览器文件选择上传 zip';
    if (err.status === 503) return '服务暂不可用，请稍后重试';
    if (err.status === 500) return err.message || '服务内部错误，可重试或联系维护者';
    return err.message || ('操作失败（HTTP ' + err.status + '）');
  }

  function bundleIssuesHtml(err) {
    var issues = (err && err.issues) || (err && err.details && err.details.issues) || [];
    if (!issues.length) return '';
    return '<div class="warn-box" style="margin-top:10px"><b>具体问题</b><ul>' +
      issues.map(function (it) {
        var path = it.path || it.field || '';
        return '<li>' + (path ? DF.esc(path) + '：' : '') + DF.esc(it.message || it.code || '不合法') + '</li>';
      }).join('') + '</ul></div>';
  }

  /* 导出：一次选一条工作流；包内批量包含图、专家与 Skill。 */
  function openExportBundle() {
    if (state.wfError || state.wfLoading || !state.workflows.length) {
      DF.toast(state.wfError ? '流程列表加载失败，暂时无法导出' : '没有可导出的工作流', 'warn');
      return;
    }
    var preselected = state.wfIds.length === 1 && wfName(state.wfIds[0]) !== '未知流程'
      ? state.wfIds[0] : state.workflows[0].id;
    var options = state.workflows.map(function (w) {
      return '<option value="' + DF.esc(w.id) + '"' + (w.id === preselected ? ' selected' : '') + '>' +
        DF.esc(w.name) + '</option>';
    }).join('');
    var okBtnEl = null;
    DF.modal.form({
      title: '导出整体包',
      width: 520,
      body: '<div class="hint" style="margin-bottom:8px">整体包包含工作流图、节点绑定的专家，以及这些专家的全部 Skill；一次导出一条工作流。</div>' +
        DF.field('工作流', '<select class="inp" id="ex-export-wf">' + options + '</select>', { required: true }) +
        '<div id="ex-export-err"></div>',
      okText: '导出',
      onMount: function (b, close, okBtn) { okBtnEl = okBtn; },
      onOk: function (b, close) {
        if (bundleBusy) return;
        var sel = b.querySelector('#ex-export-wf');
        var id = sel ? sel.value : '';
        if (!id) { DF.toast('请选择要导出的工作流', 'warn'); return; }
        var name = wfName(id);
        var errBox = b.querySelector('#ex-export-err');
        if (errBox) errBox.innerHTML = '';
        bundleBusy = true;
        if (okBtnEl) { okBtnEl.disabled = true; okBtnEl.textContent = '导出中…'; }
        apiCall(function () { return wfData.exportBundle(id); }).then(function (out) {
          bundleBusy = false;
          close();
          DF.download(out.filename || (name + '-整体包.zip'), out.blob, out.contentType);
          DF.toast('已导出「' + name + '」整体包', 'ok');
        }, function (err) {
          bundleBusy = false;
          if (okBtnEl) { okBtnEl.disabled = false; okBtnEl.textContent = '导出'; }
          if (errBox) {
            errBox.innerHTML = '<div class="notice warn" style="margin:10px 0 0">' + DF.icon('warn', 14) +
              '<span>' + DF.esc(bundleErrorText(err)) + '</span></div>' + bundleIssuesHtml(err);
          }
          DF.toast('导出失败：' + bundleErrorText(err), 'err');
          if (err && err.status === 404) loadWorkflows();
        });
      }
    });
  }

  function openImportPicker() {
    if (bundleBusy) return;
    var input = document.getElementById('ex-import-file');
    if (!input) {
      input = document.createElement('input');
      input.type = 'file';
      input.id = 'ex-import-file';
      input.accept = '.zip,application/zip';
      input.style.display = 'none';
      document.body.appendChild(input);
    }
    input.value = '';
    input.onchange = function () {
      var file = input.files && input.files[0];
      if (!file) return;
      startImportBundle(file);
    };
    input.click();
  }

  function startImportBundle(file) {
    if (bundleBusy) return;
    if (!/\.zip$/i.test(file.name || '')) { DF.toast('请选择 .zip 格式的整体包', 'warn'); return; }
    if (file.size > BUNDLE_MAX_BYTES) {
      DF.toast('整体包不能超过 512 MiB（当前 ' + DF.fmtBytes(file.size) + '）', 'warn');
      return;
    }
    bundleBusy = true;
    DF.modal.open({
      title: '正在导入整体包',
      width: 460,
      body: '<div class="hint">正在上传并解析整体包，包内含工作流、专家与 Skill，请勿关闭页面。</div>'
    });
    apiCall(function () { return wfData.importBundle(file); }).then(function (result) {
      bundleBusy = false;
      /* 导入失败不回滚，成功也可能带重命名：两种结果都按服务端最新数据刷新。 */
      loadWorkflows();
      loadExperts();
      showImportResult(result);
    }, function (err) {
      bundleBusy = false;
      loadWorkflows();
      loadExperts();
      showImportError(err);
    });
  }

  function showImportResult(result) {
    var wf = (result && result.workflow) || {};
    var created = (result && result.created) || {};
    var skills = created.skills || [];
    var experts = created.experts || [];
    var warnings = (result && result.warnings) || [];
    var warnHtml = warnings.length
      ? '<div class="warn-box" style="margin-top:12px"><b>已有同名资产，已自动重命名</b><ul>' +
        warnings.map(function (w) {
          return '<li>' + DF.esc(w.message || ((w.path || '') + '：' + (w.code || 'renamed'))) + '</li>';
        }).join('') + '</ul></div>'
      : '';
    var openHref = 'workflow-editor.html?id=' + encodeURIComponent(wf.id || '');
    DF.modal.open({
      title: '导入结果',
      width: 560,
      body: '<div id="ex-import-result">' +
        '<p>已导入工作流 <b>' + DF.esc(wf.name || '未命名工作流') + '</b>。</p>' +
        '<div class="kv"><span class="k">新建专家</span><span>' + experts.length + ' 位</span></div>' +
        '<div class="kv"><span class="k">新建 Skill</span><span>' + skills.length + ' 个</span></div>' +
        warnHtml +
        '<div class="hint" style="margin-top:10px">导入不会覆盖或复用已有资产；重复导入会继续生成带后缀的副本。</div>' +
        '</div>',
      footer: '<button class="btn" id="ex-import-close">关闭</button>' +
        '<a class="btn primary" id="ex-import-open" href="' + DF.esc(openHref) + '">打开工作流</a>',
      onMount: function (b, close) {
        var root = b.closest('.modal');
        root.querySelector('#ex-import-close').onclick = close;
      }
    });
  }

  function showImportError(err) {
    DF.modal.open({
      title: '导入失败',
      width: 560,
      body: '<div id="ex-import-error">' +
        '<div class="notice warn">' + DF.icon('warn', 14) + '<span>' + DF.esc(bundleErrorText(err)) + '</span></div>' +
        bundleIssuesHtml(err) +
        '<div class="hint" style="margin-top:10px">导入失败不回滚，可能已有专家或 Skill 创建成功；专家与流程列表已按最新数据刷新。</div>' +
        '</div>',
      footer: '<button class="btn" id="ex-import-error-close">关闭</button>',
      onMount: function (b, close) {
        var root = b.closest('.modal');
        root.querySelector('#ex-import-error-close').onclick = close;
      }
    });
  }

  /* ========== 新建专家弹窗 ========== */
  function openNewModal() {
    var palette = PALETTE.map(function (c, i) {
      return '<label class="ex-swatch" style="background:' + c + '" title="' + c + '">' +
        '<input type="radio" name="ex-color" value="' + c + '"' + (i === 0 ? ' checked' : '') + '><i></i></label>';
    }).join('');
    var okBtnEl = null;
    var submitting = false;
    DF.modal.form({
      title: '新建专家',
      width: 470,
      body: DF.field('名称', '<input class="inp" id="ex-n-name" placeholder="如: 数据迁移专家">', { required: true }) +
        DF.field('头像色', '<div class="ex-swatches">' + palette + '</div>',
          { hint: '作为专家标识色，在画布与运行实例中复用' }) +
        DF.field('角色定位一句话', '<input class="inp" id="ex-n-role" placeholder="如: 完成存量数据迁移与一致性校验">', { required: true }),
      okText: '确定',
      onMount: function (b, close, okBtn) {
        okBtnEl = okBtn;
        var nameEl = b.querySelector('#ex-n-name');
        if (nameEl) nameEl.focus();
      },
      onOk: function (b, close) {
        if (submitting) return;
        var name = (b.querySelector('#ex-n-name').value || '').trim();
        var role = (b.querySelector('#ex-n-role').value || '').trim();
        if (!name) { DF.toast('请填写专家名称', 'warn'); b.querySelector('#ex-n-name').focus(); return; }
        if (!role) { DF.toast('请填写角色定位一句话', 'warn'); b.querySelector('#ex-n-role').focus(); return; }
        var colorEl = b.querySelector('input[name="ex-color"]:checked');
        submitting = true;
        if (okBtnEl) { okBtnEl.disabled = true; okBtnEl.textContent = '创建中…'; }
        apiCall(function () {
          return API.create('expert', {
            name: name,
            color: colorEl ? colorEl.value : PALETTE[0],
            role: role
          });
        }).then(function (dto) {
          submitting = false;
          close();
          replaceItem(dto);
          renderGrid();
          DF.toast('已创建专家「' + dto.name + '」，请继续补全', 'ok');
          openDrawer(dto.id, { edit: true });
        }, function (err) {
          submitting = false;
          if (okBtnEl) { okBtnEl.disabled = false; okBtnEl.textContent = '确定'; }
          DF.toast('创建失败：' + API.errorText(err), 'err');
        });
      }
    });
  }

  /* ========== 初始化 ========== */
  body = DF.renderShell({
    active: 'experts',
    breadcrumb: [{ label: '资产与注册' }, { label: '专家管理' }],
    title: '专家管理',
    subtitle: '注册并管理执行智能体角色',
    actions: '<button class="btn" id="ex-import" title="导入工作流整体包（含专家与 Skill）">' + DF.icon('upload', 14) + '导入整体包</button>' +
      '<button class="btn" id="ex-export" title="选择一条工作流，导出专家与 Skill 整体包">' + DF.icon('download', 14) + '导出整体包</button>' +
      '<button class="btn primary" id="ex-new">' + DF.icon('plus', 14) + '新建专家</button>'
  });
  try {
    state.wfIds = new URLSearchParams(location.search).getAll('workflowId').filter(Boolean);
  } catch { state.wfIds = []; }
  render();
  var newBtn = document.getElementById('ex-new');
  if (newBtn) newBtn.onclick = openNewModal;
  var importBtn = document.getElementById('ex-import');
  if (importBtn) importBtn.onclick = openImportPicker;
  var exportBtn = document.getElementById('ex-export');
  if (exportBtn) exportBtn.onclick = openExportBundle;
  syncBundleButtons();
  loadWorkflows();
  loadExperts();
