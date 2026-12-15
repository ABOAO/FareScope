# 查票網站與可帶入的條件

截至 2026-12-15 收錄 68 個台灣旅客常用的入口，包括 13 家台灣旅行社、8 個國際訂票網站、12 個比價或票價資訊平台及 35 家航空公司。完整名單與原始網址在 [assets/sites.js](../assets/sites.js)。仍有其他旅行社、包機與限會員通路未收錄。

點網站名稱可前往該站查價。「帶入」代表網址包含列出的條件，外站仍可能依航網、銷售地區或可售日期調整欄位。請核對訂位畫面。「手動填寫」表示須自行輸入查詢條件。開啟連結本身不會回填票價。直接讀取價目的方式另見[公開參考價](public-fares.md)、[航空公司航線頁](airline-fares.md)與[架構說明](architecture.md)。

## 桃園至洛杉磯的跨年查詢

以 2026-12-28 從桃園 TPE 出發、2027-01-01 從洛杉磯 LAX 回程、1 位成人經濟艙、不限中停為例，32 個入口能帶入部分條件，其中 29 個能帶入去回日期，24 個也能帶入人數和艙等。反方向分別為 29、28 和 23 個。這是程式可產生的網址數量，能顯示售價的網站數量會隨庫存、網路及網站限制變動。

2026-12-15 台北時間 01:13 的公開瀏覽器查價，三筆均為當時的**每人來回參考起價**，以新台幣計。旅客尚未選定完整航班，無法據此保證能買到同價機票或兩程直飛。以下連結會重新查詢，可見價格可能已變動。

