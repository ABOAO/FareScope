"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const { buildSources } = require("../scripts/gas-sources");
const adapters = [
  require("../server/airline-fares"), require("../server/public-fares"),
  require("../server/soar"), require("../server/gocarry")
];

const script = buildSources();
// Evaluate exactly what the Apps Script packager receives, without Node
// bindings, browser globals or runtime code generation.
const context = vm.createContext({}, { codeGeneration: { strings: false, wasm: false } });
vm.runInContext(script, context);
const plain = data => JSON.parse(JSON.stringify(data));
const query = {
  origin: "TPE", destination: "SFO", departure: "2030-12-28", returnDate: "2031-01-01",
  cabin: "economy", adults: 1, direct: false
};
const earliest = "2030-12-21";
const requests = (q = query) => plain(context.gasRequests(q));
const parse = (q, request, html, start = earliest) => plain(context.gasParse(q, request, html, start));
const byName = (name, q) => requests(q).find(item => item.name === name);

const tenants = {
  星宇航空: "jx", 國泰航空: "cx", 全日空: "nh", 菲律賓航空: "pr",
  加拿大航空: "ac", 越南航空: "vn", 中華航空: "ci"
};
function airlinePage(tenant) {
  const fare = {
    __typename: "Fare", currencyCode: "TWD", totalPrice: 36120, flightType: "ROUND_TRIP",
    originAirportCode: "TPE", destinationAirportCode: "SFO", farenetTravelClass: "ECONOMY",
    departureDate: query.departure, returnDate: query.returnDate
  };
  const fares = [fare, fare, { ...fare, departureDate: "2030-12-20" },
    { ...fare, totalPrice: 10, currencyCode: "USD" }, { ...fare, totalPrice: 7, destinationAirportCode: "SJC" }];
  const props = { pageProps: { tenant, apolloState: { data: { cards: { fares } } } } };
  return '<script id="__NEXT_DATA__" type="application/json">' + JSON.stringify({ props }) + "</script>";
}

const fareThai = '<p>查價時間：2030/12/21 09:00（台灣時間）· TPE → SFO 來回 · 新台幣</p>' +
  '<tr><td>12/28（六） → 1/1（三）<br><span class="muted">2030 年 · 5 天</span></td>' +
  '<td>測試航空<br></td><td>轉機 1 次</td><td class="p">NT$ 28,800</td>' +
  '<td><a href="https://tw.trip.com/flights/test?flighttype=RT&amp;dcity=tpe&amp;acity=sfo' +
  '&amp;ddate=2030-12-28&amp;rdate=2031-01-01&amp;airline=%43I&amp;airline=UA#section">查價</a></td></tr>';
const soar = '<p>價格為直航總價。最後查核 <time datetime="2030-12-21T18:00:00+08:00"></time></p>' +
  '<table><caption>各出發日最低價（5 天來回、含稅總價）</caption>' +
  '<tr><td>12/28（六）</td><td class="num">$29,000</td><td><a href="https://soar.com.tw/g/tpe-sfo-301228-4">查票</a></td></tr></table>';
const form = '<input name="trip_mode" value="roundtrip" checked>出發：TPE 目的地：SFO 人數：1 人';
const card = '<article data-ticket-card><div class="price-tag-sm">NT$ 30,100</div>' +
  '<div class="deal-route-main">TPE → SFO</div><span>日期</span>' +
  '<span class="deal-meta-value">2030-12-28 / 2031-01-01</span>' +
  '<span class="deal-airline-chip">聯合航空 (UA)</span><a href="/snapshot/42?passengers=1">查看</a></article>';

test("Apps Script sources are deterministic, synchronous and share the ten Node route tables", () => {
  assert.equal(buildSources(), script);
  assert.doesNotMatch(script, /\b(?:require|module\.exports|process|Buffer|URL|URLSearchParams|fetch|Promise|async|await|AbortSignal|globalThis|Intl)\b/);
  assert.equal(requests().length, 10);
  assert.ok(requests().every(item => item.url?.startsWith("https://")));
  assert.equal(new Set(requests().map(item => item.name)).size, 10);
  assert.equal(decodeURI(byName("國泰航空").url), "https://flights.cathaypacific.com/destinations/zh_TW/從台北到三藩市的航班");
  assert.equal(byName("加拿大航空", { ...query, destination: "YUL" }).url,
    "https://www.aircanada.com/zh-tw/flights-from-taipei-to-montr%C3%A9al");
  const routes = new Set(adapters.flatMap(adapter => adapter.routes));
  for (const pair of routes) {
    const [origin, destination] = pair.split("-");
    const tasks = requests({ ...query, origin, destination });
    assert.ok(tasks.some(item => item.url), pair);
    assert.ok(tasks.every(item => item.url?.startsWith("https://") || item.status === "unsupported"), pair);
  }
});

