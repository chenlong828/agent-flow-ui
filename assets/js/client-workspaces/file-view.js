/**
 * 客户端目录浏览视图（CMP-client-workspaces 内部视图）
 *
 * 只读浏览 client 目录与文件；无根切换，路径来自页面。文件预览沿用
 * shared/file-preview 的 Markdown/文本/二进制/截断规则，全屏阅读由页面宿主接管。
 */

import { DF } from '../ui.js';
import { listDirectory, readFile, fileRawUrl, errorText } from './data.js';
import { joinPath, pathSegments } from './paths.js';
import {
  directoryTruncatedNoteHtml,
  enhanceFilePreview,
  filePreviewBodyHtml,
  filePreviewHeadHtml,
  filePreviewNoteHtml,
  hasPreviewContent
} from '../shared/file-preview.js';

const { esc, icon } = DF;
const TYPE_ICON = { dir: 'folder', file: 'file', symlink: 'file', other: 'file' };
const TYPE_LABEL = { dir: '目录', symlink: '符号链接', other: '其他' };

function shellHtml() {
  return '<div class="rf">' +
    '<div class="rf-bar">' +
      '<div class="rf-crumbs"></div>' +
      '<button type="button" class="btn sm rf-reader-open" data-act="reader" title="覆盖整个浏览器窗口阅读" style="display:none">全屏阅读</button>' +
      '<button type="button" class="btn sm rf-reader-only" data-act="toggle-list" aria-pressed="false">折叠文件列表</button>' +
      '<button type="button" class="btn sm" data-act="refresh" title="刷新当前目录">' + icon('refresh', 12) + '刷新</button>' +
      '<button type="button" class="btn sm rf-reader-only" data-act="exit-reader">退出全屏</button>' +
    '</div>' +
    '<div class="rf-main"><div class="rf-list"></div><div class="rf-preview"></div></div>' +
  '</div>';
}

function createContext(container, opts) {
  const state = {
    path: opts.initialPath || null,
    entries: [],
    truncated: false,
    listing: true,
    listError: null,
    selected: null,
    file: null,
    fileLoading: false,
    fileError: null,
    controller: null,
    seq: 0,
    unmounted: false,
    fullMode: false,
    readerListCollapsed: false,
    readerKeyHandler: null,
    prevBodyOverflow: ''
  };
  container.innerHTML = shellHtml();
  return {
    container: container,
    clientId: opts.clientId,
    onStateChange: typeof opts.onStateChange === 'function' ? opts.onStateChange : null,
    onFullModeChange: typeof opts.onFullModeChange === 'function' ? opts.onFullModeChange : null,
    state: state,
    els: {
      rf: container.querySelector('.rf'),
      crumbs: container.querySelector('.rf-crumbs'),
      list: container.querySelector('.rf-list'),
      preview: container.querySelector('.rf-preview'),
      bar: container.querySelector('.rf-bar')
    }
  };
}

function abort(ctx) {
  if (ctx.state.controller) {
    try { ctx.state.controller.abort(); } catch { /* 已中止 */ }
  }
  ctx.state.controller = null;
}

function notify(ctx) {
  if (!ctx.onStateChange) return;
  ctx.onStateChange({
    path: ctx.state.path,
    listing: ctx.state.listing,
    listError: ctx.state.listError,
    file: ctx.state.file,
    selected: ctx.state.selected
  });
}

function setReaderListCollapsed(ctx, collapsed) {
  ctx.state.readerListCollapsed = collapsed;
  ctx.els.rf.classList.toggle('rf-nolist', collapsed);
  const toggle = ctx.els.rf.querySelector('[data-act="toggle-list"]');
  if (!toggle) return;
  toggle.textContent = collapsed ? '展开文件列表' : '折叠文件列表';
  toggle.setAttribute('aria-pressed', collapsed ? 'true' : 'false');
}

function previewRatio(el) {
  const max = el.scrollHeight - el.clientHeight;
  return max > 0 ? el.scrollTop / max : 0;
}

function restorePreviewRatio(el, ratio) {
  const max = el.scrollHeight - el.clientHeight;
  el.scrollTop = max > 0 ? Math.round(ratio * max) : 0;
}

function enterFullMode(ctx) {
  const state = ctx.state;
  if (state.fullMode || !ctx.onFullModeChange || !hasPreviewContent(state.file)) return;
  const ratio = previewRatio(ctx.els.preview);
  state.fullMode = true;
  ctx.onFullModeChange(true);
  ctx.els.rf.classList.add('in-reader');
  setReaderListCollapsed(ctx, state.readerListCollapsed);
  state.prevBodyOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  const onKey = function (e) {
    if (e.key !== 'Escape' || !state.fullMode) return;
    e.preventDefault();
    e.stopPropagation();
    exitFullMode(ctx);
  };
  state.readerKeyHandler = onKey;
  document.addEventListener('keydown', onKey, true);
  restorePreviewRatio(ctx.els.preview, ratio);
  const exit = ctx.els.rf.querySelector('[data-act="exit-reader"]');
  if (exit) exit.focus();
}

