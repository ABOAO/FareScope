"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { search } = require("../server/serpapi.js");

const query = { origin: "TPE", destination: "NRT", departure: "2027-03-01", returnDate: "2027-03-15", direct: true };
const apiKey = "test-only";
const google = "https://www.google.com/travel/flights/search?tfs=example&gl=tw&curr=TWD";
const segment = (from, to, date, number) => ({
  departure_airport: { id: from, time: date + " 09:00" }, arrival_airport: { id: to, time: date + " 13:15" },
  travel_class: "經濟艙", flight_number: number, airline: "航空甲"
});
const metadata = () => ({
  search_metadata: { status: "Success", google_flights_url: google },
  search_parameters: { currency: "TWD", gl: "tw", travel_class: 1, adults: 1 }
});

function fixture() {
  const outbound = {
    flights: [segment("TPE", "NRT", query.departure, "AB 123")], total_duration: 195,
    price: 9800, type: "Round trip", departure_token: "lowest+/="
  };
  const inbound = {
    flights: [segment("NRT", "TPE", query.returnDate, "BA 456")], total_duration: 315,
    price: 9950, type: "來回", booking_token: "book+/="
  };
  const booking_options = [
    { together: { book_with: "甲旅行社", price: 9990, option_title: "Basic Economy", baggage_prices: ["不含托運行李"],
      booking_request: { url: "https://www.google.com/travel/clk/f", post_data: "not-forwarded" } } },
    { together: { book_with: "乙旅行社", price: 10280, local_prices: [{ currency: "JPY", price: 45500 }] } },
    { departing: { price: 100 }, returning: { price: 120 } },
    { separate_tickets: true, together: { book_with: "拆票", price: 5000 } },
    { together: { book_with: "商務票", price: 25000, option_title: "Business" } },
    { together: { book_with: "外幣", price: 500, currency: "USD" } },
    { together: { book_with: "缺價" } }
  ];
  return [
    { ...metadata(), best_flights: [{ ...outbound, price: 11000, departure_token: "higher" }], other_flights: [outbound] },
    { ...metadata(), other_flights: [inbound, { ...inbound, price: 12000, booking_token: "higher" }] },
    { ...metadata(), selected_flights: structuredClone([outbound, inbound]), booking_options }
  ];
}

async function run(pages, criteria = query, calls = []) {
  return search(criteria, { apiKey, fetchImpl: async (request, init) => {
    const url = new URL(request);
    assert.equal(url.origin, "https://serpapi.com");
    assert.equal(init.redirect, "error");
    assert.equal(url.searchParams.get("api_key"), apiKey);
    url.searchParams.delete("api_key");
    calls.push(Object.fromEntries(url.searchParams));
    return Response.json(pages.shift());
  } });
}

test("SerpApi 最多三次請求，挑一組低價來回後按實際售票商列出一起買的總價", async () => {
  const calls = [];
  const { offers, partial } = await run(fixture(), query, calls);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].engine, "google_flights");
  assert.equal(calls[0].departure_token, undefined);
  assert.equal(calls[1].departure_token, "lowest+/=");
  assert.equal(calls[1].booking_token, undefined);
  assert.equal(calls[2].departure_token, undefined);
  assert.equal(calls[2].booking_token, "book+/=");
  for (const call of calls) {
    assert.equal(call.departure_id, "TPE");
    assert.equal(call.arrival_id, "NRT");
    assert.equal(call.outbound_date, query.departure);
    assert.equal(call.return_date, query.returnDate);
    assert.deepEqual([call.gl, call.hl, call.currency], ["tw", "zh-tw", "TWD"]);
    assert.deepEqual([call.adults, call.type, call.travel_class, call.stops], ["1", "1", "1", "1"]);
  }
  assert.equal(partial, true);
  assert.deepEqual(offers.map(o => [o.seller, o.price]), [["甲旅行社", 9990], ["乙旅行社", 10280]]);
  assert.equal(offers[0].url, google);
  assert.equal(offers[0].duration, 195);
  assert.equal(offers[0].stops, 0);
  assert.match(offers[0].details, /一組來回航班/);
  assert.match(offers[0].details, /不含托運行李/);
  assert.ok(!JSON.stringify(offers).includes("not-forwarded"));
});

