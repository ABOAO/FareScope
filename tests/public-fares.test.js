"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { search, routes } = require("../server/public-fares");

// Small synthetic fragments of public route pages. Never call external sites.
const query = { origin: "TPE", destination: "NRT", departure: "2030-12-21", returnDate: "2031-01-05" };
const now = new Date("2030-12-20T16:00:00Z");
const fare = {
  __typename: "Fare", originAirportCode: "TPE", destinationAirportCode: "NRT",
  travelClass: "ECONOMY", flightType: "ROUND_TRIP", currencyCode: "TWD",
  departureDate: "2030-12-21", returnDate: "2031-01-05", totalPrice: 12345
};
function chinaPage(fares, lowestFare) {
  const data = { module: { fares }, header: { metaData: { headline: { lowestFare } } } };
  const props = { pageProps: { tenant: "ci", apolloState: { data } } };
  return `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({props})}</script>`;
}
const calendar = `<div data-em-cmp="fare-daily-histogram">
  <button aria-current="true" aria-label="示意月份, 來回班機 / 經濟艙"></button>
  <span data-att="bar-fare-text">TPE–NRT, 2030/12/22 – 2031/01/08: 從 TWD14,100</span>
  <span data-att="bar-fare-text">TPE–HND, 2030/12/22 – 2031/01/09: 從 TWD14,200</span>
</div>`;
const header = "查價時間：2030/12/21 00:00（台灣時間）· TPE → NRT 來回 · 新台幣";
const row = `<tr><td>12/25（三） → 1/1（三）<br><span class="muted">2030 年 · 8 天 7 夜</span></td>
<td>測試航空<br><span>範例</span></td><td>直飛</td><td class="p">NT$ 9,000</td>
<td><a href="https://tw.trip.com/flights/test?flighttype=RT&amp;dcity=tpe&amp;acity=nrt&amp;ddate=2030-12-25&amp;rdate=2031-01-01">測試</a></td></tr>`;

const fixture = (ci, ft, params = query) => search(params, {
  now, fetchImpl: async url => new Response(url.includes("china-airlines") ? ci : ft)
});

test("China Airlines filters calendar and embedded prices by requested cabin, skips unlabelled providers", async () => {
  for (const [cabin, title] of [["business", "商務艙"], ["premium_economy", "豪華經濟艙"], ["first", "頭等艙"]]) {
    const ci = chinaPage([fare, { ...fare, travelClass: cabin.toUpperCase(), totalPrice: 30000 }]);
    const { offers, sources } = await fixture(ci + calendar, header + row, { ...query, cabin });
    assert.deepEqual(offers.map(o => [o.price, o.cabin]), [[30000, title]]);
    assert.equal(sources[1].status, "cabin");
    const matching = await fixture(ci + calendar.replace("經濟艙", title), header, { ...query, cabin });
    assert.deepEqual(matching.offers.map(o => o.price), [30000, 14100]);
  }
});

test("airline matches individual airports and dates, filters cabin, currency and past departures", async () => {
  const mismatches = [
    { originAirportCode: "TSA" }, { destinationAirportCode: "HND" }, { redemption: true },
    { travelClass: "BUSINESS" }, { flightType: "ONE_WAY" }, { currencyCode: "USD" },
    { totalPrice: 0 }, { totalPrice: "21000" }, { departureDate: "2030-12-20" },
    { returnDate: "2031-02-30" }, { returnDate: "2030-12-20" }, { promoCode: "PRIVATE" }
  ];
  const valid = { ...fare, travelClass: "經濟艙 基本", farenetTravelClass: "ECONOMY" };
  const ci = chinaPage([valid, ...mismatches.map(patch => ({ ...fare, ...patch }))], fare);
  const { offers, sources, partial } = await fixture(ci + calendar, header);
  assert.deepEqual(offers.map(x => x.price), [12345, 14100]);
  assert.deepEqual(offers.map(x => x.carrierCodes), [["CI"], ["CI"]]);
  assert.deepEqual(offers.map(x => x.stops), [null, null]);
  assert.equal(offers[0].url, "https://flights.china-airlines.com/zh-tw/flights-from-taipei-to-tokyo");
  assert.equal(offers[1].departure, "2030-12-22");
  assert.equal(offers[1].returnDate, "2031-01-08");
  assert.equal(offers[1].cabin, "經濟艙");
  assert.deepEqual(sources.map(s => s.status), ["ok", "empty"]);
  assert.equal(partial, false);
  const other = await fixture(ci + calendar.replace("經濟艙", "豪華經濟艙"), header);
  assert.equal(other.offers.length, 1);
});

test("a headline fare cannot hide cards for other dates within the same airline widget", async () => {
  const other = { ...fare, departureDate: "2030-12-27", totalPrice: 12600 };
  const props = { pageProps: { tenant: "ci", apolloState: { data: {
    widget: { fares: [fare, other], metaData: { headline: { lowestFare: other } } }
  } } } };
  const ci = '<script id="__NEXT_DATA__" type="application/json">' + JSON.stringify({ props }) + '</script>';
  const { offers } = await fixture(ci, header);
  assert.deepEqual(offers.map(x => x.price), [12345, 12600]);
});

