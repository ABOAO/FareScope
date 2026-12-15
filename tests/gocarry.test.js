"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { search, routes } = require("../server/gocarry");
const query = { origin: "TPE", destination: "NRT", departure: "2095-12-31", returnDate: "2096-01-05", direct: true };
const form = `<input name="trip_mode" value="roundtrip" checked>
  <select name="direct_only"><option value="">不限</option><option value="1" selected>只看直飛</option></select>
  <span>出發：TPE</span><span>目的地：NRT</span><span>人數：1 人</span>`;
const card = `<article data-ticket-card>
  <div class="price-tag-sm">NT$ 9,500</div>
  <div class="deal-route-main">TPE｜桃園 → NRT｜成田</div>
  <span>日期</span><span class="deal-meta-value">2095-12-31 / 2096-01-05 13:20</span>
  <span class="deal-meta-value deal-airline-chip">測試航空</span>
  <span>來源</span><span class="deal-meta-value">測試旅行社</span>
  <span>更新時間</span><span class="deal-meta-value">12-21 18:20</span>
  <strong>NT$ 10,500</strong><a href="/snapshot/12?passengers=1">查看</a>
</article>`;
const fixture = html => ({ fetchImpl: async () => new Response(html) });

test("GoCarry checks the group size and keeps only the single price beside an estimated total", async () => {
  const group = { ...query, adults: 3, cabin: "economy" };
  const html = form.replace("1 人", "3 人") + card.replace("passengers=1", "passengers=3")
    .replace("9,500", "9,500<small>3 人約 NT$ 28,500</small>");
  const { offers } = await search(group, { fetchImpl: async url => {
    assert.equal(new URL(url).searchParams.get("passengers"), "3");
    return new Response(html);
  } });
  assert.deepEqual(offers.map(x => x.price), [9500]);
  await assert.rejects(search(group, fixture(html.replace("passengers=3", "passengers=2"))));
  await assert.rejects(search(group, fixture(form + card)));
  const skip = { fetchImpl: () => assert.fail("should skip unsupported request") };
  assert.equal((await search({ ...group, adults: 9 }, skip)).sources[0].status, "adults");
  assert.equal((await search({ ...group, cabin: "business" }, skip)).sources[0].status, "cabin");
});

test("GoCarry passes dates and direct filter, preserves nearby dates and omits baggage estimates", async () => {
  const urls = [];
  const nearby = card.replace("2096-01-05", "2096-01-04").replace("/12?", "/13?");
  const { offers, sources } = await search(query, { fetchImpl: async (url, options) => {
    urls.push([url, options.redirect]);
    return new Response(form + card + card + nearby);
  } });
  assert.deepEqual(urls, [[
    "https://cheapfly.gocarry.tw/snapshots?trip_mode=roundtrip&origin=TPE&destination=NRT&dep_from=2095-12-31&ret_to=2096-01-05&passengers=1&direct_only=1&date_flex_days=0&sort=price_asc",
    "error"
  ]]);
  assert.deepEqual(sources, [{ name: "GoCarry", status: "ok", count: 2 }]);
  assert.deepEqual(offers.map(x => x.returnDate), ["2096-01-05", "2096-01-04"]);
  assert.equal(offers[0].price, 9500);
  assert.equal(offers[0].airline, "測試航空");
  assert.equal(offers[0].carrierCodes, undefined);
  assert.match(offers[0].details, /測試旅行社/);
  assert.equal(offers[0].url, "https://cheapfly.gocarry.tw/snapshot/12?passengers=1");
  assert.equal(offers[0].stops, 0);
  assert.equal(offers[0].cabin, null);
  assert.equal(offers[0].observedAt, "12-21 18:20");
});