test("the same fixture gives the same seller, dates, price, cabin, carrier, and official link on all ten sources", async () => {
  const samples = { "SOAR 旅行情報": soar, GoCarry: form + card, FareThai: fareThai };
  const tasks = requests();
  const pages = new Map(tasks.map(({ name, url }) => [url, samples[name] || airlinePage(tenants[name])]));
  const read = { now: new Date(earliest + "T00:00:00Z"), fetchImpl: async url => new Response(pages.get(url)) };
  const results = await Promise.all(adapters.map(adapter => adapter.search(query, read)));
  const expected = results.flatMap(result => result.offers);
  assert.equal(expected.length, 10);
  for (const task of tasks) {
    const offers = parse(query, task, pages.get(task.url));
    const nodeOffers = expected.filter(offer => offer.seller === task.name).map(offer => ({ ...offer, adults: 1 }));
    assert.deepEqual(offers, plain(nodeOffers), task.name);
    assert.equal(offers.length, 1);
    assert.equal(offers[0].departure, query.departure);
    assert.equal(offers[0].returnDate, query.returnDate);
    assert.deepEqual(parse(query, task, pages.get(task.url), "2031-01-01"), [], task.name);
  }
  assert.deepEqual(parse(query, byName("FareThai"), fareThai)[0].carrierCodes, ["CI", "UA"]);
  assert.deepEqual(parse(query, byName("FareThai"), fareThai.replace("%43I", "%GG")), []);
});

test("GoCarry passes both dates and passenger count, then excludes nearby dates and estimated totals", () => {
  const q = { ...query, adults: 3, direct: true };
  const request = byName("GoCarry", q);
  assert.equal(request.url, "https://cheapfly.gocarry.tw/snapshots?trip_mode=roundtrip&origin=TPE&destination=SFO" +
    "&dep_from=2030-12-28&ret_to=2031-01-01&passengers=3&direct_only=1&date_flex_days=0&sort=price_asc");
  const html = form.replace("1 人", "3 人") +
    '<select name="direct_only"><option>不限</option><option value="1" selected>只看直飛</option></select>';
  const party = card.replace("passengers=1", "passengers=3").replace("30,100", "30,100<small>3 人約 NT$ 90,300</small>");
  const nearby = party.replace("12-28", "12-29").replace("/42?", "/43?") +
    party.replace("01-01", "01-02").replace("/42?", "/44?");
  assert.deepEqual(parse(q, request, html + nearby), []);
  const offers = parse(q, request, html + nearby + party + party);
  assert.equal(offers.length, 1);
  assert.equal(offers[0].price, 30100);
  assert.equal(offers[0].adults, 1);
  assert.equal(offers[0].stops, 0);
  assert.equal(offers[0].cabin, null);
  assert.deepEqual(offers[0].carrierCodes, ["UA"]);
  assert.equal(offers[0].url, "https://cheapfly.gocarry.tw/snapshot/42?passengers=3");
  assert.throws(() => parse(q, request, html.replace("selected", "") + party), /條件不符/);
});

test("status-only requests do not leak URLs or accept substituted sources", () => {
  const cabin = requests({ ...query, cabin: "business" });
  for (const entry of cabin.filter(x => !tenants[x.name])) assert.deepEqual(entry, { name: entry.name, status: "cabin" });
  assert.deepEqual(byName("GoCarry", { ...query, adults: 9 }), { name: "GoCarry", status: "adults" });
  for (const entry of requests({ ...query, origin: "XXX" })) {
    assert.deepEqual(entry, { name: entry.name, status: "unsupported" });
  }
  const site = byName("星宇航空");
  assert.throws(() => parse(query, { ...site, url: "https://example.org/" }, airlinePage("jx")), /來源/);
  assert.throws(() => parse(query, { ...site, name: "unknown" }, airlinePage("jx")), /來源/);
  assert.throws(() => parse(query, site, airlinePage("cx")), /格式/);
  assert.throws(() => parse(query, site, "<html>service temporarily unavailable</html>"), /格式/);
  assert.throws(() => parse({ ...query, origin: "XXX" }, site, airlinePage("jx")), /來源/);
});