| 官網 | 當時顯示 | 查核依據 |
|---|---:|---|
| [國泰航空](https://flights.cathaypacific.com/destinations/zh_TW/?em_o=TPE&em_d=LAX&em_jt=ROUND_TRIP&em_dd=2026-12-28&em_rd=2027-01-01&em_pc=1&em_fc=ECONOMY) | 38,949 | 官網明列每位成人來回含稅價格。去程 CX479、CX880 經香港轉機。未採用日期日曆的 30,099，也排除混合客艙。回程航司、班次待選 |
| [星宇航空](https://www.starlux-airlines.com/flights/zh-tw/?em_o=TPE&em_d=LAX&em_jt=ROUND_TRIP&em_dd=2026-12-28&em_rd=2027-01-01&em_pc=1&em_fc=ECONOMY) | 60,427 | 搜尋顯示去程 JX002 23:40 起飛、19:05 抵達。官網說明這是去回程最低票價組合。回程航司、班次待選 |
| [日本航空](https://www.jal.co.jp/flights/zh-tw/?em_o=TPE&em_d=LAX&em_jt=ROUND_TRIP&em_dd=2026-12-28&em_rd=2027-01-01&em_pc=1&em_fc=ECONOMY) | 75,437 | 同機場、同日期來回經濟艙的公開優惠卡，頁面顯示約 6 小時前曾搜尋到，未顯示班次與停靠 |

手動重查時，先確認頁首的機場代碼、來回日期、1 人及經濟艙。日航請找含出發與回程日期的完整票價卡。星宇按「搜尋」，國泰按「搜索航班」，以出發航班列及來回票價註記為準。華航、長榮可帶入同一組條件，此次首頁優惠區未列出符合條件的價格。查無優惠不代表售罄。

[portal-fares.js](../server/portal-fares.js) 使用本機 Chrome，單次最多同時開啟兩個官網搜尋頁，只讀取公開可見的票價。僅處理台灣出發、1 成人、經濟艙、不限直飛的跨國行程，沒有確定來回計價依據就略過。大韓航空的頁面和日航一樣有近期查詢的來回優惠卡，頁面註明金額是 1 位成人含燃油附加費與稅金的預測金額，程式只採用機場與日期都相符的卡片，並標示含稅。四站的結果都保留為 `kind: "reference"` 且 `stops: null`。星宇與國泰只確認去程航班，另標示 `outboundOnly: true`。本機無頭 Chrome 實測取得星宇的 60,427，日航回應 HTTP 403，國泰發生連線錯誤。這兩站的上述觀測來自另一次一般瀏覽器公開查核。遇拒絕、驗證或載入錯誤不繼續搜尋，也不以預設報價補值。

## 航空公司查詢條件

每家航空公司使用獨立 `carrierCode`。例如捷星日本用 GK，德安用 DA。對應代碼僅用於識別網站，不能單憑該站售票就推定回程也由其執飛。

[PROS 的公開參數說明](https://marketplace.pros.com/product-insights/url-parameters)列出機場 `em_o`、`em_d`、來回 `em_jt`、去回日期 `em_dd`、`em_rd`、人數 `em_pc` 與艙等 `em_fc`。依各站實測表單分別處理。航空公司查詢連結均未宣稱套用直飛條件。

| 官網 | 實測範圍及限制 |
|---|---|
| [華航](https://flights.china-airlines.com/zh-tw/flights)、[長榮](https://flights.evaair.com/zh-tw/)、[星宇](https://www.starlux-airlines.com/flights/zh-tw/)、[國泰](https://flights.cathaypacific.com/destinations/zh_TW/) | 核對跨年行程。另測 2027-03-01 至 03-15 的 2 人商務與豪華經濟艙，含美國或香港反向出發。僅星宇及國泰另驗證頭等選項 |
| [日航](https://www.jal.co.jp/flights/zh-tw/)、[全日空](https://www.ana.co.jp/plan-book/zh-tw/)、[大韓航空](https://www.koreanair.com/flights/zh-tw/) | 核對跨年行程、成田或仁川 2 人商務。全日空把桃園列為台北所有機場，保守標「城市」。大韓未確認豪華經濟與頭等選項。日航的頭等參數顯示為艙位升等，故不帶入 |
| [越南航空](https://www.vietnamairlines.com/en-tw/)、[菲律賓航空](https://flights.philippineairlines.com/zh-tw/)、[泰國航空](https://www.thaiairways.com/flights/zh-tw/)、[加拿大航空](https://www.aircanada.com/zh-tw/) | 核對跨年行程。菲航經濟艙的表單顯示所有客艙，泰航把兩艙合併，加航僅在優惠區篩選艙等。上述情形都不標示已帶入艙等 |
| [聯合航空](https://www.united.com/zh-hant/tw/book-flight/united-reservations/) | 核對跨年行程與桃園至舊金山 2 人來回。`tt=0`、`d`、`r`、`px` 指定來回、去回日期與人數，請另選艙等 |
| [台灣虎航](https://booking.tigerairtw.com/) | 依[官網](https://www.tigerairtw.com/zh-TW/)出發地選單列出的航點帶入去回機場、日期與人數。桃園往成田 2 人及成田往桃園跨年 1 人都已顯示去回日期，艙等未帶入 |
| [香港快運](https://www.hkexpress.com/zh/flights)、[酷航](https://www.flyscoot.com/flights/en-sg/)、[捷星日本](https://www.jetstar.com/tw/zh/home) | 抽查香港、新加坡、成田航程。捷星只帶機場和人數。酷航需核對幣別及市場 |
| [立榮](https://www.uniair.com.tw/rwd/B2C/booking/ubk_search.aspx) | 依出發地下拉選單列出的航點傳送 `DEP` 與 `ARR`。松山至金門表單實測正確，請手動改為來回、選日期及人數並自行完成驗證 |

其餘航空公司保留公開訂票入口。已檢視[華信](https://www.mandarin-airlines.com/b2c/bookingnpurchase)及[德安](https://www.dailyair.com.tw/Dailyair/Page/)的國內訂票表單，未確認可重用的帶條件網址。韓亞已由官網「預訂機票」核對目的頁。荷航原優惠頁連線逾時，改用已開啟的[台灣首頁](https://www.klm.com.tw/)。沒有逐站進行訂位、付款或登入。

## 成人數、艙等與美國航點

以下僅統計非航空公司的網站。桃園至洛杉磯可在 16 站的查詢網址帶入成人數及艙等，反向則有 15 站。FunTime 只對已確認出發代碼的台灣機場送出查詢。[GoCarry](https://cheapfly.gocarry.tw/snapshots) 另支援 1 至 8 人，不提供艙等選單。9 人時網址不填該站人數，不能將外站預設報價當作全員總額。新聯華只預填出發與抵達機場。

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
| [LINE 旅遊](https://travel.line.me/flights) | `numOfAdult` | 1、2、3、4 |
| [Wego](https://www.wego.tw/) | 路徑中的成人數 | `economy`、`premium_economy`、`business`、`first` |
| [Trip.com](https://tw.trip.com/flights/) | `adult` 與 `quantity` | y、s、c、f |
| [Expedia](https://www.expedia.com.tw/Flights) | `passengers` | `economy`、`premium`、`business`、`first` |
| [KAYAK](https://www.tw.kayak.com/flights/) | 路徑中的成人數 | 預設經濟艙、`premium`、`business`、`first` |
| [Google 航班](https://www.google.com/travel/flights?hl=zh-TW&gl=TW&curr=TWD) | `tfs` 中每位成人各一筆 | 1、2、3、4 |
| [Skyscanner 參數文件](https://developers.skyscanner.net/docs/referrals/flights-parameters) | `adultsv2` | `economy`、`premiumeconomy`、`business`、`first` |

機場國別由 [airports.js](../assets/airports.js) 提供，州、縣市與英文城市可在選單搜尋。僅接受城市碼的網站會合併機場，例如[易遊網紐約頁](https://flight.eztravel.com.tw/tickets-tpe-nyc)涵蓋 JFK、LGA 與 EWR。支援獨立機場欄位的連結仍會帶入使用者指定的機場。機場有代碼不保證指定日有定期客運或可訂機位。

瀏覽器以 2027-03-01 至 03-15 抽查，易遊網、雄獅、Trip.com、燦星與東南皆顯示紐約至台北 2 位成人商務艙。Google 航班另確認洛杉磯至桃園 3 人商務艙與桃園至紐約甘迺迪 2 人豪華經濟艙直飛。其他案例涵蓋桃園至洛杉磯的多人、艙等與反向航程。山富、易飛和 Skyscanner 依公開欄位或文件對應，未確認完整查價流程。尚未逐站驗證所有人數及航點。

## 桃園飛成田的查詢範例

以 TPE–NRT、2027-03-01 去程、2027-03-15 回程、1 成人經濟艙為例，含航空公司共 35 站可帶入部分條件，其中 31 站帶入去回日期。下表為較早核對的 16 個非航司入口。[SOAR](https://soar.com.tw/routes/tpe-nrt) 和 [FareThai](https://farethai.com/flights/tpe-nrt/) 另有機場對應的航線日曆，日期可能不同。是否有票、可付款及最終金額均須至外站確認。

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