test("FareThai verifies cross-year dates, excludes nearby airports and preserves observation time", async () => {
  const other = row.replace("直飛", "轉機 1 次").replace("9,000", "8,100");
  const bad = [
    row.replace("acity=nrt", "acity=hnd"), row.replace("=RT", "=OW"),
    row.replace("12/25", "12/26"), row.replace("NT$", "USD"), row.replace("2031-01-01", "2031-01-03")
  ];
  const { offers, sources } = await fixture(chinaPage([]), header + row + other + bad.join(""));
  assert.deepEqual(offers.map(x => [x.price, x.stops]), [[9000, 0], [8100, 1]]);
  assert.equal(offers[0].observedAt, "2030-12-21 00:00");
  assert.equal(offers[0].cabin, null);
  assert.equal(offers[0].carrierCodes, undefined);
  assert.equal(offers[0].returnDate, "2031-01-01");
  assert.equal(offers[0].url, "https://farethai.com/flights/tpe-nrt/");
  assert.deepEqual(sources[1], { name: "FareThai", status: "ok", count: 2 });
});

test("FareThai takes explicit carrier codes only from the verified row and preserves an unknown cabin", async () => {
  for (const [param, expected] of [
    ["7C&amp;airline=7C", ["7C"]], ["MM&amp;airline=GK", ["MM", "GK"]],
    ["123", undefined], ["12", undefined], ["TR&amp;airline=INVALID", undefined]
  ]) {
    const tagged = row.replace("rdate=2031-01-01", "rdate=2031-01-01&amp;airline=" + param);
    const { offers } = await fixture(chinaPage([]), header + tagged);
    assert.deepEqual(offers[0].carrierCodes, expected);
    assert.equal(offers[0].airline, "測試航空");
    assert.equal(offers[0].cabin, null);
    assert.equal(offers[0].taxes, undefined);
  }
});

test("unreadable pages and network failures do not discard another source's fares", async () => {
  const result = await fixture("unexpected HTML", header + row);
  assert.equal(result.partial, true);
  assert.deepEqual(result.sources.map(s => s.status), ["error", "ok"]);
  assert.equal(result.offers.length, 1);
  const failures = await search(query, { now, fetchImpl: async url => {
    if (url.includes("farethai")) throw new Error("offline");
    return new Response("", {status: 503});
  }});
  assert.deepEqual(failures.sources.map(s => s.status), ["error", "error"]);
  assert.deepEqual(failures.offers, []);
});

test("only known route pages are fetched and no date or credential is forwarded", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push([url, options.redirect, options.credentials]);
    return new Response(chinaPage([]));
  };
  for (const destination of ["XXX", "KIX?test", "SEA"]) {
    await search({ ...query, destination }, { fetchImpl, now });
  }
  assert.deepEqual(calls, [["https://flights.china-airlines.com/zh-tw/flights-from-taipei-to-seattle", "error", "omit"]]);
  for (const route of ["TPE-LAX", "TPE-SFO", "TPE-SEA", "TPE-KIX", "TPE-ICN", "TSA-HND", "RMQ-BKK", "KHH-NRT"]) {
    assert.ok(routes.includes(route), route);
  }
});

test("FareThai labels low-cost rows and repeats the page's baggage basis only when stated", async () => {
  const lcc = row.replace("<span>範例</span>", '<span class="tag lcc">廉價航空</span>');
  const fsc = row.replace("<span>範例</span>", '<span class="tag fsc">傳統航空</span>').replace("9,000", "12,000");
  const note = "廉價航空以不含行李的票價比較。";
  const stated = await fixture(chinaPage([]), header + note + lcc + fsc);
  assert.deepEqual(stated.offers.map(o => o.details), ["廉價航空，FareThai 以不含託運行李的票價比較。", "傳統航空。"]);
  const silent = await fixture(chinaPage([]), header + lcc + row.replace("9,000", "9,100"));
  assert.deepEqual(silent.offers.map(o => o.details), ["廉價航空。", undefined]);
});

test("China Airlines repeats the page's 48-hour fare age only from its own disclaimer", async () => {
  const disclaimer = '<p data-att="fare-disclaimer">*顯示費用為過去48小時內的票價，但有可能於預訂時已無相同價格。</p>';
  const dated = await fixture(chinaPage([fare]) + calendar + disclaimer, header);
  assert.deepEqual([...new Set(dated.offers.map(o => o.details))], ["官網標示為過去 48 小時內查得的票價，訂位時可能已變動。"]);
  const plain = await fixture(chinaPage([fare]) + calendar + "<p>過去48小時內</p>", header);
  assert.ok(plain.offers.every(o => o.details === undefined));
});
