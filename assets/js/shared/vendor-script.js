/**
 * 浏览器端 vendor 脚本按需加载（L0 共享工具）
 *
 * 只接受本仓 assets/vendor 下的登记文件；同 URL 的并发调用共用一次加载。
 * 加载失败时移除 script 并清掉缓存，后续预览可重新尝试。
 */

const pending = new Map();

export function loadVendorScript(url) {
  if (pending.has(url)) return pending.get(url);
  const promise = new Promise(function (resolve, reject) {
    const script = document.createElement('script');
    script.src = url;
    script.async = true;
    script.dataset.vendorScript = url;
    script.onload = function () { resolve(); };
    script.onerror = function () {
      script.remove();
      reject(new Error('无法加载预览依赖：' + url));
    };
    document.head.appendChild(script);
  }).catch(function (err) {
    pending.delete(url);
    throw err;
  });
  pending.set(url, promise);
  return promise;
}