function exitFullMode(ctx) {
  const state = ctx.state;
  if (!state.fullMode) return;
  const ratio = previewRatio(ctx.els.preview);
  state.fullMode = false;
  if (state.readerKeyHandler) {
    document.removeEventListener('keydown', state.readerKeyHandler, true);
    state.readerKeyHandler = null;
  }
  if (ctx.onFullModeChange) ctx.onFullModeChange(false);
  ctx.els.rf.classList.remove('in-reader', 'rf-nolist');
  document.body.style.overflow = state.prevBodyOverflow || '';
  state.prevBodyOverflow = '';
  restorePreviewRatio(ctx.els.preview, ratio);
  const entry = ctx.els.rf.querySelector('[data-act="reader"]');
  if (entry) entry.focus();
}

function renderBar(ctx) {
  const state = ctx.state;
  const parts = pathSegments(state.path || '');
  let html = '';
  if (state.path) {
    html += '<button type="button" class="rf-crumb" data-path="/">/</button>';
    let acc = '';
    parts.forEach(function (part) {
      acc += '/' + part;
      html += '<span class="rf-sep">/</span><button type="button" class="rf-crumb" data-path="' +
        esc(acc) + '">' + esc(part) + '</button>';
    });
  }
  ctx.els.crumbs.innerHTML = html;
}

function renderList(ctx) {
  const state = ctx.state;
  if (state.listing) {
    ctx.els.list.innerHTML = '<div class="loading">正在加载目录…</div>';
    return;
  }
  if (state.listError) {
    ctx.els.list.innerHTML = '<div class="empty rf-empty">' + esc(errorText(state.listError, 'browse')) +
      '<br><br><button type="button" class="btn sm" data-act="retry">重试</button></div>';
    return;
  }
  if (!state.entries.length) {
    ctx.els.list.innerHTML = '<div class="empty rf-empty">目录为空</div>';
    return;
  }
  const rows = state.entries.map(function (entry) {
    const selected = state.selected && state.selected.path === entry.path;
    const meta = TYPE_LABEL[entry.type] || DF.fmtBytes(entry.sizeBytes);
    return '<button type="button" class="rf-item' + (entry.type === 'dir' ? ' dir' : '') +
      (entry.hidden ? ' hidden' : '') + (selected ? ' on' : '') +
      '" data-path="' + esc(entry.path || '') + '" data-type="' + esc(entry.type || 'other') + '">' +
      '<span class="rf-ic">' + icon(TYPE_ICON[entry.type] || 'file', 14) + '</span>' +
      '<span class="rf-nm" title="' + esc(entry.name || '') + '">' + esc(entry.name || '') + '</span>' +
      '<span class="rf-meta">' + esc(meta) + '</span>' +
      '</button>';
  }).join('');
  let html = rows;
  if (state.truncated) html += directoryTruncatedNoteHtml();
  ctx.els.list.innerHTML = html;
}

function syncReaderEntry(ctx) {
  const btn = ctx.els.rf.querySelector('[data-act="reader"]');
  if (!btn) return;
  const show = !!ctx.onFullModeChange && !ctx.state.fileLoading && !ctx.state.fileError &&
    hasPreviewContent(ctx.state.file);
  btn.style.display = show ? '' : 'none';
}

function renderPreview(ctx) {
  const state = ctx.state;
  syncReaderEntry(ctx);
  if (!state.selected) {
    ctx.els.preview.innerHTML = '<div class="empty rf-empty">选择左侧文件预览（只读）</div>';
    return;
  }
  if (state.fileLoading) {
    ctx.els.preview.innerHTML = '<div class="loading">正在读取文件…</div>';
    return;
  }
  if (state.fileError) {
    ctx.els.preview.innerHTML = '<div class="empty rf-empty">' + esc(errorText(state.fileError, 'read')) +
      '<br><br><button type="button" class="btn sm" data-act="retry-file">重试</button></div>';
    return;
  }
  const file = state.file;
  if (!file) return;
  const imageUrl = fileRawUrl(ctx.clientId, file.path || state.selected.path);
  const previewOptions = { file: file, imageUrl: imageUrl };
  ctx.els.preview.innerHTML = filePreviewHeadHtml(file, state.selected.name, previewOptions) +
    filePreviewNoteHtml(file) + filePreviewBodyHtml(file, previewOptions);
  enhanceFilePreview(ctx.els.preview, previewOptions);
}

