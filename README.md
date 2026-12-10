# 媒體指紋封鎖器 Media Hash Blocker

> **測試版（0.x）**：功能可用，但仍在實測階段，可能有未發現的問題。歡迎到 [Issues](https://github.com/jmsch23280866/media-hash-blocker/issues) 回報。

Firefox 擴充功能：依圖片**實際內容的 SHA-256 校驗值**封鎖圖片與 GIF，不看網址。同一張圖不管出現在哪個網址、哪個頁面，封鎖一次就擋得到。

*English: a Firefox extension that blocks images and GIFs by the SHA-256 hash of their content instead of their URL. Block an image once and it stays blocked wherever it shows up. Desktop Firefox only. Beta.*

## 適合的情境

有些網站會在不同頁面、以不同網址重複放同一張圖，例如圖片閱讀頁裡的宣傳頁。用網址封鎖會一直漏，用內容校驗值就不會。

## 功能

- 依 SHA-256 封鎖圖片與 GIF，命中的圖片會在頁面收到之前就被換成 7×11 的透明圖
- **最近載入的圖片**面板（最近 30 張）：看頁面載入了什麼，一鍵封鎖
- 圖片右鍵選單「封鎖此圖片」（可關閉）
- 可選擇是否隱藏或移除被封鎖圖片所在的頁面容器
- 可檢查 `fetch`／XHR 載入、再轉成 `blob:` 顯示的圖片（漫畫站常用，可關閉）
- 封鎖清單的項目可隨時停用或刪除
- 以網址新增：貼上圖片網址，自動下載並計算校驗值

## 安裝

目前尚未上架 Firefox 附加元件商店（AMO），可用下列方式安裝。

**暫時安裝（測試用）**
1. 網址列輸入 `about:debugging#/runtime/this-firefox`
2. 按「載入暫用附加元件」，選擇專案裡的 `manifest.json`
3. 關閉 Firefox 後會失效

**長期安裝（ESR、Developer Edition、Nightly）**
1. 將專案打包成 `.xpi`（見下方「打包」）
2. 在 `about:config` 把 `xpinstall.signatures.required` 設為 `false`
3. 在 `about:addons` 點齒輪，選「從檔案安裝附加元件」

一般版 Firefox 不接受未簽章的擴充功能。

安裝後點工具列圖示即可開啟設定頁。若要在私密視窗使用，請在附加元件管理頁開啟「在隱私視窗中執行」。

## 使用方式

1. 到想處理的網頁，瀏覽到會出現該圖片的位置
2. 開啟設定頁，在「最近載入的圖片」找到那張圖，按「封鎖」
3. 重新整理頁面。同一張圖之後在任何網址出現都會被擋下
4. 若要還原，在封鎖清單取消勾選或刪除該項目

也可以在圖片上按右鍵，選「封鎖此圖片（媒體指紋）」。

## 設定

| 設定 | 預設 | 說明 |
|---|---|---|
| 啟用封鎖功能 | 開 | 總開關 |
| 檢查 fetch／XHR 載入的圖片資料 | 開 | 只處理回應為 `image/*` 或二進位資料、且小於 30 MB 的請求 |
| 記錄最近載入的圖片 | 開 | 只存在記憶體，瀏覽器關閉即清除，私密視窗不記錄 |
| 只記錄大於 N KB 的圖片 | 20 | 過濾圖示與追蹤像素 |
| 圖片右鍵選單 | 開 | 加入「封鎖此圖片」 |
| 封鎖時一併處理對應的頁面元素 | 關 | 命中時隱藏或移除圖片所在容器，變更後需重新整理頁面 |
| 處理方式 | 隱藏 | 「隱藏」為 `display:none`，「移除」會從頁面刪除節點，後者可能影響網站腳本 |
| 容器選擇器 | 空 | 進階：自訂要處理的容器（CSS 選擇器） |

未填容器選擇器時，會往上找最多 3 層「只包著這張圖」的外層。遇到有 `id`、或還包著其他內容的外層就停止。若誤處理了整個閱讀區，請填入選擇器。

## 限制

- **只比對完全相同的檔案。** 重新壓縮、縮放、加浮水印後的版本是不同的檔案，不會命中。
- 不處理 `<video>`。
- 畫在 canvas 上的圖會被封鎖，但頁面上沒有 `<img>`，無法隱藏容器。
- 網站若在瀏覽器內解密或轉換圖片，右鍵封鎖算出的校驗值會與網路上收到的不同，請改用「最近載入的圖片」面板。
- 超過 30 MB 的檔案直接放行。
- 圖片上蓋著透明遮罩層時，右鍵不會出現圖片選項。
- 僅支援桌面版 Firefox，未在 Android 上測試。
- 封鎖會讓整張圖先下載完才能判斷，大圖可能稍微延遲顯示。

## 隱私

- 不需帳號、沒有統計分析、不會傳送任何資料給開發者或第三方
- 封鎖清單存在瀏覽器本機（`storage.local`）
- 最近載入的圖片（含縮圖與網址）只存在背景頁記憶體，不寫入磁碟
- 只有在你以網址新增、或使用右鍵封鎖時，擴充功能才會下載該圖片以計算校驗值

## 使用的權限

| 權限 | 用途 |
|---|---|
| `webRequest`、`webRequestBlocking`、`<all_urls>` | 使用 `filterResponseData`（Firefox 專屬）在頁面收到圖片前計算校驗值並攔截 |
| `storage` | 在本機儲存封鎖清單與設定 |
| `menus` | 圖片右鍵選單 |
| `notifications` | 右鍵封鎖後顯示一行結果 |
| 內容腳本（所有網站） | 僅用於隱藏或移除被封鎖圖片的容器，預設關閉，不讀取頁面文字，也不傳送資料 |

## 運作原理

```
頁面請求圖片 ─► filterResponseData 暫存回應 ─► 計算 SHA-256
                                              │
                      在封鎖清單 ─► 換成 7×11 透明 GIF
                      不在清單   ─► 原樣放行（並記錄到「最近載入」）
```

被換成的透明圖尺寸固定為 7×11，內容腳本靠這個尺寸找出要處理的 `<img>`，所以經由 `blob:` 載入的圖片也能處理。

為什麼選 SHA-256：誤判機率在實務上可視為零，且瀏覽器內建、速度快。代價是只能辨認完全相同的檔案。

## 檔案結構

| 檔案 | 說明 |
|---|---|
| `manifest.json` | Manifest V2（`filterResponseData` 需要 blocking webRequest） |
| `shared.js` | 背景頁、設定頁、內容腳本共用的常數與預設值 |
| `background.js` | 攔截回應、比對、最近載入紀錄、右鍵選單 |
| `content.js` | 隱藏或移除被封鎖圖片的容器 |
| `options.html` / `.css` / `.js` | 設定頁 |

沒有建置步驟，也沒有任何第三方程式庫，所有程式碼都是未壓縮的原始碼。

## 開發

1. 在 `about:debugging#/runtime/this-firefox` 載入 `manifest.json`
2. 修改程式後，在同一頁按「重新載入」
3. 背景頁的記錄：在 `about:debugging` 該擴充功能旁按「檢查」

**打包**

專案根目錄附有一鍵打包腳本，產生的檔案放在 `dist/media-hash-blocker-<版本>.xpi`（版本取自 `manifest.json`）：

| 系統 | 做法 |
|---|---|
| Linux／macOS | 執行 `./build.sh`（需要 `zip` 或 `python3`） |
| Windows | 在檔案總管雙擊 `build.bat`，或在終端機執行 `build.bat nopause` |

新增程式檔案時，記得同步修改 `build.sh` 與 `build.ps1` 開頭的檔案清單。

## 授權

[Mozilla Public License 2.0](LICENSE)

## 聯絡

- 問題與建議：[GitHub Issues](https://github.com/jmsch23280866/media-hash-blocker/issues)
- Email：jmsch23280866+mediahashblocker@gmail.com
