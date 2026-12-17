"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { pack, read } = require("../assets/archive");
const { merge, collect } = require("../server/snapshot");
const { append } = require("../server/observe");

const readAt = "2094-12-30T00:00:00Z";
const basic = {
  origin: "TPE", destination: "NRT", departure: "2095-02-10", returnDate: "2095-02-14",
  airline: "", seller: "A", cabin: null, price: 9000, readAt
};

test("round-trips the entire route, including every date, cabin and price from the same source", () => {
  const offers = [
    basic, { ...basic, departure: "2095-02-09", price: 9200 },
    { ...basic, returnDate: "2095-02-15", price: 11300 },
    { ...basic, cabin: "商務艙", price: 14000 }, { ...basic, seller: "B" }
  ];
  const page = pack(offers, [{ name: "A", status: "ok" }]);
  assert.equal(page.templates.length, 3);
  const archive = { readAt, routes: { "TPE-NRT": page } };
  assert.deepEqual(read(archive, basic, "2095-02-08", Date.parse(readAt)).offers, offers);
  assert.equal(read(archive, basic, "2095-02-10", Date.parse(readAt)).offers.length, 4);
  assert.deepEqual(read(archive, basic, "2095-02-10", Date.parse(readAt) + 7 * 86400000), { offers: [], sources: [] });
  assert.equal(read(archive, { ...basic, destination: "LAX" }, "", Date.parse(readAt)).offers.length, 0);
  assert.deepEqual(read(undefined, basic, ""), { offers: [], sources: [] });
});

test("isolated errors keep dated fallback and direct queries, while fresh sources replace stale amounts", () => {
  const previous = { offers: [basic, { ...basic, seller: "B" }, { ...basic, seller: "C", searched: true }], sources: [] };
  const page = merge({ offers: [{ ...basic, price: 14000 }], sources: [{ name: "B", status: "error" }] }, previous);
  assert.equal(page.rows.length, 3);
  assert.deepEqual(page.rows.map(r => r[3]), [14000,9000,9000]);
});

test("batch snapshot downloads each URL only once for all cabin classes", async () => {
  const calls = [];
  const page = await collect("TPE-LAX", async url => {
    calls.push(url);
    return new Response("", { status: 503 });
  });
  assert.ok(calls.length >= 5);
  assert.equal(calls.length, new Set(calls).size);
  assert.equal(page.offers.length, 0);
});

