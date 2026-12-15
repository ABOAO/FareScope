# FareScope 公開票價查詢擴充功能

這個選用的 Chrome 擴充功能可讓 [FareScope 網頁版](https://aboao.github.io/FareScope/) 查詢 Google 航班、山富旅遊、Trip.com、易遊網 ezTravel 和雄獅旅遊的搜尋結果，並向 FunTime 趣旅行、易飛旅遊和 LINE 旅遊的查價介面詢問指定日期的票價。只有在你送出查詢時才會開分頁或送出查詢。無須安裝即可繼續使用網站的其他來源和查票連結。

## 安裝與使用

1. 在桌面版 Chrome 下載 [FareScope 擴充 ZIP](https://aboao.github.io/FareScope/assets/farescope-extension.zip)，解壓縮並保留資料夾。這是自行載入的開發版，沒有自動更新。安裝前請確認來源，並可檢視內附的程式碼。
2. 前往 `chrome://extensions`，開啟「開發人員模式」，按「載入未封裝項目」，選取解壓後含有 `manifest.json` 的資料夾。組織管理的瀏覽器可能不允許安裝。
3. 重新載入 FareScope。選好出發地、目的地、去回日期、成人數、艙等與直飛條件，按「查詢票價」或在查詢表單內按 Enter，等待約 45 秒。
4. 五個背景分頁（最多同時開四個）各自檢查符合搜尋條件的公開報價，FunTime、易飛和 LINE 旅遊則直接回答查詢，不開分頁。各站完成就先顯示結果。查詢完成會關閉仍屬於此次查詢的背景分頁。若你切換或固定分頁，或網站轉往登入、同意或驗證頁，程式停止讀取並保留該分頁。若需要，請自行在原站確認。
5. 若要停用或移除，到 `chrome://extensions` 操作並重新整理 FareScope。更新版本請重新下載、解壓，於擴充功能管理頁重新載入。

來源可能列出「選擇去程」時顯示的全體成人來回價格。這些項目會標明回程待選。擴充功能不會選擇行程、點選訂票按鈕、捲動列表或付款。

- **Trip.com**：每張票卡的說明會列出去程日期、起飛時間和全體成人來回價，畫面金額則是每位成人的價格。程式只採用兩者相乘一致的票卡。列表未註明是否含稅，所以會顯示為稅費待確認。結果清單只會載入畫面上的票卡，通常只讀到前 8 筆左右。
- **易遊網 ezTravel**：列表價格是每人含稅均價的起價，程式乘以成人數作為來回參考價。頁首的去程日期、兩端機場、人數、艙等和「每人均價」說明必須與查詢一致。易遊網的 robots.txt 不允許爬蟲讀取帶日期的搜尋網址。擴充功能只在你按下查詢時開一次搜尋頁，和一般瀏覽相同。公開快照與 Apps Script 不會讀取這兩站。
- **雄獅旅遊**：票卡已配對去回程，列出每位成人的來回含稅價，程式乘以成人數。搜尋進度完成後才讀取第一頁的票卡。
- **FunTime、易飛和 LINE 旅遊**：擴充功能送出與各站網頁相同的查詢，不帶 Cookie，最多等 45 秒。價格與含稅說明見[旅行社查價介面](exact-fares.md#旅行社查價介面)。可樂旅遊的查價介面拒絕來自擴充功能的請求，只能用本機查價服務查詢。

回程、轉機、托運行李、票價和剩餘座位仍須在原站確認。沒有讀到結果不代表售罄。

## 權限與資料範圍

- 網頁橋接程式只在 `https://aboao.github.io/FareScope/*` 的最上層頁面運作。開啟網站、切換熱門航線、自動送出表單或其他頁面自行發出查詢事件，都不足以開啟分頁。
- 當你按下查詢按鈕或在查詢表單內按 Enter，程式核對表單的七個查詢條件，只接受兩秒內的一次請求。全瀏覽器同時限一組查詢。各站的搜尋網址由安裝包內的 `FareSites.linkFor` 建立。
- Chrome 會顯示對 `www.google.com`、`www.travel4u.com.tw`、`tw.trip.com`、`flight.eztravel.com.tw`、`flight.liontravel.com`、`www.funtime.com.tw`、`travel.line.me` 和 `ed.ezfly.com` 的網站存取權限。後三站只用於送出查詢，不開分頁也不執行腳本。這是瀏覽器的[主機權限](https://developer.chrome.com/docs/extensions/reference/api/tabs)範圍。程式只對自己建立、仍符合原始搜尋條件的分頁執行[隔離環境腳本](https://developer.chrome.com/docs/extensions/reference/api/scripting)，只讀取航班搜尋結果及相關條件。程式無需全域分頁、瀏覽紀錄、Cookie 或儲存權限。
- 查詢條件會送至這八個網站。各站正常使用該瀏覽器既有的網頁設定，搜尋網址也可能留在瀏覽紀錄。擴充功能不存取帳戶資訊、登入頁、旅客個資或付款資料，不儲存查詢或報價，不把網頁內容交給其他服務。僅將對應的票價、行程與來源狀態傳回原 FareScope 頁面。
- 遇到網站驗證、網頁格式改變或條件無法核對時，程式不嘗試繞過，也不把其他日期價格當成指定日期的報價。

## 打包與測試

使用 Node.js 20.12 以上及 Info-ZIP 的 `zip` 指令，於專案根目錄執行 `node scripts/bundle-extension.js`，輸出 `assets/farescope-extension.zip`。壓縮檔僅包含 `extension/` 內的清單、橋接和背景程式，以及共用的 `fares.js`、`airports.js`、`sites.js`、`visible-fares.js`、`agency-fares.js`。共用檔案更新後須重新打包。請使用解壓後的完整資料夾測試。

執行 `node --test tests/extension.test.js tests/agency-fares.test.js` 可離線驗證旅行社回應的核對，以及觸發條件、訊息與網址範圍、單次查詢限制、空結果重試、驗證頁停止和分頁清理。
