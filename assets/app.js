"use strict";

(() => {
  const { cabins, maxAdults, today, validate, splitReferences, matches, sameTrip, sortOffers, manualPrice, pastedPrices } = Fares;
  const { sites, linkFor } = FareSites;
  const $ = id => document.getElementById(id);
  const enabled = document.documentElement.dataset.providers.split(",").filter(Boolean);
  const online = enabled.includes("public");
  const local = "http://127.0.0.1:4173/";
  const connected = () => !online && $("local-check").checked;
  const providers = () => online ? enabled : connected() ? ["public", "exact", "portal"] : FareBridge.active ? ["exact"] : [];
  const sourceNames = { public: "公開航線頁", exact: "山富旅遊與 Google 航班", portal: "航空官網", skyscanner: "Skyscanner", serpapi: "Google 航班（SerpApi）" };
  const labels = { exact: "指定日期查價", portal: "航空官網查價", skyscanner: "Skyscanner 報價", serpapi: "Google 航班 · 單組參考", reference: "公開參考價", manual: "自行記錄" };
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
  function icon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS(ns, "use");
    use.setAttribute("href", "#i-" + name);
    svg.append(use);
    return svg;
  }
  function link(url, text) {
    const a = node("a", "", text);
    a.append(icon("external"));
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  }
  const price = value => "NT$ " + value.toLocaleString("zh-TW", { maximumFractionDigits: 2 });
  const localTime = iso => new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Taipei" }).slice(0, 16);
  const observed = item => item.observedAt ? item.observedAt + " 查得" : localTime(item.readAt) + (item.kind === "manual" ? " 記錄" : " 讀取");
  const duration = minutes => minutes ? Math.floor(minutes / 60) + " 小時 " + minutes % 60 + " 分" : "時長未提供";
  const stopText = item => item.outboundOnly ? "去程航空，回程待選" : item.stops == null ? "中停未確認" : item.stops === 0 ? "直飛" :
    item.kind === "manual" ? "有中停" : item.outboundStops != null ? `去程 ${item.outboundStops} 次／回程 ${item.returnStops} 次` : `中停 ${item.stops} 次`;
  const party = q => `成人 ${q.adults} 位 · ${cabins[q.cabin]}`;
  const itinerary = q => `${q.origin} ⇄ ${q.destination}　${q.departure} 至 ${q.returnDate} · ${party(q)}`;
  const referencePrice = (item, q) => q.adults === 1 ? price(item.price) : "估計 " + price(item.price * q.adults);
  const readQuery = () => ({
    origin: $("origin").value, destination: $("destination").value,
    adults: Number($("adults").value), cabin: $("cabin").value,
    departure: $("departure-date").value, returnDate: $("return-date").value, direct: $("direct-only").checked
  });

  const shared = FareTrip.parse(location.search);
  const hasArchive = () => Array.isArray(Object.values(globalThis.FareData?.routes || {})[0]?.rows);
  function keepTripInAddress() {
    const q = readQuery();
    if (validate(q) || location.protocol === "file:") return;
    const view = $("by-seller").getAttribute("aria-pressed") === "true" ? "seller" : "airline";
    const search = FareTrip.encode(q, view);
    if (search === location.search) return;
    try {
      history.replaceState(history.state, "", location.pathname + search + location.hash);
    } catch {
      // Some embedded browsers disable History. The current search still works.
    }
  }

  const manual = new Set();
  const snapshot = q => FareArchive.read(globalThis.FareData, q, today());
  let references = [];
  let archived = [];
  let publishedRoute = "";
  let coverage = [];
  let sourceReports = {};
  let matchedCount = 0;
  let pendingReturn = 0;
  let supplementaryCount = 0;
  let results = [];
  let current = [];
  let pageSize = 15;
  let category = "全部";
  let expanded = false;
  let request = null;
  let statuses = {};
  let scope = "auto";
  let editing = null;
  const renderChart = setupComparison({ $, node, button, link, icon, price, stopText, observed, openQuote, initialView: shared?.view });
  const routeKey = q => [q.origin, q.destination, q.adults, q.cabin, q.departure, q.returnDate, q.direct].join("-");
  const sourceSites = {
    exact: ["山富旅遊", "Google 航班"], portal: ["日本航空 JAL", "星宇航空", "國泰航空"],
    serpapi: ["Google 航班"], skyscanner: ["Skyscanner"]
  };
  const detailsFor = id => (sourceSites[id] || []).map(name => ({ name, status: "idle" }));
  const statusText = s => FareCoverage.labels[s.status] || "待確認";
  function mode() {
    $("connection").hidden = online;
    $("connection-state").textContent = connected() ? "本機查價已選取 · 按查詢後連線" : FareBridge.active
      ? "擴充已連接 · 查詢會開啟山富與 Google 航班" : "公開版 · 已存票價與各站查詢連結";
    $("connect-help").textContent = connected() || FareBridge.active ? "查價設定" : "啟用指定日期查價";
    $("mode").textContent = providers().length ? "按下查詢才連線。公開航線頁暫存最多 10 分鐘。" : "公開版 · 僅比對 7 天內讀取的公開參考價。";
    if (!request) $("search-label").textContent = providers().length ? "查詢票價" : "比價與查票";
  }
  function progress(note = "") {
    const description = matchedCount ? "符合條件 " + matchedCount + " 筆" : "尚未取得符合條件的報價";
    $("progress").replaceChildren(description + (pendingReturn ? "，其中 " + pendingReturn + " 筆回程待選" : "") + (supplementaryCount ? "，另有同日參考價 " + supplementaryCount + " 筆" : "") + "。" + note);
    const jump = node("a", "", "查看各站結果 ↓");
    jump.href = "#websites";
    $("progress").append(jump);
  }

  function showSources() {
    const holder = $("statuses");
    holder.replaceChildren();
    for (const [id, name] of Object.entries(sourceNames)) {
      const status = statuses[id] || (!providers().includes(id) ? (id === "public" ? "已存參考價" : "未啟用") : "待查詢");
      holder.append(node("span", "", name + " · " + status));
    }
  }

  function renderSites() {
    const query = readQuery();
    const error = validate(query);
    const priced = coverage.filter(r => r.best);
    $("site-count").textContent = sites.length + " 站" + (error ? "" : " · " + priced.length + " 站有同日報價");
    $("sites-context").textContent = error || itinerary(query) + "。點站名查詢，請核對帶入條件。";
    const term = $("site-search").value.trim().toLowerCase();
    const choices = coverage.filter(({ site, best }) => (category === "全部" || site.category === category) &&
      (!$("priced-only").checked || best) &&
      [site.name, site.id, site.carrierCode, new URL(site.url).hostname].join(" ").toLowerCase().includes(term));
    for (const row of choices) row.target = error ? { url: row.site.url, fields: [] } : linkFor(row.site, query);
    choices.sort((a,b) => a.group - b.group || (a.best?.price || 0) - (b.best?.price || 0) ||
      Number(b.status === "pending") - Number(a.status === "pending") || b.target.fields.length - a.target.fields.length ||
      Number(!!b.nearby) - Number(!!a.nearby));
    $("sites").replaceChildren();
    $("no-sites").hidden = !!choices.length;
    $("more-sites").hidden = choices.length <= 12;
    $("more-sites").textContent = expanded ? "收合網站" : "查看其餘 " + (choices.length - 12) + " 個網站";
    for (const row of choices.slice(0, expanded ? choices.length : 12)) {
      const { site, best, status, nearby, target } = row;
      const card = node("div", "site");
      const info = node("div");
      const { url, fields } = target;
      const action = button("記錄", () => openQuote(site.name));
      action.setAttribute("aria-label", "記錄" + site.name + "票價");
      action.disabled = !!error;
      const label = fields.length ? "帶入" + fields.join("、") : "手動填寫";
      info.append(link(url, site.name));
      if (best) {
        card.classList.add("quoted");
        const qualifier = row.group ? query.adults > 1 ? "單人參考" : "艙等未確認" :
          best.kind === "manual" ? "自行記錄" : best.kind === "reference" ? "參考價" : "來回總價";
        info.append(node("strong", "quoted-price", price(best.price) + (row.count > 1 ? " 起" : "")),
          node("small", "", qualifier + " · " + row.count + " 筆" + (best.outboundOnly ? " · 回程待選" : "")),
          node("small", "", observed(best)));
      }
      if (!best || ["pending", "blocked", "error", "busy"].includes(status)) {
        const note = error ? "請先確認行程" : status === "pending" ? statusText(row) :
          ["error", "blocked", "busy"].includes(status) ? statusText(row) :
          nearby ? "僅有其他日期 " + nearby + " 筆" : status ? statusText(row) : "僅供前往原站查詢";
        info.append(node("small", ["error", "blocked"].includes(status) ? "status-error" : "", note));
      }
      info.append(node("small", fields.length ? "included" : "", label));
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
    if (item.kind === "reference" && item.details && !item.searched) seller.append(node("small", "", item.details));
    const money = node("td");
    money.append(node("span", "price", price(item.price)), node("small", "", observed(item)));
    if (item.adults > 1) money.append(node("small", "", "平均每人 " + price(item.price / item.adults)));
    const trip = node("td");
    trip.append(node("strong", "", FareCompare.carrierFor(item)?.name || "航空公司未註明"),
      node("small", "", item.cabin || "艙等未註明"),
      node("small", "", stopText(item) + (item.duration ? " · " + duration(item.duration) : "")));
    if (item.details && (item.kind !== "reference" || item.searched)) {
      const details = node("details");
      details.append(node("summary", "", "航班明細"), node("div", "flight-info", item.details));
      trip.append(details);
    }
    const action = node("td");
    if (item.url) action.append(link(item.url, item.kind === "skyscanner" ? "前往訂票" : item.kind === "serpapi" ? "Google 航班" : "來源"));
    if (item.kind === "manual") {
      action.append(button("編輯", () => openQuote(item.seller, item)), button("移除", () => {
        manual.delete(item);
        renderResults(true);
        $("export-message").replaceChildren("已移除 " + item.seller + " 的票價。", button("復原", () => {
          manual.add(item);
          renderResults(true);
        }));
      }));
    }
    tr.append(trip, seller, money, action);
    return tr;
  }

  function drawRows() {
    $("results-body").replaceChildren(...current.slice(0, pageSize).map(rowFor));
    $("more-results").hidden = pageSize >= current.length;
  }

  function renderResults(reset = false) {
    const q = readQuery();
    const error = validate(q);
    const earliest = today();
    const { matching, supplementary, otherDates } = splitReferences(references, q, earliest);
    const items = error ? [] : [...results, ...manual, ...matching].filter(item =>
      sameTrip(item, q) && matches(item, q, earliest));
    matchedCount = items.length;
    pendingReturn = items.filter(item => item.outboundOnly).length;
    supplementaryCount = supplementary.length;
    coverage = FareCoverage.coverage(sites, items, supplementary, otherDates, Object.values(sourceReports).flat());
    renderSites();
    const kindSelect = $("kind");
    for (const opt of kindSelect.options) {
      opt.disabled = opt.value !== "all" && !items.some(x => x.kind === opt.value);
    }
    if (kindSelect.selectedOptions[0]?.disabled) kindSelect.value = "all";
    const kind = kindSelect.value;
    current = sortOffers(items.filter(item => kind === "all" || item.kind === kind), $("sort-order").value);
    const extra = sortOffers(supplementary, "price-asc");
    const isReference = !!extra.length && (!current.length || scope === "other");
    const visible = isReference ? extra : current;
    $("scope").hidden = !items.length || !extra.length;
    $("scope-match").textContent = "符合條件 " + current.length;
    $("scope-other").textContent = (q.adults > 1 ? "單人參考 " : "艙等未確認 ") + extra.length;
    $("scope-match").setAttribute("aria-pressed", String(!isReference));
    $("scope-other").setAttribute("aria-pressed", String(isReference));
    const caption = isReference ? q.adults > 1 ? "單人參考價" : "同日參考價 · 艙等未確認" : party(q);
    $("result-context").textContent = error ? "" : q.origin + " ⇄ " + q.destination + "　" + caption;
    renderChart(visible, q, isReference, reset);
    $("offer-list").hidden = !current.length || isReference;
    $("matching").hidden = !current.length || isReference;
    $("result-count").textContent = current.length + " 筆";
    $("powered").hidden = isReference || !current.some(x => x.kind === "skyscanner");
    $("export-message").replaceChildren();
    const canExport = !isReference && current.some(x => x.kind === "manual" || x.kind === "reference");
    $("export-xlsx").disabled = !canExport;
    $("export-xlsx").title = canExport ? "下載目前已確認人數與艙等的公開票價及自行記錄" : "僅可匯出已確認人數與艙等的公開票價及自行記錄";
    $("open-quote").disabled = !!error;
    $("empty").hidden = !!visible.length;
    $("empty").replaceChildren();
    if (!visible.length) {
      const withoutDirect = !error && q.direct && !request
        ? splitReferences(references, { ...q, direct: false }, earliest) : null;
      const filtered = withoutDirect && (withoutDirect.matching.length + withoutDirect.supplementary.length);
      const expired = !error && !request && globalThis.FareData?.routes?.[q.origin + "-" + q.destination]?.rows
        ?.some(([,out,back]) => out === q.departure && back === q.returnDate) &&
        !archived.some(item => sameTrip(item, q));
      const headline = error ? "請先調整查詢條件" : request ? "正在查詢票價…" :
        !hasArchive() ? "尚未載入公開票價" : filtered ? "沒有可確認雙程直飛的報價" :
        expired ? "這組日期的參考價已超過 7 天" :
        (publishedRoute || !providers().length ? "尚未取得這組日期的報價" : "查詢這趟行程的票價");
      const message = error || (request ? "各站回覆後會陸續顯示。" :
        filtered ? "另有 " + filtered + " 筆同日報價，含轉機或未確認直飛的行程。" :
        "未收錄不代表沒有航班。可前往以下網站核對這組日期與票價。");
      $("empty").append(node("h3", "", headline), node("p", "muted", message));
      if (!error && !request) {
        if (filtered) $("empty").append(button("取消只看直飛", () => {
          $("direct-only").checked = false;
          update();
          keepTripInAddress();
        }, "button"));
        if (providers().length && !publishedRoute) $("empty").append(button(!online && FareBridge.active && !connected() ? "返回上方查詢" : "查詢票價", () => {
          $("search").scrollIntoView({block: "center"});
          if (!online && FareBridge.active && !connected()) $("search").focus();
          else $("filters-form").requestSubmit();
        }, "button"));
        const links = node("div", "quick-links");
        for (const id of ["travel4u", "google", "china-airlines", "evaair", "starlux", "jal", "cathay"]) {
          const site = sites.find(s => s.id === id);
          const target = linkFor(site, q);
          if (target.fields.includes("日期")) links.append(link(target.url,site.name));
        }
        $("empty").append(links);
        if (!providers().length) $("empty").append(button("啟用指定日期查價", () => $("connect").showModal(), "button"));
        const browse = node("a", "button secondary", "前往查票網站");
        browse.href = "#websites";
        $("empty").append(browse);
      }
    }
    $("result-note").textContent = "票價和讀取時間以台灣時間顯示。Excel 僅含公開參考價及自行記錄。";
    pageSize = 15;
    drawRows();
    $("supplement").hidden = !isReference;
    $("supplement-list").replaceChildren();
    if (reset) $("supplement").open = false;
    if (isReference) {
      $("supplement-title").textContent = "查看全部 " + extra.length + " 筆同日參考明細";
      $("supplement-info").textContent = q.adults > 1
        ? "試算金額為單人參考價乘以 " + q.adults + "，未確認同價座位。試算不納入圖表和匯出。"
        : "這些來源沒有註明艙等，未納入符合條件的總價及匯出。";
      for (const item of extra) {
        const row = node("div", "estimate");
        const info = node("div");
        info.append(node("strong", "", FareCompare.carrierFor(item)?.name || "未標明航空公司"), link(item.url, item.seller),
          node("small", "", [item.cabin || "艙等未註明", stopText(item), item.taxes || "稅費待確認",
            observed(item), item.details].filter(Boolean).join(" · ")));
        const cost = node("div");
        cost.append(node("strong", "price", referencePrice(item, q)));
        if (q.adults > 1) cost.append(node("small", "", price(item.price) + " × " + q.adults + " 人"));
        row.append(info, cost);
        $("supplement-list").append(row);
      }
    }
  }

  for (const name of ["match", "other"]) $("scope-" + name).onclick = () => {
    scope = name;
    renderResults(true);
  };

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
    $("compare-date").hidden = true;
    if (!others.length) return;
    const featured = FareCompare.featuredTrip(others);
    if (featured) {
      const group = others.filter(x => sameTrip(x, featured) && x.cabin === featured.cabin);
      const count = FareCompare.compare(group).rows.length;
      if (count > 1) {
        $("compare-date").hidden = false;
        $("compare-date").textContent = `${featured.departure} → ${featured.returnDate}　比較 ${count} 家航空`;
        $("compare-date").onclick = () => {
          useDates(featured);
          if (q.adults > 1 || !featured.cabin) $("scope-other").click();
          $("results").scrollIntoView();
        };
      }
    }
    const best = FareCoverage.nearest(others, q);
    $("flex-note").textContent = `${others.length} 筆 · 依去回程與所選日期的距離排序，每組列最低價。` + (q.adults > 1
      ? `以每人票價 × ${q.adults} 試算，未確認同價座位，未列入比價。`
      : "請核對出發日、回程日及艙等。未計入同日期比價。");
    $("more-dates").hidden = others.length === best.length;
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
    const page = snapshot(q);
    archived = page.offers;
    references = archived;
    sourceReports = { public: page.sources.filter(s => !s.searched) };
    for (const id of providers()) if (id !== "public") sourceReports[id] = detailsFor(id);
    publishedRoute = "";
    statuses = {};
    results = [];
    $("local-link").href = local + "?" + new URLSearchParams(q);
    $("local-link").hidden = !!validate(q);
    scope = "auto";
    $("cabin").style.setProperty("--size", cabins[q.cabin].length + "em");
    $("return-date").min = q.departure || today();
    $("kind").value = "all";
    $("filter-error").textContent = validate(q);
    $("progress").textContent = "";
    const sample = archived.find(item => sameTrip(item, q) && item.cabin === cabins[q.cabin]) || archived.find(item => !item.cabin || item.cabin === cabins[q.cabin]);
    sourceSummary(sample ? "參考價 · " + localTime(sample.readAt).slice(5, 10).replace("-", "/") + " 讀取" : "查價來源");
    $("search").disabled = false;
    mode();
    showSources();
    renderResults(true);
    renderAlternatives();
  }

  async function lookup(id, q, controller) {
    const child = new AbortController();
    const stop = () => child.abort();
    controller.signal.addEventListener("abort", stop, { once: true });
    const timer = setTimeout(stop, id === "public" ? 18000 : 53000);
    try {
      let data;
      if (!online && !connected() && id === "exact") {
        data = await FareBridge.search(q, child.signal);
      } else {
        const response = await fetch((connected() ? local : "./") + "api/" + id, {
          method: "POST", headers: { "Content-Type": "application/json" },
          credentials: "omit", body: JSON.stringify(q), signal: child.signal
        });
        data = await response.json();
        if (!response.ok) throw new Error(data.error || "無法讀取");
      }
      if (request !== controller) return;
      sourceReports[id] = data.sources?.length ? data.sources : detailsFor(id).map(s =>
        ({ ...s, status: data.offers.length ? "ok" : "empty" }));
      if (id === "public") {
        const refreshed = new Set(data.sources.filter(s => s.status === "ok").map(s => s.name));
        references = [...data.offers, ...archived.filter(x => x.searched || !refreshed.has(x.seller))];
      } else {
        results.push(...data.offers);
      }
      const sameDate = data.offers.filter(x => sameTrip(x,q) && matches(x,q)).length;
      const notes = sourceReports[id].filter(s => ["error","blocked","busy"].includes(s.status))
        .map(s => s.name + " " + statusText(s));
      statuses[id] = data.reason || ["符合條件 " + sameDate + " 筆", ...notes,
        id === "serpapi" ? "僅單組航班" : data.partial ? "部分結果" : ""].filter(Boolean).join(" · ");
      refresh();
    } catch (error) {
      if (request !== controller) return;
      statuses[id] = child.signal.aborted ? "逾時" : connected() && error instanceof TypeError ? "無法連接本機" : error.message;
      sourceReports[id] = sourceReports[id].map(s => s.status === "unsupported" ? s : { ...s, status: "error" });
      refresh();
    } finally {
      clearTimeout(timer);
      controller.signal.removeEventListener("abort", stop);
      if (request === controller) showSources();
    }
    function refresh() {
      // Keep saved results for unavailable providers. A fresh matching quote
      // replaces the saved result from that same site for the active trip.
      const refreshed = new Set(results.filter(x => sameTrip(x, q) && matches(x, q)).map(x => x.seller));
      references = references.filter(x => !sameTrip(x, q) || !refreshed.has(x.seller));
      renderResults();
      renderAlternatives();
      progress("其餘來源查詢中…");
    }
  }

  $("filters-form").addEventListener("submit", async event => {
    event.preventDefault();
    const q = readQuery();
    if (validate(q)) { update(); return; }
    if (request) return;
    keepTripInAddress();
    const active = providers();
    scope = "auto";
    $("kind").value = "all";
    if (!active.length) {
      renderResults(true);
      progress("公開版僅比對已存參考價，可啟用指定日期查價或前往原站。");
      $("results").scrollIntoView();
      return;
    }
    const startScroll = window.scrollY;
    const controller = new AbortController();
    request = controller;
    results = [];
    references = archived;
    publishedRoute = routeKey(q);
    $("search").disabled = true;
    $("search-label").textContent = "查詢中…";
    sourceSummary("查詢中…");
    $("progress").textContent = "正在查詢 " + active.map(id => sourceNames[id]).join("、") + "…";
    statuses = Object.fromEntries(active.map(id => [id, "查詢中"]));
    for (const id of active) {
      const before = id === "public" ? sourceReports.public : detailsFor(id);
      sourceReports[id] = before.map(s => s.status === "unsupported" ? s : { ...s, status: "pending" });
    }
    showSources();
    renderResults(true);
    renderAlternatives();
    await Promise.all(active.map(id => lookup(id, q, controller)));
    if (request !== controller) return;
    request = null;
    $("search").disabled = false;
    $("search-label").textContent = "重新查詢";
    const failed = active.some(id => /失敗|驗證|上限|逾時|錯誤|無法|稍後|未啟用|仍有/.test(statuses[id]));
    sourceSummary(failed ? "部分來源無法讀取" : "查價來源與狀態");
    renderResults();
    const offline = active.every(id => statuses[id] === "無法連接本機");
    progress(offline ? "無法連接本機，已保留公開參考價。請確認已啟動 npm start 並允許瀏覽器連線。" :
      failed ? "部分來源無法讀取，已保留可用的報價。" : "已完成查詢。");
    if (offline) {
      $("progress").append(link($("local-link").href, "在本機版開啟此行程"));
    }
    if (Math.abs(window.scrollY - startScroll) < 20 && !document.querySelector("dialog[open]") &&
        $("results").getBoundingClientRect().top > window.innerHeight * 0.36) {
      $("progress").scrollIntoView({ block: "start" });
    }
  });

  function openQuote(name = "", item = null) {
    const q = readQuery();
    if (validate(q)) return;
    $("quote-form").reset();
    editing = item;
    $("quote-title").textContent = item ? "編輯來回票價" : "記錄來回票價";
    $("quote-form").querySelector("button[type=submit]").textContent = item ? "儲存修改" : "加入比價";
    $("seller").value = name;
    const carrier = FareCompare.carrierFor({ airline: name });
    $("airline").value = item?.airline ?? (carrier?.code ? carrier.name : "");
    $("amount").value = item?.price ?? "";
    $("stops").value = item?.stops ?? "";
    $("pasted").hidden = true;
    $("quote-trip").textContent = itinerary(q);
    $("amount-label").textContent = `${q.adults} 位成人 · ${cabins[q.cabin]}來回含稅總價（TWD）`;
    $("quote-error").textContent = "";
    $("quote").showModal();
    $(name ? "amount" : "airline").focus();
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
  $("quote-close").onclick = $("dismiss").onclick = () => $("quote").close();
  $("quote-form").addEventListener("submit", event => {
    event.preventDefault();
    const q = readQuery();
    const seller = $("seller").value.trim();
    const amount = manualPrice($("amount").value);
    const stops = $("stops").value ? Number($("stops").value) : null;
    const error = validate(q) || (!seller && "請填寫來源。") || (!amount && "請填寫一筆正整數新台幣金額。") ||
      (q.direct && stops !== 0 && "目前只比較直飛。請確認去回程都直飛，或先取消直飛條件。");
    if (error) { $("quote-error").textContent = error; return; }
    if (editing) manual.delete(editing);
    manual.add({ ...q, seller, airline: $("airline").value.trim(), price: amount, kind: "manual", cabinCode: q.cabin, cabin: cabins[q.cabin], stops, readAt: new Date().toISOString() });
    $("quote").close();
    scope = "match";
    $("kind").value = "all";
    renderResults(true);
    $("results").scrollIntoView({ block: "start" });
  });

  $("export-xlsx").onclick = () => {
    const q = readQuery();
    if ($("export-xlsx").disabled) return;
    const items = current.filter(x => (x.kind === "manual" || x.kind === "reference") && sameTrip(x, q) && matches(x, q));
    if (!items.length || validate(q)) return;
    const warning = "公開參考價及自行記錄，未確認庫存與最終費用。未包含合作 API 票價。時間均為台灣時間。";
    const rows = [
      [warning], ["匯出時間", localTime(new Date())],
      ["類別", "來源", "出發", "抵達", "去程", "回程", "全體來回總價 TWD", "航空公司", "艙等", "中停", "查價或讀取時間", "來源網址", "備註", "成人人數", "平均每人 TWD"],
      ...items.map(x => [labels[x.kind], x.seller, x.origin, x.destination, x.departure, x.returnDate, x.price,
        FareCompare.carrierFor(x)?.name || "未註明", x.cabin || "未註明", stopText(x), observed(x), x.url, x.details || x.taxes, q.adults, Math.round(x.price / q.adults * 100) / 100])
    ];
    const conditions = [[warning], ["查詢條件", "值"], ["行程", itinerary(q)], ["去回程都直飛", q.direct ? "是" : "不限"],
      ["票價來源", $("kind").selectedOptions[0].textContent], ["排序", $("sort-order").selectedOptions[0].textContent],
      ["幣別", "TWD"], ["成人", q.adults], ["艙等", cabins[q.cabin]], ["匯出筆數", items.length]];
    const file = FareWorkbook.createWorkbook("來回票價", rows, conditions, [18,25,10,10,15,15,21,26,16,16,28,65,40,12,20]);
    FareWorkbook.downloadBlob(file, `FareScope-${q.origin}-${q.destination}-${q.departure}-${q.returnDate}-${q.adults}p-${q.cabin}.xlsx`);
    $("export-message").textContent = `已匯出 ${items.length} 筆公開參考價與自行記錄。`;
  };

  $("more-results").onclick = () => { pageSize += 15; drawRows(); };
  $("priced-only").onchange = $("site-search").oninput = () => { expanded = false; renderSites(); };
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
  $("adults").replaceChildren();
  $("cabin").replaceChildren();
  for (let n = 1; n <= maxAdults; n++) $("adults").append(new Option(n + " 位成人", String(n)));
  for (const [key, title] of Object.entries(cabins)) $("cabin").append(new Option(title, key));
  const setRoute = setupAirportPicker(update);
  for (const [code, [name]] of Object.entries(FareCompare.carriers)) {
    $("airlines").append(new Option(code, name));
  }
  function sourceSummary(text) {
    $("source-summary").replaceChildren(icon("info"), text);
  }
  $("source-summary").onclick = () => $("sources").showModal();
  $("sources-close").onclick = () => $("sources").close();
  for (const dialog of document.querySelectorAll("dialog")) {
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    });
  }
  $("connect-help").onclick = () => $("connect").showModal();
  $("connect-close").onclick = () => $("connect").close();
  $("local-option").hidden = location.origin !== "https://aboao.github.io";
  $("local-check").onchange = () => { $("connect").close(); update(); };
  document.addEventListener("farescope:ready", () => { mode(); showSources(); });
  $("source-help").textContent = [
    "公開航線頁包含中華航空、星宇、國泰、全日空、菲律賓航空、加拿大航空、越南航空、FareThai、SOAR 和 GoCarry。每站公開日期不同，請至原站確認庫存、行李及含稅總價。",
    enabled.includes("serpapi") ? "Google 航班 API 只比較一組來回，每次最多使用 3 次請求，可能包含一小時內快取。" : "",
    "未提供自動報價的網站，可帶入行程或手動查詢。"
  ].filter(Boolean).join(" ");
  const presetFor = code => FareCompare.featuredTrip(snapshot({ origin: "TPE", destination: code }).offers
    .filter(item => !item.cabin || item.cabin === cabins.economy));
  const initial = presetFor("NRT");
  if (initial) setRoute(initial.origin, initial.destination);
  $("shortcuts").append(node("span", "", "熱門行程"));
  for (const [code, name] of Object.entries({ NRT:"東京", KIX:"大阪", ICN:"首爾", LAX:"洛杉磯", SFO:"舊金山" })) {
    const sample = presetFor(code);
    const apply = button(name, () => {
      setRoute("TPE", code);
      if (sample) {
        $("departure-date").value = sample.departure;
        $("return-date").value = sample.returnDate;
      }
      update();
      $("progress").textContent = "已套用桃園至" + name + (sample ? "的參考日期。可自行修改日期再查詢。" : "的航線，保留目前日期。");
    }, "shortcut");
    apply.title = "桃園至" + name + (sample ? " · " + sample.departure + " 至 " + sample.returnDate : "");
    apply.setAttribute("aria-label", apply.title);
    $("shortcuts").append(apply);
  }
  const offset = days => new Date(Date.parse(today()) + days * 86400000).toISOString().slice(0, 10);
  $("departure-date").min = today();
  $("departure-date").value = initial?.departure || offset(30);
  $("return-date").value = initial?.returnDate || offset(34);
  $("direct-only").checked = false;
  if (shared?.query) {
    const trip = shared.query;
    setRoute(trip.origin, trip.destination);
    $("adults").value = trip.adults;
    $("cabin").value = trip.cabin;
    $("direct-only").checked = trip.direct;
    $("departure-date").value = trip.departure;
    $("return-date").value = trip.returnDate;
  } else if (shared?.error) {
    // Never display a default trip's quotes as the result of an invalid link.
    $("departure-date").value = "";
    $("return-date").value = "";
  }
  $("grouping").addEventListener("click", event => {
    if (event.target.closest("button")) keepTripInAddress();
  });
  $("archive-error").hidden = hasArchive();
  $("retry-archive").onclick = () => {
    const retry = $("retry-archive");
    retry.disabled = true;
    retry.textContent = "讀取中…";
    const script = document.createElement("script");
    const url = new URL($("reference-script").src);
    url.searchParams.set("retry", Date.now());
    script.src = url.href;
    script.onload = script.onerror = () => {
      script.remove();
      retry.disabled = false;
      retry.textContent = "重新讀取票價";
      $("archive-error").hidden = hasArchive();
      if (!hasArchive()) return;
      archived = snapshot(readQuery()).offers;
      if (!publishedRoute && !request) {
        references = archived;
        sourceReports.public = snapshot(readQuery()).sources;
        renderResults();
        renderAlternatives();
        if (!validate(readQuery())) progress("已重新載入公開票價。");
      }
    };
    document.head.append(script);
  };
  for (const id of ["adults", "cabin", "departure-date", "return-date", "direct-only"]) {
    $(id).addEventListener("input", update);
  }
  $("kind").onchange = () => renderResults(true);
  $("sort-order").onchange = () => {
    current = sortOffers(current, $("sort-order").value);
    pageSize = 15;
    drawRows();
  };
  update();
  if (shared?.error) $("filter-error").textContent = "無法套用行程連結。" + shared.error;
  if (shared?.query) {
    keepTripInAddress();
  }
  if (shared?.view === "seller" && hasArchive()) {
    progress(providers().length ? "按查詢可讀取最新結果。" : "公開參考價，請至原站確認。");
  }
  $("results").setAttribute("aria-busy", "false");
})();
