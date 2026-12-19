/**
 * 客户端节点详情（CMP-harnesses）
 *
 * 独立详情页：Harness 信息、client 绑定与本节点工作区。
 * 工作区列表只读；登记/解除登记在 client-workspaces.html。
 */

import { DF } from '../ui.js';
import { API } from '../api.js';
import { listWorkspaces, errorText as workspaceErrorText } from '../client-workspaces/data.js';

const { esc, icon } = DF;

const KIND_TXT = { container: '容器', server: '服务器', desktop: '台式机', laptop: '笔记本' };
const KIND_KEYS = ['container', 'server', 'desktop', 'laptop'];
const ACCESS_TXT = { agent: '常驻 Agent', ssh: 'SSH', container_registry: '容器注册' };
const ACCESS_KEYS = ['agent', 'ssh', 'container_registry'];
const HEALTH_TXT = { online: '在线', offline: '离线', overloaded: '高负载', unknown: '未知' };
const QUEUE_TXT = { fifo: '先进先出', priority: '优先级' };
const QUEUE_KEYS = ['fifo', 'priority'];
const PRESET_TAGS = ['CICD', '构建', '测试', '审视', '检索', '批处理', '造数', '回放', '数据', '调试'];

const state = {
  id: null,
  node: null,
  loading: true,
  error: null,
  ws: { status: 'idle', items: [], error: null, seq: 0 },
  pending: false
};
let body = null;

