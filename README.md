# FareScope｜機票比價雷達

查機票、看懂票價、整理成表。

FareScope 是一個可部署至 GitHub Pages 的純前端機票比較原型。目標是依日期及機場比較票價，以表格與圖表呈現，並將結果匯出為 Excel。

> **目前版本：v0.1.0 DEMO。** 6 筆票價、賣家和行程均為虛構示範，不可用於訂票。尚未接入 Trip.com 或其他正式票價來源；API 連線測試不會把回應混入比價結果。

## 已完成

- 繁體中文介面，台北 TPE／TSA 出發。
- 去程／回程日期、LAX／SFO／SEA 示範目的地與直飛篩選。
- 價格與去程時長排序，價格長條圖同步更新。
- 瀏覽器直接產生 `.xlsx`，含「示範比價」「查詢條件」兩個工作表，金額儲存為數字。
- 匯出目前篩選結果，空結果時停用匯出。
- 手動測試官方機場資料及未帶 Token 的價格端點，下載診斷 JSON。
- HTML、CSS、JavaScript 分開維護，無外部套件、無應用程式後端、無資料庫、無 localStorage。

## 直接試用

下載本專案後，開啟 `index.html`，保留旁邊的 `assets` 資料夾即可操作。

固定示範資料的日期為 **2027-03-01 去程、2027-03-15 回程**。改成其他日期會顯示沒有符合的示範資料，不會產生真實報價。

若要用本機 HTTP 測試：

```bash
git clone https://github.com/ABOAO/FareScope.git
cd FareScope
python3 -m http.server 4173
```

在瀏覽器開啟 `http://localhost:4173`。只有手動點擊 API 測試按鈕才會發出外部請求；載入頁面、調整條件與匯出都在本機瀏覽器處理。

## GitHub Pages 發佈

本專案採最簡單的 **main 分支根目錄靜態發佈**，不需要 build、API Key 或部署服務。

1. 開啟 [Settings → Pages](https://github.com/ABOAO/FareScope/settings/pages)。
2. 在 **Build and deployment → Source** 選擇 **Deploy from a branch**。
3. Branch 選擇 **main**，資料夾選擇 **/(root)**，按 **Save**。
4. 等待 GitHub 的 Pages 部署完成，以設定頁顯示的網站網址為準。

預期網站網址為 `https://aboao.github.io/FareScope/`；這個網址只有啟用並成功部署後才可使用。所有資源都使用相對路徑，可支援 `/FareScope/` 子路徑。根目錄 `.nojekyll` 讓頁面以靜態檔案發佈。

之後更新 `main` 時，GitHub Pages 會依所選發佈來源更新網站。`.github/workflows/check.yml` 負責 JavaScript 語法檢查，不用來執行機票查詢。

官方設定說明：[Configuring a publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)。

## 專案結構

| 路徑 | 用途 |
|---|---|
| `index.html` | 頁面與無障礙表單結構 |
| `assets/styles.css` | 響應式版面、表格與長條圖樣式 |
| `assets/app.js` | DEMO、篩選排序、原生 XLSX、API 診斷 |
| `docs/architecture.md` | 架構、資料來源與下一步 |
| `docs/verification.md` | 已完成與尚未完成的驗證 |
| `docs/evidence/` | 2026-12-14 初始原型的實測 JSON |
| `.github/workflows/check.yml` | 每次 push／pull request 的語法檢查 |

## 開發檢查

需 Node.js，無須 `npm install`：

```bash
npm run check
```

## 真實票價串接狀態

| 來源 | 本版本狀態 |
|---|---|
| DEMO | 固定 6 筆，明確標示虛構 |
| Travelpayouts 機場資料 | 提供手動 GET 診斷；原型曾成功取得 JSON，與票價不同 |
| Travelpayouts 價格資料 | 提供無 Token 的診斷；未取得票價 |
| Trip.com、Skyscanner、Duffel 等 | 尚未串接，需要各來源授權與適合的呼叫方式 |

完整限制與來源見 [架構文件](docs/architecture.md)。本機、`file://` 和 `github.io` 是不同 Origin；一個環境的跨站測試結果不能直接當成另一個環境已通過。

## 下一步

1. 確認實際可取得授權、允許比價整理用途的資料來源。
2. 對需要保密金鑰或伺服器呼叫的來源，加入按需執行的無狀態 API；不用建立資料庫。
3. 統一來回含稅金額、人數、幣別、行李、艙等、轉機、報價時間等欄位後再比較。
4. 若維持完全純前端，可再加入使用者自行匯入 CSV／JSON 的整理模式；此功能尚未實作。
