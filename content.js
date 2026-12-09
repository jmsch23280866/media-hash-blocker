"use strict";
// 內容腳本：被封鎖的圖片會被換成固定尺寸（MARK_W × MARK_H）的透明圖。
// 這裡靠尺寸找出它們，並依設定隱藏或移除所在的容器。
// 不依賴圖片網址，所以經由 blob: 顯示的圖片也能處理。
(() => {
  const cfg = {
    hideElements: DEFAULTS.hideElements,
    hideMode: DEFAULTS.hideMode,
    containerSelector: DEFAULTS.containerSelector
  };
  const observer = new MutationObserver(mutations => {
    for (const m of mutations) {
      for (const n of m.addedNodes) if (n.nodeType === 1) scan(n);
    }
  });

  function isMarker(img) {
    return img.complete && img.naturalWidth === MARK_W && img.naturalHeight === MARK_H;
  }

  function hasOwnText(el) {
    for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent.trim()) return true;
    return false;
  }

  // 找出要處理的容器：優先用自訂選擇器；否則往上找「只包著這張圖」的外層，最多 3 層
  function findContainer(img) {
    if (cfg.containerSelector) {
      try {
        const m = img.closest(cfg.containerSelector);
        if (m) return m;
      } catch (e) { /* 選擇器寫錯就退回自動判斷 */ }
    }
    let node = img;
    for (let i = 0; i < 3; i++) {
      const p = node.parentElement;
      if (!p || /^(HTML|BODY|MAIN|ARTICLE)$/.test(p.tagName)) break;
      if (p.id || p.children.length !== 1 || hasOwnText(p)) break;
      node = p;
    }
    return node;
  }

  function check(img) {
    if (!isMarker(img)) return;
    try {
      const target = findContainer(img);
      if (cfg.hideMode === "remove") target.remove();
      else target.style.setProperty("display", "none", "important");
    } catch (e) { /* 不影響網頁運作 */ }
  }

  function scan(root) {
    if (root.tagName === "IMG") { check(root); return; }
    if (root.querySelectorAll) for (const img of root.querySelectorAll("img")) check(img);
  }

  // 圖片載入完成：capture 階段可以收到所有 <img> 的 load 事件
  document.addEventListener("load", e => {
    if (cfg.hideElements && e.target && e.target.tagName === "IMG") check(e.target);
  }, true);

  function applyConfig() {
    if (cfg.hideElements) {
      observer.observe(document, { childList: true, subtree: true });
      scan(document);   // 補掃設定載入前就已完成的圖片（例如預載後才插入頁面的圖片）
    } else {
      observer.disconnect();
    }
  }

  browser.storage.local.get({
    hideElements: DEFAULTS.hideElements,
    hideMode: DEFAULTS.hideMode,
    containerSelector: DEFAULTS.containerSelector
  }).then(s => { Object.assign(cfg, s); applyConfig(); });

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    let touched = false;
    for (const k of Object.keys(cfg)) {
      if (changes[k]) { cfg[k] = changes[k].newValue === undefined ? DEFAULTS[k] : changes[k].newValue; touched = true; }
    }
    if (touched) applyConfig();
  });

  // 右鍵封鎖 blob: 圖片時，由背景頁請這裡代為讀取（blob 網址只有同一頁面讀得到）
  browser.runtime.onMessage.addListener(msg => {
    if (!msg || msg.cmd !== "fetchBytes") return;
    return fetch(msg.url)
      .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); })
      .then(bytes => ({ ok: true, bytes }), e => ({ ok: false, error: String((e && e.message) || e) }));
  });
})();
