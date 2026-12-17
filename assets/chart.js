"use strict";

function setupComparison({ $, node, button, link, icon, price, stopText, timeText = () => "", observed, openQuote, initialView = "airline" }) {
  const { compare, carrierFor } = FareCompare;
  const chart = $("price-chart");
  const mobile = window.matchMedia("(max-width: 900px)");
  const dialog = $("mobile-details");
  let preferred = initialView;
  let by = preferred;
  let selected;
  let query, offers, supplementary;
  const tax = $("tax-only");
  const details = $("ticket");
  const money = n => price(n).replace("NT$ ", "");
  const date = s => s.replaceAll("-", "/");
  const quoteTime = item => item.retained ? "沿用舊價 · " + observed(item) : observed(item);

  function logo(group) {
    const badge = node("span", "logo");
    badge.setAttribute("aria-hidden", "true");
    if (group?.code) {
      const img = node("img");
      img.width = img.height = 34;
      img.alt = "";
      img.src = "./assets/airlines/" + group.code + ".png";
      img.onerror = () => badge.replaceChildren(group.code);
      badge.append(img);
    } else {
      badge.append(icon(group?.mixed ? "swap" : by === "seller" ? "world" : "plane"));
    }
    return badge;
  }

  function airport(code, when) {
    const block = node("div");
    block.append(node("strong", "", code), node("span", "", FarePlaces.byCode.get(code)?.title || "自訂機場"),
      node("time", "", date(when)));
    return block;
  }

  function showTicket(row, container) {
    const { origin, destination, departure, returnDate, adults } = query;
    const item = row.offers[0];
    const route = node("div", "route");
    const trip = node("div", "trip-line");
    const days = 1 + (Date.parse(returnDate) - Date.parse(departure)) / 86400000;
    trip.append(icon("plane"), node("small", "", "來回 " + days + " 天"));
    route.append(airport(origin, departure), trip, airport(destination, returnDate));

    const body = node("div", "ticket-body");
    const head = node("div", "ticket-carrier");
    const carrier = carrierFor(item);
    const title = node("div");
    const subtitle = [carrier?.code, stopText(item), item.cabin || "艙等未確認"];
    title.append(node("strong", "", carrier?.name || "未標明航空公司"), node("small", "", subtitle.filter(Boolean).join(" · ")));
    if (timeText(item)) title.append(node("small", "", timeText(item)));
    head.append(logo(carrier), title);
    if (!row.delta) head.append(node("span", "lowest", "最低價"));
    body.append(head);

    const sub = node("div", "ticket-price");
    sub.append(node("small", "", supplementary ? "單人來回參考價" : adults + " 位成人來回總價"),
      node("strong", "price", price(row.price)));
    if (adults > 1) sub.append(node("small", "", supplementary
      ? adults + " 人試算 " + price(row.price * adults) + "，未確認同價座位"
      : "每人平均 " + price(row.price / adults)));
    body.append(sub);
    const source = node("div", "ticket-source");
    source.append(node("span", "", by === "seller" ? "最低價來自" : "售票來源"), node("strong", "", item.seller));
    const observation = node("small", "ticket-time", quoteTime(item));
    observation.prepend(icon("clock"));
    body.append(source, observation);
    const note = item.pasted ? "自行貼上的山富含稅來回參考價，僅確認去程航空，回程待選。" : item.outboundOnly ? "來回參考價。僅確認去程航空，回程待選，價格可能隨搭配變動。" : item.kind === "reference" ? [item.taxes || "稅費待確認", item.details].filter(Boolean).join(" · ") :
      item.kind === "manual" ? "自行記錄的含稅票價" : item.kind === "flightlist" ? item.details : "請於售票頁確認票價、行李與各航段艙等。";
    body.append(node("small", "ticket-note", note));

    const action = item.url
      ? link(item.url, item.kind === "reference" ? "查看票價來源" : item.kind === "skyscanner" ? "前往訂票" : item.kind === "serpapi" ? "前往 Google 航班" : "前往" + item.seller)
      : item.pasted ? link(FareSites.linkFor(FareSites.sites.find(s => s.id === "travel4u"), query).url, "前往山富旅遊")
      : button("編輯記錄", () => { if (dialog.open) dialog.close(); openQuote(item.seller, item); });
    action.className = "button ticket-action";
    body.append(action);
    if (row.offers.length > 1) {
      const list = node("details", "ticket-more");
      list.append(node("summary", "", "其他 " + (row.offers.length - 1) + " 筆報價"));
      for (const other of row.offers.slice(1)) {
        const line = node("div", "ticket-source");
        const name = by === "airline" ? other.seller : carrierFor(other)?.name || "未標明航空公司";
        line.append(other.url ? link(other.url, name) : node("span", "", name), node("strong", "", price(other.price)));
        if (other.retained) list.append(line, node("small", "", quoteTime(other)));
        else list.append(line);
      }
      body.append(list);
    }
    container.replaceChildren(route, body);
  }

  function selectRow(row, showMobile) {
    if (showMobile) selected = row.key;
    for (const button of chart.children) {
      button.setAttribute("aria-pressed", String(button.dataset.key === row.key));
    }
    showTicket(row, details);
    if ((showMobile || dialog.open) && mobile.matches) {
      showTicket(row, $("mobile-ticket"));
      if (!dialog.open) dialog.showModal();
    }
  }

  function chartRow(row, index) {
    const item = row.offers[0];
    const outbound = by === "airline" && item.outboundOnly;
    const title = outbound ? row.name.replace(/（去程）$/, "") : row.name;
    const choice = button("", () => selectRow(row, true), "chart-row");
    choice.dataset.key = row.key;
    choice.setAttribute("aria-description",
      (row.delta ? "比最低價多 " + price(row.delta) + "。" : "") + "查看 " + row.offers.length + " 筆報價");
    choice.setAttribute("aria-controls", mobile.matches ? "mobile-details" : "ticket");
    const carrier = node("span", "chart-name");
    const name = node("span", "", title);
    if (outbound) name.append(node("small", "", "去程 · 回程待選"));
    if (["reference","exact","portal","flightlist"].includes(row.offers[0].kind) && row.offers[0].taxes !== "含稅") {
      name.append(node("small", "", "稅費待確認"));
    }
    if (item.retained) name.append(node("small", "chart-retained", quoteTime(item)));
    carrier.append(logo(row), name);
    const bar = node("span", "track");
    bar.setAttribute("aria-hidden", "true");
    const fill = node("span", "fill");
    fill.style.width = row.percent + "%";
    fill.style.setProperty("--delay", Math.min(10, index) * 25 + "ms");
    bar.append(fill);
    const amount = node("strong", "price", price(row.price));
    const delta = node("span", "delta", row.delta ? "+" + money(row.delta) : "");
    if (!row.delta) {
      choice.classList.add("best");
      delta.append(node("span", "lowest", "最低價"));
    }
    choice.append(carrier, bar, amount, delta, icon("right"));
    return choice;
  }

  function draw() {
    const data = tax.checked ? offers.filter(x => x.taxes === "含稅") : offers;
    const carriers = compare(data, "airline", $("chart-sort").value);
    const sellers = compare(data, "seller", $("chart-sort").value);
    const count = carriers.rows.length;
    by = sellers.rows.length && !count ? "seller" : preferred;
    $("by-airline").disabled = !count;
    $("by-airline").setAttribute("aria-pressed", String(by === "airline"));
    $("by-seller").setAttribute("aria-pressed", String(by === "seller"));
    $("airline-count").textContent = count;
    $("seller-count").textContent = sellers.rows.length;
    $("chart-group").textContent = by === "seller" ? "售票來源" : "航空公司";
    $("chart-unit").textContent = supplementary ? "單人參考價（TWD）" : "來回總價（TWD）";
    const { rows, unassigned } = by === "seller" ? sellers : carriers;
    $("comparison").hidden = !rows.length;
    chart.classList.toggle("large-numbers", rows.some(row => row.price >= 1000000));
    chart.replaceChildren(...rows.map(chartRow));
    if (!rows.length) { details.replaceChildren(); return; }
    selectRow(rows.find(r => r.key === selected) || rows.find(r => !r.delta));
    const info = [];
    if (supplementary) info.push(query.adults > 1 ? "圖表只比較單人參考價，未確認多人同價座位。" : "來源未註明艙等，僅供參考。");
    if (data.some(x => x.outboundOnly)) info.push("標示「去程」的來回報價只確認去程航空，回程待選。");
    if (unassigned && count) info.push(unassigned + " 筆未標明航空公司，詳見下方明細。");
    if (!count) info.push("未取得航空公司名稱，依售票來源比較。");
    if (by === "airline" && rows.some(r => r.mixed)) info.push("多家航空聯程分開列示。");
    if (tax.checked) info.push("圖表只含已註明含稅的價格。");
    if (!info.length) info.push("每列顯示目前條件下的最低價。點選即可查看報價。");
    $("chart-note").replaceChildren(icon("info"), node("span", "", info.join(" ")));
  }

  $("details-close").onclick = () => dialog.close();
  dialog.onclose = () => $("mobile-ticket").replaceChildren();
  mobile.addEventListener("change", () => {
    if (dialog.open) dialog.close();
    for (const row of chart.children) row.setAttribute("aria-controls", mobile.matches ? "mobile-details" : "ticket");
  });
  for (const type of ["airline", "seller"]) {
    $("by-" + type).onclick = () => {
      preferred = type;
      if (by === type) return;
      selected = null;
      draw();
    };
  }
  $("chart-sort").onchange = draw;
  tax.onchange = () => { selected = null; draw(); };

  return (data, q, extra, reset) => {
    if (dialog.open && (reset || supplementary !== extra || !data.length)) dialog.close();
    const canFilter = data.some(x => x.taxes === "含稅") && data.some(x => x.taxes !== "含稅");
    $("tax-option").hidden = !canFilter;
    if (reset || supplementary !== extra || !canFilter) tax.checked = false;
    if (reset || supplementary !== extra) selected = null;
    offers = data;
    query = q;
    supplementary = extra;
    draw();
  };
}
