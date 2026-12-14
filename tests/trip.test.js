"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { parse, encode } = require("../assets/trip");
const { cabins } = require("../assets/fares");

const query = { origin: "TPE", destination: "LAX", departure: "2026-12-28", returnDate: "2027-01-01",
  adults: 1, cabin: "economy", direct: false };
const expected = { query, view: "seller" };
const before = "2026-12-15";
const legacy = "?origin=TPE&destination=LAX&departure=2026-12-28&returnDate=2027-01-01&view=seller";

test("legacy, chat-escaped, percent-encoded and HTML links restore the same itinerary", () => {
  for (const separator of ["&", "\\&", "%5C&", "%5c&", "&amp;", "%26", "%5C%26", "\\&amp;", "%26amp%3B"]) {
    assert.deepEqual(parse(legacy.replaceAll("&", separator), before), expected, separator);
  }
  assert.deepEqual(parse("?" + encodeURIComponent(legacy.slice(1)), before), expected);
});

test("short links always use a single parameter, retaining party, cabin, stops and chart", () => {
  assert.equal(encode(query, "seller"), "?trip=TPE-LAX-20261228-20270101");
  for (const view of ["seller","airline"]) {
    for (const cabin of Object.keys(cabins)) {
      for (const adults of [1,4,9]) {
        for (const direct of [true,false]) {
          const trip = { ...query, adults, cabin, direct };
          const search = encode(trip, view);
          assert.doesNotMatch(search, /&/);
          assert.deepEqual(parse(search, before), { query: trip, view });
        }
      }
    }
  }
});

test("incomplete or conflicting links report an error instead of loading a different fare", () => {
  for (const search of ["?trip=", "?trip=TPE-LAX-20260231-20270101", "?origin=TPE", legacy + "&destination=NRT",
    legacy + "&direct=maybe", legacy + "&adults=10", legacy + "&cabin=invalid", legacy + "&trip=TPE-NRT-20261228-20270101"]) {
    assert.ok(parse(search, before).error, search);
  }
  assert.ok(parse(legacy, "2026-12-29").error);
  assert.equal(parse("", before), null);
  assert.equal(parse("?utm_source=share", before), null);
});