/* ---------------- 通用 ---------------- */
function label(map, key) {
  if (key == null || key === '') return '—';
  return map[key] || String(key);
}
function fmtIso(value) {
  const ms = value ? Date.parse(value) : NaN;
  if (Number.isNaN(ms)) return '—';
  const d = new Date(ms);
  const p = function (n) { return n < 10 ? '0' + n : String(n); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
    ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function healthColor(h) {
  if (h.health === 'online') return 'green';
  if (h.health === 'overloaded') return 'orange';
  return 'gray';
}
function selectHtml(attr, keys, map, selected) {
  return '<select class="inp" ' + attr + '>' + keys.map(function (k) {
    return '<option value="' + esc(k) + '"' + (k === selected ? ' selected' : '') + '>' + esc(label(map, k)) + '</option>';
  }).join('') + '</select>';
}
function validateForm(name, address, max, description) {
  if (!name) return '请填写名称';
  if (name.length > 80) return '名称不能超过 80 个字符';
  if (!address) return '请填写接入地址';
  if (address.length > 200) return '接入地址不能超过 200 个字符';
  if (!(max >= 1)) return '并发上限需 ≥ 1';
  if (description.length > 500) return '描述不能超过 500 个字符';
  return null;
}
function hasBadClientText(value, max) {
  if (typeof value !== 'string' || value.length < 1 || value.length > max) return true;
  for (let i = 0; i < value.length; i++) {
    if (/\s/.test(value.charAt(i))) return true;
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}
function workspaceHref(node, path) {
  let href = 'client-workspace-explorer.html?clientId=' + encodeURIComponent(node.clientId || '');
  if (path) href += '&path=' + encodeURIComponent(path);
  return href;
}
function managesHref(node) {
  return 'client-workspaces.html?clientId=' + encodeURIComponent(node.clientId || '');
}

/* ---------------- 头部与骨架 ---------------- */
function applyHeader() {
  const h1 = document.querySelector('.page-header h1');
  const sub = document.querySelector('.page-header .sub');
  const acts = document.querySelector('.page-header .acts');
  if (!acts) return;
  if (!state.node) {
    if (h1) h1.textContent = '客户端节点';
    if (sub) sub.textContent = state.error ? '无法加载节点' : '正在加载…';
    acts.innerHTML = '';
    return;
  }
  const n = state.node;
  if (h1) h1.textContent = n.name;
  if (sub) sub.textContent = label(KIND_TXT, n.kind) + ' · ' + n.address;
  acts.innerHTML =
    '<button class="btn" id="hd-edit">' + icon('edit', 14) + '编辑</button>' +
    '<button class="btn" id="hd-toggle">' + (n.enabled ? '停用' : '启用') + '</button>' +
    '<button class="btn" id="hd-del">' + icon('trash', 14) + '删除</button>';
  document.getElementById('hd-edit').onclick = openEdit;
  document.getElementById('hd-toggle').onclick = function () { toggleEnabled().catch(function () {}); };
  document.getElementById('hd-del').onclick = function () { deleteNode().catch(function () {}); };
}
function topHtml() {
  const n = state.node;
  return '<div class="hd-top">' +
    '<a class="btn sm" href="harnesses.html">← 客户端节点</a>' +
    DF.tag(label(HEALTH_TXT, n.health), healthColor(n)) +
    DF.tag(n.enabled ? '启用' : '已停用', n.enabled ? 'green' : 'gray') +
    '<span class="sp"></span>' +
    '<span class="hd-client">' + (n.clientId ? 'clientId ' + esc(n.clientId) : '未绑定 client') + '</span>' +
    '</div>';
}

/* ---------------- client 绑定 ---------------- */
function bindSectionHtml() {
  const n = state.node;
  if (!n.clientId) {
    return '<div class="card hd-section"><div class="card-h">client 绑定</div><div class="card-b">' +
      '<div class="hd-bind-note">尚未绑定 client。绑定后才能查看该节点的工作区；未绑定不影响 Harness 自身的注册信息。</div>' +
      '<div style="margin-top:10px"><button class="btn primary" data-act="bind-client">' + icon('key', 14) + '绑定 client</button></div>' +
      '</div></div>';
  }
  return '<div class="card hd-section"><div class="card-h">client 绑定</div><div class="card-b"><div class="hd-bind">' +
    '<span class="hd-bind-k">clientId</span><span class="hd-bind-v">' + esc(n.clientId) + '</span>' +
    DF.tag(n.clientToken ? '凭据已设置' : '凭据未设置', n.clientToken ? 'green' : 'gray') +
    '<span class="sp"></span>' +
    '<button class="btn sm" data-act="bind-client" data-rebind="1">换绑</button>' +
    '<button class="btn sm" data-act="unbind-client">解绑</button>' +
    '</div><div class="hd-bind-note" style="margin-top:8px">凭据不回显；换绑需要重新输入凭据。解绑不会删除已登记工作区，重新绑定同一 clientId 后可继续访问。</div>' +
    '</div></div>';
}

/* ---------------- 工作区 ---------------- */
function wsEmptyHtml(node) {
  return '<div class="empty hd-empty"><div class="e-ic">' + icon('folder', 32) + '</div>' +
    '<div>该节点暂无已登记工作区。</div>' +
    '<div style="margin-top:10px"><a class="btn sm" href="' + esc(workspaceHref(node, '')) + '">浏览目录</a> ' +
    '<a class="btn sm" href="' + esc(managesHref(node)) + '">管理工作区</a></div></div>';
}
function workspaceTableHtml(items) {
  const rows = items.map(function (ws) {
    return '<tr>' +
      '<td>' + esc(ws.name) + '</td>' +
      '<td class="mono"><span class="hd-path" title="' + esc(ws.path) + '">' + esc(ws.path) + '</span></td>' +
      '<td>' + esc(fmtIso(ws.createdAt)) + '</td>' +
      '<td><a class="btn sm" data-ws-open href="' + esc(workspaceHref(state.node, ws.path)) + '">浏览</a></td>' +
      '</tr>';
  });
  return DF.table(['名称', '绝对路径', '登记时间', { t: '操作', s: 'style="width:80px"' }], rows);
}
function wsBodyHtml() {
  const n = state.node;
  const ws = state.ws;
  if (!n.clientId) {
    return '<div class="empty hd-empty"><div class="e-ic">' + icon('key', 32) + '</div>' +
      '<div>绑定 client 后才能查看该节点的工作区。</div>' +
      '<div style="margin-top:10px"><button class="btn sm" data-act="bind-client">绑定 client</button></div></div>';
  }
  if (ws.status === 'loading' || ws.status === 'idle') {
    return '<div class="loading" style="padding:24px 12px">正在加载工作区…</div>';
  }
  if (ws.status === 'error') {
    return '<div class="warn-box" style="margin:12px">工作区加载失败：' + esc(ws.error) +
      '<div class="hd-retry"><button class="btn sm" data-act="ws-retry">' + icon('refresh', 12) + '重试</button></div></div>';
  }
  if (!ws.items.length) return wsEmptyHtml(n);
  return workspaceTableHtml(ws.items);
}
function wsSectionHtml() {
  const n = state.node;
  const title = '工作区' + (state.ws.status === 'ready' ? '（' + state.ws.items.length + '）' : '');
  const act = n.clientId
    ? '<span class="hd-h-act"><a class="btn sm" href="' + esc(managesHref(n)) + '">管理工作区</a></span>'
    : '';
  return '<div class="card hd-section hd-ws"><div class="card-h">' + title + act + '</div>' +
    '<div class="card-b">' + wsBodyHtml() + '</div></div>';
}

/* ---------------- 节点信息 ---------------- */
function tagsHtml(tags) {
  if (!tags || !tags.length) return '<span class="sub">—</span>';
  return tags.map(function (t) { return '<span class="chip">' + esc(t) + '</span>'; }).join('');
}
function infoHtml() {
  const n = state.node;
  const basic = DF.kv([
    ['类型', esc(label(KIND_TXT, n.kind))],
    ['接入地址', '<span class="mono">' + esc(n.address) + '</span>'],
    ['接入方式', esc(label(ACCESS_TXT, n.accessMode))],
    ['描述', esc(n.description) || '—'],
    ['注册时间', esc(fmtIso(n.createdAt))],
    ['更新时间', esc(fmtIso(n.updatedAt))]
  ]);
  const cap = DF.kv([
    ['能力标签', tagsHtml(n.tags)],
    ['并发上限', esc(n.concurrencyMax) + ' 个'],
    ['排队策略', esc(label(QUEUE_TXT, n.queuePolicy))],
    ['引用工具', esc(n.toolCount) + ' 个'],
    ['最近心跳', n.lastHeartbeatAt ? esc(fmtIso(n.lastHeartbeatAt)) : '—']
  ]);
  return '<div class="hd-grid2">' +
    '<div class="card hd-section"><div class="card-h">基本信息</div><div class="card-b">' + basic + '</div></div>' +
    '<div class="card hd-section"><div class="card-h">能力标签与配额</div><div class="card-b">' + cap + '</div></div>' +
    '</div>';
}

/* ---------------- 渲染 ---------------- */
function renderBody() {
  if (!body) return;
  if (state.loading) {
    body.innerHTML = '<div class="card">' + DF.empty({ icon: '⏳', html: '正在加载客户端节点…' }) + '</div>';
    return;
  }
  if (state.error) {
    body.innerHTML = '<div class="card">' + DF.empty({
      icon: '⚠️',
      html: '<div style="margin-bottom:6px">客户端节点加载失败</div><div class="sub">' + esc(state.error) + '</div>',
      action: { id: 'hd-retry', label: '重试', icon: 'refresh', primary: true }
    }) + '</div>' +
      '<div style="margin-top:10px"><a class="btn sm" href="harnesses.html">返回客户端节点</a></div>';
    const retry = document.getElementById('hd-retry');
    if (retry) retry.onclick = function () { loadNode(); };
    return;
  }
  if (!state.node) return;
  body.innerHTML = topHtml() + bindSectionHtml() + wsSectionHtml() + infoHtml();
}

/* ---------------- 数据加载 ---------------- */
async function loadWorkspaces() {
  const node = state.node;
  if (!node) return;
  if (!node.clientId) {
    state.ws = { status: 'unbound', items: [], error: null, seq: state.ws.seq + 1 };
    renderBody();
    return;
  }
  const seq = ++state.ws.seq;
  state.ws = { status: 'loading', items: [], error: null, seq: seq };
  renderBody();
  try {
    const page = await listWorkspaces(node.clientId);
    if (seq !== state.ws.seq) return;
    state.ws.items = Array.isArray(page && page.items) ? page.items : [];
    state.ws.status = 'ready';
    state.ws.error = null;
  } catch (err) {
    if (seq !== state.ws.seq) return;
    state.ws.status = 'error';
    state.ws.items = [];
    state.ws.error = workspaceErrorText(err, 'list');
  }
  if (seq === state.ws.seq) renderBody();
}
async function loadNode() {
  state.loading = true;
  state.error = null;
  state.node = null;
  applyHeader();
  renderBody();
  if (!state.id) {
    state.loading = false;
    state.error = '请求缺少节点 id';
    applyHeader();
    renderBody();
    return;
  }
  try {
    const node = await API.get('harness', state.id);
    state.node = node;
    state.loading = false;
    applyHeader();
    renderBody();
    await loadWorkspaces();
  } catch (err) {
    state.loading = false;
    state.error = API.errorText(err);
    applyHeader();
    renderBody();
  }
}

/* ---------------- 绑定 / 解绑 ---------------- */
function bindFieldError(text) {
  const box = document.getElementById('hd-bind-err');
  if (box) box.textContent = text;
}
function openBindModal(rebind) {
  const n = state.node;
  if (!n) return;
  DF.modal.open({
    title: rebind ? '换绑 client' : '绑定 client',
    width: 560,
    body:
      '<div class="field"><label>clientId<span class="req">*</span></label>' +
        '<input class="inp mono" id="hd-bind-id" autocomplete="off" value="' + esc(n.clientId || '') + '" placeholder="如 client-01">' +
        '<div class="hint">1–64 个字符，不能包含空白或控制字符；同一 clientId 只能被一个节点绑定。</div></div>' +
      '<div class="field"><label>凭据<span class="req">*</span></label>' +
        '<input class="inp mono" id="hd-bind-token" type="password" autocomplete="new-password" placeholder="client 端配置的 Bearer token">' +
        '<div class="hint">凭据只用于本次绑定，不在页面回显；换绑需要重新输入。</div></div>' +
      '<div class="hd-form-err" id="hd-bind-err"></div>',
    footer: '<button class="btn" data-foot="cancel">取消</button>' +
      '<button class="btn primary" data-foot="save">' + icon('check', 14) + '保存绑定</button>',
    onMount: function (b, close) {
      const foot = b.closest('.modal').querySelector('.d-foot');
      foot.querySelector('[data-foot="cancel"]').onclick = close;
      const btn = foot.querySelector('[data-foot="save"]');
      btn.onclick = function () {
        const clientId = b.querySelector('#hd-bind-id').value.trim();
        const token = b.querySelector('#hd-bind-token').value;
        if (hasBadClientText(clientId, 64)) { bindFieldError('clientId 需为 1–64 个字符，且不能包含空白或控制字符'); return; }
        if (hasBadClientText(token, 128)) { bindFieldError('凭据需为 1–128 个字符，且不能包含空白或控制字符'); return; }
        bindFieldError('');
        btn.disabled = true;
        btn.textContent = '保存中…';
        API.bindClient(state.id, clientId, token, state.node.revision).then(function (dto) {
          close();
          state.node = dto;
          state.ws = { status: 'idle', items: [], error: null, seq: state.ws.seq + 1 };
          applyHeader();
          renderBody();
          loadWorkspaces();
          DF.toast('已绑定 client「' + clientId + '」', 'ok');
        }).catch(function (err) {
          btn.disabled = false;
          btn.innerHTML = icon('check', 14) + '保存绑定';
          bindFieldError(API.errorText(err));
        });
      };
    }
  });
}
function unbindClient() {
  const n = state.node;
  if (!n || !n.clientId) return;
  DF.modal.confirm({
    title: '解绑 client',
    danger: true,
    okText: '确认解绑',
    html: '确定解除 <b>' + esc(n.name) + '</b> 与 client「' + esc(n.clientId) + '」的绑定？' +
      '<div class="sub" style="margin-top:6px">解绑后该节点不再接收任务，工作区列表不可见；工作区记录不会删除，重新绑定同一 clientId 后可继续访问。</div>'
  }).then(function (ok) {
    if (!ok) return;
    API.bindClient(state.id, null, null, state.node.revision).then(function (dto) {
      state.node = dto;
      state.ws = { status: 'unbound', items: [], error: null, seq: state.ws.seq + 1 };
      applyHeader();
      renderBody();
      DF.toast('已解绑 client', 'ok');
    }).catch(function (err) {
      DF.toast(API.errorText(err), 'err');
    });
  });
}

/* ---------------- 编辑弹窗 ---------------- */
function fillTags(box, tags, editable) {
  if (!box) return;
  const cur = tags.map(function (t) {
    return '<span class="chip">' + esc(t) + (editable ? '<i class="x" data-rm="' + esc(t) + '" title="移除">✕</i>' : '') + '</span>';
  }).join('');
  let html = '<div class="chips">' + (cur || '<span style="font-size:12px;color:var(--t-3)">暂无标签</span>') + '</div>';
  if (editable) {
    html += '<div class="ha-chips-add"><span class="lbl">预置:</span>' +
      PRESET_TAGS.map(function (t) {
        return '<span class="chip ha-pchip' + (tags.indexOf(t) >= 0 ? ' on' : '') + '" data-add="' + esc(t) + '">' + esc(t) + '</span>';
      }).join('') + '</div>' +
      '<div class="ha-chips-add"><span class="lbl">自定义:</span>' +
      '<input class="inp inp-sm" data-tag-inp placeholder="输入标签后回车添加"></div>';
  }
  box.innerHTML = html;
  if (!editable) return;
  box.querySelectorAll('[data-rm]').forEach(function (x) {
    x.onclick = function () {
      const i = tags.indexOf(x.getAttribute('data-rm'));
      if (i >= 0) tags.splice(i, 1);
      fillTags(box, tags, true);
    };
  });
  box.querySelectorAll('[data-add]').forEach(function (p) {
    p.onclick = function () {
      const t = p.getAttribute('data-add');
      if (tags.indexOf(t) < 0) tags.push(t);
      fillTags(box, tags, true);
    };
  });
  const inp = box.querySelector('[data-tag-inp]');
  if (!inp) return;
  inp.onkeydown = function (e) {
    if (e.key !== 'Enter') return;
    const v = inp.value.trim();
    if (v && tags.indexOf(v) < 0) tags.push(v);
    fillTags(box, tags, true);
    const next = box.querySelector('[data-tag-inp]');
    if (next) next.focus();
  };
}
function editBodyHtml(n) {
  let html = '<div class="section-title">基本信息<span class="line"></span></div>';
  html += '<div class="hd-form-grid">' +
    '<div class="field"><label>名称<span class="req">*</span></label><input class="inp" data-f="name" value="' + esc(n.name) + '"></div>' +
    '<div class="field"><label>类型</label>' + selectHtml('data-f="kind"', KIND_KEYS, KIND_TXT, n.kind) + '</div>' +
    '<div class="field"><label>接入地址<span class="req">*</span></label><input class="inp mono" data-f="address" value="' + esc(n.address) + '"></div>' +
    '<div class="field"><label>接入方式</label>' + selectHtml('data-f="accessMode"', ACCESS_KEYS, ACCESS_TXT, n.accessMode) + '</div>' +
    '<div class="field full"><label>描述</label><textarea class="inp" data-f="description" rows="2">' + esc(n.description) + '</textarea></div>' +
    '</div>' +
    '<div class="kv"><span class="k">注册时间</span><span>' + esc(fmtIso(n.createdAt)) + '（不可修改）</span></div>';
  html += '<div class="section-title">能力标签<span class="line"></span></div><div class="ha-chips-box" data-tags></div>';
  html += '<div class="section-title">配额</div><div class="ha-quota">' +
    '<div class="field"><label>并发上限</label><input type="number" class="inp" data-f="concurrencyMax" min="1" value="' + esc(n.concurrencyMax) + '">' +
    '<div class="hint">达到上限后新任务排队等待</div></div>' +
    '<div class="field"><label>排队策略</label>' + selectHtml('data-f="queuePolicy"', QUEUE_KEYS, QUEUE_TXT, n.queuePolicy) + '</div></div>';
  return html;
}
function openEdit() {
  const n = state.node;
  if (!n) return;
  const tags = (n.tags || []).slice();
  DF.modal.open({
    title: '编辑客户端节点 · ' + n.name,
    width: 720,
    body: editBodyHtml(n),
    footer: '<button class="btn" data-foot="cancel">取消</button>' +
      '<button class="btn primary" data-foot="save">' + icon('check', 14) + '保存</button>',
    onMount: function (b, close) {
      const foot = b.closest('.modal').querySelector('.d-foot');
      fillTags(b.querySelector('[data-tags]'), tags, true);
      foot.querySelector('[data-foot="cancel"]').onclick = close;
      const btn = foot.querySelector('[data-foot="save"]');
      btn.onclick = function () { saveEdit(tags, b, close, btn); };
    }
  });
}
function saveEdit(tags, b, close, btn) {
  const n = state.node;
  const payload = {
    name: b.querySelector('[data-f="name"]').value.trim(),
    kind: b.querySelector('[data-f="kind"]').value,
    address: b.querySelector('[data-f="address"]').value.trim(),
    accessMode: b.querySelector('[data-f="accessMode"]').value,
    description: b.querySelector('[data-f="description"]').value.trim(),
    concurrencyMax: parseInt(b.querySelector('[data-f="concurrencyMax"]').value, 10),
    queuePolicy: b.querySelector('[data-f="queuePolicy"]').value,
    tags: tags.slice()
  };
  const msg = validateForm(payload.name, payload.address, payload.concurrencyMax, payload.description);
  if (msg) { DF.toast(msg, 'err'); return; }
  btn.disabled = true;
  btn.textContent = '保存中…';
  API.update('harness', n.id, payload, n.revision).then(function (dto) {
    close();
    state.node = dto;
    applyHeader();
    renderBody();
    DF.toast('已保存「' + dto.name + '」', 'ok');
  }).catch(function (err) {
    btn.disabled = false;
    btn.innerHTML = icon('check', 14) + '保存';
    DF.toast(API.errorText(err), 'err');
  });
}

/* ---------------- 启停 / 删除 ---------------- */
async function toggleEnabled() {
  const n = state.node;
  if (!n || state.pending) return;
  const next = !n.enabled;
  if (!next) {
    const ok = await DF.modal.confirm({
      title: '停用节点',
      danger: true,
      okText: '确认停用',
      html: '确定停用 <b>' + esc(n.name) + '</b>？停用后该节点不再接收新任务。'
    });
    if (!ok) return;
  }
  state.pending = true;
  API.setEnabled('harness', n.id, next, n.revision).then(function (dto) {
    state.pending = false;
    state.node = dto;
    applyHeader();
    renderBody();
    DF.toast((dto.enabled ? '已启用「' : '已停用「') + dto.name + '」', dto.enabled ? 'ok' : 'warn');
  }).catch(function (err) {
    state.pending = false;
    DF.toast(API.errorText(err), 'err');
  });
}
async function deleteNode() {
  const n = state.node;
  if (!n || state.pending) return;
  const extra = n.clientId
    ? '<div class="sub" style="margin-top:6px">该节点已绑定 client「' + esc(n.clientId) +
      '」；工作区记录不会随节点删除，重新绑定同一 clientId 后可继续访问。</div>'
    : '';
  const ok = await DF.modal.confirm({
    title: '删除客户端节点',
    danger: true,
    okText: '确认删除',
    html: '确定删除 <b>' + esc(n.name) + '</b>（' + esc(n.address) + '）？删除后不可恢复；仍被工具或未结束的运行引用时将删除失败。' + extra
  });
  if (!ok) return;
  state.pending = true;
  API.remove('harness', n.id, n.revision).then(function () {
    state.pending = false;
    location.href = 'harnesses.html';
  }).catch(function (err) {
    state.pending = false;
    DF.toast(API.errorText(err), 'err');
  });
}

/* ---------------- 事件与初始化 ---------------- */
function onBodyClick(e) {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.getAttribute('data-act');
  if (act === 'bind-client') openBindModal(el.getAttribute('data-rebind') === '1');
  else if (act === 'unbind-client') unbindClient();
  else if (act === 'ws-retry') loadWorkspaces();
}

function init() {
  state.id = DF.qs('id');
  body = DF.renderShell({
    active: 'harnesses',
    breadcrumb: [{ label: '资产与注册' }, { label: '客户端节点', href: 'harnesses.html' }, { label: '节点详情' }],
    title: '客户端节点',
    subtitle: '正在加载…'
  });
  body.addEventListener('click', onBodyClick);
  loadNode();
}

init();
