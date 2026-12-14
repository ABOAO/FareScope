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
