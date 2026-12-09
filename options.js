"use strict";
const $ = id => document.getElementById(id);
const read = () => browser.storage.local.get(DEFAULTS);

// 依序寫入，避免快速連續操作互相覆蓋
let queue = Promise.resolve();
function update(change) {
  const job = queue.then(async () => {
    const s = await read();
    await browser.storage.local.set({ entries: change(s.entries) });
  });
  queue = job.catch(e => { $("status").textContent = "儲存失敗：" + e.message; });
  return job;
}

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

const kb = n => (n / 1024).toFixed(1) + " KB";
const shortUrl = u => (u.length > 70 ? u.slice(0, 67) + "…" : u);

/* ---------- 設定 ---------- */

const CHECKS = ["enabled", "scanXhr", "recordRecent", "contextMenu", "hideElements"];

async function renderSettings() {
  const s = await read();
  for (const k of CHECKS) $(k).checked = s[k];
  $("minRecordKB").value = s.minRecordKB;
  $("hideMode").value = s.hideMode;
  $("containerSelector").value = s.containerSelector;
  $("minRecordKB").disabled = !s.recordRecent;
  $("hideMode").disabled = $("containerSelector").disabled = !s.hideElements;
}

for (const k of CHECKS) $(k).onchange = () => browser.storage.local.set({ [k]: $(k).checked });
$("hideMode").onchange = () => browser.storage.local.set({ hideMode: $("hideMode").value });
$("containerSelector").onchange = () => browser.storage.local.set({ containerSelector: $("containerSelector").value.trim() });
$("minRecordKB").onchange = () => {
  const v = Math.max(0, Math.min(10000, Math.round(Number($("minRecordKB").value) || 0)));
  browser.storage.local.set({ minRecordKB: v });
};

/* ---------- 最近載入的圖片 ---------- */

function addFromRecent(item) {
  let host = "";
  try { host = new URL(item.url).hostname; } catch (e) {}
  return update(list => list.some(e => e.hash === item.hash)
    ? list
    : [{ hash: item.hash, type: item.type, size: item.size, url: item.url, label: host, enabled: true }, ...list]);
}

async function renderRecent() {
  const [recent, s] = await Promise.all([
    browser.runtime.sendMessage({ cmd: "getRecent" }).catch(() => []),
    read()
  ]);
  const items = recent || [];
  const listed = new Set(s.entries.map(e => e.hash));
  $("recentCount").textContent = items.length;
  $("recentEmpty").hidden = items.length > 0;
  $("recent").replaceChildren(...items.map(item => {
    const card = el("div", null, "card" + (item.hit ? " hit" : ""));
    const thumb = el("div", null, "thumb");
    if (item.thumb) {
      const img = document.createElement("img");
      img.src = item.thumb;
      img.alt = "";
      thumb.append(img);
    } else {
      thumb.textContent = item.type;
    }
    const dims = item.w ? `${item.w}×${item.h}` : "";
    const meta = el("div", [item.type, kb(item.size), dims].filter(Boolean).join("｜"), "detail");
    const link = el("div", shortUrl(item.url), "detail");
    link.title = item.url;
    const time = el("div", new Date(item.time).toLocaleTimeString(), "detail");
    const isListed = listed.has(item.hash);
    const btn = el("button", isListed ? "已在清單" : "封鎖");
    btn.disabled = isListed;
    btn.onclick = () => addFromRecent(item);
    card.append(thumb);
    if (item.hit) card.append(el("div", "已攔截", "badge"));
    card.append(meta, link, time, btn);
    return card;
  }));
}

$("clearRecent").onclick = () => browser.runtime.sendMessage({ cmd: "clearRecent" });

browser.runtime.onMessage.addListener(msg => {
  if (msg && msg.cmd === "recentChanged") renderRecent();
});

/* ---------- 封鎖清單 ---------- */

async function renderList() {
  const { entries } = await read();
  $("count").textContent = entries.length;
  $("list").replaceChildren(...entries.map(entry => {
    const row = el("tr");
    const box = el("input");
    box.type = "checkbox";
    box.checked = entry.enabled;
    box.setAttribute("aria-label", "啟用此項目");
    box.onchange = () => update(list => list.map(e => e.hash === entry.hash ? { ...e, enabled: box.checked } : e));
    const info = el("td");
    info.append(el("div", entry.label || "（無備註）"), el("div", entry.url, "detail"), el("div", "SHA-256: " + entry.hash, "detail"));
    const del = el("button", "刪除");
    del.onclick = () => update(list => list.filter(e => e.hash !== entry.hash));
    const first = el("td"), last = el("td");
    first.append(box);
    last.append(del);
    row.append(first, info, el("td", `${entry.type}／${kb(entry.size)}`), last);
    return row;
  }));
}

$("form").onsubmit = async event => {
  event.preventDefault();
  const url = $("url").value.trim();
  const label = $("label").value.trim();
  $("add").disabled = true;
  $("status").textContent = "下載並計算中…";
  try {
    const r = await browser.runtime.sendMessage({ cmd: "fingerprint", url });
    if (!r.ok) throw new Error(r.error);
    let duplicate = false;
    await update(list => {
      duplicate = list.some(e => e.hash === r.hash);
      if (duplicate) return list;
      const short = url.startsWith("data:") ? url.slice(0, 60) + "…" : url;
      return [{ hash: r.hash, type: r.type, size: r.size, url: short, label, enabled: true }, ...list];
    });
    $("status").textContent = duplicate ? "清單中已有相同內容的項目。" : "已加入封鎖清單。";
    $("form").reset();
  } catch (e) {
    $("status").textContent = "失敗：" + e.message;
  } finally {
    $("add").disabled = false;
  }
};

/* ---------- 啟動 ---------- */

function renderAll() {
  renderSettings();
  renderList();
  renderRecent();
}

browser.storage.onChanged.addListener(renderAll);
renderAll();
