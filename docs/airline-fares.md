# 航空公司官網參考價

`server/airline-fares.js` 讀取台灣市場公開航線頁的單人台幣來回票價，與[華航等公開來源](public-fares.md)並列。以下六個官網合計 400 組不重複的機場配對。每家支援的配對以其網站地圖及航線頁為準，不代表每天有航班、直飛或有可購買的座位。

| 航空公司 | 配對數 | 官方範例與航線目錄 |
|---|---:|---|
| 星宇航空 JX | 113 | [桃園至洛杉磯](https://www.starlux-airlines.com/flights/zh-tw/flights-from-taipei-to-los-angeles) · [網站地圖](https://www.starlux-airlines.com/flights/zh-tw/sitemap.xml) |
| 國泰航空 CX | 166 | [台北至東京](https://flights.cathaypacific.com/destinations/zh_TW/從台北到東京的航班) · [網站地圖](https://flights.cathaypacific.com/destinations/zh_TW/sitemap.xml) |
| 全日空 NH | 80 | [台北至東京](https://www.ana.co.jp/plan-book/zh-tw/flights-from-taipei-to-tokyo) · [網站地圖](https://www.ana.co.jp/plan-book/zh-tw/sitemap.xml) |
| 菲律賓航空 PR | 49 | [桃園至馬尼拉](https://flights.philippineairlines.com/zh/flights-from-taipei-to-manila) · [網站地圖](https://flights.philippineairlines.com/zh/sitemap.xml) |
| 加拿大航空 AC | 26 | [桃園至溫哥華](https://www.aircanada.com/zh-tw/flights-from-taipei-to-vancouver) · [網站地圖](https://www.aircanada.com/zh-tw/sitemap.xml) |
| 越南航空 VN | 136 | [桃園至河內](https://www.vietnamairlines.com/en-tw/flights-from-taipei-to-hanoi) · [台灣市場英文網站地圖](https://www.vietnamairlines.com/en-tw/sitemap.xml) |

各站只讀已公開的 HTML，從頁面內的票價卡、最低價標題或有完整去回日期的每日價格圖取值。每個支援的來源只請求一頁，不傳送旅客資料、指定日期或 Cookie，不跟隨重新導向、不呼叫內部 API、不繞過網站驗證。網站格式或存取規則改變時應重新核對。正式商業用途須另確認授權。

- 僅保留兩端實際機場、來回、所選艙等、完整去回日期、正整數台幣價都能確認的資料。台北與東京等城市可能合併數個機場。城市碼 TYO 不能當成 NRT 或 HND。
- 不採用單程、每月最低、需優惠碼的票價或哩程兌換。不推算飛行時間、中停、稅費或行李。頁面免責聲明說明票價取自過去 48 小時時，各筆附上「官網標示為過去 48 小時內查得的票價」。2026-12-15 核對時，星宇、國泰、全日空、菲律賓與越南航空有這項中文或英文說明，加拿大航空的聲明欄為空白。官網航空公司代碼表示銷售航空，實際執飛公司仍應以訂位行程為準。
- 回傳每位旅客的官網參考價，其他日期分開顯示。多人查詢不保證所有座位都能以相同價格購買。來源逾時或無法辨識時標記為讀取失敗。官網頁面可讀但無符合的票價時標記為空。
- 驗證時，查詢桃園至洛杉磯 2026/12/28 去程、2027/01/01 回程、1 位成人經濟艙，星宇與國泰有其他日期的票價。其餘三家有該航線頁的官網沒有可辨識的相符票價，越南航空沒有對應航線頁。六站均未取得該組去回日期的報價。這次結果無法用來判定是否售罄。

執行 `node --test tests/airline-fares.test.js` 離線檢查日期格式、艙等、金額、來源錯誤隔離及機場篩選。
