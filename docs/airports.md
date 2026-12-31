# 台灣及美國機場目錄

本次使用 2026-12-14 的 [OurAirports 公有領域資料](https://ourairports.com/data/)及台灣民航局名錄，於 2026-12-15 核對。前端與 Node 共用 `assets/airports.js`，不需瀏覽器連網下載機場清單。

| 範圍 | 收錄 | 標為有定期航班 |
|---|---:|---:|
| 台灣民航機場 TW | 17 | 16 |
| 台灣其他未開放一般旅客訂票的機場 TW | 2 | 0 |
| 美國 50 州及華盛頓特區 US | 2,036 | 685 |
| 波多黎各 PR | 10 | 8 |
| 關島 GU | 2 | 1 |
| 美屬維京群島 VI | 5 | 4 |
| 美屬薩摩亞 AS | 3 | 3 |
| 北馬里亞納群島 MP | 3 | 3 |
| 美國本土外小島嶼 UM | 2 | 0 |
| 合計 | 2,080 | 720 |

美國含屬地共有 2,061 筆，其中 704 筆標有定期航班。阿拉斯加有 333 筆，包含 217 筆標有定期航班的機場。資料含小型機場、水上機場及有 IATA 代碼的直升機場。

## 選取規則

- 只用 [OurAirports 的 `iata_code` 欄位](https://ourairports.com/help/data-dictionary.html)所列英文三碼。按機場類型篩選，略過已關閉場站、不帶 IATA 的場站與非航空設施。城市代碼如 NYC、CHI、WAS 會列出對應的機場供選擇。另有 1,768 座機場支援以來源提供的 `icao_code` 四碼搜尋，查票仍使用 IATA 三碼。美國 FAA 的地點代碼不會拿來補 IATA 空值，例如 State College 使用 SCE，Gulf Shores 使用 GUF。
- 台灣依[交通部民用航空局各機場名錄](https://www.caa.gov.tw/Article.aspx?a=983&lang=1)及[分佈圖](https://www.caa.gov.tw/Article.aspx?a=982&lang=1)保留 17 座民用或軍民合用機場，採用中文場名與所在縣市。依[民航局 115 年 10 月國內航線統計](https://www.caa.gov.tw/article.aspx?a=1740&lang=1)補正綠島、七美與望安的定期服務，恆春保留但未標為有定期航班。
- 另列 [OurAirports 的新竹 HSZ](https://ourairports.com/airports/RCPO/) 與[東沙 DSX](https://www.marine.gov.tw/zh_tw/pubservice/QA/前往東沙島的交通工具為何-要花多少時間-73457038)，標示未開放一般旅客訂票。此兩處不計入上述 17 座民航機場。
- 美國 `region` 採來源的州或服務地區縮寫，屬地則直接採地區碼。例如雷根機場 DCA 歸在華盛頓特區以便查詢，實際地址在[維吉尼亞州阿靈頓](https://www.flyreagan.com/directions-ronald-reagan-washington-national-airport-dca)。`city` 代表機場服務的城市或社區，可能與行政地址不同。
- `scheduled` 以資料來源的 `scheduled_service` 為基礎。以 [FAA 2025 年商業服務機場表](https://www.faa.gov/airports/planning_capacity/passenger_allcargo_stats/passenger)的地點代碼核對候選機場，另依機場及航空公司公告補正 [BJI](https://bemidjiregionalairport.com/)、[CXF](https://wrightairservice.com/wp-content/uploads/2026/11/CURRENT-TIMETABLE-2026-10.pdf)、[FMN](https://farmingtonnm.gov/airport)、[GUF](https://www.allegiantair.com/airports/gulf-shores-international-airport)、[PVC](https://www.capeair.com/routes/) 及 [SUA](https://www.flytradewind.com/destination/nassau/) 的定期或季節性服務。FAA 統計含部分包機，例如 [IFP](https://flyifp.com/passenger-information/) 維持無定期服務。[威克島 AWK](https://thefactbook.org/wake-island/transportation-note)無一般公開客運，已取消定期標記。

## 交叉檢查與限制

以 [Aviasales 公開機場檔](https://support.travelpayouts.com/hc/en-us/articles/360018907280-Flight-data-by-Aviasales)檢查，1,893 筆同時出現在兩個來源。沒有與其巴士站、火車站或港口類別重疊的代碼。Aviasales 標為可飛的 ISN、JEM、PCE、TXG 缺少同一版本 OurAirports 未關閉且有對應 IATA 欄位的紀錄，未直接加入。保留 OurAirports 專有的航空站，例如水上機場 KAE。

這是公開資料的定期快照，未取得 [IATA 每日更新的官方商用名錄](https://www.iata.org/en/publications/manuals/airline-airport-location-coding-databases/airport-location-identifier-database/)。定期標記可能因季節性航班、停飛或資料更新延遲而有出入。美國目錄另含部分私人或限制使用的機場。收錄機場不保證可供一般旅客搭乘，也不保證票價來源涵蓋指定航線。

## 重建與驗證

使用 Python 3.9 以上標準函式庫。腳本預設下載[固定版本 CSV](https://raw.githubusercontent.com/davidmegginson/ourairports-data/085194b3e688c3456ef8d2322f89f0d9b99fafbf/airports.csv)，並比對 SHA-256。若要更新版本，先核對來源與修正項目，再同步調整腳本版本、雜湊、測試與本文件統計。

```sh
python3 scripts/airports.py
python3 scripts/airports.py --check
node --test tests/airports.test.js
```

使用已下載的固定版本與 [Aviasales 機場 JSON](https://api.travelpayouts.com/data/en/airports.json) 時，可離線重驗並列出兩來源的差異。Aviasales 僅供核對，不參與輸出內容。

```sh
python3 scripts/airports.py --csv /path/to/airports.csv --avia /path/to/airports.json --check
```

## 出發機場日期（2026-12-30）
日期校驗使用 IANA 時區及當地曆日，不使用瀏覽器所在時區。從 [Aviasales 官方機場目錄](https://support.travelpayouts.com/hc/en-us/articles/360018907280-Flight-data-by-Aviasales) 的 HTTPS JSON（下載快照 SHA-256 `8c275b0ff4e4f4b0867f24ec38f39fb666c66fb5502eb31a1aec881962cba125`）僅保留與既有目錄 IATA、國別一致且有效的時區，另保留明確列出的常用國際及台灣代碼。未知、衝突或無對應時區的機場不猜測，請改選有時區的出發機場。票價時間戳與新鮮度、配額、訂票行為不變。
