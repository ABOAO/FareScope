# FareScope 架構與票價來源

## v0.1.0：純前端

GitHub Pages 提供 `index.html`、CSS 與 JavaScript。瀏覽器依固定 DEMO 資料進行篩選、排序與畫圖；Excel 由瀏覽器的 Blob 直接下載至使用者電腦。

- 不需要應用程式後端、資料庫或外部 JavaScript 套件。
- 查詢條件與 API 診斷只留在目前頁面記憶體，重新整理後重置。
- 匯出是使用者主動下載檔案；沒有建立雲端歷史票價庫。
- API 診斷只在使用者點擊時執行，固定端點、單次 GET、8 秒 timeout、正常 CORS、`credentials: omit`、無 Token、不重試。
- DEMO 與 API 診斷分離；讀到機場資料不代表取得票價。

## 目前 DEMO 的範圍

6 筆虛構來回行程，日期為 2027-03-01／2027-03-15，出發 TPE／TSA、目的地 LAX／SFO／SEA。金額是每位成人經濟艙來回的虛構 TWD 數字，時長欄只有虛構去程時間。

這不是「台北到所有美國機場」的完整搜尋，沒有真實可購買報價、行李政策、航班號碼或訂位功能。

## 官方來源查核（2026-12-14）

| 來源 | 目前可確認事項 | 下一步 |
|---|---|---|
| [Travelpayouts Data API](https://support.travelpayouts.com/hc/en-us/articles/203956163-Aviasales-Data-API) | 價格 API 需要 Token；資料是近期搜尋快取，不能當成已確認可購買的即時報價 | 確認帳號授權、用途與 browser/server 呼叫方式 |
| [公開機場參考資料](https://support.travelpayouts.com/hc/en-us/articles/360018907280-Flight-data-by-Aviasales) | 機場／城市等 JSON，可能包含交通站點或停用項目 | 正式使用時檢查 iata_type、flightable 等欄位 |
| [Skyscanner FAQ](https://developers.skyscanner.net/docs/faqs) | 明確不支援 CORS；一般 Flights API 用途與導購有關，單純價格資料另洽 Data Products | 確認符合用途的合作產品，不能直接由 Pages 跨站 fetch |
| [Duffel 前端限制](https://help.duffel.com/hc/en-gb/articles/4504698704530-Can-I-use-the-Duffel-API-directly-from-my-frontend-application-or-mobile-app) | 官方禁止 frontend 直接呼叫，要求後端保護 Token | 取得授權後使用無狀態 API |
| [Trip.com Developers](https://developers.trip.com/) | 有 Flights 入口，進一步資料需以 Trip.com 指派帳號登入 | 尚無正式授權，未完成介接驗證 |

未帶 Token 得到 401，不能推論正式授權後一定不能用。`Failed to fetch` 也不足以單獨確定 CORS 根因。尚未找到可直接滿足所有主要 OTA 的免金鑰前端方案，不代表所有供應商都不存在此類產品。

## 正式查價的最小擴充

若供應商要求伺服器呼叫，增加一個無狀態查價 API：

1. 前端送出去回日期、出發與目的地、旅客人數、艙等。
2. API 使用受保護的供應商憑證呼叫已授權來源。
3. 將報價統一成相同欄位，回傳給瀏覽器。
4. 瀏覽器負責篩選、比較、圖表與匯出。

這個 API 不需要存資料庫。供應商要求的使用限制、顯示規範、快取／匯出許可、額度與費用仍需遵守，代理 API 不會自動取得資料授權。需保密的 Token 不得放入公開 JavaScript、前端環境變數或 repository。

## 正式報價至少保留的欄位

| 類別 | 欄位 |
|---|---|
| 比較條件 | 去回日期、出發／目的地、人數、艙等、單程／來回 |
| 金額 | 原始幣別、含稅總價、每人／全體、行李與必要費用是否包含 |
| 行程 | 航段、當地時間與時區、總飛行時間、轉機次數、是否分開出票 |
| 來源 | API 來源、售票商、報價時間、有效期限、訂票連結 |
| 可信度 | live／cached／demo、缺漏欄位、查詢成功／失敗狀態 |

「不限美國機場」應依資料源能力展開查詢，控制同時請求數與配額。不能以只查 3 個示範機場宣稱已搜尋全美。
