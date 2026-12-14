"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { search } = require("../server/flightlist");

const q = { origin: "TPE", destination: "NRT", departure: "2027-03-11", returnDate: "2027-03-19",
  adults: 2, cabin: "economy", direct: true };
const priceTime = "2026-12-14T17:54:34+00:00";
const booking = "https://www.flightlist.io/zh-tw?from=TPE&to=NRT&trip=round_trip&ref=example";
const flight = {
  price: 24680, currency: "TWD", from: { airport: "TPE" }, to: { airport: "NRT" }, book_url: booking,
  outbound: { departs: "2027-03-11T14:25", arrives: "2027-03-11T18:30", duration_minutes: 185,
    stops: 0, airlines: ["TR"], flights: ["TR 874"] },
  return: { departs: "2027-03-19T18:25", arrives: "2027-03-19T21:55", duration_minutes: 270,
    stops: 0, airlines: ["IT"], flights: ["IT 203"] }
};

function mock({ flights = [flight], data = {}, change, closeError } = {}) {
  const calls = [];
  async function fetchImpl(url, options) {
    const body = options.body ? JSON.parse(options.body) : {};
    const method = body.params?.name || body.method || options.method;
    calls.push({ method, url, options, body });
    const reply = (result, headers) => Response.json({ jsonrpc: "2.0", id: body.id, result }, { headers });
    const custom = change?.(method, body, reply);
    if (custom) return custom;
    switch (method) {
      case "initialize":
        return reply({ protocolVersion: "2025-06-18" }, { "Mcp-Session-Id": "local-test-only" });
      case "notifications/initialized": return new Response(null, { status: 202 });
      case "search_locations": return reply({ structuredContent: { places: [
        { id: "city:TPE", type: "city" }, { id: "TSA", type: "airport" },
        { id: body.params.arguments.query, type: "airport" }
      ] } });
      case "search_flights":
        return reply({ structuredContent: { currency: "TWD", prices_fetched_at: priceTime, flights, ...data } });
      case "DELETE":
        if (closeError) throw Error("already closed");
        return new Response(null, { status: 200 });
      default: throw Error("Unexpected call");
    }
  }
  return { calls, fetchImpl };
}

test("依次建立個人連線、確認機場、按精確日期查一次並關閉，保留雙人總價與來源", async () => {
  const transport = mock({ data: { flights_found: 45, more_flights_exist: true } });
  const result = await search({ ...q, other: "private" }, transport);
  const calls = transport.calls;
  assert.deepEqual(calls.map(c => c.method),
    ["initialize", "notifications/initialized", "search_locations", "search_locations", "search_flights", "DELETE"]);
  assert.ok(calls.every(c => c.url === "https://www.flightlist.io/mcp" &&
    c.options.redirect === "error" && c.options.credentials === "omit"));
  assert.equal(calls[0].options.headers["Mcp-Session-Id"], undefined);
  assert.ok(calls.slice(1).every(c => c.options.headers["Mcp-Session-Id"] === "local-test-only" &&
    c.options.headers["MCP-Protocol-Version"] === "2025-06-18"));
  assert.equal(calls[1].body.id, undefined);
  assert.deepEqual(calls.slice(2, 4).map(c => c.body.params.arguments.query), ["TPE", "NRT"]);
  assert.deepEqual(calls[4].body.params.arguments, {
    from: "TPE", to: "NRT", trip: "round_trip", depart_from: q.departure, depart_to: q.departure,
    return_from: q.returnDate, return_to: q.returnDate, adults: 2, cabin: "economy",
    currency: "TWD", sort: "price", max_stops: 0, locale: "zh-TW"
  });
  assert.equal(result.partial, true);
  assert.equal(result.readAt, "2026-12-14T17:54:34.000Z");
  assert.deepEqual(result.sources, [{ name: "FlightList", status: "ok", count: 1 }]);
  const [offer] = result.offers;
  assert.equal(offer.readAt, result.readAt);
  assert.equal(offer.price, 24680);
  assert.equal(offer.adults, 2);
  assert.equal(offer.cabin, "經濟艙");
  assert.equal(offer.cabinCode, "economy");
  assert.equal(offer.taxIncluded, null);
  assert.equal(offer.seller, "FlightList");
  assert.equal(offer.url, booking);
  assert.equal(offer.stops, 0);
  assert.equal(offer.duration, 185);
  assert.deepEqual(offer.carrierCodes, ["TR", "IT"]);
  assert.match(offer.details, /TR 874.*\n.*IT 203.*\n.*稅費未確認/);
  assert.doesNotMatch(JSON.stringify(result), /local-test-only|private/);
});

test("完整航段的航空代碼去重，任一程有轉機均不當成直飛", async () => {
  const indirect = { ...flight, return: { ...flight.return, stops: 1, via: [{ airport: "ICN" }],
    flights: ["7C 123", "TR 321"], airlines: ["7C", "TR"] } };
  const direct = await search(q, mock({ flights: [indirect] }));
  assert.deepEqual(direct.offers, []);
  const options = mock({ flights: [indirect] });
  const alternate = await search({ ...q, direct: false }, options);
  assert.equal(options.calls[4].body.params.arguments.max_stops, undefined);
  const [row] = alternate.offers;
  assert.equal(row.stops, 1);
  assert.equal(row.outboundStops, 0);
  assert.equal(row.returnStops, 1);
  assert.deepEqual(row.carrierCodes, ["TR", "7C"]);
  assert.match(row.details, /NRT → ICN → TPE/);
});

