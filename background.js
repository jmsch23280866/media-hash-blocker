"use strict";

const MAX_BYTES = 30 * 1024 * 1024;   // 超過此大小的圖片直接放行
const THUMB_SIZE = 120;               // 縮圖最長邊（像素）
const MAX_PENDING_THUMBS = 8;         // 等待產生縮圖的上限，避免預載多頁時佔用過多記憶體
const EXT_URL = browser.runtime.getURL("");

// 7×11 的全透明 GIF，尺寸需與 shared.js 的 MARK_W / MARK_H 一致
const PLACEHOLDER = Uint8Array.from(
  atob("R0lGODlhBwALAIEAAAAAAP///wAAAAAAACH5BAEAAAAALAAAAAAHAAsAAAgQAAEIHEiwoMGDCBMqXLgwIAA7"),
  c => c.charCodeAt(0)
);

const MIME = {
  GIF: "image/gif", PNG: "image/png", JPEG: "image/jpeg", WebP: "image/webp",
  AVIF: "image/avif", BMP: "image/bmp", ICO: "image/x-icon"
};

let state = { ...DEFAULTS };
let blocked = new Set();
let loaded = false;
let recent = [];      // 最近載入的圖片：只存在記憶體，瀏覽器關閉就清除
let seq = 0;

/* ---------- 設定與封鎖清單 ---------- */

function apply() {
  const next = new Set(state.enabled ? state.entries.filter(e => e.enabled).map(e => e.hash) : []);
  const changed = next.size !== blocked.size || [...next].some(h => !blocked.has(h));
  blocked = next;
  // 清除記憶體快取，讓新規則對之後的載入生效
  if (changed) browser.webRequest.handlerBehaviorChanged();
}

function syncMenu() {
  browser.menus.removeAll().then(() => {
    if (!state.contextMenu) return;
    browser.menus.create({ id: "block-image", title: "封鎖此圖片（媒體指紋）", contexts: ["image"] });
  }).catch(e => console.error("選單設定失敗", e));
}

const ready = browser.storage.local.get(DEFAULTS).then(s => {
  state = s;
  loaded = true;
  apply();
  syncMenu();
});

browser.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  const menuBefore = state.contextMenu;
  for (const [k, v] of Object.entries(changes)) {
    state[k] = v.newValue === undefined ? DEFAULTS[k] : v.newValue;
  }
  apply();
  if (loaded && state.contextMenu !== menuBefore) syncMenu();
});

/* ---------- 工具函式 ---------- */

async function sha256(bytes) {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, "0")).join("");
}

function concat(chunks, total) {
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) { out.set(new Uint8Array(c), offset); offset += c.byteLength; }
  return out;
}

function detectType(b) {
  const s = (from, to) => String.fromCharCode(...b.subarray(from, to));
  if (s(0, 4) === "GIF8") return "GIF";
  if (b[0] === 0x89 && s(1, 4) === "PNG") return "PNG";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "JPEG";
  if (s(0, 4) === "RIFF" && s(8, 12) === "WEBP") return "WebP";
  if (s(4, 8) === "ftyp" && /avif|avis/.test(s(8, 32))) return "AVIF";
  if (s(0, 2) === "BM" && !b[6] && !b[7] && !b[8] && !b[9]) return "BMP";
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0 && (b[4] | (b[5] << 8)) > 0) return "ICO";
  if (/<svg[\s>]/i.test(new TextDecoder().decode(b.subarray(0, 1024)))) return "SVG";
  return null;
}

/* ---------- 最近載入的圖片 ---------- */

let notifyTimer = null;
function notifyRecent() {
  if (notifyTimer) return;
  notifyTimer = setTimeout(() => {
    notifyTimer = null;
    browser.runtime.sendMessage({ cmd: "recentChanged" }).catch(() => {}); // 設定頁沒開時會失敗，忽略
  }, 300);
}

let pendingThumbs = 0;
let thumbChain = Promise.resolve();

