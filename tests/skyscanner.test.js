"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { search } = require("../server/skyscanner.js");

const query = { origin: "TPE", destination: "LAX", departure: "2027-03-01", returnDate: "2027-03-15", direct: false };
const apiKey = "test-only";
const link = "https://agw.skyscnr.com/v1/redirect?pageUrl=a%2fb%3d";
const date = (day, hour) => ({ year: 2027, month: 3, day, hour, minute: 5 });
const flight = (from, to, departure, arrival, carrier, number) => ({
  originPlaceId: from, destinationPlaceId: to, departureDateTime: departure, arrivalDateTime: arrival,
  marketingCarrierId: carrier, marketingFlightNumber: number
});
const option = (agentId, amount, unit = "PRICE_UNIT_WHOLE") => ({
  agentIds: [agentId], items: [{ agentId, deepLink: link + "&seller=" + agentId }],
  price: { amount, unit }, transferType: "TRANSFER_TYPE_MANAGED"
});

function fixture() {
  const outbound = flight("t", "l", date(1, 9), date(1, 6), "a", "11");
  const inbound = flight("l", "t", date(15, 22), date(17, 5), "b", "12");
  return {
    places: { t: { iata: "TPE", name: "桃園" }, l: { iata: "LAX", name: "洛杉磯" }, s: { iata: "SFO", name: "舊金山" } },
    carriers: { a: { name: "航空甲", iata: "AA" }, b: { name: "航空乙", iata: "BB" } },
    agents: { one: { name: "旅行社一" }, two: { name: "旅行社二" } },
    segments: { outbound, inbound },
    legs: {
      away: { ...outbound, segmentIds: ["outbound"], stopCount: 0, durationInMinutes: 780 },
      home: { ...inbound, segmentIds: ["inbound"], stopCount: 0, durationInMinutes: 900 }
    },
    itineraries: {
      trip: { legIds: ["away", "home"], pricingOptions: [option("one", "21200"), option("two", "2100500", "PRICE_UNIT_CENTI")] }
    }
  };
}

function page(results, status = "RESULT_STATUS_COMPLETE", action = "RESULT_ACTION_REPLACED") {
  return { status, action, content: { results } };
}

async function run(results, criteria = query) {
  return search(criteria, { apiKey, fetchImpl: async () => Response.json(page(results)) });
}

test("Skyscanner 送台灣市場來回查詢，依售票商列價，保留原始導購參數及當地跨日時間", async () => {
  const calls = [];
  const answer = await search(query, { apiKey, fetchImpl: async (url, init) => {
    calls.push([url, init]);
    return Response.json(page(fixture()));
  } });
  assert.equal(calls.length, 1);
  const [[url, init]] = calls;
  assert.equal(url, "https://partners.api.skyscanner.net/apiservices/v3/flights/live/search/create");
  assert.equal(init.method, "POST");
  assert.equal(init.redirect, "error");
  assert.equal(init.headers["x-api-key"], apiKey);
  assert.deepEqual(JSON.parse(init.body).query, {
    market: "TW", locale: "zh-TW", currency: "TWD", adults: 1, cabinClass: "CABIN_CLASS_ECONOMY", nearbyAirports: false,
    queryLegs: [
      { originPlaceId: { iata: "TPE" }, destinationPlaceId: { iata: "LAX" }, date: { year: 2027, month: 3, day: 1 } },
      { originPlaceId: { iata: "LAX" }, destinationPlaceId: { iata: "TPE" }, date: { year: 2027, month: 3, day: 15 } }
    ]
  });
  assert.equal(answer.partial, false);
  assert.deepEqual(answer.offers.map(o => [o.seller, o.price]), [["旅行社一", 21200], ["旅行社二", 21005]]);
  const first = answer.offers[0];
  assert.equal(first.url, link + "&seller=one");
  assert.equal(first.airline, "航空甲、航空乙");
  assert.deepEqual(first.carrierCodes, ["AA", "BB"]);
  assert.equal(first.duration, 780);
  assert.equal(first.stops, 0);
  assert.match(first.details, /洛杉磯 LAX 2027-03-15 22:05 → 桃園 TPE 2027-03-17 05:05 · 航空乙 BB12/);
});

