/**
 * 代码语法高亮（L0 共享适配器）
 *
 * 只封装 DEP-0002 highlight.js：调用方提供“语言 + 原文”，拿回已转义的 HTML。
 * 高亮库按需动态加载；未识别的语言按纯文本返回，不抛错、不猜业务语义。
 */

import { loadVendorScript } from './vendor-script.js';

const HIGHLIGHT_URL = '/assets/vendor/highlight.js/11.13.0/highlight.min.js';

const LANGUAGE_ALIASES = {
  html: 'xml',
  htm: 'xml',
  svg: 'xml',
  vue: 'xml',
  svelte: 'xml',
  tsx: 'typescript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  shell: 'bash',
  sh: 'bash',
  zsh: 'bash',
  docker: 'dockerfile',
  cs: 'csharp',
  proto: 'protobuf',
  gql: 'graphql',
  yml: 'yaml',
  md: 'markdown',
  'c++': 'cpp',
  'c#': 'csharp',
  'objective-c': 'objectivec',
  plaintext: 'text',
  log: 'text'
};

let hljsPromise = null;

function ensureHighlight() {
  if (window.hljs && typeof window.hljs.getLanguage === 'function') return Promise.resolve(window.hljs);
  if (!hljsPromise) {
    hljsPromise = loadVendorScript(HIGHLIGHT_URL).then(function () {
      if (!window.hljs || typeof window.hljs.getLanguage !== 'function') {
        throw new Error('代码高亮组件不可用');
      }
      return window.hljs;
    }).catch(function (err) {
      hljsPromise = null;
      throw err;
    });
  }
  return hljsPromise;
}

export function highlightLanguage(language) {
  const raw = String(language || '').trim().toLowerCase();
  if (!raw) return '';
  return LANGUAGE_ALIASES[raw] || raw;
}

export async function highlightCode(source, language) {
  const requested = highlightLanguage(language);
  if (!requested || requested === 'text') return null;
  const hljs = await ensureHighlight();
  if (!hljs.getLanguage(requested)) return null;
  return {
    language: requested,
    html: hljs.highlight(String(source == null ? '' : source), { language: requested, ignoreIllegals: true }).value
  };
}