test("GoCarry reads explicit carrier codes only from the airline chip", async () => {
  for (const [airline, expected] of [
    ["酷航 (TR)", ["TR"]], ["7C", ["7C"]],
    ["樂桃 (MM) / 捷星日本 (GK) / 樂桃 (MM)", ["MM", "GK"]],
    ["測試航空 (12)", undefined], ["航空公司待定", undefined]
  ]) {
    const ticket = card.replace("測試航空", airline).replace("測試旅行社", "旅行社 (CI)");
    const { offers } = await search(query, fixture(form + ticket));
    assert.deepEqual(offers[0].carrierCodes, expected);
    assert.equal(offers[0].airline, airline);
    assert.equal(offers[0].cabin, null);
    assert.equal(offers[0].taxes, undefined);
  }
});

test("GoCarry accepts route-only samples and excludes invalid or mismatched results", async () => {
  const calls = [];
  const invalid = [
    card.replace("NRT｜", "HND｜"), card.replace("2096-01-05", "2096-02-30"),
    card.replace("2096-01-05", "2095-12-30"), card.replace(" / 2096-01-05 13:20", ""),
    card.replace("NT$", "USD"), card.replace("9,500", "0"), card.replace("/snapshot/", "/go/snapshot/")
  ].map((row, i) => row.replace("/12?", "/" + (20 + i) + "?")).join("");
  const result = await search({ origin: "TPE", destination: "NRT" }, { fetchImpl: async url => {
    calls.push(url);
    return new Response(form.replace("selected", "") + card + invalid);
  } });
  assert.deepEqual(calls, ["https://cheapfly.gocarry.tw/snapshots?trip_mode=roundtrip&origin=TPE&destination=NRT&passengers=1&sort=price_asc"]);
  assert.equal(result.offers.length, 1);
  assert.equal(result.offers[0].stops, null);
});

test("GoCarry distinguishes missing pages, no fares, and unsupported routes", async () => {
  assert.ok(routes.includes("KHH-NRT") && routes.includes("TSA-HND") && routes.includes("RMQ-BKK"));
  let calls = 0;
  const unsupported = await search({ ...query, destination: "XXX" }, { fetchImpl: () => calls++ });
  assert.equal(unsupported.sources[0].status, "unsupported");
  assert.equal(calls, 0);
  const empty = await search(query, fixture(form + "共 0 筆"));
  assert.equal(empty.sources[0].status, "empty");
  for (const invalid of [form.replace("selected", ""), form.replace("roundtrip", "oneway"),
    form.replace("1 人", "2 人"), form.replace("TPE", "TSA"), ""]) {
    await assert.rejects(search(query, fixture(invalid + card)));
  }
  await assert.rejects(search(query, fixture(form + "共 1 筆")));
  await assert.rejects(search(query, { fetchImpl: async () => new Response("", { status: 503 }) }));
});

test("GoCarry keeps each leg's local departure time only when the card's own date agrees", async () => {
  const timed = card.replace('<div class="deal-route-main">',
    '<div><span>去程時間</span>\n<strong>\n 12/31\n 08:05\n</strong></div><div class="deal-route-main">');
  const [offer] = (await search(query, fixture(form + timed))).offers;
  assert.equal(offer.departureTime, "2095-12-31 08:05");
  assert.equal(offer.returnTime, "2096-01-05 13:20");
  for (const [from, to] of [["12/31\n 08:05", "12/30\n 08:05"], ["08:05", "24:05"]]) {
    const [other] = (await search(query, fixture(form + timed.replace(from, to)))).offers;
    assert.equal(other.departureTime, undefined);
    assert.equal(other.returnTime, "2096-01-05 13:20");
  }
  const [untimed] = (await search(query, fixture(form + card.replace("2096-01-05 13:20", "2096-01-05")))).offers;
  assert.equal(untimed.departureTime, undefined);
  assert.equal(untimed.returnTime, undefined);
  const [late] = (await search(query, fixture(form + card.replace("13:20", "25:20")))).offers;
  assert.equal(late.returnTime, undefined);
});
