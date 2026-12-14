# Skyscanner 台灣市場查價

本專案已實作 [Flights Live Prices v3](https://developers.skyscanner.net/api/flights-live-pricing/) 的伺服器端介接。開發時沒有正式 API 金鑰，尚未驗證實際可查到的售票商、即時金額、訂票頁到達率或帳號配額。測試資料全部由測試程式建立。

## 啟用前

- 先向 Skyscanner [申請合作及 API 金鑰](https://developers.skyscanner.net/docs/getting-started/authentication)。只在伺服器設定 `SKYSCANNER_API_KEY`，透過 HTTPS 的 `x-api-key` 標頭傳送。單獨開啟靜態頁面無法查詢此 API。
- [官方 FAQ](https://developers.skyscanner.net/docs/faqs) 將一般航班 API 的用途限定為引導使用者訂票。若要另行匯出、儲存或分析價格，先向合作窗口確認授權。可見的旅行社與航空公司依市場、航線、日期及合作範圍而變動。
- 遵守[介面及使用規範](https://developers.skyscanner.net/docs/getting-started/usage-guidelines)。使用者指定確切機場及日期並主動送出查詢才可呼叫。顯示結果時需提供連往 [Skyscanner](https://www.skyscanner.net/) 的官方 Powered by 標誌，清楚列出價格、售票商、航空公司、各段機場、當地日期時間、跨日與轉機資訊。訂票連結由使用者點擊，在新分頁開啟，並[保留原始編碼與追蹤參數](https://developers.skyscanner.net/docs/flights-live-prices/tracking)。

## 查詢與取捨

1. [台灣市場](https://developers.skyscanner.net/docs/getting-started/localisation)固定使用 `TW`、`zh-TW`、`TWD`。依 [Live API 查詢規格](https://developers.skyscanner.net/docs/flights-live-prices/query-object)，`adults` 限 1 至 8 位成人，`cabinClass` 支援經濟、豪華經濟、商務及頭等艙。預設一位成人經濟艙。選 9 位會略過這個來源並說明原因，不拆成多筆訂單。
2. [建立及輪詢](https://developers.skyscanner.net/docs/flights-live-prices/overview)先 POST `create`，未完成則每次等一秒再 POST `poll`，最多續查十次。首批資料可能來自快取。明確替換時更新整份資料，未變動時沿用上一份。達到次數上限仍未完成時回傳部分結果，取消或連線錯誤會結束查詢。
3. 依 [Skyscanner 夥伴計價規格](https://skyscannerpartnersupport.zendesk.com/hc/en-us/articles/20703493944733-Price-Calculation)，供應商須提供全體旅客的最終價格或各類旅客的明細。FareScope 取每份完整來回方案的 `pricingOptions[].price`，只依[價格單位](https://developers.skyscanner.net/docs/getting-started/enums)換算，不再乘人數。省略無有效價格、售票商、航段資訊或 HTTPS 導購連結的方案。[價格說明](https://help.skyscanner.net/hc/en-us/articles/201208841-What-do-you-include-in-the-prices-shown-on-Skyscanner)指出顯示價格含預估稅費，行李、選位及付款方式可能另計，最終價格以售票商結帳頁為準。
4. 僅收錄一個訂票連結即可購買的來回方案。需要分開購買的[多連結組合](https://developers.skyscanner.net/docs/flights-live-prices/booking-types)不會混入。若須自行轉機，航段明細會提示確認保障範圍及行李重掛要求。
5. 逐筆核對兩端機場和當地出發日，僅直飛時要求兩程均無中停。去回程共用指定艙等，排除明示的混艙與不符艙等。Live v3 回應未要求各航段提供艙等，部分售票商只列訂位代碼或票價基礎代碼，無法跨航空公司可靠推斷。這些方案的艙等是查詢條件，請在售票頁逐段確認。

## 航空公司比價

依 [Live API 結構](https://developers.skyscanner.net/api/flights-live-pricing/)逐段讀取 `marketingCarrierId`，由 `carriers` 取得以自家班號銷售該段的航空公司。共掛班號的實際執飛公司另列於航段明細，售票商仍顯示在賣家欄。若航段缺少行銷航空資料，只有在該程的 `marketingCarrierIds` 確定僅有一家時才沿用。

`airline` 合併去回及所有轉機段的航空公司名稱。每段都能確認兩碼 IATA 代碼時，`carrierCodes` 才會提供依行程順序去重的完整清單。多家聯程的總價歸於整組航空公司。

執行 `node --test tests/skyscanner.test.js` 可在離線環境重現請求、輪詢、金額、行程及錯誤處理測試。
