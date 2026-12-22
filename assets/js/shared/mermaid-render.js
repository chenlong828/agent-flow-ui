/**
 * Mermaid 图渲染（L0 共享适配器）
 *
 * 只封装 DEP-0003 mermaid：宿主传入含源码的占位容器，渲染成功后替换为 SVG；
 * 语法/加载失败时保留源码并在容器内显示错误提示，不把失败抛到页面。
 * 图库按需动态加载，只有出现 mermaid 围栏或 .mmd/.mermaid 文件时才加载。
 */

import { loadVendorScript } from './vendor-script.js';

const MERMAID_URL = '/assets/vendor/mermaid/13.0.0/mermaid.min.js';

let mermaidPromise = null;
let renderSeq = 0;

function ensureMermaid() {
  if (window.mermaid && typeof window.mermaid.render === 'function') return Promise.resolve(window.mermaid);
  if (!mermaidPromise) {
    mermaidPromise = loadVendorScript(MERMAID_URL).then(function () {
      if (!window.mermaid || typeof window.mermaid.render !== 'function') {
        throw new Error('Mermaid 组件不可用');
      }
      window.mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'base',
        themeVariables: {
          fontFamily: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
          fontSize: '13px',
          primaryColor: '#eef4ff',
          primaryTextColor: '#1f2937',
          primaryBorderColor: '#93c5fd',
          lineColor: '#64748b',
          secondaryColor: '#f8fafc',
          tertiaryColor: '#f1f5f9'
        },
        flowchart: { htmlLabels: false },
        sequence: { useMaxWidth: true },
        gantt: { useMaxWidth: true }
      });
      return window.mermaid;
    }).catch(function (err) {
      mermaidPromise = null;
      throw err;
    });
  }
  return mermaidPromise;
}

function sourceOf(container) {
  const code = container.querySelector('pre code');
  return code ? code.textContent : '';
}

function shortError(err) {
  const text = String((err && err.message) || err || '').replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, 300) : '语法错误';
}

function showError(container, message) {
  const note = document.createElement('div');
  note.className = 'mermaid-error';
  note.setAttribute('role', 'alert');
  note.textContent = message;
  container.appendChild(note);
  container.dataset.mermaidState = 'error';
}

/**
 * 渲染一个占位容器。调用方只调用一次；重复调用会直接返回。
 * 容器在异步等待期间被重新渲染/移除时丢弃结果，避免旧文件图覆盖新文件。
 */
export async function renderMermaid(container) {
  if (!container || container.dataset.mermaidState) return;
  const source = sourceOf(container).trim();
  if (!source) {
    container.dataset.mermaidState = 'empty';
    showError(container, 'Mermaid 内容为空。');
    return;
  }
  container.dataset.mermaidState = 'loading';
  const id = 'mmd-' + Date.now().toString(36) + '-' + (++renderSeq);
  let mermaid;
  try {
    mermaid = await ensureMermaid();
    if (!container.isConnected) { container.dataset.mermaidState = 'detached'; return; }
    const rendered = await mermaid.render(id, source);
    if (!container.isConnected) { container.dataset.mermaidState = 'detached'; return; }
    container.innerHTML = rendered.svg;
    container.dataset.mermaidState = 'done';
    container.classList.add('is-rendered');
  } catch (err) {
    if (!container.isConnected) { container.dataset.mermaidState = 'detached'; return; }
    const missing = err && /加载预览依赖/.test(String(err.message || ''));
    showError(container, missing
      ? 'Mermaid 渲染组件加载失败，已显示源码。'
      : 'Mermaid 图语法错误：' + shortError(err));
  } finally {
    const stray = document.getElementById(id);
    if (stray && stray.querySelector('svg')) stray.remove();
  }
}