test("SerpApi 若去程或回程無符合航班立即停止，避免浪費額度", async () => {
  const pages = fixture();
  pages[0].best_flights = [];
  pages[0].other_flights[0].flights[0].travel_class = "Premium Economy";
  assert.deepEqual((await run(pages)).offers, []);
  assert.equal(pages.length, 2);
  const second = fixture();
  second[1].other_flights.forEach(leg => { leg.flights[0].arrival_airport.id = "TSA"; });
  assert.deepEqual((await run(second)).offers, []);
  assert.equal(second.length, 1);
});

test("SerpApi 直飛限制同時檢查回程，轉機方案包含轉機機場及兩程中停次數", async () => {
  const data = fixture();
  data[1].other_flights.pop();
  data[1].other_flights[0].flights = [segment("NRT", "KIX", query.returnDate, "BA 45"), segment("KIX", "TPE", query.returnDate, "BA 67")];
  data[2].selected_flights[1].flights = data[1].other_flights[0].flights;
  assert.deepEqual((await run(structuredClone(data))).offers, []);
  const [offer] = (await run(data, { ...query, direct: false })).offers;
  assert.deepEqual([offer.stops, offer.outboundStops, offer.returnStops], [1, 0, 1]);
  assert.match(offer.details, /KIX/);
});

test("SerpApi 最終資料再核對航班、日期、艙等、機場與幣別", async () => {
  for (const change of [
    page => { page.search_parameters.currency = "JPY"; },
    page => { page.selected_flights[1].flights[0].flight_number = "BA 999"; },
    page => { page.selected_flights[0].flights[0].departure_airport.time = "2027-03-02 09:00"; },
    page => { page.selected_flights[1].flights[0].travel_class = "商務艙"; },
    page => { page.selected_flights[0].flights[0].arrival_airport.id = "HND"; },
    page => { page.selected_flights.pop(); }
  ]) {
    const pages = fixture();
    change(pages[2]);
    await assert.rejects(run(pages), /不符/);
  }
});

test("SerpApi 僅保留回應內受信任的 Google 航班 HTTPS 查詢頁", async () => {
  for (const value of [null, "http://www.google.com/travel/flights", "https://google.com.example.org/travel/flights",
    "https://www.google.com/url?x=1", "https://www.google.com/travel/flights?api_key=test-only"]) {
    const pages = fixture();
    pages.forEach(page => { page.search_metadata.google_flights_url = value; });
    assert.equal((await run(pages)).offers[0].url, null);
  }
});

test("SerpApi 上游錯誤不含金鑰，缺金鑰或查詢被取消不發送請求", async () => {
  await assert.rejects(search(query, { apiKey: "", fetchImpl: assert.fail }), /金鑰/);
  await assert.rejects(search(query, { apiKey, signal: AbortSignal.abort(), fetchImpl: assert.fail }), { name: "AbortError" });
  for (const fetchImpl of [
    async () => new Response(apiKey, { status: 401 }),
    async () => new Response(apiKey, { status: 429 }),
    async () => Response.json({ error: apiKey }),
    async url => { throw new Error(url); }
  ]) {
    await assert.rejects(search(query, { apiKey, fetchImpl }), e => /SerpApi/.test(e.message) && !e.message.includes(apiKey));
  }
});

function groupFixture(adults, travelClass, english, chinese) {
  const pages = fixture();
  for (const page of pages) {
    page.search_parameters.adults = adults;
    page.search_parameters.travel_class = travelClass;
    for (const leg of [...page.best_flights || [], ...page.other_flights || [], ...page.selected_flights || []]) {
      leg.flights[0].travel_class = english;
    }
  }
  pages[2].selected_flights[0].flights[0].travel_class = chinese;
  pages[2].booking_options = [
    { together: { book_with: "甲旅行社", price: 41679, option_title: english + " Flex" } },
    { together: { book_with: "乙旅行社", price: 42910, option_title: chinese } },
    { together: { book_with: "混艙", price: 23456, option_title: "Business / Economy" } }
  ];
  return pages;
}