test("an explicit trip cannot publish mismatched dates, party, unknown sites or arbitrary links", () => {
  const archive = { readAt, routes: {} };
  const q = { origin: "TPE", destination: "LAX", departure: "2095-12-28", returnDate: "2096-01-01",
    cabin: "economy", direct: false, adults: 1 };
  const record = { ...q, seller: "山富旅遊", price: 26000, cabin: "經濟艙", url: "https://example.com/ignore", unused: "ignore" };
  const page = { readAt, offers: [record, { ...record, adults: 2 }, { ...record, seller: "未知" },
    { ...record, departure: "2095-12-29" }, { ...record, cabin: "商務艙" }] };
  assert.equal(append(archive, q, [page]), 1);
  assert.equal(append(archive, q, [page]), 1);
  const rows = read(archive, q, "2095-01-01").offers;
  assert.equal(rows.length, 1);
  assert.match(rows[0].url, /^https:\/\/www\.travel4u\.com\.tw\//);
  assert.doesNotMatch(JSON.stringify(rows), /ignore/);
});

test("an outbound-only refresh keeps the earlier Seattle return pair and preserves Los Angeles", () => {
  const archive = { readAt, routes: {} };
  const q = { origin: "TPE", destination: "SEA", departure: "2095-12-28", returnDate: "2096-01-01",
    cabin: "economy", direct: false, adults: 1 };
  const row = { ...q, seller: "山富旅遊", price: 23000, cabin: "經濟艙", stops: 0 };
  for (const destination of ["LAX", "SEA"]) {
    append(archive, { ...q, destination }, [{ readAt, offers: [{ ...row, destination }] }]);
  }
  for (const price of [29900, 25100]) {
    append(archive, q, [{ readAt, offers: [{ ...row, outboundOnly: true, stops: null, price }] }]);
  }
  const prices = trip => read(archive, trip, "2095-12-01", Date.parse(readAt)).offers.map(o => o.price);
  assert.deepEqual(prices(q), [23000, 25100]);
  assert.deepEqual(prices({ ...q, destination: "LAX" }), [23000]);
});

test("agency reads use the date pair with the most airlines, never past or too-near dates", () => {
  const { topDates } = require("../server/snapshot");
  const row = (departure, returnDate, airline) => ({ departure, returnDate, airline });
  const offers = [
    row("2095-03-01", "2095-03-05", "A"), row("2095-03-01", "2095-03-05", "B"),
    row("2095-04-01", "2095-04-05", "A"), row("2095-04-01", "2095-04-05", "B"), row("2095-04-01", "2095-04-05", "C"),
    row("2095-02-01", "2095-02-05", "A"), row("2095-02-01", "2095-02-05", "B"), row("2095-02-01", "2095-02-05", "C"),
    row("2095-02-01", "2095-02-05", "D"), { departure: "2095-05-01", airline: "E" }
  ];
  assert.deepEqual(topDates(offers, "2095-01-01"), ["2095-02-01", "2095-02-05"]);
  assert.deepEqual(topDates(offers, "2095-02-02"), ["2095-04-01", "2095-04-05"]);
  assert.equal(topDates(offers, "2096-01-01"), null);
});

test("the daily snapshot asks only agencies that allow automated reads and keeps each one's cheapest five fares", async () => {
  const { readAgencies } = require("../server/snapshot");
  const offers = [{ departure: "2095-02-01", returnDate: "2095-02-05", airline: "A" }];
  const seg = (from, to) => ({ departAirport: from, arriveAirport: to, marketingAirline: "TR", marketingAirlineName: "酷航", flightNumber: "874", clsType: 1 });
  const line = { success: true, data: { status: "UpdatesComplete", query: ["TPE", "NRT", "NRT", "TPE"].map(airportCode => ({ airportCode })),
    items: [7000, 3000, 6000, 1000, 5000, 2000, 4000].map(totalFare => ({ totalFare, sellCurrCode: "TWD", agentName: "Trip.com",
      departTime: "2095-02-01T14:25:00", returnDepartTime: "2095-02-05T19:45:00", segmentDuration: [185, 245],
      itineraryInfo: [[seg("TPE", "NRT")], [seg("NRT", "TPE")]] })) } };
  const cola = { Request_Details: { Service_Class: "Y", Pax_Nos: { Adt_Count: 1, Chd_Count: 0, Inf_Count: 0 },
    Segment_List: [{ Departure_LocCode: "TPE", Arrival_LocCode: "NRT", Departure_Date: "2095/02/01" },
      { Departure_LocCode: "NRT", Arrival_LocCode: "TPE", Departure_Date: "2095/02/05" }] },
    Item_Details: [{ Total_Price: 8800, Breakdown_Price: 8800, Segment_Content: { Departure_LocCode: "TPE", Arrival_LocCode: "NRT",
      Departure_DateTime: "2095-02-01T14:25:00", Transit_Count: 0, Segment_Time: 185,
      Flight_List: [{ Ticketing_Carrier: "TR", Ticketing_CarrierName: "酷航", Carrier_Desc: "TR874" }] } }] };
  const asked = [];
  const fetchImpl = async url => {
    const host = new URL(url).host;
    asked.push(host);
    if (host === "travel.line.me") return new Response(JSON.stringify(line));
    if (host === "webapicmp.colatour.com.tw") return new Response(JSON.stringify(cola));
    return new Response("", { status: 500 });
  };
  const now = new Date("2095-01-01T00:00:00Z");
  const found = await readAgencies("TPE-NRT", offers, { fetchImpl, now });
  // FunTime's robots.txt disallows its search URLs for crawlers.
  assert.deepEqual(asked.sort(), ["ed.ezfly.com", "travel.line.me", "webapicmp.colatour.com.tw"]);
  assert.deepEqual(found.sources, [{ name: "易飛旅遊 ezfly", status: "error", count: 0 }, { name: "LINE 旅遊", status: "ok", count: 5 },
    { name: "可樂旅遊", status: "ok", count: 1 }]);
  assert.deepEqual(found.offers.map(o => [o.seller, o.price, o.outboundOnly, o.kind, o.adults, o.cabin]), [
    ...[1000, 2000, 3000, 4000, 5000].map(price => ["LINE 旅遊", price, undefined, "reference", 1, "經濟艙"]),
    ["可樂旅遊", 8800, true, "reference", 1, "經濟艙"]
  ]);
  assert.ok(found.offers.every(o => o.origin === "TPE" && o.destination === "NRT" && o.departure === "2095-02-01" &&
    o.returnDate === "2095-02-05" && /^https:\/\//.test(o.url) && o.readAt));
  assert.deepEqual(await readAgencies("TPE-BNE", offers, { fetchImpl: () => assert.fail("not popular"), now }), { offers: [], sources: [] });
});

test("retained quotes keep their own time, expire individually and lose the badge after recovery", () => {
  const oldAt = "2026-12-15T08:24:00Z";
  const batchAt = "2026-12-16T08:58:00Z";
  const old = { ...basic, readAt: oldAt, seller: "全日空" };
  const fresh = { ...basic, readAt: batchAt, seller: "星宇航空" };
  const failed = [{ name: "全日空", status: "error" }];
  const route = page => ({ routes: { "TPE-NRT": page } });
  const readAtTime = (page, time) => read(route(page), basic, basic.departure, Date.parse(time));
  const merged = { ...merge({ offers: [fresh], sources: failed }, { offers: [old] }), readAt: batchAt };
  let rows = readAtTime(merged, batchAt).offers;
  assert.deepEqual(rows, [fresh, { ...old, retained: true }]);
  assert.deepEqual(readAtTime(pack([fresh, old], failed, batchAt), batchAt).offers, rows, "legacy archive");
  assert.deepEqual(readAtTime(merged, "2026-12-22T08:24:00Z").offers, [fresh]);
  const recovered = { ...old, readAt: "2026-12-17T08:58:00Z", price: 12500 };
  const next = { ...merge({ offers: [recovered], sources: [{ name: old.seller, status: "ok" }] }, { offers: rows }), readAt: recovered.readAt };
  assert.deepEqual(readAtTime(next, recovered.readAt).offers, [recovered]);
});
