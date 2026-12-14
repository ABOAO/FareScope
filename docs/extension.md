# FareScope 公開票價查詢擴充功能

這個選用的 Chrome 擴充功能可讓 [FareScope 網頁版](https://aboao.github.io/FareScope/) 查詢 Google 航班和山富旅遊的搜尋結果。只有在你送出查詢時才會開分頁。無須安裝即可繼續使用網站的其他來源和查票連結。

## 安裝與使用

1. 在桌面版 Chrome 下載 [FareScope 擴充 ZIP](https://aboao.github.io/FareScope/assets/farescope-extension.zip)，解壓縮並保留資料夾。這是自行載入的開發版，沒有自動更新。安裝前請確認來源，並可檢視內附的程式碼。
2. 前往 `chrome://extensions`，開啟「開發人員模式」，按「載入未封裝項目」，選取解壓後含有 `manifest.json` 的資料夾。組織管理的瀏覽器可能不允許安裝。
3. 重新載入 FareScope。選好出發地、目的地、去回日期、成人數、艙等與直飛條件，按「查詢票價」或在查詢表單內按 Enter，等待約 45 秒。
4. 兩個背景分頁各自檢查符合搜尋條件的公開報價。查詢完成會關閉仍屬於此次查詢的背景分頁。若你切換或固定分頁，或網站轉往登入、同意或驗證頁，程式停止讀取並保留該分頁。若需要，請自行在原站確認。
5. 若要停用或移除，到 `chrome://extensions` 操作並重新整理 FareScope。更新版本請重新下載、解壓，於擴充功能管理頁重新載入。

來源可能列出「選擇去程」時顯示的全體成人含稅來回價格。這些項目會標明回程待選。擴充功能不會選擇行程、點選訂票按鈕或付款。回程、轉機、托運行李、票價和剩餘座位仍須在原站確認。沒有讀到結果不代表售罄。

## 權限與資料範圍

- 網頁橋接程式只在 `https://aboao.github.io/FareScope/*` 的最上層頁面運作。開啟網站、切換熱門航線、自動送出表單或其他頁面自行發出查詢事件，都不足以開啟分頁。
- 當你按下查詢按鈕或在查詢表單內按 Enter，程式核對表單的七個查詢條件，只接受兩秒內的一次請求。全瀏覽器同時限一組查詢。兩站的搜尋網址由安裝包內的 `FareSites.linkFor` 建立。
- Chrome 會顯示對 `www.google.com` 和 `www.travel4u.com.tw` 的網站存取權限。這是瀏覽器的[主機權限](https://developer.chrome.com/docs/extensions/reference/api/tabs)範圍。程式只對自己建立、仍符合原始搜尋條件的兩個分頁執行[隔離環境腳本](https://developer.chrome.com/docs/extensions/reference/api/scripting)，只讀取航班搜尋結果及相關條件。程式無需全域分頁、瀏覽紀錄、Cookie 或儲存權限。
- 查詢條件會送至這兩個網站。兩站正常使用該瀏覽器既有的網頁設定，搜尋網址也可能留在瀏覽紀錄。擴充功能不存取帳戶資訊、登入頁、旅客個資或付款資料，不儲存查詢或報價，不把網頁內容交給其他服務。僅將對應的票價、行程與來源狀態傳回原 FareScope 頁面。
- 遇到網站驗證、網頁格式改變或條件無法核對時，程式不嘗試繞過，也不把其他日期價格當成指定日期的報價。

## 打包與測試

使用 Node.js 20.12 以上及 Info-ZIP 的 `zip` 指令，於專案根目錄執行 `node scripts/bundle-extension.js`，輸出 `assets/farescope-extension.zip`。壓縮檔僅包含 `extension/` 內的清單、橋接和背景程式，以及共用的 `fares.js`、`airports.js`、`sites.js`、`visible-fares.js`。共用檔案更新後須重新打包。請使用解壓後的完整資料夾測試。

執行 `node --test tests/extension.test.js` 可離線驗證觸發條件、訊息與網址範圍、單次查詢限制、空結果重試、驗證頁停止和分頁清理。
