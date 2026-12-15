"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { search, routes, names } = require("../server/airline-fares");

const now = new Date("2030-12-20T16:00:00Z");
const query = { origin: "TPE", destination: "LAX", cabin: "economy", adults: 1, departure: "2030-12-28", returnDate: "2031-01-01" };
const fare = {
  __typename: "Fare", originAirportCode: "TPE", destinationAirportCode: "LAX", flightType: "ROUND_TRIP",
  departureDate: query.departure, returnDate: query.returnDate, totalPrice: 30100,
  currencyCode: "TWD", travelClass: "Economy Super Lite", farenetTravelClass: "ECONOMY"
};
function page(tenant, fares = [], lowestFare) {
  const data = { cards: { fares }, header: { metaData: { headline: { lowestFare } } } };
  const props = { pageProps: { tenant, apolloState: { data } } };
  return `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props })}</script>`;
}
function fixture(html, changes = {}) {
  return search({ ...query, ...changes }, { now, fetchImpl: async () => new Response(html) });
}

test("Taiwan-market airlines match actual airport codes, round trip, cabin, TWD, and non-promo fares", async () => {
  const mismatches = [
    { originAirportCode: "TSA" }, { destinationAirportCode: "ONT" }, { currencyCode: "USD" },
    { flightType: "ONE_WAY" }, { redemption: true }, { promoCode: "PRIVATE" }, { totalPrice: 0 },
    { totalPrice: "21000" }, { departureDate: "2030-12-20" }, { returnDate: "2031-02-30" },
    { returnDate: "2030-12-27" }, { farenetTravelClass: "BUSINESS" }
  ];
  const html = page("jx", [fare, ...mismatches.map(o => ({ ...fare, ...o }))],
    { ...fare, farenetTravelClass: null, travelClass: "ECONOMY" });
  const { offers } = await fixture(html, { adults: 4 });
  assert.deepEqual(offers, [{
    seller: "星宇航空", airline: "星宇航空", carrierCodes: ["JX"], origin: "TPE", destination: "LAX",
    departure: query.departure, returnDate: query.returnDate, price: 30100, cabin: "經濟艙",
    adults: 1, stops: null, duration: null, url: "https://www.starlux-airlines.com/flights/zh-tw/flights-from-taipei-to-los-angeles"
  }]);
  assert.equal((await fixture(html, { cabin: "business" })).offers[0].cabin, "商務艙");
  assert.equal((await fixture(html, { cabin: "premium_economy" })).offers.length, 0);
});

test("daily charts require both exact airports, dated return, explicit cabin and currency", async () => {
  for (const [tenant, title, dep, ret, money] of [
    ["jx", "來回 / 經濟艙", "2030/12/28", "2031/01/01", "從 TWD30,100"],
    ["cx", "來回 / 經濟艙", "28/12/2030", "01/01/2031", "從 TWD30,100"],
    ["nh", "往返 / 經濟", "週六 12月 28, 2030", "週三 1月 1, 2031", "最低 TWD30,100"],
    ["pr", "來回 / 經濟客艙", "2030/12/28", "2031/01/01", "最低價格 TWD 30,100"],
    ["ac", "來回 / 經濟艙", "30年12月28日", "31年01月01日", "從 NT$ 30,100"]
  ]) {
    const cell = `<span data-att="bar-fare-text">TPE–LAX, ${dep} – ${ret}: ${money}</span>`;
    const html = page(tenant) + `<div data-em-cmp="fare-daily-histogram">
      <button aria-current="true" aria-label="December 2030, ${title}"></button>
      ${cell}${cell.replace("TPE", "TSA")}${cell.replace("LAX", "ONT")}
      ${cell.replace(ret, "")}${cell.replace(money, "從 USD30,100")}</div>`;
    const { offers } = await fixture(html);
    assert.deepEqual(offers.map(o => [o.departure, o.returnDate, o.price]), [[query.departure, query.returnDate, 30100]], tenant);
    assert.equal((await fixture(html.replace(title, "來回"))).offers.length, 0);
    assert.equal((await fixture(html, { cabin: "business" })).offers.length, 0);
  }
});

test("one failed airline does not hide other sources and no dates or user data go to the URL", async () => {
  const calls = [];
  const { offers, sources } = await search(query, { now, fetchImpl: async (url, options) => {
    assert.equal(options.redirect, "error");
    assert.equal(options.credentials, "omit");
    calls.push(url);
    if (url.includes("starlux")) return new Response(page("jx", [fare]));
    if (url.includes("cathay")) return new Response(page("cx", [{ ...fare, returnDate: "2031-01-07" }]));
    if (url.includes("ana.co.jp")) return new Response(page("nh"));
    if (url.includes("philippineairlines")) throw new Error("offline");
    return new Response(page("jx"));
  } });
  assert.equal(calls.length, 5);
  assert.ok(calls.every(url => !new URL(url).search && !url.includes("2030")));
  assert.deepEqual(sources.map(s => s.name), names);
  assert.deepEqual(sources.map(s => s.status), ["ok", "ok", "empty", "error", "error", "unsupported"]);
  assert.deepEqual(offers.map(o => o.returnDate), [query.returnDate, "2031-01-07"]);
});

test("only configured airport pairs generate requests, including Taiwan regional airports", async () => {
  assert.equal(new Set(routes).size, routes.length);
  assert.ok(routes.every(route => /^[A-Z]{3}-[A-Z]{3}$/.test(route)));
  for (const pair of ["TPE-LAX", "TSA-HND", "TPE-NRT", "KHH-MNL", "RMQ-KMJ", "TPE-YVR"]) assert.ok(routes.includes(pair));
  for (const destination of ["XYZ", "ONT?url", "constructor"]) {
    const { sources } = await search({ ...query, destination }, { fetchImpl: () => assert.fail() });
    assert.ok(sources.every(s => s.status === "unsupported"));
  }
  const { offers } = await fixture(page("vn", [{ ...fare, destinationAirportCode: "HAN" }]), { destination: "HAN" });
  assert.equal(offers[0].url, "https://www.vietnamairlines.com/en-tw/flights-from-taipei-to-hanoi");
});

test("airline pages pass on their own fare-age disclaimer in Chinese or English", async () => {
  for (const text of ["*顯示金額為過去 48 小時內找到的票價。", "*Fares displayed have been collected within the last 48hrs."]) {
    const html = page("jx", [fare]) + `<div data-test="disclaimer">${text}</div>`;
    const { offers } = await fixture(html);
    assert.equal(offers[0].details, "官網標示為過去 48 小時內查得的票價，訂位時可能已變動。");
  }
  assert.equal((await fixture(page("jx", [fare]) + '<div data-test="disclaimer">其他條款</div>')).offers[0].details, undefined);
});
