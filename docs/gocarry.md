# GoCarry 機票雷達

FareScope 透過 [GoCarry 公開搜尋表單](https://cheapfly.gocarry.tw/)讀取新台幣來回票價。2026-12-14 核對表單列出的 184 組台灣出發機場，涵蓋桃園、松山、高雄、台中。GoCarry 提供近期收錄的價格快照，每條航線是否有價格會隨時間改變。

- 查詢時送出一次 HTTPS GET，指定 1 至 8 位成人、來回、兩端機場及去回日期。逐一核對頁面人數與票卡詳情連結的乘客數。9 人或非經濟艙查詢會略過此來源。只選直飛時，同時檢查回傳頁面已勾選直飛。靜態範例更新可省略日期，僅讀取該航線。
- [桃園至成田的日期查詢範例](https://cheapfly.gocarry.tw/snapshots?trip_mode=roundtrip&origin=TPE&destination=NRT&dep_from=2027-02-20&ret_to=2027-03-20&passengers=1&direct_only=1&date_flex_days=0&sort=price_asc) 在測試當日回傳兩張票卡，其中一張回程日不同。網站也會在無票時推薦相近日期，程式保留各張票卡的實際去回日期，交由介面分組。
- 只採票卡的每人記錄價格，排除頁面推算的總額與托運加價估算。多人時另行列為預算試算，未確認所有座位同價。艙等、稅費與行李須回訂票平台確認，未選直飛時中停次數留空。更新時間沿用原站的月日與時分，未推測年份。
- `carrierCodes` 只採票卡航空公司欄明列的兩碼代號，例如酷航的 TR。多個代碼會去重，沒有代碼就保留原文。票價來源欄僅作說明，不用來判斷航空公司。
- 提供直接返回 GoCarry 票價詳情的連結。依照[公開存取規則](https://cheapfly.gocarry.tw/robots.txt)，不請求轉介或管理頁。搜尋頁格式不符或讀取失敗會回報來源異常。

使用 `node --test tests/gocarry.test.js` 執行離線測試。
