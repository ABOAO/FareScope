"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { sites } = require("../assets/sites");
const { coverage, nearest } = require("../assets/coverage");
const { compare } = require("../assets/compare");

test("seller totals never become a fare from the operating airline", () => {
  const q = { seller: "山富旅遊", airline: "長榮航空", price: 12100 };
  const rows = coverage(sites, [q,{ ...q, price: 11500 },{ ...q, kind: "serpapi" }],
    [{ seller: "GoCarry", price: 10000 }], [{ seller: "全日空" }], [{ name: "星宇航空", status: "blocked" }]);
  const site = id => rows.find(x => x.site.id === id);
  assert.equal(rows.length, sites.length);
  assert.equal(site("travel4u").best.price, 11500);
  assert.equal(site("travel4u").count, 2);
  assert.equal(site("evaair").best, undefined);
  assert.equal(site("starlux").status, "blocked");
  assert.equal(site("google").count, 1);
  assert.equal(site("gocarry").group, 1);
  assert.equal(site("ana").nearby, 1);
});

test("rank nearby days by both outbound and return dates, using the lowest fare per date pair", () => {
  const trip = { departure: "2026-12-28", returnDate: "2027-01-01" };
  const one = { ...trip, departure: "2026-12-29", price: 12000 };
  const two = { ...trip, returnDate: "2027-01-04", price: 11000 };
  const far = { ...trip, returnDate: "2027-03-01", price: 100 };
  assert.deepEqual(nearest([far,two,{ ...one, price: 16000 },one], trip, 2), [one,two]);
});

test("an unselected return flight is separate from a confirmed airline combination", () => {
  const offer = { airline: "長榮航空", seller: "山富旅遊", price: 20000 };
  const data = [offer, { ...offer, price: 18000, outboundOnly: true }];
  assert.deepEqual(compare(data).rows.map(row => row.name), ["長榮航空（去程）", "長榮航空"]);
  assert.equal(compare(data, "seller").rows.length, 1);
});