test("Skyscanner 以最新明確替換的資料為準，NOT_MODIFIED 不清空行程", async () => {
  const changed = fixture();
  changed.itineraries.trip.pricingOptions = [option("two", "19500000000", "PRICE_UNIT_MICRO")];
  const pages = [
    { ...page(fixture(), "RESULT_STATUS_INCOMPLETE"), sessionToken: "a/b" },
    { ...page(changed, "RESULT_STATUS_INCOMPLETE"), sessionToken: "c" },
    page({}, "RESULT_STATUS_COMPLETE", "RESULT_ACTION_NOT_MODIFIED")
  ];
  const calls = [];
  const result = await search(query, { apiKey, fetchImpl: async (url, init) => {
    calls.push([url, init]);
    return Response.json(pages.shift());
  } });
  assert.equal(calls.length, 3);
  assert.match(calls[1][0], /\/poll\/a%2Fb$/);
  assert.match(calls[2][0], /\/poll\/c$/);
  assert.equal(calls[1][1].body, undefined);
  assert.equal(calls[2][1].headers["x-api-key"], apiKey);
  assert.deepEqual(result.offers.map(o => o.price), [19500]);
});

test("Skyscanner 過濾單程、異地機場、日期不符及資訊不足的行程", async () => {
  for (const change of [
    r => r.itineraries.trip.legIds.pop(),
    r => { r.legs.home.originPlaceId = "s"; },
    r => { r.legs.away.destinationPlaceId = "s"; },
    r => { r.legs.home.departureDateTime = date(16, 0); },
    r => { r.legs.away.departureDateTime = date(2, 0); },
    r => { delete r.segments.outbound; },
    r => { delete r.agents; }
  ]) {
    const results = fixture();
    change(results);
    assert.deepEqual((await run(results)).offers, [], change.toString());
  }
  assert.deepEqual(await run({ itineraries: {} }), { offers: [], partial: false });
});

test("Skyscanner 回程有轉機也會排除直飛，未提供時長保留 null", async () => {
  const data = fixture();
  delete data.legs.away.durationInMinutes;
  data.legs.home.stopCount = 1;
  data.legs.home.segmentIds = ["first", "last"];
  data.segments.first = flight("l", "s", date(15, 22), date(15, 23), "a", "13");
  data.segments.last = flight("s", "t", date(16, 1), date(17, 5), "b", "14");
  data.itineraries.trip.pricingOptions[0].transferType = "TRANSFER_TYPE_SELF_TRANSFER";
  assert.deepEqual((await run(data, { ...query, direct: true })).offers, []);
  const [offer] = (await run(data)).offers;
  assert.deepEqual([offer.stops, offer.outboundStops, offer.returnStops, offer.duration], [1, 0, 1, null]);
  assert.match(offer.details, /舊金山 SFO 2027-03-16 01:05/);
  assert.match(offer.details, /自行轉機/);
});

test("Skyscanner 排除多連結分開購票、無法解讀的金額與非 HTTPS 網址", async () => {
  const data = fixture();
  const multi = option("one", "1000");
  multi.items.push(...option("two", "2000").items);
  const bad = option("two", "11000");
  bad.items[0].deepLink = "http://example.org";
  data.itineraries.trip.pricingOptions = [
    multi, bad, null, option("one", "123", "PRICE_UNIT_UNSPECIFIED"), option("one", "0"), option("two", "-5"),
    option("one", "30000000", "PRICE_UNIT_MILLI")
  ];
  assert.deepEqual((await run(data)).offers.map(o => o.price), [30000]);
});

test("Skyscanner 缺少金鑰、授權失敗、限流與上游錯誤不冒充空結果", async () => {
  await assert.rejects(search(query, { apiKey: "", fetchImpl: assert.fail }), /金鑰/);
  for (const status of [401, 403, 429, 503]) {
    await assert.rejects(search(query, { apiKey, fetchImpl: async () => new Response(apiKey, { status }) }),
      error => error.status === status && !error.message.includes(apiKey));
  }
  for (const invalid of [{}, page(null), page(fixture(), "RESULT_STATUS_FAILED"), page({}, "RESULT_STATUS_INCOMPLETE")]) {
    await assert.rejects(search(query, { apiKey, fetchImpl: async () => Response.json(invalid) }), /Skyscanner/);
  }
});

test("Skyscanner 取消查詢後停止等待與續查", async () => {
  const controller = new AbortController();
  let calls = 0;
  const result = search(query, { apiKey, signal: controller.signal, fetchImpl: async () => {
    calls++;
    return Response.json({ ...page(fixture(), "RESULT_STATUS_INCOMPLETE"), sessionToken: "next" });
  } });
  controller.abort();
  await assert.rejects(result, { name: "AbortError" });
  assert.equal(calls, 1);
});