test("SerpApi 三次請求均帶正確人數與艙等，保留全體總價，排除混艙票種", async () => {
  for (const [adults, cabin, code, english, chinese] of [
    [2, "economy", 1, "Economy", "經濟艙"], [3, "premium_economy", 2, "Premium Economy", "豪華經濟艙"],
    [4, "business", 3, "Business", "商務艙"], [9, "first", 4, "First class", "頭等艙"]
  ]) {
    const calls = [];
    const pages = groupFixture(adults, code, english, chinese);
    const { offers } = await run(pages, { ...query, adults, cabin }, calls);
    assert.equal(calls.length, 3);
    for (const call of calls) {
      assert.equal(call.adults, String(adults));
      assert.equal(call.travel_class, String(code));
    }
    assert.deepEqual(offers.map(o => o.price), [41679, 42910]);
  }
});

test("SerpApi 缺少多人確認、出現額外旅客或某一轉機航段降艙均排除", async () => {
  const criteria = { ...query, adults: 2, cabin: "business", direct: false };
  for (const mutation of [
    pages => { pages[0].search_parameters.adults = 1; },
    pages => { delete pages[1].search_parameters.adults; },
    pages => { pages[2].search_parameters.children = 1; },
    pages => { pages[2].search_parameters.travel_class = 1; }
  ]) {
    const pages = groupFixture(2, 3, "Business", "商務艙");
    mutation(pages);
    await assert.rejects(run(pages, criteria), /不符/);
  }
  const pages = groupFixture(2, 3, "Business", "商務艙");
  const home = pages[2].selected_flights[1];
  home.flights[0].arrival_airport.id = "KIX";
  home.flights.push(segment("KIX", "TPE", query.returnDate, "BA 50"));
  pages[1].other_flights = [home];
  assert.deepEqual((await run(pages, criteria)).offers, []);
  assert.equal(pages.length, 1);
});

test("SerpApi 無效成人數與艙等不送出請求", async () => {
  for (const invalid of [{ adults: 0 }, { adults: 10 }, { adults: "2" }, { adults: 2.5 }, { cabin: "toString" }]) {
    await assert.rejects(search({ ...query, ...invalid }, { apiKey, fetchImpl: assert.fail }), /無效/);
  }
});

test("SerpApi 依每家票商的行銷班號區分共掛，排除其他售票和執飛公司", async () => {
  const pages = fixture();
  const [outbound, inbound] = pages[2].selected_flights;
  outbound.flights[0].ticket_also_sold_by = ["其他售票公司"];
  outbound.flights[0].plane_and_crew_by = "執飛航空";
  inbound.flights[0].airline = "航空乙";
  pages[2].booking_options[1].together.marketed_as = ["3k 456", "3K567"];
  const [first, second] = (await run(pages)).offers;
  assert.deepEqual(first.carrierCodes, ["AB", "BA"]);
  assert.equal(first.airline, "航空甲、航空乙");
  assert.match(first.details, /由執飛航空執飛/);
  assert.deepEqual(second.carrierCodes, ["3K"]);
  assert.equal(second.airline, "3K");
  assert.match(second.details, /行銷班號為 3k 456、3K567/);
});

test("SerpApi 轉機行銷航空按完整行程去重，缺任一段代碼時不送部分代碼", async () => {
  const pages = fixture();
  const home = pages[2].selected_flights[1];
  home.flights = [
    { ...segment("NRT", "KIX", query.returnDate, "JX 456"), airline: "航空乙" },
    segment("KIX", "TPE", query.returnDate, "AB 789")
  ];
  pages[1].other_flights = [home];
  const criteria = { ...query, direct: false };
  const [offer] = (await run(structuredClone(pages), criteria)).offers;
  assert.deepEqual(offer.carrierCodes, ["AB", "JX"]);
  assert.equal(offer.airline, "航空甲、航空乙");
  home.flights[0].flight_number = "1234";
  pages[2].booking_options[1].together.marketed_as = ["AB 123", "AB 789"];
  const [missing, partial] = (await run(pages, criteria)).offers;
  assert.ok(!Object.hasOwn(missing, "carrierCodes"));
  assert.equal(missing.airline, "航空甲、航空乙");
  assert.ok(!Object.hasOwn(partial, "carrierCodes"));
  assert.equal(partial.airline, "行銷航空待確認");
});
