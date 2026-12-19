/**
 * 文件预览渲染（L2 共享视图辅助）
 *
 * 运行文件视图与客户端目录浏览共用同一套内容与文案规则：
 * Markdown、等宽文本、二进制、1 MiB 截断、语言标签与文件头。
 * 目录来源、路径导航与全屏宿主由各自视图负责。
 */

import { DF } from '../ui.js';
import { renderMarkdown } from './markdown.js';

const { esc, fmtBytes } = DF;

const EXT_LANGUAGE = {
  md: 'markdown', markdown: 'markdown', mdx: 'markdown',
  ts: 'typescript', tsx: 'typescript',
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  json: 'json', html: 'html', htm: 'html', css: 'css',
  py: 'python', java: 'java', go: 'go', rs: 'rust',
  sh: 'bash', bash: 'bash', yml: 'yaml', yaml: 'yaml', xml: 'xml',
  sql: 'sql', txt: 'text', log: 'text'
};

function fileName(file) {
  return String((file && (file.name || file.path)) || '');
}

export function fileLanguage(file) {
  if (!file) return '';
  if (file.language) return String(file.language);
  if (file.contentType) {
    const mime = String(file.contentType).toLowerCase();
    if (mime.indexOf('markdown') >= 0) return 'markdown';
  }
  const name = fileName(file);
  const dot = name.lastIndexOf('.');
  if (dot < 0) return '';
  return EXT_LANGUAGE[name.slice(dot + 1).toLowerCase()] || '';
}

export function isMarkdownFile(file) {
  if (!file) return false;
  if (file.language === 'markdown') return true;
  if (/^text\/markdown/i.test(file.contentType || '')) return true;
  const name = fileName(file);
  return /\.(md|markdown|mdx)$/i.test(name);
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

export function filePreviewHeadHtml(file, fallbackName) {
  const name = (file && file.name) || fallbackName || '文件';
  const language = fileLanguage(file);
  return '<div class="rf-ph"><b>' + esc(name) + '</b>' +
    '<span class="rf-tags">' +
      (language ? '<span class="rf-lang">' + esc(language) + '</span>' : '') +
      '<span>' + esc(fmtBytes(file && file.sizeBytes)) + '</span>' +
      '<span>' + esc(fmtDate(file && file.modifiedAt)) + '</span>' +
    '</span></div>';
}

export function filePreviewNoteHtml(file) {
  return file && file.truncated
    ? '<div class="rf-note">文件超过 1 MiB，已截断显示。</div>'
    : '';
}

export function filePreviewBodyHtml(file) {
  if (!file) return '<div class="empty rf-empty">文件内容不可用</div>';
  if (file.reason === 'binary' || file.binary === true) {
    return '<div class="empty rf-empty">二进制文件，暂不支持预览（' + esc(fmtBytes(file.sizeBytes)) + '）</div>';
  }
  if (file.reason === 'too_large') {
    return '<div class="empty rf-empty">文件超过 1 MiB 预览上限（' + esc(fmtBytes(file.sizeBytes)) + '）</div>';
  }
  if (file.content === null || file.content === undefined) {
    return '<div class="empty rf-empty">文件内容不可用</div>';
  }
  if (isMarkdownFile(file)) {
    return '<div class="md-body rf-md">' + renderMarkdown(file.content) + '</div>';
  }
  return '<pre class="rf-pre"><code>' + esc(file.content) + '</code></pre>';
}

export function directoryTruncatedNoteHtml() {
  return '<div class="rf-note">目录条目超过 2000 条，仅显示前 2000 条。</div>';
}
