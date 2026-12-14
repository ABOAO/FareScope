# FareScope 驗證紀錄

## 已驗證的原型行為

初始單檔原型於 2026-12-14 在 Chrome、靜態 HTTP 預覽 Origin `http://127.0.0.1:4173` 測試：

| 項目 | 結果 |
|---|---|
| 預設結果 | 6 筆固定 DEMO，價格升冪正確 |
| SFO＋直飛 | 1 筆 DEMO-003，表格與圖表相符 |
| 時長排序 | 680、725、750、1080、1170、1215 分鐘 |
| 改到沒有 fixture 的日期 | 0 筆，不產生假裝即時的價格 |
| 回程早於去程 | 顯示日期錯誤 |
| 瀏覽器 XLSX 下載 | 6 筆及 1 筆兩份匯出檔均成功 |
| XLSX 讀回 | openpyxl 可解析，兩工作表、數字型金額、無公式、ZIP CRC 正確 |
| 公開機場 GET | 瀏覽器 HTTP 200，cors JSON array，10,379 筆參考資料 |
| 未帶 Token 價格 GET | 瀏覽器 TypeError，未取得可讀內容；獨立 HTTP 檢查 401 |

原始 API 診斷保存於 [browser-api-diagnostics.json](evidence/browser-api-diagnostics.json) 與 [http-check.json](evidence/http-check.json)。紀錄的是當次測試，不是所有 Origin 或供應商的通用結果。

## v0.1.0 專案整理

本版本將原型拆成 HTML／CSS／JavaScript，加入 FareScope 品牌、提高標籤字級，並在空結果時停用 Excel 匯出。JavaScript 可透過 `npm run check` 檢查。GitHub Actions 每次 push／pull request 執行相同檢查。

## 專案拆檔後的瀏覽器確認

2026-12-14 以靜態預覽的 `/FareScope/` 子路徑重新檢查：

- CSS 與 JavaScript 相對路徑載入正常，FareScope 品牌與 6 筆 DEMO 顯示正確。
- 去程改為 2027-03-02 後無結果，Excel 按鈕停用；還原條件後重新啟用。
- SFO＋直飛只顯示 DEMO-003，表格與圖表相符。
- 實際點擊匯出下載，openpyxl 讀回 1 筆、價格 26800 為數字，兩工作表及 ZIP CRC 正確，無公式。
- 完整桌面版面已檢視；此次未重複發出外部票價請求。

## 驗證邊界

- 介面與 Excel 的價格均為 DEMO。
- 尚無取得正式授權的機票 API 測試。
- 未從 API 取得可訂購的真實票價。
- 既有原型證據不是實際 `github.io` Origin 的跨站驗證；Pages 上線後需要另行確認。
- 沒有使用 Excel 桌面程式驗證所有版本的顯示效果。
- 沒有以定時任務查價，也沒有將查詢寫入資料庫。
