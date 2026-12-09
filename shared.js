"use strict";
// 背景頁、設定頁、內容腳本共用的常數

const DEFAULTS = {
  enabled: true,
  entries: [],
  recordRecent: true,      // 記錄最近載入的圖片（只存在記憶體）
  minRecordKB: 20,         // 小於此大小的圖片不記錄（過濾圖示、追蹤像素）
  scanXhr: true,           // 也檢查 fetch / XHR 載入的圖片資料
  hideElements: false,     // 命中時處理頁面上對應的元素
  hideMode: "hide",        // "hide"＝display:none，"remove"＝從頁面移除
  containerSelector: "",   // 進階：自訂容器的 CSS 選擇器
  contextMenu: true        // 圖片右鍵選單「封鎖此圖片」
};

// 被封鎖的圖片會換成這個尺寸的透明 GIF，內容腳本靠尺寸辨識要處理哪個元素。
// 背景頁的佔位圖必須與這裡一致。
const MARK_W = 7;
const MARK_H = 11;

const MAX_RECENT = 30;