test("Skyscanner 將成人數與四種艙等送入來回查詢，總價僅換算單位", async () => {
  for (const [adults, cabin, cabinClass] of [
    [2, "economy", "CABIN_CLASS_ECONOMY"], [3, "premium_economy", "CABIN_CLASS_PREMIUM_ECONOMY"],
    [4, "business", "CABIN_CLASS_BUSINESS"], [8, "first", "CABIN_CLASS_FIRST"]
  ]) {
    const { offers } = await search({ ...query, adults, cabin }, { apiKey, fetchImpl: async (_url, init) => {
      const request = JSON.parse(init.body).query;
      assert.equal(request.adults, adults);
      assert.equal(request.cabinClass, cabinClass);
      const results = fixture();
      results.segments.outbound.cabinClass = cabinClass;
      results.segments.inbound.cabinClass = cabinClass;
      return Response.json(page(results));
    } });
    assert.deepEqual(offers.map(o => o.price), [21200, 21005]);
  }
});

test("Skyscanner 不混入明示混艙、艙等不符或幣別不符的方案", async () => {
  const criteria = { ...query, adults: 2, cabin: "business" };
  const results = fixture();
  results.segments.inbound.cabinClass = "CABIN_CLASS_ECONOMY";
  assert.deepEqual((await run(results, criteria)).offers, []);
  results.segments.inbound.cabinClass = "CABIN_CLASS_BUSINESS";
  const [first, second] = results.itineraries.trip.pricingOptions;
  first.items[0].fares = [{ cabinClass: "business" }, { cabinClass: "economy" }];
  assert.deepEqual((await run(results, criteria)).offers.map(o => o.seller), ["旅行社二"]);
  second.price.currency = "JPY";
  assert.deepEqual((await run(results, criteria)).offers, []);
  await assert.rejects(search(criteria, {
    apiKey, fetchImpl: async () => Response.json({ ...page(fixture()), query: { adults: 1 } })
  }), /不符/);
});

test("Skyscanner 最多 8 位成人，9 位清楚說明跳過，不會拆單或改成人數", async () => {
  const options = { apiKey, fetchImpl: assert.fail };
  const skipped = await search({ ...query, adults: 9 }, options);
  assert.deepEqual(skipped.offers, []);
  assert.equal(skipped.partial, true);
  assert.match(skipped.reason, /8 位成人/);
  for (const invalid of [{ adults: 0 }, { adults: 10 }, { adults: "2" }, { adults: 2.5 }, { cabin: "toString" }]) {
    await assert.rejects(search({ ...query, ...invalid }, options), /無效/);
  }
});

test("Skyscanner 全程行銷航空依首次出現排序及去重，不加入執飛航空與售票商", async () => {
  const data = fixture();
  data.carriers.c = { name: "航空丙", iata: "3k" };
  data.carriers.op = { name: "執飛公司", iata: "ZX" };
  data.segments.outbound.operatingCarrierId = "op";
  data.legs.home.stopCount = 2;
  data.legs.home.segmentIds = ["r1", "r2", "r3"];
  data.legs.home.marketingCarrierIds = ["a", "b", "c"];
  data.segments.r1 = flight("l", "s", date(15, 22), date(15, 23), "b", "13");
  data.segments.r2 = flight("s", "l", date(16, 1), date(16, 3), "c", "14");
  data.segments.r3 = flight("l", "t", date(16, 5), date(17, 15), "a", "15");
  const { offers } = await run(data);
  assert.equal(offers.length, 2);
  for (const offer of offers) {
    assert.deepEqual(offer.carrierCodes, ["AA", "BB", "3K"]);
    assert.equal(offer.airline, "航空甲、航空乙、航空丙");
    assert.match(offer.details, /由執飛公司執飛/);
    assert.match(offer.details, /3K14/);
  }
});

test("Skyscanner 無完整 IATA 代碼不送部分清單，也不挪用另一航段的航空公司", async () => {
  const data = fixture();
  data.carriers.b.iata = "123";
  data.carriers.b.icao = "ZZZ";
  const [missing] = (await run(data)).offers;
  assert.equal(missing.airline, "航空甲、航空乙");
  assert.ok(!Object.hasOwn(missing, "carrierCodes"));
  data.carriers.b.iata = "BB";
  delete data.segments.inbound.marketingCarrierId;
  data.legs.home.marketingCarrierIds = ["a", "b"];
  const [ambiguous] = (await run(data)).offers;
  assert.ok(!Object.hasOwn(ambiguous, "carrierCodes"));
  assert.equal(ambiguous.airline, "航空甲、航空乙");
  assert.match(ambiguous.details, /此段行銷航空待確認/);
  assert.doesNotMatch(ambiguous.details, /AA12/);
  data.legs.home.marketingCarrierIds = ["a"];
  const [confirmed] = (await run(data)).offers;
  assert.deepEqual(confirmed.carrierCodes, ["AA"]);
  assert.equal(confirmed.airline, "航空甲");
});
