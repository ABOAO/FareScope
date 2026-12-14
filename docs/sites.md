# 查票網站與可帶入的條件

2026-12-14 核對了台灣出發常用的 67 個入口，包括 13 家台灣旅行社、8 個國際訂票網站、11 個比價或票價資訊平台及 35 家航空公司。完整名單與原始網址在 [assets/sites.js](../assets/sites.js)。這是一份可維護的清單，仍有其他旅行社、包機與限會員通路未收錄。

點網站名稱可前往該站查價。標示「帶入」代表網址包含列出的條件，外站仍可能調整機場、日期或艙等，請核對訂位畫面。標示「手動填寫」的站點須自行輸入查詢條件。外站的價格不會自動回填，使用「記錄」可以自行加入同一航線與日期的比較。直接讀取價目的方式另見[公開參考價](public-fares.md)與[架構說明](architecture.md)。

## 成人數、艙等與美國航點

2026-12-15 更新。桃園至洛杉磯可在 14 站的查詢網址帶入成人數及艙等，反向則有 13 站。FunTime 只對已確認出發代碼的台灣機場送出查詢。[GoCarry](https://cheapfly.gocarry.tw/snapshots) 另支援 1 至 8 人，不提供艙等選單。9 人時網址不填該站人數，不能將外站預設報價當作全員總額。新聯華只預填出發與抵達機場。

各站顯示的價格可能是每人單價或全體總額。比較前請檢查去回程是否相同艙等，及稅金、行李和手續費的計入方式。

| 來源 | 成人參數 | 經濟、豪華經濟、商務、頭等代碼 |
|---|---|---|
| [易遊網](https://flight.eztravel.com.tw/) | `adults` | `tourist`、`seniortourist`、`business`、`first` |
| [雄獅](https://flight.liontravel.com/)、[易飛](https://ea.ezfly.com/ProdWAIR3/Search) | `Adt` | 1、2、3、4 |
| [燦星](https://flights.startravel.com.tw/list)、[五福](https://flights.lifetour.com.tw/search) | `Adt`、`adt` | 5、4、3、1 |
| [喜鴻](https://flight.besttour.com.tw/) | `adt_num` | M、W、C、F |
| [東南](https://flight.settour.com.tw/index.html) | `adtCount` | Y、W、C、F |
| [山富](https://www.travel4u.com.tw/flight/) | `adult` | 2、3、1、0 |
| [FunTime](https://www.funtime.com.tw/oveticket/) | `adt` | EC、PE、BS、FR |
| [Trip.com](https://tw.trip.com/flights/) | `adult` 與 `quantity` | y、s、c、f |
| [Expedia](https://www.expedia.com.tw/Flights) | `passengers` | `economy`、`premium`、`business`、`first` |
| [KAYAK](https://www.tw.kayak.com/flights/) | 路徑中的成人數 | 預設經濟艙、`premium`、`business`、`first` |
| [Google 航班](https://www.google.com/travel/flights?hl=zh-TW&gl=TW&curr=TWD) | `tfs` 中每位成人各一筆 | 1、2、3、4 |
| [Skyscanner 參數文件](https://developers.skyscanner.net/docs/referrals/flights-parameters) | `adultsv2` | `economy`、`premiumeconomy`、`business`、`first` |

機場國別由 [airports.js](../assets/airports.js) 提供，州、縣市與英文城市可在選單搜尋。僅接受城市碼的網站會合併機場，例如[易遊網紐約頁](https://flight.eztravel.com.tw/tickets-tpe-nyc)涵蓋 JFK、LGA 與 EWR。支援獨立機場欄位的連結仍會帶入使用者指定的機場。機場有代碼不保證指定日有定期客運或可訂機位。

瀏覽器以 2027-03-01 至 03-15 抽查，易遊網、雄獅、Trip.com、燦星與東南皆顯示紐約至台北 2 位成人商務艙。Google 航班另確認洛杉磯至桃園 3 人商務艙與桃園至紐約甘迺迪 2 人豪華經濟艙直飛。其他案例涵蓋桃園至洛杉磯的多人、艙等與反向航程。山富、易飛和 Skyscanner 依公開欄位或文件對應，未確認完整查價流程。尚未逐站驗證所有人數及航點。

## 桃園飛成田的查詢範例

以 TPE–NRT、2027-03-01 去程、2027-03-15 回程、1 成人為例，15 站的連結可送出航線或城市與去回日期，另有 1 站可帶機場。下表列出網址所帶的條件與檢查範圍。是否有票、可付款及最終金額均須至外站確認。

| 官網 | 連結內容 | 觀察與限制 |
|---|---|---|
| [易遊網](https://flight.eztravel.com.tw/) | 機場、日期、直飛 | 在瀏覽器確認桃園與成田、去回日期，城市碼之外另指定機場 |
| [雄獅](https://flight.liontravel.com/place/flights-to-tokyo) | 機場、日期、直飛含中停 | 依官網推薦行程的查詢格式，確認台北至東京、去回日期及經濟艙 |
| [五福](https://flights.lifetour.com.tw/search) | 機場、日期、直飛含中停 | 確認機場標題、日期與經濟艙，部分選單合併桃園及松山 |
| [燦星](https://flights.startravel.com.tw/list) | 城市、日期 | 瀏覽器確認台北市至東京、日期及經濟艙。須再選機場 |
| [喜鴻](https://flight.besttour.com.tw/) | 城市、日期、直飛 | 確認日期與直飛選項，經濟艙沿用官網選單代號 |
| [易飛](https://ea.ezfly.com/ProdWAIR3/Search) | 城市、日期 | 測到新版結果頁轉址保留條件，未確認載入完成 |
| [東南](https://flight.settour.com.tw/index.html) | 機場、日期、直飛 | 成田測試時遇到暫停查詢的維護公告，之後另以美國航程驗證表單 |
| [山富](https://www.travel4u.com.tw/flight/) | 機場、日期 | 使用公開航班搜尋連結格式，測試時未能確認結果頁完整載入 |
| [新聯華](https://xotourstaiwan.com/flight-booking) | 機場 | 確認出發及抵達欄位，請另選來回及日期 |
| [Google 航班](https://www.google.com/travel/flights?hl=zh-TW&gl=TW&curr=TWD) | 機場、日期、直飛 | 用公開搜尋網址的 `tfs` 參數，在瀏覽器確認日期、指定機場、直達篩選與搜尋結果 |
| [KAYAK 台灣](https://www.tw.kayak.com/flights/) | 機場、日期、直飛 | 在瀏覽器確認兩段日期、直飛篩選與 TWD 結果 |
| [GoCarry 機票雷達](https://cheapfly.gocarry.tw/snapshots) | 機場、日期、直飛 | 確認 `date_flex_days=0` 為「只看指定日期」，`direct_only=1` 為「只看直飛」。查無符合票價時，官網仍另列相近日期，請先核對日期 |
| [FunTime](https://www.funtime.com.tw/oveticket/) | 機場或城市、日期、直飛 | 確認成田及日期。東京分成田與羽田，其他目的地依城市查詢。僅送已知的台灣出發地代碼 |
| [Skyscanner](https://www.skyscanner.com.tw/flights) | 機場、日期 | 依官網特價航線連結組成，外站可能要求真人驗證，未驗證該次結果 |
| [Trip.com](https://tw.trip.com/flights/) | 機場、日期 | 在瀏覽器確認桃園、成田、去回日期與經濟艙。若只搭直飛請至該站再勾選 |
| [Expedia](https://www.expedia.com.tw/Flights) | 機場、日期 | 在瀏覽器確認指定機場、去回日期、經濟艙與 TWD 結果 |

當來源需要城市或國別而沒有對照資料，或為不適用的國內航程時，該站只開原始入口。其他網站如[可樂](https://www.colatour.com.tw/webDM/Portal/AirTicket/default.html)、[長汎](https://www.everfuntravel.com/flight)、[Klook](https://www.klook.com/zh-TW/flights/)與[背包客棧](https://www.backpackers.com.tw/forum/airfare.php)，保留官網手動查詢。實測 [Booking.com](https://www.booking.com/flights/index.zh-tw.html) 航班服務顯示當地無法使用，[momondo 台灣](https://www.momondo.tw/) 轉往 KAYAK，未另列。

## 維護與驗證

各站可調整前端網址或顯示規則。更新時先從官網發起相同往返搜尋，核對表單與結果頁的機場、日期、轉機和艙等。遇到驗證、登入或無法確認欄位時，保留公開入口或只傳已確認的欄位。請勿帶入追蹤、授權或工作階段參數。執行 `node --test tests/sites.test.js` 可離線驗證欄位、日期、出發與目的地對應，以及未支援路線的退回行為。此檢查不會對外送出請求。
