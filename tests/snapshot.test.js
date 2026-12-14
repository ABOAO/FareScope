"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { selectSamples } = require("../server/snapshot");

const basic = {
  origin: "TPE", destination: "NRT", departure: "2031-02-10", returnDate: "2031-02-14",
  airline: "", seller: "A", cabin: null, price: 9000
};

test("the comparison keeps all same-date prices, even unnamed fares and other cabins", () => {
  const second = { ...basic, airline: "樂桃航空", carrierCodes: ["MM"], price: 9500 };
  const third = { ...basic, airline: "中華航空", carrierCodes: ["CI"], price: 12000 };
  const verified = { ...third, cabin: "經濟艙", price: 14500 };
  const unnamed = { ...basic, seller: "B", price: 12100 };
  const cheapest = { ...second, departure: "2031-02-05", price: 7000 };
  const duplicate = { ...cheapest, airline: "Peach", price: 7400 };
  const otherCabin = { ...third, departure: cheapest.departure, cabin: "經濟艙", price: 13000 };
  const otherSource = { ...basic, returnDate: "2031-02-15", seller: "B", price: 8500 };
  const offers = Object.freeze([verified, otherSource, otherCabin, third, unnamed, second, basic, duplicate, cheapest]);
  assert.deepEqual(selectSamples(offers), [basic, second, third, unnamed, verified, cheapest, otherSource, otherCabin]);
});

test("snapshot selection handles empty or anonymous routes and does not duplicate minima", () => {
  assert.deepEqual(selectSamples([]), []);
  assert.deepEqual(selectSamples([basic]), [basic]);
  const one = { ...basic, airline: "長榮航空", carrierCodes: ["BR"], cabin: "經濟艙" };
  assert.deepEqual(selectSamples([one]), [one]);
});