async function loadDirectory(ctx) {
  const state = ctx.state;
  abort(ctx);
  const seq = ++state.seq;
  state.listing = true;
  state.listError = null;
  renderBar(ctx);
  renderList(ctx);
  renderPreview(ctx);
  notify(ctx);
  const controller = new AbortController();
  state.controller = controller;
  try {
    const page = await listDirectory(ctx.clientId, { path: state.path, signal: controller.signal });
    if (state.unmounted || seq !== state.seq) return;
    state.path = page.path;
    state.entries = (page.entries || []).map(function (entry) {
      return Object.assign({}, entry, {
        path: joinPath(page.path, entry.name),
        hidden: String(entry.name || '').charAt(0) === '.'
      });
    }).sort(function (a, b) {
      if (a.type === 'dir' && b.type !== 'dir') return -1;
      if (a.type !== 'dir' && b.type === 'dir') return 1;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
    state.truncated = page.truncated === true;
    state.listing = false;
  } catch (err) {
    if (state.unmounted || seq !== state.seq || err.name === 'AbortError') return;
    state.listing = false;
    state.listError = err;
  }
  if (state.unmounted || seq !== state.seq) return;
  renderBar(ctx);
  renderList(ctx);
  renderPreview(ctx);
  notify(ctx);
}

function openDir(ctx, path) {
  const state = ctx.state;
  state.path = path;
  state.selected = null;
  state.file = null;
  state.fileError = null;
  loadDirectory(ctx);
}

async function openFile(ctx, entry) {
  if (!entry || !entry.path) return;
  const state = ctx.state;
  abort(ctx);
  const seq = ++state.seq;
  state.selected = entry;
  state.file = null;
  state.fileLoading = true;
  state.fileError = null;
  renderList(ctx);
  renderPreview(ctx);
  const controller = new AbortController();
  state.controller = controller;
  try {
    const file = await readFile(ctx.clientId, entry.path, { signal: controller.signal });
    if (state.unmounted || seq !== state.seq) return;
    state.file = file;
    state.fileLoading = false;
  } catch (err) {
    if (state.unmounted || seq !== state.seq || err.name === 'AbortError') return;
    if (entry.type === 'symlink' && err.code === 'unsupported_file') {
      openDir(ctx, entry.path);
      return;
    }
    state.fileLoading = false;
    state.fileError = err;
  }
  if (state.unmounted || seq !== state.seq) return;
  renderPreview(ctx);
}

function openEntry(ctx, item) {
  const type = item.dataset.type;
  const path = item.dataset.path;
  if (!path) return;
  if (type === 'dir') { openDir(ctx, path); return; }
  if (type === 'file' || type === 'symlink') {
    openFile(ctx, { path: path, type: type, name: item.querySelector('.rf-nm').textContent });
    return;
  }
  DF.toast('该条目不是普通文件或目录', 'warn');
}

function bindEvents(ctx) {
  const state = ctx.state;
  ctx.els.crumbs.addEventListener('click', function (e) {
    const btn = e.target.closest('[data-path]');
    if (btn) openDir(ctx, btn.dataset.path);
  });
  ctx.els.list.addEventListener('click', function (e) {
    if (e.target.closest('[data-act="retry"]')) { loadDirectory(ctx); return; }
    const item = e.target.closest('.rf-item');
    if (item) openEntry(ctx, item);
  });
  ctx.els.preview.addEventListener('click', function (e) {
    if (e.target.closest('[data-act="retry-file"]') && state.selected) openFile(ctx, state.selected);
  });
  ctx.els.bar.addEventListener('click', function (e) {
    if (e.target.closest('[data-act="reader"]')) { enterFullMode(ctx); return; }
    if (e.target.closest('[data-act="refresh"]')) { loadDirectory(ctx); return; }
    if (e.target.closest('[data-act="toggle-list"]')) {
      setReaderListCollapsed(ctx, !state.readerListCollapsed);
      return;
    }
    if (e.target.closest('[data-act="exit-reader"]')) exitFullMode(ctx);
  });
}

export function mountClientFileBrowser(container, opts) {
  const ctx = createContext(container, opts);
  bindEvents(ctx);
  loadDirectory(ctx);
  return {
    navigate: function (path) { openDir(ctx, path); },
    refresh: function () { loadDirectory(ctx); },
    unmount: function () {
      exitFullMode(ctx);
      ctx.state.unmounted = true;
      ctx.state.seq++;
      abort(ctx);
      ctx.container.innerHTML = '';
    },
    getState: function () {
      return {
        path: ctx.state.path,
        selectedPath: ctx.state.selected ? ctx.state.selected.path : null
      };
    }
  };
}
