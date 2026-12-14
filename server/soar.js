"use strict";

// Only read the public price table. Never follow the site's /g/ referral links.
const destinations = {
  TPE: "AMS BKK CDG CNX CTS DAD DMK DPS FUK HKG ICN KIX KUL LAX LHR MEL MFM NGO NRT OKA PUS SFO SGN SIN SYD",
  TSA: "GMP HND", KHH: "ICN KIX NRT PUS", RMQ: "HKG ICN"
};
const routes = Object.entries(destinations).flatMap(([from, list]) => list.split(" ").map(to => from + "-" + to));
const name = "SOAR 旅行情報";
const result = (offers, status) => ({ offers, sources: [{ name, status, count: offers.length }] });

async function search({ origin, destination, cabin = "economy" }, { fetchImpl = globalThis.fetch, signal } = {}) {
  if (!routes.includes(origin + "-" + destination)) return result([], "unsupported");
  if (cabin !== "economy") return result([], "cabin");
  const pair = (origin + "-" + destination).toLowerCase();
  const url = "https://soar.com.tw/routes/" + pair;
  const response = await fetchImpl(url, { signal, redirect: "error" });
  if (!response.ok) throw new Error("SOAR 航線頁無法讀取");
  const html = (await response.text()).split("<footer")[0].replaceAll("<!-- -->", "");
  const observed = html.match(/最後查核\s*<time datetime="(\d{4}-\d\d-\d\dT\d\d:\d\d):\d\d\+08:00"/i);
  const table = html.match(/<caption>各出發日最低價（(\d+) 天來回、含稅總價[^<]*<\/caption>([\s\S]*?)<\/table>/);
  if (!observed || !table) throw new Error("SOAR 未提供可辨識的來回價目表");
  const offers = [];
  for (const [row] of table[2].matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/g)) {
    const link = row.match(/href="https:\/\/soar\.com\.tw\/g\/([a-z]{3}-[a-z]{3})-(\d\d)(\d\d)(\d\d)-(\d+)(?:\?s=1)?"/);
    const value = row.match(/<td class="num">\$(\d{1,3}(?:,\d{3})+|\d+)<\/td>/);
    const day = row.match(/<td>(\d{1,2})\/(\d{1,2})（/);
    if (!link || !value || !day || link[1] !== pair || +link[5] > 365 || +link[5] + 1 !== +table[1] ||
        +link[3] !== +day[1] || +link[4] !== +day[2]) continue;
    const departure = `20${link[2]}-${link[3]}-${link[4]}`;
    const date = new Date(departure);
    const price = Number(value[1].replaceAll(",", ""));
    if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== departure || !(price > 0)) continue;
    date.setUTCDate(date.getUTCDate() + Number(link[5]));
    offers.push({
      origin, destination, departure, returnDate: date.toISOString().slice(0, 10),
      price, seller: name, airline: "", cabin: null, stops: html.includes("價格為直航總價") ? 0 : null,
      duration: null, url, observedAt: observed[1].replace("T", " "), taxes: "含稅"
    });
  }
  if (!offers.length) throw new Error("SOAR 航線表缺少可辨識的日期或價格");
  return result(offers, "ok");
}
module.exports = { search, routes };
