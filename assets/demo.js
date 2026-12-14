"use strict";
(() => {
  const DEMO_NOTICE = "DEMO：所有賣家、行程與金額皆為虛構示範，非即時票價，不能用於訂票。";
  const FIXTURES = Object.freeze([
    Object.freeze({ id:"DEMO-001", seller:"OTA A", origin:"TPE", destination:"LAX", departure:"2027-03-01", returnDate:"2027-03-15", price:24800, durationMinutes:750, stops:0 }),
    Object.freeze({ id:"DEMO-002", seller:"OTA B", origin:"TPE", destination:"LAX", departure:"2027-03-01", returnDate:"2027-03-15", price:21500, durationMinutes:1080, stops:1 }),
    Object.freeze({ id:"DEMO-003", seller:"OTA A", origin:"TPE", destination:"SFO", departure:"2027-03-01", returnDate:"2027-03-15", price:26800, durationMinutes:725, stops:0 }),
    Object.freeze({ id:"DEMO-004", seller:"OTA C", origin:"TSA", destination:"SFO", departure:"2027-03-01", returnDate:"2027-03-15", price:23200, durationMinutes:1170, stops:1 }),
    Object.freeze({ id:"DEMO-005", seller:"OTA B", origin:"TPE", destination:"SEA", departure:"2027-03-01", returnDate:"2027-03-15", price:25100, durationMinutes:680, stops:0 }),
    Object.freeze({ id:"DEMO-006", seller:"OTA C", origin:"TSA", destination:"SEA", departure:"2027-03-01", returnDate:"2027-03-15", price:22900, durationMinutes:1215, stops:1 })
  ]);
  const ENDPOINTS = Object.freeze({
    airports: "https://api.travelpayouts.com/data/en/airports.json",
    prices: "https://api.travelpayouts.com/aviasales/v3/prices_for_dates?origin=TPE&destination=LAX&departure_at=2027-03-01&return_at=2027-03-15&one_way=false&currency=usd&limit=1&page=1"
  });
  const DESTINATIONS = Object.freeze({ ALL:"全部示範機場", LAX:"洛杉磯 LAX", SFO:"舊金山 SFO", SEA:"西雅圖 SEA" });
  const SORT_LABELS = Object.freeze({ "price-asc":"示範金額由低到高", "price-desc":"示範金額由高到低", "duration-asc":"去程時長由短到長", "duration-desc":"去程時長由長到短" });
  const $ = id => document.getElementById(id);
  const diagnosticRuns = [];
  let visibleOffers = [];
  const numberFormat = new Intl.NumberFormat("zh-TW", { maximumFractionDigits:0 });
  const formatPrice = value => "NT$ " + numberFormat.format(value);
  const formatDuration = value => `${Math.floor(value / 60)} 小時 ${value % 60} 分`;
  const localTime = iso => new Intl.DateTimeFormat("zh-TW", { timeZone:"Asia/Taipei", dateStyle:"medium", timeStyle:"medium", hour12:false }).format(new Date(iso)) + "（台北）";

  function readFilters() {
    return { departure:$("departure-date").value, returnDate:$("return-date").value, destination:$("destination").value, directOnly:$("direct-only").checked, sort:$("sort-order").value };
  }
  function filterError(filters) {
    if (!filters.departure || !filters.returnDate) return "請填寫去程與回程日期。";
    if (filters.returnDate < filters.departure) return "回程日期不能早於去程日期。";
    return "";
  }
  function selectOffers(filters) {
    if (filterError(filters)) return [];
    const result = FIXTURES.filter(item => item.departure === filters.departure && item.returnDate === filters.returnDate && (filters.destination === "ALL" || item.destination === filters.destination) && (!filters.directOnly || item.stops === 0));
    const sorters = {
      "price-asc":(a,b) => a.price-b.price,
      "price-desc":(a,b) => b.price-a.price,
      "duration-asc":(a,b) => a.durationMinutes-b.durationMinutes,
      "duration-desc":(a,b) => b.durationMinutes-a.durationMinutes
    };
    return result.sort(sorters[filters.sort] || sorters["price-asc"]);
  }
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function render() {
    const filters = readFilters();
    const error = filterError(filters);
    visibleOffers = selectOffers(filters);
    const exportButton = $("export-xlsx");
    exportButton.disabled = visibleOffers.length === 0;
    exportButton.title = visibleOffers.length ? "匯出目前篩選後的 DEMO 結果" : "沒有符合條件的 DEMO，請先調整篩選條件";
    $("filter-error").textContent = error;
    $("result-count").textContent = `${visibleOffers.length} 筆`;
    $("min-price").textContent = visibleOffers.length ? formatPrice(Math.min(...visibleOffers.map(x=>x.price))) : "—";
    $("min-duration").textContent = visibleOffers.length ? formatDuration(Math.min(...visibleOffers.map(x=>x.durationMinutes))) : "—";
    $("result-context").textContent = `${filters.departure || "未選去程"} → ${filters.returnDate || "未選回程"} · ${DESTINATIONS[filters.destination]} · DEMO`;
    $("export-message").textContent = "";
    $("results-body").replaceChildren();
    $("price-chart").replaceChildren();
    if (!visibleOffers.length) {
      const row = element("tr");
      const cell = element("td", "empty");
      cell.colSpan = 4;
      cell.append(element("strong", "", error ? "查詢條件需要調整" : "沒有符合條件的示範資料"), element("span", "", error || "固定資料只包含 2027-03-01 去程、2027-03-15 回程；沒有即時查價，也不會捏造新的票價。"));
      row.append(cell); $("results-body").append(row);
      $("price-chart").append(element("p", "empty", "沒有可繪製的 DEMO 結果。"));
      return;
    }
    const maxPrice = Math.max(...visibleOffers.map(x=>x.price));
    visibleOffers.forEach(item => {
      const row = element("tr");
      const first = element("td");
      first.append(element("strong", "", item.seller + " · DEMO"), element("span", "subtext", `${item.origin} ⇄ ${item.destination} · ${item.id}`));
      const price = element("td"); price.append(element("span", "price", formatPrice(item.price)), element("span", "subtext", "虛構／成人來回"));
      row.append(first, price, element("td", "", formatDuration(item.durationMinutes)), element("td", "", item.stops ? "1 次" : "直飛"));
      $("results-body").append(row);
      const bar = element("div", "bar-row");
      const top = element("div", "bar-top");
      top.append(element("span", "", `${item.seller} · ${item.origin} ⇄ ${item.destination}`), element("strong", "", formatPrice(item.price)));
      const track = element("div", "bar-track"); track.setAttribute("aria-hidden","true");
      const fill = element("div", "bar-fill"); fill.style.width = `${(item.price/maxPrice)*100}%`;
      track.append(fill); bar.append(top,track); $("price-chart").append(bar);
    });
  }

  const { createWorkbook, downloadBlob } = FareWorkbook;
  function buildWorkbook(filters, offers) {
    const generatedAt=new Date().toISOString();
    const rows=[
      [DEMO_NOTICE],
      ["匯出時間（台北）",localTime(generatedAt),"資料來源","頁面內 6 筆固定 DEMO"],
      ["DEMO 標記","賣家（虛構）","起飛機場","目的地","去程日期","回程日期","成人數","艙等","來回金額 TWD（虛構）","去程時長（分鐘）","中停次數","是否直飛"],
      ...offers.map(x=>[x.id,x.seller,x.origin,x.destination,x.departure,x.returnDate,1,"經濟艙 DEMO",x.price,x.durationMinutes,x.stops,x.stops===0?"是":"否"])
    ];
    const conditions=[
      [DEMO_NOTICE], ["查詢條件","值"],
      ["去程日期",filters.departure || "未填寫"], ["回程日期",filters.returnDate || "未填寫"],
      ["出發機場","台北 TPE／TSA（依固定示範資料）"], ["目的地",DESTINATIONS[filters.destination] || filters.destination],
      ["僅顯示直飛",filters.directOnly?"是":"否"], ["排序",SORT_LABELS[filters.sort] || filters.sort],
      ["匯出筆數",offers.length], ["總示範筆數",FIXTURES.length], ["成人數",1], ["艙等","經濟艙 DEMO"],
      ["幣別","TWD"], ["金額範圍","每位成人來回之虛構金額，非即時票價"], ["時間範圍","時長欄只表示虛構去程時長"],
      ["日期行為","日期只篩選固定資料，不發出查價請求、不產生新票價"],
      ["API 回應混入比價","否；API 測試與示範比價互相獨立"], ["條件驗證",filterError(filters)||"通過"],
      ["匯出時間 UTC",generatedAt], ["匯出時間（台北）",localTime(generatedAt)],
      ["頁面 Origin",window.location.origin], ["可用於訂票","否"], ["儲存方式","文字為 inlineStr；金額與數量為數字；不產生公式"]
    ];
    return createWorkbook("示範比價", rows, conditions, [17,18,13,13,17,17,11,19,29,24,14,14]);
  }
  $("export-xlsx").addEventListener("click",()=>{
    try {
      const filters=readFilters(),offers=selectOffers(filters);
      if (!offers.length) {
        $("export-message").textContent="沒有可匯出的 DEMO，請先調整篩選條件。";
        return;
      }
      downloadBlob(buildWorkbook(filters,offers),`FareScope-DEMO-${filters.departure||"no-date"}_to_${filters.returnDate||"no-date"}.xlsx`);
      $("export-message").textContent=`已產生含 ${offers.length} 筆 DEMO 的 Excel 檔，請查看瀏覽器下載項目。`;
    } catch(error) {$("export-message").textContent=`匯出失敗：${error.message}`;}
  });

  function renderDiagnostics(kind,record) {
    const holder=$(kind+"-diagnostics");holder.replaceChildren();
    const pairs=[
      ["HTTP status",record.status===null?"未取得":String(record.status)],
      ["Response type",record.responseType||"未取得"],
      ["Content-Type",record.contentType||"未取得"],
      ["是否 JSON",record.isJson===null?"無法判斷":record.isJson?"是":"否"],
      ["JSON 類型",record.jsonKind||"—"],
      ["錯誤",record.error?`${record.error.name}: ${record.error.message}`:"無"],
      ["JSON 解析錯誤",record.parseError||"無"],
      ["開始時間",localTime(record.startedAt)],
      ["耗時",`${record.durationMs} ms`],
      ["Origin",record.origin],
      ["結論",record.conclusion]
    ];
    if(record.itemCount!==null)pairs.splice(5,0,["陣列筆數",String(record.itemCount)]);
    pairs.forEach(([key,value])=>holder.append(element("dt","",key),element("dd","",value)));
  }
  async function runTest(kind) {
    const button=$(kind==="airports"?"test-airports":"test-prices");
    if(button.disabled)return;
    button.disabled=true;
    const status=$(kind+"-status");status.className="api-status";status.textContent="測試中：單次 GET，最長等待 8 秒……";
    $(kind+"-diagnostics").replaceChildren();
    const controller=new AbortController();
    let timedOut=false;
    const start=performance.now();
    const record={kind,endpoint:ENDPOINTS[kind],method:"GET",credentials:"omit",mode:"cors",redirect:"error",tokenProvided:false,cookiesSent:false,timeoutMs:8000,origin:window.location.origin,startedAt:new Date().toISOString(),finishedAt:null,durationMs:0,status:null,responseType:null,contentType:null,isJson:null,jsonKind:null,itemCount:null,error:null,parseError:null,conclusion:""};
    const timer=setTimeout(()=>{timedOut=true;controller.abort();},8000);
    try {
      // Exactly one fetch per user click. No retries, alternate endpoints, secrets, or cookies.
      const response=await fetch(ENDPOINTS[kind],{method:"GET",mode:"cors",credentials:"omit",redirect:"error",headers:{Accept:"application/json"},signal:controller.signal});
      record.status=response.status;record.responseType=response.type;record.contentType=response.headers.get("content-type");
      const body=await response.text();
      let data;
      try {data=JSON.parse(body);record.isJson=true;record.jsonKind=Array.isArray(data)?"array":data===null?"null":typeof data;if(Array.isArray(data))record.itemCount=data.length;}
      catch(parseError){record.isJson=false;record.parseError=parseError.message;}
      if(response.status===401) {
        record.conclusion="缺授權：此測試未提供 Token，未取得可用票價。";status.className="api-status warning";
      } else if(!response.ok) {
        record.conclusion=`收到 HTTP ${response.status}；請求未成功。此狀態本身不足以判定完整原因。`;status.className="api-status warning";
      } else if(kind==="airports"&&record.isJson&&Array.isArray(data)) {
        record.conclusion="機場資料可讀；這是機場 metadata，不是機票票價。";status.className="api-status success";
      } else if(kind==="airports") {
        record.conclusion="已收到 HTTP 成功回應，但不是預期的 JSON 陣列；尚未驗證機場資料可讀。";status.className="api-status warning";
      } else {
        record.conclusion="已收到價格端點回應；僅驗證連線，未核實內容為可訂購即時票價，未加入比價表。";status.className="api-status warning";
      }
    } catch(error) {
      record.error={name:error.name||"Error",message:error.message||String(error)};
      record.conclusion=timedOut?"8 秒逾時，已中止這一次請求；沒有自動重試。":(record.status!==null?"已收到 HTTP 回應，但讀取內容失敗；無法完成資料驗證。":"瀏覽器未提供可讀的 HTTP 回應。可能是 CORS、網路、DNS 或其他限制，無法僅由此錯誤判定原因。");
      status.className="api-status error";
    } finally {
      clearTimeout(timer);record.finishedAt=new Date().toISOString();record.durationMs=Math.round(performance.now()-start);
      diagnosticRuns.push(record);renderDiagnostics(kind,record);status.textContent=record.conclusion;button.disabled=false;
    }
  }
  $("test-airports").addEventListener("click",()=>runTest("airports"));
  $("test-prices").addEventListener("click",()=>runTest("prices"));
  $("download-diagnostics").addEventListener("click",()=>{
    const report={schemaVersion:1,title:"FareScope 機票比價 API 連線診斷",notice:DEMO_NOTICE,generatedAt:new Date().toISOString(),origin:window.location.origin,comparisonData:"六筆固定 DEMO，與 API 測試結果獨立",requestPolicy:{automaticRequests:false,retries:0,credentials:"omit",tokens:false,timeoutMs:8000,skyscannerRequests:false},endpoints:ENDPOINTS,runs:diagnosticRuns};
    downloadBlob(new Blob([JSON.stringify(report,null,2)],{type:"application/json;charset=utf-8"}),"FareScope-DEMO-api-diagnostics.json");
    $("diagnostic-message").textContent=`已產生 ${diagnosticRuns.length} 次測試的診斷 JSON，請查看瀏覽器下載項目。`;
  });
  $("filters-form").addEventListener("submit",event=>event.preventDefault());
  ["departure-date","return-date","destination","sort-order","direct-only"].forEach(id=>$(id).addEventListener("change",render));
  $("reset-filters").addEventListener("click",()=>{$("departure-date").value="2027-03-01";$("return-date").value="2027-03-15";$("destination").value="ALL";$("sort-order").value="price-asc";$("direct-only").checked=false;render();});
  $("page-origin").textContent=window.location.origin;
  $("airports-endpoint").textContent=ENDPOINTS.airports;$("prices-endpoint").textContent=ENDPOINTS.prices;
  render();
})();
