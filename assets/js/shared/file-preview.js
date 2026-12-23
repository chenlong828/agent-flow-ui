/**
 * 文件预览渲染（L2 共享视图辅助）
 *
 * 运行文件视图与客户端目录浏览共用同一套内容与文案规则：
 * Markdown、代码（高亮 + 行号）、Mermaid、图片、等宽文本、二进制、1 MiB 截断、语言标签与文件头。
 * 目录来源、路径导航与全屏宿主由各自视图负责；图片只消费宿主传入的同源 raw URL。
 */

import { DF } from '../ui.js';
import { renderMarkdown } from './markdown.js';
import { highlightCode } from './syntax-highlight.js';
import { renderMermaid } from './mermaid-render.js';
import {
  imagePreviewHtml,
  isPreviewableImage,
  enhanceImagePreviews,
  imageErrorFromResponse,
  imageErrorText
} from './image-preview.js';

const { esc, fmtBytes, icon } = DF;

const EXT_LANGUAGE = {
  md: 'markdown', markdown: 'markdown', mdx: 'markdown',
  mmd: 'mermaid', mermaid: 'mermaid',
  ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  json: 'json', jsonc: 'json', json5: 'json',
  html: 'html', htm: 'html', xhtml: 'xml', xml: 'xml', svg: 'xml',
  css: 'css', scss: 'scss', less: 'less', sass: 'sass',
  py: 'python', java: 'java', go: 'go', rs: 'rust', rb: 'ruby', php: 'php',
  kt: 'kotlin', kts: 'kotlin', swift: 'swift', c: 'c', h: 'c',
  cc: 'cpp', cpp: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp', hxx: 'cpp',
  cs: 'csharp', lua: 'lua', r: 'r', dart: 'dart', scala: 'scala',
  ex: 'elixir', exs: 'elixir', erl: 'erlang', clj: 'clojure', cljs: 'clojure', cljc: 'clojure',
  hs: 'haskell', pl: 'perl', pm: 'perl', groovy: 'groovy', gradle: 'groovy', jl: 'julia', zig: 'zig',
  sh: 'bash', bash: 'bash', zsh: 'bash', ksh: 'bash',
  ps1: 'powershell', psm1: 'powershell', bat: 'dos', cmd: 'dos',
  yml: 'yaml', yaml: 'yaml', toml: 'toml', ini: 'ini', cfg: 'ini', conf: 'ini', env: 'ini',
  properties: 'properties', proto: 'protobuf', graphql: 'graphql', gql: 'graphql',
  sql: 'sql', http: 'http', nginx: 'nginx', diff: 'diff', patch: 'diff',
  dockerfile: 'dockerfile', makefile: 'makefile', vue: 'html', svelte: 'html',
  txt: 'text', log: 'text'
};

const BASENAME_LANGUAGE = {
  dockerfile: 'dockerfile', makefile: 'makefile', gnumakefile: 'makefile',
  rakefile: 'ruby', gemfile: 'ruby', vagrantfile: 'ruby', jenkinsfile: 'groovy'
};

function fileName(file) {
  return String((file && (file.name || file.path)) || '');
}

function baseName(file) {
  return fileName(file).split(/[\\/]/).pop() || '';
}

export function fileLanguage(file) {
  if (!file) return '';
  if (file.language) return String(file.language);
  if (file.contentType) {
    const mime = String(file.contentType).toLowerCase();
    if (mime.indexOf('markdown') >= 0) return 'markdown';
    if (mime.indexOf('mermaid') >= 0) return 'mermaid';
  }
  const name = baseName(file);
  const dot = name.lastIndexOf('.');
  if (dot < 0) return BASENAME_LANGUAGE[name.toLowerCase()] || '';
  return EXT_LANGUAGE[name.slice(dot + 1).toLowerCase()] || '';
}

export function isMarkdownFile(file) {
  if (!file) return false;
  if (file.language === 'markdown') return true;
  if (/^text\/markdown/i.test(file.contentType || '')) return true;
  return /\.(md|markdown|mdx)$/i.test(fileName(file));
}

export function isMermaidFile(file) {
  if (!file) return false;
  if (String(file.language || '').toLowerCase() === 'mermaid') return true;
  if (/^text\/(x-)?mermaid/i.test(file.contentType || '')) return true;
  return /\.(mmd|mermaid)$/i.test(fileName(file));
}

export function hasPreviewContent(file) {
  return !!file && file.content !== null && file.content !== undefined &&
    file.reason !== 'binary' && file.reason !== 'too_large' && file.binary !== true;
}

function fmtDate(iso) {
  const ms = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(ms)) return '—';
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

function canDownload(file, options) {
  if (!file) return false;
  if (isPreviewableImage(file)) return !!(options && options.imageUrl);
  if (file.reason === 'binary' || file.binary === true) return false;
  if (file.reason === 'too_large' || file.truncated === true) return false;
  return file.content !== null && file.content !== undefined;
}

function downloadDisabledTitle(file, options) {
  if (isPreviewableImage(file) && !(options && options.imageUrl)) return '图片下载地址不可用';
  if (file.reason === 'too_large' || file.truncated === true) return '文件超过 1 MiB，无法下载完整内容';
  if (file.reason === 'binary' || file.binary === true) return '二进制文件暂不支持下载';
  return '文件内容不可用';
}

function downloadButtonHtml(file, options) {
  const enabled = canDownload(file, options);
  const title = enabled ? '下载当前文件' : downloadDisabledTitle(file, options);
  return '<button type="button" class="btn sm rf-download" data-act="download-file"' +
    (enabled ? '' : ' disabled') + ' title="' + esc(title) + '" aria-label="下载当前文件">' +
    icon('download', 12) + '下载</button>';
}

