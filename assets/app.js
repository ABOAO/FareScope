"use strict";

(() => {
  const { cabins, maxAdults, today, validate, splitReferences, matches, sameTrip, sortOffers, manualPrice, pastedPrices } = Fares;
  const { sites, linkFor } = FareSites;
  const $ = id => document.getElementById(id);
  const providers = document.documentElement.dataset.providers.split(",").filter(Boolean);
  const online = providers.includes("public");
  const sourceNames = { public: "公開航線頁", skyscanner: "Skyscanner", serpapi: "Google 航班（SerpApi）" };
  const labels = { skyscanner: "Skyscanner 報價", serpapi: "Google 航班 · 單組參考", reference: "公開參考價", manual: "自行記錄" };
  const node = (tag, className, content) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (content != null) el.textContent = content;
    return el;
  };
  function button(text, onClick, className = "text-button") {
    const el = node("button", className, text);
    el.type = "button";
    el.addEventListener("click", onClick);
    return el;
  }
  function link(url, text) {
    const a = node("a", "", text + " ↗");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  }
  const price = value => "NT$ " + value.toLocaleString("zh-TW", { maximumFractionDigits: 2 });
  const localTime = iso => new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Taipei" }).slice(0, 16);
  const observed = item => item.observedAt ? item.observedAt + " 查得" : localTime(item.readAt) + (item.kind === "manual" ? " 記錄" : " 讀取");
  const duration = minutes => minutes ? Math.floor(minutes / 60) + " 小時 " + minutes % 60 + " 分" : "時長未提供";
  const stopText = item => item.stops == null ? "中停未確認" : item.stops === 0 ? "直飛" :
    item.kind === "manual" ? "有中停" : item.outboundStops != null ? `去程 ${item.outboundStops} 次／回程 ${item.returnStops} 次` : `中停 ${item.stops} 次`;
  const party = q => `成人 ${q.adults} 位 · ${cabins[q.cabin]}`;
  const itinerary = q => `${q.origin} ⇄ ${q.destination}　${q.departure} 至 ${q.returnDate} · ${party(q)}`;
  const referencePrice = (item, q) => q.adults === 1 ? price(item.price) : "估計 " + price(item.price * q.adults);
  const readQuery = () => ({
    origin: $("origin").value, destination: $("destination").value,
    adults: Number($("adults").value), cabin: $("cabin").value,
    departure: $("departure-date").value, returnDate: $("return-date").value, direct: $("direct-only").checked
  });

  const manual = new Set();
  // The static site only carries a small dated selection, never a live response.
  const samples = FareSamples.filter(x => Date.now() - Date.parse(x.readAt) < 7 * 86400000 && x.departure >= today());
  let references = samples;
  let publishedRoute = "";
  let results = [];
  let current = [];
  let pageSize = 15;
  let category = "全部";
  let expanded = false;
  let request = null;
  let statuses = {};
  const routeKey = q => [q.origin, q.destination, q.adults, q.cabin].join("-");

  function showSources() {
    const holder = $("statuses");
    holder.replaceChildren();
    for (const [id, name] of Object.entries(sourceNames)) {
      const status = statuses[id] || (!providers.includes(id) ? (id === "public" ? "靜態節錄" : "未啟用") : "待查詢");
      holder.append(node("span", "", name + " · " + status));
    }
  }

  function renderSites() {
    const query = readQuery();
    const error = validate(query);
    $("sites-context").textContent = error || `${itinerary(query)}。請至各站核對條件，按「記錄」可加入全體總價。`;
    const term = $("site-search").value.trim().toLowerCase();
    const choices = sites.filter(site => (category === "全部" || site.category === category) &&
      (site.name + " " + site.id + " " + new URL(site.url).hostname).toLowerCase().includes(term));
    $("sites").replaceChildren();
    $("no-sites").hidden = !!choices.length;
    $("more-sites").hidden = choices.length <= 12;
    $("more-sites").textContent = expanded ? "收合網站" : `查看其餘 ${choices.length - 12} 個網站`;
    for (const site of choices.slice(0, expanded ? choices.length : 12)) {
      const card = node("div", "site");
      const info = node("div");
      const { url, fields } = error ? { url: site.url, fields: [] } : linkFor(site, query);
      const action = button("記錄", () => openQuote(site.name));
      action.setAttribute("aria-label", "記錄" + site.name + "票價");
      action.disabled = !!error;
      const label = fields.length ? "帶入" + fields.join("、") : "手動填寫";
      info.append(link(url, site.name), node("small", fields.length ? "included" : "", label));
      const missing = ["人數", "艙等"].filter(field => !fields.includes(field));
      if (fields.length && missing.length) info.append(node("small", "missing", "未帶入" + missing.join("、")));
      card.append(info, action);
      $("sites").append(card);
    }
  }

  function rowFor(item) {
    const tr = node("tr");
    const seller = node("td");
    seller.append(node("strong", "", item.seller), node("span", "subtext", labels[item.kind]));
    if (item.kind === "reference" && item.details) seller.append(node("small", "", item.details));
    const money = node("td");
    money.append(node("span", "price", price(item.price)), node("small", "", observed(item)));
    if (item.adults > 1) money.append(node("small", "", "平均每人 " + price(item.price / item.adults)));
    const trip = node("td");
    trip.append(node("span", "", [item.airline, item.cabin || "艙等未註明"].filter(Boolean).join(" · ")),
      node("small", "", stopText(item) + (item.duration ? " · " + duration(item.duration) : "")));
    if (item.details && item.kind !== "reference") {
      const details = node("details");
      details.append(node("summary", "", "航班明細"), node("div", "flight-info", item.details));
      trip.append(details);
    }
    const action = node("td");
    if (item.url) action.append(link(item.url, item.kind === "skyscanner" ? "前往訂票" : item.kind === "serpapi" ? "Google 航班" : "來源"));
    if (item.kind === "manual") {
      action.append(button("移除", () => { manual.delete(item); renderResults(); }));
    }
    tr.append(seller, money, trip, action);
    return tr;
  }

  function drawRows() {
    $("results-body").replaceChildren(...current.slice(0, pageSize).map(rowFor));
    $("more-results").hidden = pageSize >= current.length;
  }

  function renderResults() {
    const q = readQuery();
    const error = validate(q);
    const kind = $("kind").value;
    const earliest = today();
    const { matching, supplementary } = splitReferences(references, q, earliest);
    const items = error ? [] : [...results, ...manual, ...matching].filter(item =>
      sameTrip(item, q) && matches(item, q, earliest));
    current = sortOffers(items.filter(item => kind === "all" || item.kind === kind), $("sort-order").value);
    const durations = current.flatMap(item => item.duration ? [item.duration] : []);
    $("result-context").textContent = error || itinerary(q);
    const extra = ["reference", "all"].includes(kind) || !items.length ? supplementary : [];
    $("supplement").hidden = !extra.length;
    $("supplement-list").replaceChildren();
    if (extra.length) {
      $("supplement-title").textContent = q.adults > 1 ? "同日預算試算" : "同日參考價 · 艙等未確認";
      $("supplement-info").textContent = q.adults > 1
        ? `以下用單人參考價乘以 ${q.adults}。未確認同價座位與艙等，不列入比價及匯出。`
        : "這些來源未註明艙等，未列入比價及匯出。";
      for (const item of sortOffers(extra, "price-asc")) {
        const row = node("div", "estimate");
        const info = node("div");
        info.append(link(item.url, item.seller), node("small", "", [
          item.airline, item.cabin || "艙等未註明", stopText(item), observed(item), item.details
        ].filter(Boolean).join(" · ")));
        const cost = node("div");
        cost.append(node("strong", "price", referencePrice(item, q)));
        if (q.adults > 1) cost.append(node("small", "", `${price(item.price)} × ${q.adults} 人`));
        row.append(info, cost);
        $("supplement-list").append(row);
      }
    }
    $("result-count").textContent = current.length + " 筆" + (durations.length ? " · 最短去程 " + duration(Math.min(...durations)) : "");
    $("toolbar").hidden = !items.length;
    $("matching").hidden = !current.length;
    $("powered").hidden = !current.some(x => x.kind === "skyscanner");
    $("export-message").textContent = "";
    $("export-xlsx").disabled = !current.some(x => x.kind === "manual" || x.kind === "reference");
    $("open-quote").disabled = !!error;
    $("empty").hidden = !!current.length;
    $("empty").textContent = error ? "調整條件後即可比價。" : items.length ? "此來源沒有符合條件的票價。" :
      request ? "正在讀取票價…" : `目前沒有符合「${party(q)}」與指定日期的總價。可到下方網站查詢並記錄。`;
    $("result-note").textContent = !current.length ? "" :
      "查價與讀取時間採台灣時間。參考價不保證有位，行李與稅費請向賣家確認。Excel 僅匯出公開參考價及自行記錄的票價。";
    pageSize = 15;
    drawRows();
    $("price-chart").replaceChildren();
    const best = new Map();
    for (const item of sortOffers(current, "price-asc")) {
      const name = item.seller + (item.kind === "manual" ? "（自填）" : "");
      if (!best.has(name)) best.set(name, item);
    }
    const bars = [...best].slice(0, 8);
    for (const [name, item] of bars) {
      const bar = node("div", "bar-row");
      const top = node("div", "bar-top");
      top.append(node("span", "", name), node("strong", "", price(item.price)));
      const track = node("div", "bar-track");
      const fill = node("div", "bar-fill");
      fill.style.width = (item.price / bars.at(-1)[1].price * 100) + "%";
      track.append(fill);
      bar.append(top, track);
      $("price-chart").append(bar);
    }
  }

  function useDates(item) {
    $("departure-date").value = item.departure;
    $("return-date").value = item.returnDate;
    update();
    $("progress").textContent = online ? "已套用日期。按「查詢票價」可重新查價。" : "已套用日期，下方網站連結已同步更新。";
    $("filters-form").scrollIntoView({ block: "center" });
  }

  function renderAlternatives() {
    const q = readQuery();
    const earliest = today();
    const { otherDates: others } = splitReferences(references, q, earliest);
    $("flexible").hidden = !others.length;
    $("alternatives").replaceChildren();
    $("date-list").replaceChildren();
    $("date-list").hidden = true;
    $("more-dates").setAttribute("aria-expanded", "false");
    $("more-dates").textContent = "查看所有日期";
    if (!others.length) return;
    const best = new Map();
    for (const item of sortOffers(others, "price-asc")) {
      if (!best.has(item.seller)) best.set(item.seller, item);
    }
    $("flex-note").textContent = `${others.length} 筆 · 各來源最低一筆。` + (q.adults > 1
      ? `以每人票價 × ${q.adults} 試算，未確認同價座位，未列入比價。`
      : "請核對出發日、回程日及艙等。未計入同日期比價。");
    $("more-dates").hidden = others.length === best.size;
    for (const item of best.values()) {
      const card = node("article", "fare-card");
      const head = node("div", "fare-head");
      head.append(link(item.url, item.seller), node("small", "", stopText(item)));
      card.append(head, node("strong", "price", referencePrice(item, q)),
        node("div", "", item.departure + " → " + item.returnDate),
        node("small", "", [item.airline, item.cabin || "艙等未註明", item.taxes].filter(Boolean).join(" · ")),
        node("small", "", observed(item) + "（台灣）"),
        button("套用日期 →", () => useDates(item)));
      $("alternatives").append(card);
    }
    $("more-dates").onclick = () => {
      const list = $("date-list");
      list.hidden = !list.hidden;
      $("more-dates").setAttribute("aria-expanded", String(!list.hidden));
      $("more-dates").textContent = list.hidden ? "查看所有日期" : "收合日期";
      if (list.hidden || list.childElementCount) return;
      others.sort((a, b) => a.departure.localeCompare(b.departure) || a.price - b.price);
      for (const item of others) {
        const row = node("div", "date-row");
        const label = node("div", "", item.departure + " → " + item.returnDate);
        label.append(node("small", "", [item.airline, item.cabin || "艙等未註明", stopText(item), observed(item)].filter(Boolean).join(" · ")));
        row.append(label, link(item.url, item.seller), node("strong", "price", referencePrice(item, q)), button("套用日期", () => useDates(item)));
        list.append(row);
      }
    };
  }

  function update() {
    request?.abort();
    request = null;
    const q = readQuery();
    if (publishedRoute !== routeKey(q)) {
      publishedRoute = "";
      references = samples;
      statuses = {};
    } else {
      statuses = { public: statuses.public };
    }
    results = [];
    $("trip-summary").textContent = `來回機票 · ${party(q)} · 新台幣 TWD`;
    $("return-date").min = q.departure || today();
    $("kind").value = "all";
    $("filter-error").textContent = validate(q);
    $("progress").textContent = validate(q) ? "" : publishedRoute ? "已依目前條件篩選上次讀取的公開參考價。" :
      q.cabin !== "economy" ? "公開頁面多為經濟艙，未註明艙等的票價已排除。可使用下方網站帶入條件查票。" :
      samples.some(s => s.origin === q.origin && s.destination === q.destination) ? "目前顯示已存的參考價節錄，請留意每筆查價時間。" : "";
    $("search").disabled = false;
    $("search-label").textContent = online ? "查詢票價" : "比價與查票";
    showSources();
    renderResults();
    renderAlternatives();
    renderSites();
  }

  async function lookup(id, q, controller) {
    const timer = setTimeout(() => controller.abort(), 35000);
    try {
      const response = await fetch("./api/" + id, {
        method: "POST", headers: { "Content-Type": "application/json" },
        credentials: "omit", body: JSON.stringify(q), signal: controller.signal
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "無法讀取");
      if (request !== controller) return;
      if (id === "public") {
        publishedRoute = routeKey(q);
        references = data.offers;
        const notes = { cabin: "未提供這個艙等", adults: "不支援此人數", error: "讀取失敗", unsupported: "未收錄航線", empty: "未提供價格" };
        statuses[id] = data.sources.map(s => s.name + " " + (notes[s.status] || s.count + " 筆")).join("、");
        renderAlternatives();
      } else {
        results.push(...data.offers);
        statuses[id] = data.reason || (data.offers.length + " 筆" + (id === "serpapi" ? "（僅單組航班）" : data.partial ? "（部分結果）" : ""));
      }
      renderResults();
    } catch (error) {
      if (request !== controller) return;
      statuses[id] = controller.signal.aborted ? "逾時" : error.message;
    } finally {
      clearTimeout(timer);
      if (request === controller) showSources();
    }
  }

  $("filters-form").addEventListener("submit", async event => {
    event.preventDefault();
    const q = readQuery();
    if (validate(q)) { update(); return; }
    if (request) return;
    if (!online) {
      $("progress").textContent = "已篩選靜態節錄並更新官網連結。可前往各站查詢最新票價。";
      $(current.length || !$("supplement").hidden ? "results" : "websites").scrollIntoView();
      return;
    }
    const controller = new AbortController();
    request = controller;
    results = [];
    references = [];
    publishedRoute = "";
    $("kind").value = "all";
    $("search").disabled = true;
    $("search-label").textContent = "查詢中…";
    $("progress").textContent = "正在查詢 " + providers.map(id => sourceNames[id]).join("、") + "…";
    statuses = Object.fromEntries(providers.map(id => [id, "查詢中"]));
    showSources();
    renderResults();
    renderAlternatives();
    await Promise.all(providers.map(id => lookup(id, q, controller)));
    if (request !== controller) return;
    request = null;
    $("search").disabled = false;
    $("search-label").textContent = "重新查詢";
    $("progress").textContent = providers.map(id => id === "public" ? statuses[id] : sourceNames[id] + " " + statuses[id]).join(" · ") +
      "。公開頁筆數包含其他日期及中停未確認的行程。";
    renderResults();
  });

  function openQuote(name = "") {
    const q = readQuery();
    if (validate(q)) return;
    $("quote-form").reset();
    $("seller").value = name;
    $("pasted").hidden = true;
    $("quote-trip").textContent = itinerary(q);
    $("amount-label").textContent = `${q.adults} 位成人 · ${cabins[q.cabin]}來回含稅總價（TWD）`;
    $("quote-error").textContent = "";
    $("quote").showModal();
    $(name ? "amount" : "seller").focus();
  }
  $("open-quote").onclick = () => openQuote();
  $("amount").addEventListener("paste", event => {
    const value = event.clipboardData?.getData("text/plain");
    if (!value || manualPrice(value)) return;
    event.preventDefault();
    const amounts = pastedPrices(value);
    $("amount").value = "";
    $("pasted").hidden = !amounts.length;
    $("quote-error").textContent = amounts.length ? "" : "找不到新台幣金額，請輸入含稅來回總價。";
    $("amounts").replaceChildren(...amounts.map(amount => button(price(amount), () => {
      $("amount").value = String(amount);
      $("pasted").hidden = true;
      $("amount").focus();
    }, "tab")));
  });
  $("amount").oninput = () => { $("pasted").hidden = true; $("quote-error").textContent = ""; };
  $("dismiss").onclick = () => $("quote").close();
  $("quote-form").addEventListener("submit", event => {
    event.preventDefault();
    const q = readQuery();
    const seller = $("seller").value.trim();
    const amount = manualPrice($("amount").value);
    const stops = $("stops").value ? Number($("stops").value) : null;
    const error = validate(q) || (!seller && "請填寫來源。") || (!amount && "請填寫一筆正整數新台幣金額。") ||
      (q.direct && stops !== 0 && "目前只比較直飛。請確認去回程都直飛，或先取消直飛條件。");
    if (error) { $("quote-error").textContent = error; return; }
    manual.add({ ...q, seller, price: amount, kind: "manual", cabinCode: q.cabin, cabin: cabins[q.cabin], stops, readAt: new Date().toISOString() });
    $("quote").close();
    $("kind").value = "all";
    renderResults();
    $("results").scrollIntoView({ block: "start" });
  });

  $("export-xlsx").onclick = () => {
    const q = readQuery();
    const items = current.filter(x => (x.kind === "manual" || x.kind === "reference") && sameTrip(x, q) && matches(x, q));
    if (!items.length || validate(q)) return;
    const warning = "公開參考價及自行記錄，未確認庫存與最終費用。未包含合作 API 票價。時間均為台灣時間。";
    const rows = [
      [warning], ["匯出時間", localTime(new Date())],
      ["類別", "來源", "出發", "抵達", "去程", "回程", "全體來回總價 TWD", "航空公司", "艙等", "中停", "查價或讀取時間", "來源網址", "備註", "成人人數", "平均每人 TWD"],
      ...items.map(x => [labels[x.kind], x.seller, x.origin, x.destination, x.departure, x.returnDate, x.price,
        x.airline, x.cabin || "未註明", stopText(x), observed(x), x.url, x.details || x.taxes, q.adults, Math.round(x.price / q.adults * 100) / 100])
    ];
    const conditions = [[warning], ["查詢條件", "值"], ["行程", itinerary(q)], ["去回程都直飛", q.direct ? "是" : "不限"],
      ["票價來源", $("kind").selectedOptions[0].textContent], ["排序", $("sort-order").selectedOptions[0].textContent],
      ["幣別", "TWD"], ["成人", q.adults], ["艙等", cabins[q.cabin]], ["匯出筆數", items.length]];
    const file = FareWorkbook.createWorkbook("來回票價", rows, conditions, [18,25,10,10,15,15,21,26,16,16,28,65,40,12,20]);
    FareWorkbook.downloadBlob(file, `FareScope-${q.origin}-${q.destination}-${q.departure}-${q.returnDate}-${q.adults}p-${q.cabin}.xlsx`);
    $("export-message").textContent = `已匯出 ${items.length} 筆公開參考價與自行記錄。`;
  };

  $("more-results").onclick = () => { pageSize += 15; drawRows(); };
  $("site-search").oninput = () => { expanded = false; renderSites(); };
  $("more-sites").onclick = () => { expanded = !expanded; renderSites(); };
  $("site-count").textContent = sites.length + " 站";
  for (const site of sites) $("sellers").append(new Option(site.name, site.name));
  for (const name of ["全部", ...new Set(sites.map(s => s.category))]) {
    const tab = button(name, () => {
      category = name;
      expanded = false;
      for (const other of $("categories").children) other.setAttribute("aria-pressed", String(other === tab));
      renderSites();
    }, "tab");
    tab.setAttribute("aria-pressed", String(name === category));
    $("categories").append(tab);
  }
  for (let n = 1; n <= maxAdults; n++) $("adults").append(new Option(n + " 位成人", String(n)));
  for (const [key, title] of Object.entries(cabins)) $("cabin").append(new Option(title, key));
  setupAirportPicker(update);
  $("mode").textContent = online ? "按下查詢才會連線 · 公開參考價最長暫存 10 分鐘" : "靜態版 · 僅比對已存參考價，最新價格請到各站查詢";
  $("source-summary").textContent = online ? "公開參考價 · 中華航空、FareThai、SOAR、GoCarry" : "查看資料來源及更新方式";
  $("source-help").textContent = [
    online ? "公開頁依各站刊登日期顯示，資料不保證可訂。" :
      "靜態版僅保留 7 天內讀取的部分航線。若在本機使用，於專案目錄執行 npm start，再開啟終端機顯示的網址，即可查詢公開票價頁。",
    providers.includes("serpapi") ? "Google 航班只比較一組來回航班，每次查詢最多使用 3 次 SerpApi 請求，可能包含一小時內快取。" : "",
    providers.length < 3 ? "合作查價服務需在伺服器設定相應的 API 金鑰。" : ""
  ].filter(Boolean).join(" ");
  const initial = samples.find(x => x.origin === $("origin").value && x.destination === $("destination").value && x.cabin === cabins.economy);
  const offset = days => new Date(Date.parse(today()) + days * 86400000).toISOString().slice(0, 10);
  $("departure-date").min = today();
  $("departure-date").value = initial?.departure || offset(30);
  $("return-date").value = initial?.returnDate || offset(34);
  for (const id of ["adults", "cabin", "departure-date", "return-date", "direct-only"]) {
    $(id).addEventListener("input", update);
  }
  for (const id of ["kind", "sort-order"]) $(id).addEventListener("change", renderResults);
  update();
})();
