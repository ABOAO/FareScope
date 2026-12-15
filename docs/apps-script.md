# Google Apps Script 公開航線查價

這個選用後端接收機場、當地去回日期、成人人數、艙等與直飛條件。按「查詢票價」後，它會更新支援該航線的公開票價頁，只回傳去回日期皆符合的參考價。GitHub Pages 預設未連接 Google 服務。

**適用範圍**　[UrlFetchApp](https://developers.google.com/apps-script/reference/url-fetch/url-fetch-app) 能發送 HTTPS 請求，[Apps Script 的 V8 環境](https://developers.google.com/apps-script/guides/v8-runtime) 沒有網頁瀏覽器。此版本與 Node 共用十個公開航線來源，不執行 Chrome，也沒有串接付費查票服務。

以 TPE → SEA，2026-12-28 去、2027-01-01 回的一位成人經濟艙為例。2026-12-15 在本機讀取七個適用來源的原始網頁，用打包好的程式比對 93 筆來回報價，同日為零。改用 2027-03-21 至 04-19 則有一筆。能連線不代表航線頁一定刊登該日期。請使用[本機指定日期查價](../README.md#本機查票)或直接到售票網站確認。

## 建立選用服務

1. 在專案根目錄使用 Node.js 20.12 以上執行 `npm run gas`，產生 `dist/apps-script/Code.gs` 與 `appsscript.json`。單獨使用 `apps-script/Backend.gs` 會缺少來源解析程式。
2. 在 [Apps Script](https://script.google.com/home) 新增專案，將產生的 `Code.gs` 完整貼進程式碼檔案並儲存。使用 V8，程式只需對外連線的 `script.external_request` OAuth 權限。不需要 Gmail 或雲端硬碟存取權。
3. 如確定要對外提供，按 [部署 → 新增部署作業 → 網頁應用程式](https://developers.google.com/apps-script/guides/web)。以自己身分執行、允許任何人存取，依 Google 畫面確認權限。這會讓所有知道網址的人使用部署者的執行與連線配額。若帳號政策不允許匿名存取，請使用本機查價。
4. 在 FareScope 公開版打開「查價設定與擴充功能」→「使用自己的 Google Apps Script」，填寫部署的 `https://script.google.com/macros/s/…/exec` 網址。檢查只傳送 `health=1`，啟用後按查詢才送出行程。可在同一處停用。瀏覽器只在目前分頁記住此設定。
5. 如要啟用全站預設值，維護者可以在確認跨站查詢成功與負擔公開用量後，將部署網址填入 `index.html` 的 `data-gas`。請勿填入金鑰或私人部署網址。程式更新需重新建置並在 Google 更新部署版本。

## 使用範圍與配額

- 只接受固定的七個行程欄位，拒絕任意目標網址和重複欄位。只對預先登錄的 HTTPS 來源發送 GET，不跟隨售票網站轉址。回傳 JSON，前端再次核對來源、網址與查詢條件。起飛時刻須為 `YYYY-MM-DD HH:MM` 且日期與該程查詢日相同才保留，例如 GoCarry 的去回程起飛時間。來源解析程式更新後，須重新執行 `npm run gas` 並更新部署版本，已部署的服務才會讀到新欄位。
- 每個航線頁最多暫存 10 分鐘。GoCarry 再依日期、成人數與直飛篩選區分。程式按台北日曆日為整個專案設定 5,000 次對外請求的預算，一次查價最多消耗 10 次。這是應用程式的上限，實際使用還受 [Google 配額](https://developers.google.com/apps-script/guides/services/quotas)限制。健康檢查仍會執行指令碼。
- 未支援的航線、當日無報價、站方拒絕、配額不足和讀取失敗會分開呈現。未提供艙等或多人總價的資料只供另外參考。查詢失敗或沒有相同日期時，仍可看到有效期內的已存資料。
- 查詢不會傳送貼上的文字、使用者補登的票價或合作金鑰。FlightList 限本機主動個人查詢，未加入此服務。