async function makeThumb(body, type) {
  const bmp = await createImageBitmap(new Blob([body], { type: MIME[type] }));
  try {
    const scale = Math.min(1, THUMB_SIZE / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    return { thumb: canvas.toDataURL("image/jpeg", 0.6), w: bmp.width, h: bmp.height };
  } finally {
    bmp.close();
  }
}

// 縮圖一張一張產生，且不阻擋頁面載入
function queueThumb(hash, body, type) {
  if (!MIME[type] || pendingThumbs >= MAX_PENDING_THUMBS) return;
  pendingThumbs++;
  thumbChain = thumbChain.then(async () => {
    try {
      const t = await makeThumb(body, type);
      const item = recent.find(x => x.hash === hash);
      if (item) { Object.assign(item, t); notifyRecent(); }
    } catch (e) {
      // 解碼失敗就不顯示縮圖
    } finally {
      pendingThumbs--;
    }
  });
}

function record(details, body, r) {
  if (!state.recordRecent || details.incognito) return;
  if (!r.hit && body.length < state.minRecordKB * 1024) return;
  const item = { id: ++seq, hash: r.hash, type: r.type, size: body.length, url: details.url, time: Date.now(), thumb: null, w: 0, h: 0, hit: r.hit };
  const old = recent.findIndex(x => x.hash === r.hash);
  if (old >= 0) {                       // 相同內容只留一筆，移到最前面
    Object.assign(item, { thumb: recent[old].thumb, w: recent[old].w, h: recent[old].h });
    recent.splice(old, 1);
  }
  recent.unshift(item);
  if (recent.length > MAX_RECENT) recent.length = MAX_RECENT;
  notifyRecent();
  if (!item.thumb) queueThumb(r.hash, body, r.type);
}

/* ---------- 攔截回應 ---------- */

async function inspect(body) {
  const type = detectType(body);
  if (!type) return null;
  if (blocked.size === 0 && !state.recordRecent) return { type, hit: false };
  const hash = await sha256(body);
  return { type, hash, hit: blocked.has(hash) };
}

function fromExtension(details) {
  return (details.originUrl || "").startsWith(EXT_URL) || (details.documentUrl || "").startsWith(EXT_URL);
}

function attachFilter(details) {
  const filter = browser.webRequest.filterResponseData(details.requestId);
  let chunks = [], total = 0, passthrough = false;

  filter.ondata = event => {
    if (passthrough) { filter.write(event.data); return; }
    chunks.push(event.data);
    total += event.data.byteLength;
    if (total > MAX_BYTES) {
      passthrough = true;
      for (const c of chunks) filter.write(c);
      chunks = [];
    }
  };

  filter.onstop = async () => {
    if (passthrough || total === 0) { filter.close(); return; }
    const body = concat(chunks, total);
    chunks = [];
    let result = null;
    try {
      await ready;
      result = await inspect(body);
    } catch (e) {
      console.error("比對失敗，放行", e);
    }
    const hit = !!(result && result.hit);
    filter.write(hit ? PLACEHOLDER : body);
    filter.close();
    if (result && result.hash) record(details, body, result);   // 放行之後才處理紀錄與縮圖
  };
}

function idle() {
  return loaded && blocked.size === 0 && !state.recordRecent;
}

// 一般 <img>、CSS 背景圖、srcset、預載的圖片
browser.webRequest.onBeforeRequest.addListener(details => {
  if (idle() || fromExtension(details)) return {};
  attachFilter(details);
  return {};
}, { urls: ["<all_urls>"], types: ["image", "imageset"] }, ["blocking"]);

// fetch / XHR：漫畫站常先用腳本取得圖片資料，再轉成 blob 或畫到 canvas。
// 這類請求什麼都可能是，所以先看回應標頭，只處理圖片或二進位資料。
function imageLikeResponse(headers) {
  let type = "", length = NaN;
  for (const h of headers || []) {
    const n = h.name.toLowerCase();
    if (n === "content-type") type = (h.value || "").toLowerCase();
    else if (n === "content-length") length = Number(h.value);
  }
  if (length > MAX_BYTES) return false;
  return type.startsWith("image/") || type.includes("octet-stream");
}

browser.webRequest.onHeadersReceived.addListener(details => {
  try {
    if (!state.scanXhr || idle() || fromExtension(details)) return {};
    if (details.statusCode < 200 || details.statusCode >= 300) return {};
    if (!imageLikeResponse(details.responseHeaders)) return {};
    attachFilter(details);
  } catch (e) {
    console.error("XHR 攔截失敗", e);
  }
  return {};
}, { urls: ["<all_urls>"], types: ["xmlhttprequest"] }, ["blocking", "responseHeaders"]);

/* ---------- 由網址或位元組取得指紋 ---------- */

async function fingerprintBytes(bytes) {
  const type = detectType(bytes);
  if (!type) throw new Error("不是支援的圖片格式（可能是網頁、影片、防盜連頁面，或格式不在支援清單內）");
  if (bytes.length > MAX_BYTES) throw new Error("檔案超過 30 MB，無法封鎖");
  return { hash: await sha256(bytes), type, size: bytes.length };
}

async function fingerprint(url) {
  if (!/^(https?|data):/i.test(url)) throw new Error("只支援 http、https 或 data 網址");
  const res = await fetch(url, {
    credentials: "include",
    cache: "force-cache",
    headers: { Accept: "image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8,*/*;q=0.5" }
  });
  if (!res.ok) throw new Error("下載失敗，HTTP " + res.status);
  return fingerprintBytes(new Uint8Array(await res.arrayBuffer()));
}

browser.runtime.onMessage.addListener(msg => {
  switch (msg && msg.cmd) {
    case "fingerprint":
      return fingerprint(msg.url).then(r => ({ ok: true, ...r }), e => ({ ok: false, error: e.message }));
    case "getRecent":
      return Promise.resolve(recent);
    case "clearRecent":
      recent = [];
      notifyRecent();
      return Promise.resolve(true);
  }
});

/* ---------- 右鍵選單 ---------- */

let writeQueue = Promise.resolve();
function addEntry(entry) {
  const job = writeQueue.then(async () => {
    const s = await browser.storage.local.get({ entries: [] });
    if (s.entries.some(e => e.hash === entry.hash)) return false;
    await browser.storage.local.set({ entries: [entry, ...s.entries] });
    return true;
  });
  writeQueue = job.catch(() => {});
  return job;
}

function toast(title, message) {
  browser.notifications.create({ type: "basic", iconUrl: "icon.png", title, message }).catch(() => {});
}

browser.menus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "block-image") return;
  try {
    const url = info.srcUrl;
    if (!url) throw new Error("找不到圖片網址");
    let fp;
    if (url.startsWith("blob:")) {
      // blob 網址只有該頁面讀得到，請內容腳本代為取得
      let r;
      try {
        r = await browser.tabs.sendMessage(tab.id, { cmd: "fetchBytes", url }, { frameId: info.frameId || 0 });
      } catch (e) { r = null; }
      if (!r || !r.ok) throw new Error("這張圖是 blob 網址，已失效或讀不到。請改從設定頁的「最近載入的圖片」封鎖。");
      fp = await fingerprintBytes(new Uint8Array(r.bytes));
    } else {
      fp = await fingerprint(url);
    }
    let label = "";
    try { label = new URL(info.pageUrl).hostname; } catch (e) {}
    const shortUrl = url.startsWith("data:") ? url.slice(0, 60) + "…" : url;
    const added = await addEntry({ hash: fp.hash, type: fp.type, size: fp.size, url: shortUrl, label, enabled: true });
    toast(added ? "已加入封鎖清單" : "清單中已有相同內容", `${fp.type}／${(fp.size / 1024).toFixed(1)} KB`);
  } catch (e) {
    toast("封鎖失敗", e.message);
  }
});

browser.browserAction.onClicked.addListener(() => browser.runtime.openOptionsPage());
