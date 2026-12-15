"use strict";

function createSource() {
  // The summary lists carriers for one date only. Never follow /g/ referrals.
  const destinations = {
    TPE: "AMS BKK CDG CNX CTS DAD DMK DPS FUK HKG ICN KIX KUL LAX LHR MEL MFM NGO NRT OKA PUS SFO SGN SIN SYD",
    TSA: "GMP HND", KHH: "ICN KIX NRT PUS", RMQ: "HKG ICN"
  };
  const routes = Object.entries(destinations).flatMap(([from, list]) => list.split(" ").map(to => from + "-" + to));
  const name = "SOAR 旅行情報";

  // Match complete names only. A brand shared by several airlines, such as
  // 亞洲航空, cannot be mapped unambiguously to a single marketing code.
  const carrierByName = new Map(Object.entries({
    中華航空: "CI", 長榮航空: "BR", 星宇航空: "JX", 台灣虎航: "IT",
    樂桃航空: "MM", 捷星日本航空: "GK", 全日空航空: "NH", 日本航空: "JL",
    釜山航空: "BX", 真航空: "LJ", 濟州航空: "7C", 大韓航空: "KE", 韓亞航空: "OZ",
    國泰航空: "CX", 香港快運航空: "UO", 香港航空: "HX", 澳門航空: "NX",
    酷航: "TR", 新加坡航空: "SQ", 泰國獅航: "SL", 泰國亞洲航空: "FD", 泰國航空: "TG",
    越南航空: "VN", 聯合航空: "UA", 加拿大航空: "AC", 荷蘭皇家航空: "KL"
  }));

  // The route page lists the usual baggage allowance by airline. Attach a
  // note only to a fare that names exactly the same airline.
  function baggageNotes(html) {
    const block = html.split("<b>哪幾家在飛、行李要加多少</b>")[1]?.split(/<\/section>|<p\b/, 1)[0] ?? "";
    const notes = new Map();
    for (const [, airline, note] of block.matchAll(/<div>・([^<—]{1,40})——([^<]{1,80})<\/div>/g)) {
      notes.set(airline.trim(), note.trim());
    }
    return notes;
  }

  function withAirline(offer, airline, price, baggage, stopsNote) {
    const code = carrierByName.get(airline);
    const note = baggage.get(airline);
    return {
      ...offer, airline, price, ...(code ? { carrierCodes: [code] } : {}),
      ...(note ? { details: stopsNote + airline + note + "，以航空公司官網為準。" } : {})
    };
  }

  function summaryFares(html, byLink) {
    const summary = html.split('<div class="route-summary">')[1]?.split(/最後查核|<table\b|<\/div>\s*<\/div>/, 1)[0];
    if (!summary) return [];
    const lead = summary.match(/出發最低<span class="p">\$(\d{1,3}(?:,\d{3})+|\d+)<\/span>\s*<span class="nb">(\d\d?)\/(\d\d?)（.）出發、<\/span>(\d+) 天來回・含稅總價<a [^>]*?(href="[^"]+")/u);
    if (!lead) return [];
    // Verify the date, length, tax basis, price and the very same outbound
    // link in the day-by-day table. Never infer a carrier from the route.
    const base = byLink.get(lead[5]);
    if (!base || base.price !== Number(lead[1].replace(/,/g, "")) ||
        +base.departure.slice(5, 7) !== +lead[2] || +base.departure.slice(8) !== +lead[3] ||
        Date.parse(base.returnDate) - Date.parse(base.departure) !== (+lead[4] - 1) * 86400000) return [];
    const stopsNote = summary.includes("價格為最多轉機 1 次的總價") ? "最多轉機 1 次。" : "";
    const details = stopsNote +
      (summary.includes("廉航都沒有含行李") ? "廉航票價不含託運行李，其他航空依票種而定。" : "託運行李依票種而定。");
    const offer = { ...base, details };
    const baggage = baggageNotes(html);
    byLink.set(lead[5], offer);
    const extra = [];
    const seen = new Set();
    for (const [, note] of summary.matchAll(/<div class="route-note">([^<]{1,600})<\/div>/g)) {
      const lowest = note.match(/^這個最低價是([^；、。，$]{1,40})；同一天其他航空：/)?.[1].trim();
      if (lowest && !seen.size) {
        byLink.set(lead[5], withAirline(offer, lowest, base.price, baggage, stopsNote));
        seen.add(lowest);
      }
      const others = note.match(/(?:^|；)同一天(?:我們查到的)?其他航空：(.+)$/)?.[1];
      if (!others) continue;
      for (const item of others.split("、")) {
        const match = item.trim().match(/^([^；，。$]{1,40}) \$(\d{1,3}(?:,\d{3})+|\d+)$/);
        if (!match) continue;
        const airline = match[1].trim();
        const price = Number(match[2].replace(/,/g, ""));
        if (!airline || seen.has(airline) || !Number.isSafeInteger(price) || price < base.price) continue;
        extra.push(withAirline(offer, airline, price, baggage, stopsNote));
        seen.add(airline);
      }
    }
    return extra;
  }

  function requests({ origin, destination, cabin = "economy" }) {
    if (!routes.includes(origin + "-" + destination)) return [{ name, status: "unsupported" }];
    if (cabin !== "economy") return [{ name, status: "cabin" }];
    return [{ name, url: "https://soar.com.tw/routes/" + (origin + "-" + destination).toLowerCase() }];
  }

  function parse({ origin, destination }, { url }, page, earliest = "") {
    const pair = (origin + "-" + destination).toLowerCase();
    const html = page.split("<footer")[0].replace(/<!-- -->/g, "");
    const observed = html.match(/最後查核\s*<time datetime="(\d{4}-\d\d-\d\dT\d\d:\d\d):\d\d\+08:00"/i);
    const table = html.match(/<caption>各出發日最低價（(\d+) 天來回、含稅總價[^<]*<\/caption>([\s\S]*?)<\/table>/);
    if (!observed || !table) throw new Error("SOAR 未提供可辨識的來回價目表");
    const byLink = new Map();
    for (const [row] of table[2].matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)) {
      const link = row.match(/href="https:\/\/soar\.com\.tw\/g\/([a-z]{3}-[a-z]{3})-(\d\d)(\d\d)(\d\d)-(\d+)(?:\?s=1)?"/);
      const value = row.match(/<td class="num">\$(\d{1,3}(?:,\d{3})+|\d+)<\/td>/);
      const day = row.match(/<td>(\d{1,2})\/(\d{1,2})（/);
      if (!link || !value || !day || link[1] !== pair || +link[5] > 365 || +link[5] + 1 !== +table[1] ||
          +link[3] !== +day[1] || +link[4] !== +day[2]) continue;
      const departure = `20${link[2]}-${link[3]}-${link[4]}`;
      const date = new Date(departure);
      const price = Number(value[1].replace(/,/g, ""));
      if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== departure || !Number.isSafeInteger(price) || price <= 0) continue;
      date.setUTCDate(date.getUTCDate() + Number(link[5]));
      byLink.set(link[0], {
        origin, destination, departure, returnDate: date.toISOString().slice(0, 10),
        price, seller: name, airline: "", cabin: null, stops: html.includes("價格為直航總價") ? 0 : null,
        duration: null, url, observedAt: observed[1].replace("T", " "), taxes: "含稅"
      });
    }
    if (!byLink.size) throw new Error("SOAR 航線表缺少可辨識的日期或價格");
    const extra = summaryFares(html, byLink);
    return [...byLink.values(), ...extra].filter(offer => offer.departure >= earliest);
  }
  return { routes, requests, parse };
}

const { routes, requests, parse } = createSource();
async function search(query, { fetchImpl = globalThis.fetch, signal = AbortSignal.timeout(8000) } = {}) {
  const [request] = requests(query);
  const result = (offers, status) => ({ offers, sources: [{ name: request.name, status, count: offers.length }] });
  if (request.status) return result([], request.status);
  const response = await fetchImpl(request.url, { signal, credentials: "omit", redirect: "error" });
  if (!response.ok) throw new Error("SOAR 航線頁無法讀取");
  return result(parse(query, request, await response.text()), "ok");
}
module.exports = { search, routes, createSource };