export function filePreviewHeadHtml(file, fallbackName, options) {
  const name = (file && file.name) || fallbackName || '文件';
  const language = fileLanguage(file);
  return '<div class="rf-ph"><b>' + esc(name) + '</b>' +
    '<span class="rf-tags">' +
      (language ? '<span class="rf-lang">' + esc(language) + '</span>' : '') +
      '<span>' + esc(fmtBytes(file && file.sizeBytes)) + '</span>' +
      '<span>' + esc(fmtDate(file && file.modifiedAt)) + '</span>' +
    '</span>' +
    downloadButtonHtml(file, options) +
  '</div>';
}

export function filePreviewNoteHtml(file) {
  return file && file.truncated
    ? '<div class="rf-note">文件超过 1 MiB，已截断显示。</div>'
    : '';
}

async function downloadImageFile(file, imageUrl) {
  try {
    const response = await fetch(imageUrl, { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) {
      DF.toast(await imageErrorFromResponse(response), 'err');
      return;
    }
    if (!/^image\//i.test(response.headers.get('content-type') || '')) {
      DF.toast('图片下载失败：响应不是图片。', 'err');
      return;
    }
    DF.download(file.name || '图片', await response.blob());
  } catch {
    DF.toast(imageErrorText({ status: 0 }), 'err');
  }
}

function downloadCurrentFile(file, options) {
  if (!file) return;
  if (isPreviewableImage(file)) {
    if (!options || !options.imageUrl) {
      DF.toast('图片下载地址不可用。', 'warn');
      return;
    }
    return downloadImageFile(file, options.imageUrl);
  }
  if (file.content === null || file.content === undefined) {
    DF.toast('文件内容不可用，无法下载。', 'warn');
    return;
  }
  DF.download(file.name || '文件', file.content, file.contentType || 'text/plain; charset=utf-8');
}

function bindDownload(root, options) {
  const button = root.querySelector('[data-act="download-file"]');
  if (!button || !options || !options.file || button.dataset.downloadBound === '1') return;
  button.dataset.downloadBound = '1';
  button.addEventListener('click', function () {
    downloadCurrentFile(options.file, options);
  });
}

function lineNumbers(content) {
  const text = String(content == null ? '' : content);
  let count = 1;
  for (let i = 0; i < text.length; i += 1) if (text[i] === '\n') count += 1;
  let out = '1';
  for (let n = 2; n <= count; n += 1) out += '\n' + n;
  return out;
}

function codeBodyHtml(content, language) {
  return '<div class="rf-code">' +
    '<pre class="rf-gutter" aria-hidden="true">' + lineNumbers(content) + '</pre>' +
    '<pre class="rf-pre"><code data-lang="' + esc(language) + '">' + esc(content) + '</code></pre>' +
    '</div>';
}

export function filePreviewBodyHtml(file, options) {
  if (!file) return '<div class="empty rf-empty">文件内容不可用</div>';
  if (isPreviewableImage(file) && options && options.imageUrl) {
    return imagePreviewHtml(file, options.imageUrl);
  }
  if (file.reason === 'binary' || file.binary === true) {
    return '<div class="empty rf-empty">二进制文件，暂不支持预览（' + esc(fmtBytes(file.sizeBytes)) + '）</div>';
  }
  if (file.reason === 'too_large') {
    return '<div class="empty rf-empty">文件超过 1 MiB 预览上限（' + esc(fmtBytes(file.sizeBytes)) + '）</div>';
  }
  if (file.content === null || file.content === undefined) {
    return '<div class="empty rf-empty">文件内容不可用</div>';
  }
  if (isMermaidFile(file)) {
    return '<div class="rf-mermaid md-mermaid" data-mermaid>' +
      '<pre class="rf-pre md-mermaid-src"><code class="lang-mermaid">' + esc(file.content) + '</code></pre></div>';
  }
  if (isMarkdownFile(file)) {
    return '<div class="md-body rf-md">' + renderMarkdown(file.content) + '</div>';
  }
  return codeBodyHtml(file.content, fileLanguage(file));
}

function codeLanguageOf(code) {
  const declared = code.getAttribute('data-lang');
  if (declared) return declared;
  const match = /(?:^|\s)lang-([\w-]+)/.exec(code.className || '');
  return match ? match[1] : '';
}

function highlightCodeNode(code) {
  if (code.dataset.hlState) return;
  const language = codeLanguageOf(code);
  if (!language) { code.dataset.hlState = 'plain'; return; }
  code.dataset.hlState = 'loading';
  highlightCode(code.textContent, language).then(function (result) {
    if (!code.isConnected || code.dataset.hlState !== 'loading') return;
    if (!result) { code.dataset.hlState = 'plain'; return; }
    code.innerHTML = result.html;
    code.classList.add('hljs');
    code.dataset.hlState = 'done';
  }).catch(function () {
    if (code.isConnected) code.dataset.hlState = 'error';
  });
}

/** 预览 HTML 插入宿主后调用：异步补代码高亮、Mermaid 图、图片加载诊断并绑定下载；失败只降级，不抛给宿主。 */
export function enhanceFilePreview(root, options) {
  if (!root) return;
  root.querySelectorAll('.rf-code .rf-pre > code, pre.md-code:not(.md-mermaid-src) > code').forEach(highlightCodeNode);
  root.querySelectorAll('[data-mermaid]').forEach(function (container) { renderMermaid(container); });
  enhanceImagePreviews(root);
  bindDownload(root, options);
}

export function directoryTruncatedNoteHtml() {
  return '<div class="rf-note">目录条目超过 2000 条，仅显示前 2000 条。</div>';
}
