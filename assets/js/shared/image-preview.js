/**
 * 文件图片预览（L2 共享视图辅助）
 *
 * 只负责图片格式白名单、<img> 占位渲染与失败诊断。原始字节由浏览器从同源
 * raw URL 直接加载；只有 <img> 解码失败时才发一次小请求读取错误响应，不把
 * 成功图片读入 JS 内存。
 */

import { DF } from '../ui.js';

const { esc } = DF;

const MIME_BY_EXT = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  avif: 'image/avif'
};

const IMAGE_MIMES = new Set(Object.values(MIME_BY_EXT));

function extensionOf(file) {
  const name = String((file && (file.name || file.path)) || '');
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

/** 优先使用受支持的 contentType，否则按文件扩展名判断。 */
export function imageMime(file) {
  if (!file) return '';
  const contentType = String(file.contentType || '').split(';')[0].trim().toLowerCase();
  if (IMAGE_MIMES.has(contentType)) return contentType;
  return MIME_BY_EXT[extensionOf(file)] || '';
}

export function isPreviewableImage(file) {
  return !!imageMime(file);
}

export function imagePreviewHtml(file, url) {
  const name = (file && file.name) || '图片';
  return '<div class="rf-image" data-image-preview data-image-state="loading">' +
    '<div class="rf-image-loading" role="status">正在加载图片…</div>' +
    '<img class="rf-image-el" src="' + esc(url) + '" alt="' + esc(name) + '" decoding="async" draggable="false">' +
    '<div class="rf-image-error" role="alert" hidden></div>' +
    '</div>';
}

/** 读取图片错误响应并映射为界面文案；非 JSON 错误体只按 HTTP 状态归类。 */
export async function imageErrorFromResponse(response) {
  let payload = null;
  try { payload = await response.json(); } catch { /* 非 JSON 错误体 */ }
  const error = payload && payload.error && typeof payload.error === 'object' ? payload.error : payload;
  return imageErrorText({
    status: response.status,
    code: error && error.code,
    details: error && error.details
  });
}

/** 图片 raw 端点的错误响应映射为界面文案；不展示后端原始 message。 */
export function imageErrorText(err) {
  const status = err && typeof err.status === 'number' ? err.status : 0;
  const code = err && err.code;
  const details = err && err.details && typeof err.details === 'object' ? err.details : {};
  if (code === 'workspace_files_disabled') return '工作区文件面未开启，无法预览图片。';
  if (code === 'file_permission_denied') return '没有权限访问该图片。';
  if (code === 'client_unsupported') {
    if (details.reason === 'client_not_seen') return '执行节点尚未连接，无法预览图片。';
    if (details.capability === 'file-preview-images' || details.reason === 'capability_missing') {
      return '执行节点暂不支持图片预览，请升级后重试。';
    }
    return '执行节点暂不支持图片预览。';
  }
  if (details.limit === 'preview_image_bytes' || status === 413) return '图片超过 8 MiB 预览上限。';
  if (details.reason === 'unsupported_image_format' || status === 415) return '不支持的图片格式。';
  if (status === 400) return '图片路径不合法，无法预览。';
  if (status === 403) return '没有权限访问该图片。';
  if (status === 404) return '图片文件不存在或已被移除。';
  if (status === 410) return '运行记录已按保留策略清理，无法预览图片。';
  if (status === 502 || status === 503 || status === 504) return '执行节点或后端服务暂不可用，请稍后重试。';
  if (status === 0) return '无法连接后端，请检查服务后重试。';
  return '图片加载失败，请稍后重试。';
}

function setImageState(container, state) {
  container.dataset.imageState = state;
}

function showImageError(container, message) {
  setImageState(container, 'error');
  const note = container.querySelector('.rf-image-error');
  if (!note) return;
  note.textContent = message;
  note.hidden = false;
}

async function diagnoseImage(container, img) {
  if (container.dataset.imageDiagnosing === '1') return;
  container.dataset.imageDiagnosing = '1';
  let message = '图片加载失败，请稍后重试。';
  try {
    const response = await fetch(img.src, { credentials: 'same-origin', cache: 'no-store' });
    if (response.ok) {
      if (response.body && typeof response.body.cancel === 'function') {
        try { await response.body.cancel(); } catch { /* 浏览器已消费完流 */ }
      }
      message = '图片无法显示，请确认文件格式有效。';
    } else {
      message = await imageErrorFromResponse(response);
    }
  } catch {
    message = imageErrorText({ status: 0 });
  }
  if (!container.isConnected) return;
  showImageError(container, message);
}

/** 插入图片占位后调用：绑定 load/error；成功只改状态，失败才读取错误响应。 */
export function enhanceImagePreviews(root) {
  if (!root) return;
  root.querySelectorAll('[data-image-preview]').forEach(function (container) {
    if (container.dataset.imageBound === '1') return;
    container.dataset.imageBound = '1';
    const img = container.querySelector('.rf-image-el');
    if (!img) {
      showImageError(container, '图片内容不可用。');
      return;
    }
    img.addEventListener('load', function () {
      if (container.isConnected) setImageState(container, 'done');
    }, { once: true });
    img.addEventListener('error', function () {
      if (container.isConnected) diagnoseImage(container, img);
    }, { once: true });
    if (img.complete) {
      if (img.naturalWidth > 0) setImageState(container, 'done');
      else diagnoseImage(container, img);
    }
  });
}
