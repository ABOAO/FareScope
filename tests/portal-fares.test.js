"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { search, names } = require("../server/portal-fares");
const { sites, linkFor } = require("../assets/sites");

const query = { origin: "TPE", destination: "LAX", departure: "2026-12-28", returnDate: "2027-01-01",
  direct: false, adults: 1, cabin: "economy" };
const inputs = ["台北 (TPE)", "洛杉磯 (LAX)"];
const jal = {
  inputs,
  text: "來回含稅TWD20,000*起 來回 expand_more 1 乘客, 經濟艙 expand_more 出發 2026年12月28日 回程 2027年01月01日 " +
    "台北 (TPE)前往 洛杉磯 (LAX) 2026年12月28日 - 2027年01月01日 價格低至 TWD75,437 * 搜尋於： 6 小時 之前 來回 / 經濟艙 立即預訂"
};
const jx = {
  inputs, text: "來回 expand_more 1 旅客, 經濟艙 expand_more 出發 2026/12/28 回程 2027/01/01",
  resultUrl: "https://www.starlux-airlines.com/zh-TW/booking/search-result?trip=round-trip",
  booking: "12月27日 週日 TWD 56,923 12月28日 週一 TWD 60,427 JX002 航班資訊 11 小時 25 分鐘 " +
    "2026年12月28日 23:40 TPE 2026年12月28日 19:05 LAX ≒588 公斤 CO2e~ 經濟艙 JX002-經濟艙 TWD 60,427 起 " +
    "豪華經濟艙 JX002-豪華經濟艙 TWD 71,995 起 來回行程中，去程顯示之票價產品價格為「去回程最低票價組合」"
};
const cx = {
  inputs, text: "來回 expand_more 1 乘客, 經濟艙 expand_more 出發 28/12/2026 回程 01/01/2027",
  resultUrl: "https://book.cathaypacific.com/tsp/zh_TW/flight-selection?origin=TPE&dest=LAX&departureDate=2026-12-28&adult=1&child=0&infant=0&cabin=Y&returnDate=2027-01-01",
  booking: "TPE LAX 往返 12月28日(一) - 1月1日(五) 顯示的價格是每位成人的來回票價，12月28日(一) TWD30,099 " +
    "找到 50 班航班 排序和篩選 經濟客艙 特選經濟客艙 商務客艙 21:15 TPE 15h 50m 21:05 LAX 於HKG轉機 CX479 CX880 " +
    "檢視資料 由 TWD 38,949 剩餘 2 個座位 混合客艙 由 TWD 43,399 "
};
const lookup = (pages, change = {}) => search({ ...query, ...change }, {
  fetchImpl: async url => {
    const index = names.findIndex(name => url.startsWith(sites.find(site => site.name === name).url));
    return pages[index] || { status: "blocked" };
  }
});

test("public round-trip cards, never calendar or headline amounts, remain reference fares", async () => {
  const result = await lookup([jal, jx, cx]);
  assert.deepEqual(result.offers.map(offer => offer.price), [75437, 60427, 38949]);
  assert.equal(result.offers[0].outboundOnly, undefined);
  assert.equal(result.offers[1].outboundStops, null);
  assert.equal(result.offers[2].outboundStops, 1);
  for (const offer of result.offers.slice(1)) {
    assert.equal(offer.outboundOnly, true);
    assert.equal(offer.returnStops, null);
    assert.match(offer.details, /回程航司、班次與最終金額待確認/);
  }
  assert.ok(result.sources.every(source => source.status === "ok" && source.count === 1));
  for (const offer of result.offers) {
    const site = sites.find(site => site.name === offer.seller);
    assert.equal(offer.url, linkFor(site, query).url);
    assert.equal(offer.kind, "reference");
    assert.deepEqual(offer.carrierCodes, [site.carrierCode]);
    assert.equal(offer.adults, 1);
    assert.equal(offer.cabin, "經濟艙");
    assert.equal(offer.stops, null);
    assert.equal(offer.duration, null);
    assert.ok(Number.isFinite(Date.parse(offer.readAt)));
    for (const key of ["origin", "destination", "departure", "returnDate"]) assert.equal(offer[key], query[key]);
  }
});

test("mismatched dates, cabins, airports and unconfirmed single-leg amounts are discarded", async () => {
  for (const pages of [
    [{ ...jal, text: jal.text.replace("2027年01月01日 價格", "2027年01月02日 價格") },
     { ...jx, booking: jx.booking.replace("去回程最低票價組合", "單程") },
     { ...cx, booking: cx.booking.replace("來回票價", "單程票價") }],
    [{ ...jal, text: jal.text.replace("來回 / 經濟艙", "來回 / 商務艙") },
     { ...jx, inputs: ["TSA", "LAX"] }, { ...cx, resultUrl: cx.resultUrl.replace("adult=1", "adult=2") }],
    [{ ...jal, text: jal.text.replace("1 乘客", "2 乘客") },
     { ...jx, booking: jx.booking.replace("經濟艙 JX002-經濟艙", "豪華經濟艙 JX002-豪華經濟艙") },
     { ...cx, resultUrl: cx.resultUrl.replace("2027-01-01", "2027-01-02") }],
    [{ ...jal, text: jal.text.replace("TWD75", "USD75") },
     { ...jx, text: jx.text.replace("2027/01/01", "2027/01/02") },
     { ...cx, booking: cx.booking.replace("檢視資料 由", "檢視資料 混合客艙 由") }]
  ]) assert.deepEqual((await lookup(pages)).offers, []);
});

test("unsupported requests make no calls and missing sources cannot become offers", async () => {
  let calls = 0;
  const fetchImpl = async () => { ++calls; throw new Error("offline"); };
  for (const change of [{ direct: true }, { adults: 2 }, { cabin: "business" },
    { destination: "MZG" }, { departure: "2026-13-30" }, { origin: "XYZ" }]) {
    const result = await search({ ...query, ...change }, { fetchImpl });
    assert.deepEqual(result.offers, []);
    assert.ok(result.sources.every(s => s.status === "unsupported"));
  }
  assert.equal(calls, 0);
  const blocked = await lookup([jal, { text: "Access Denied" }, { status: "blocked" }]);
  assert.deepEqual(blocked.sources.map(s => s.status), ["ok", "blocked", "blocked"]);
  const error = await search(query, { fetchImpl });
  assert.ok(error.sources.every(s => s.status === "error"));
});

test("no more than two public booking pages are read at the same time", async () => {
  let active = 0, peak = 0;
  await search(query, { fetchImpl: async () => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setImmediate(resolve));
    --active;
    return { status: "blocked" };
  } });
  assert.equal(peak, 2);
});