test("查詢人數、艙等和可用機場先核對，支援四艙及 1 至 5 名成人", async () => {
  const unavailable = mock();
  for (const invalid of [{ adults: 6 }, { adults: 0 }, { cabin: "other" }, { returnDate: "2027-02-29" }]) {
    const r = await search({ ...q, ...invalid }, unavailable);
    assert.equal(r.sources[0].status, "unsupported");
  }
  assert.equal(unavailable.calls.length, 0);
  const cityOnly = mock({ change: (method, _, reply) => method === "search_locations" &&
    reply({ structuredContent: { places: [{ id: "TPE", type: "city" }] } }) });
  assert.equal((await search(q, cityOnly)).sources[0].status, "unsupported");
  assert.deepEqual(cityOnly.calls.map(c => c.method), ["initialize", "notifications/initialized", "search_locations", "DELETE"]);
  for (const cabin of ["economy", "premium_economy", "business", "first"]) {
    const transport = mock();
    const r = await search({ ...q, cabin, adults: 5 }, transport);
    assert.equal(transport.calls[4].body.params.arguments.cabin, cabin);
    assert.equal(r.offers[0].cabinCode, cabin);
    assert.equal(r.offers[0].adults, 5);
  }
});

test("排除錯誤日期、機場、外幣、不同乘客數和混艙", async () => {
  const invalid = [
    { from: { airport: "TSA" } }, { to: { airport: "HND" } }, { price: -20 }, { price: "24680" },
    { currency: "USD" }, { adults: 1 }, { children: 1 }, { cabin: "business" }, { mixed_cabin: true },
    { outbound: { ...flight.outbound, departs: "2027-03-12T02:10" } }, { return: null },
    { return: { ...flight.return, departs: "2028-03-19T18:25" } },
    { return: { ...flight.return, cabin: "premium_economy" } },
    { return: { ...flight.return, stops: null } }, { return: { ...flight.return, flights: ["incomplete"] } }
  ];
  for (const row of invalid) {
    const r = await search(q, mock({ flights: [{ ...flight, ...row }] }));
    assert.deepEqual(r.offers, []);
  }
  for (const data of [{ currency: "USD" }, { prices_fetched_at: "yesterday" }, { prices_fetched_at: undefined }]) {
    assert.deepEqual((await search(q, mock({ data }))).offers, []);
  }
});

test("連結限 FlightList 的 HTTPS 網址，拒絕無關主機、驗證資訊與混淆網址", async () => {
  const invalid = ["http://www.flightlist.io/", "https://www.flightlist.io.example.org/", "javascript:void(0)",
    "https://name@flightlist.io/", "https://www.flightlist.io:7777/", "", null];
  const r = await search(q, mock({ flights: [...invalid.map(book_url => ({ ...flight, book_url })), flight] }));
  assert.deepEqual(r.offers.map(o => o.url), [booking]);
});

test("未取得有效連線不查詢，限流與封鎖不重試，不回傳網站錯誤內容", async () => {
  const invalid = mock({ change: (method, _, reply) => method === "initialize" && reply({ protocolVersion: "2025-06-18" }) });
  assert.equal((await search(q, invalid)).sources[0].status, "error");
  assert.equal(invalid.calls.length, 1);
  for (const [code, status] of [[429, "busy"], [403, "blocked"], [500, "error"]]) {
    const transport = mock({ change: method => method === "search_flights" && new Response("private upstream error", { status: code }) });
    const r = await search(q, transport);
    assert.equal(r.sources[0].status, status);
    assert.equal(transport.calls.filter(c => c.method === "search_flights").length, 1);
    assert.doesNotMatch(JSON.stringify(r), /private upstream error|local-test-only/);
  }
  const busy = mock({ change: (method, _, reply) => method === "search_flights" &&
    reply({ isError: true, content: [{ text: "rate limit reached" }] }) });
  assert.equal((await search(q, busy)).sources[0].status, "busy");
  const interrupted = mock();
  await assert.rejects(search(q, { ...interrupted, signal: AbortSignal.abort() }), { name: "AbortError" });
  assert.equal(interrupted.calls.length, 0);
});

test("結束連線失敗仍保留已驗證結果，不混淆空結果和錯誤", async () => {
  const valid = await search(q, mock({ closeError: true }));
  assert.equal(valid.offers.length, 1);
  assert.equal(valid.partial, false);
  const empty = await search(q, mock({ flights: [] }));
  assert.equal(empty.sources[0].status, "empty");
  assert.equal(empty.partial, false);
});

test("MCP 事件格式只接受本次請求的回覆，略過進度通知與其他請求", async () => {
  const events = mock({ change(method, body) {
    if (method !== "search_flights") return;
    const data = { jsonrpc: "2.0", id: body.id, result: { structuredContent: {
      currency: "TWD", prices_fetched_at: priceTime, flights: [flight]
    } } };
    return new Response('data: {"jsonrpc":"2.0","method":"notifications/progress"}\r\n\r\n' +
      'data: {"jsonrpc":"2.0","id":9,"error":{}}\r\n\r\n' +
      "event: message\r\ndata: " + JSON.stringify(data) + "\r\n\r\n", { headers: { "Content-Type": "text/event-stream" } });
  } });
  const r = await search(q, events);
  assert.equal(r.offers[0].price, flight.price);
});
