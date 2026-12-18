'use strict';

// أدوات مساعدة مشتركة بين وحدات التطبيق (تنسيق الوقت والتحميل الكسول الآمن).
(function () {
  const scriptPromises = new Map();
  const stylePromises = new Map();

  function formatTime(sec) {
    if (sec == null || isNaN(sec) || sec < 0) return '00:00';
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function loadScriptOnce(src) {
    if (scriptPromises.has(src)) return scriptPromises.get(src);
    const promise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing && existing.dataset.loaded === '1') {
        resolve();
        return;
      }
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => {
        script.dataset.loaded = '1';
        resolve();
      };
      script.onerror = () => {
        scriptPromises.delete(src);
        script.remove();
        reject(new Error(`Failed to load script: ${src}`));
      };
      document.head.appendChild(script);
    });
    scriptPromises.set(src, promise);
    return promise;
  }

  function loadStyleOnce(href) {
    if (stylePromises.has(href)) return stylePromises.get(href);
    const promise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`link[rel="stylesheet"][href="${href}"]`);
      if (existing) {
        resolve();
        return;
      }
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.onload = () => resolve();
      link.onerror = () => {
        stylePromises.delete(href);
        link.remove();
        reject(new Error(`Failed to load stylesheet: ${href}`));
      };
      document.head.appendChild(link);
    });
    stylePromises.set(href, promise);
    return promise;
  }

  window.QuranUtils = { formatTime, loadScriptOnce, loadStyleOnce };
  window.formatTime = formatTime;
})();
