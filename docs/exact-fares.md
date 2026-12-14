# 依去回日期查詢公開票價

FareScope 可透過本機 Chrome 查詢[山富旅遊](https://www.travel4u.com.tw/flight/)及 [Google 航班](https://www.google.com/travel/flights?hl=zh-TW&gl=TW&curr=TWD)的公開結果。查詢需連線，無須 API 金鑰。每筆導向一般航班搜尋頁，票價與座位仍須回到原站確認。

## 開啟本機查價

1. 安裝 Node.js 20.12 以上及標準位置的桌面版 Google Chrome。在專案根目錄執行 `npm install` 安裝 `playwright-core`。
2. 執行 `npm start`，在瀏覽器開啟終端機顯示的網址，送出日期、航線、人數及艙等。兩站會分開讀取，整組最久等待約 45 秒。
3. 可用 `FARESCOPE_BROWSER=0` 停用本機瀏覽器查詢。缺少 Chrome 或依賴套件時，伺服器也會停用此來源。

靜態 GitHub Pages 無法執行 Node.js。網頁版可以使用另行安裝的[瀏覽器擴充功能](extension.md)，或查閱已儲存且日期相符的報價。擴充功能只讀可見結果，不會操作外站選擇去程。

## 如何看價格

- **已配對的來回價**來自山富旅遊。程式要求航班頁上的兩個機場、去回日期、成人數、艙等、來回和含稅標示都與查詢一致。先取第一頁已顯示的去程，再為第一個符合條件的去程預覽同頁可見的回程搭配。每組讀取「共 NT$」的全部成人來回總價，略過每人單價及相較基準價的加減額。不會選定回程、加入購物車或訂票。
- **回程待選**表示網頁已顯示此日期組合的全體成人含稅來回參考價。山富其餘去程和 Google 航班的去程列表均屬此類。Google 需要在台灣幣別搜尋連結、票價說明和結果列中確認 TWD、成人數、含稅及來回票價。去程的航空公司、轉機次數與時間僅代表去程。實際回程與最終總價可能不同。
- **直飛與轉機**以已知去回兩程中較多的轉機次數為準。回程待選時 `stops` 為 `null`，不列入雙程直飛結果。山富轉機行程的摘要只列各程首段航空與航班號，無法確認其他航段時不提供完整航空代碼。若有明示混艙或去回艙等不符會捨棄。購買前請核對每段實際承運方、艙等、行李與額外費用。
- 頁面只涵蓋當下顯示的方案，不能保證是所有航空公司、旅行社或其他回程搭配的最低價。來源要求登入或驗證、載入逾時、變更版面或條件無法核對，都可能沒有結果。沒有讀到價格不代表售罄。

## 程式介面與資料範圍

`POST /api/exact` 接受與其他本機來源相同的 JSON 查詢。若只想預覽山富，可在專案根目錄使用下列 Node.js 呼叫，並換成自己的日期。

```js
const { available, search } = require("./server/exact-fares");
const query = {
  origin: "TPE", destination: "NRT", departure: "2027-03-11", returnDate: "2027-03-19",
  adults: 2, cabin: "economy", direct: false
};
if (available()) {
  search(query, { providers: ["travel4u"], signal: AbortSignal.timeout(45_000) })
    .then(({ offers, sources }) => console.log(sources, offers.length));
}
```

- 省略 `providers` 時並行查詢 `travel4u` 和 `google`，各自使用新的隔離瀏覽器環境，結束時關閉。不載入個人 Chrome 設定、登入狀態或既有 Cookie。網站遇驗證或阻擋即停止該來源。
- `assets/visible-fares.js` 提供 `VisibleFares.extract({ ...query, expectedUrl })`。傳入 `FareSites.linkFor` 產生的公開網址。讀取範圍限於查詢條件、航班及金額、幣別和驗證狀態。僅回傳結構化報價、公開搜尋連結及狀態，不傳回整頁或其他網址參數。
- 回傳 `{ offers, sources }`。來源狀態為 `ok`、`empty`、`blocked`、`error` 或 `unsupported`。分頁仍在載入時可再次讀取 `empty` 的結果。僅去程已知的報價含 `outboundOnly: true`、`outboundStops` 和 `returnStops: null`。配對報價提供兩程時間與摘要，雙程直飛時可提供 `carrierCodes`。

## 驗證

執行 `node --test tests/exact-fares.test.js` 會使用離線文件片段測試配對計價、直飛、日期、幣別、資料範圍、驗證頁及來源失敗。測試的 `fetchImpl` 僅用於提供已渲染的文件片段。

台灣時間 2026 年 12 月 15 日以隔離 Chrome 查詢桃園至洛杉磯 2026 年 12 月 28 日出發、2027 年 1 月 1 日回程，1 位成人經濟艙。當次山富頁面顯示 UA-872 搭配 UA-2492，去回均經舊金山轉機，含稅總價 NT$26,469，另讀到 Google 航班去程列表的來回參考價。這是當時的查詢紀錄，未進行付款或確認可售座位。

同日也驗證桃園至成田 2027 年 3 月 11 日出發、3 月 19 日回程的 2 位成人經濟艙直飛查詢。山富顯示 SL-394 搭配 SL-395，每人 NT$12,749，程式保留兩人含稅共 NT$25,498。回程選擇其他航空公司的加價方案則使用該組合的完整總額。
