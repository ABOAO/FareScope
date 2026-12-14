# Google 航班的旅行社比價

FareScope 透過第三方 [SerpApi Google Flights API](https://serpapi.com/google-flights-api) 讀取 Google 航班搜尋結果。伺服器設定 `SERPAPI_KEY` 後啟用。請先確認自己的 SerpApi 方案、搜尋額度及資料使用範圍。請勿公開金鑰或記錄含 `api_key` 的完整上游請求網址。

## 每次只比一組來回航班

固定使用[台灣市場](https://serpapi.com/google-countries)、[繁體中文](https://serpapi.com/google-languages)與[新台幣](https://serpapi.com/google-travel-currencies)。支援 1 至 9 位成人，預設一位成人經濟艙。`travel_class` 的 1、2、3、4 依序對應經濟、豪華經濟、商務及頭等艙。一次主動查詢最多發出三次請求，每次都傳相同的成人數和艙等。多人查詢要求每次回應都有相符的成人數，若缺漏或不符就停止比價。

1. 在去程[搜尋結果](https://serpapi.com/google-flights-results)中，比較有價且符合條件的航班，選最便宜的一筆。
2. 用這筆的 `departure_token` 查回程，挑出符合條件且有 `booking_token` 的最低價選項。
3. 單獨使用 `booking_token` 取得[訂票選項](https://serpapi.com/google-flights-booking-options)，再核對兩程的機場、日期、航班、每一航段艙等與直飛條件。逐筆列出 `booking_options[].together` 的賣家及全體來回總價，排除混艙、票種與艙等衝突、分開購票、價格無效及其他幣別的方案。

2026-12-15 在 [Google 航班](https://www.google.com/travel/flights?gl=tw&curr=TWD) 台灣市場確認成人選擇器最多 9 位。以 2027-02-18 桃園飛成田、02-25 回程的兩位成人查詢，去回航班列表與最終售票選項均標明含兩位成人稅費，最低賣家報價和行程摘要的全體最低總額一致。SerpApi 將該頁售票方案整理成個別選項，故直接採用 `together.price`，不再乘人數。此項核對限 Google 航班網頁，尚未持 SerpApi 金鑰核對回傳值。

結果一律標記為部分比價。前兩步的價格僅供選擇航班，最後一步才是該航班組合各售票商的報價。其他來回組合可能更便宜。SerpApi 預設會重用一小時內相同條件的快取，頁面讀取時間不代表票價更新時間。[Google 的說明](https://support.google.com/travel/answer/2475306?hl=zh-Hant)指出票價包含稅金及機場稅，行李與刷卡費用可能另計。

連結僅採用回應提供的 Google 航班 HTTPS 查詢頁。部分賣家需要 POST 才能完成導購，程式不會自行轉送訂票資料。若沒有可用查詢連結，保留報價並省略連結。

## 航空公司比價

同組行程的售票商可能採用不同共掛班號。優先讀取各[訂票選項](https://serpapi.com/google-flights-booking-options)的 `together.marketed_as`，未提供時才採用去回程每一段的 `flight_number`。若每段都能辨識兩碼 IATA 代碼，`carrierCodes` 依行程順序去重。缺漏的行銷班號不與原行程混搭，避免把整組票價誤歸到部分航空公司。

`airline` 列出所有行銷航空，可辨識代碼而無名稱時保留代碼。若售票商只列出部分班號，標示「行銷航空待確認」。[航段資料](https://serpapi.com/google-flights-results)中的 `plane_and_crew_by` 僅用於顯示實際執飛資訊，其他可售票公司及旅行社不列入航空公司組合。

執行 `node --test tests/serpapi.test.js` 可用模擬回應重現查詢、篩選與失敗情境。開發時未提供金鑰，尚未實測真實報價、台灣站顯示名稱與授權額度。
