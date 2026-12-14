"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { readFileSync } = require("node:fs");
const { airports } = require("../assets/airports");
const byCode = new Map(airports.map(item => [item.code, item]));

test("airport data is available identically to file:// pages and CommonJS", () => {
  const context = {};
  vm.runInNewContext(readFileSync(require.resolve("../assets/airports"), "utf8"), context);
  assert.equal(JSON.stringify(context.FareAirports.airports), JSON.stringify(airports));
  assert.equal(airports.length, 2080);
  assert.equal(byCode.size, airports.length);
  for (const item of airports) {
    assert.match(item.code, /^[A-Z]{3}$/);
    assert.match(item.country, /^[A-Z]{2}$/);
    for (const key of ["name", "region", "city"]) assert.ok(item[key].trim(), item.code);
    assert.equal(typeof item.scheduled, "boolean");
  }
});

test("all 17 Taiwan civil airports are present, including island routes and Hengchun", () => {
  const taiwan = airports.filter(item => item.country === "TW" && !["DSX", "HSZ"].includes(item.code));
  assert.deepEqual(taiwan.map(x => x.code).sort(),
    "CMJ CYI GNI HCN HUN KHH KNH KYD LZN MFK MZG RMQ TNN TPE TSA TTT WOT".split(" "));
  assert.deepEqual(taiwan.filter(x => !x.scheduled).map(x => x.code), ["HCN"]);
  for (const item of taiwan) assert.match(item.region, /[縣市]$/);
  assert.equal(byCode.get("MFK").region, "連江縣");
  assert.equal(byCode.get("LZN").name, "馬祖南竿機場");
  assert.equal(byCode.get("WOT").region, "澎湖縣");
  assert.equal(byCode.get("GNI").region, "臺東縣");
});

test("all 50 states, DC and separate US territories include small and water airports", () => {
  const states = "AK AL AR AZ CA CO CT DC DE FL GA HI IA ID IL IN KS KY LA MA MD ME MI MN MO MS MT NC ND NE NH NJ NM NV NY OH OK OR PA RI SC SD TN TX UT VA VT WA WI WV WY";
  const main = airports.filter(x => x.country === "US");
  assert.equal([...new Set(main.map(x => x.region))].sort().join(" "), states);
  assert.equal(main.length, 2036);
  assert.equal(main.filter(x => x.scheduled).length, 685);
  assert.equal(main.filter(x => x.region === "AK").length, 333);
  assert.equal(byCode.get("PPV").region, "AK");
  assert.match(byCode.get("PPV").name, /Seaplane/);
  assert.match(byCode.get("LKE").name, /Seaplane/);
  assert.equal(byCode.get("DIO").scheduled, true);
  assert.equal(byCode.get("HNL").region, "HI");
  for (const [country, codes] of Object.entries({
    AS: "FTI OFU PPG", GU: "GUM UAM", MP: "ROP SPN TIQ",
    PR: "ARE BQN CPX HUC MAZ NRR PSE SIG SJU VQS", UM: "AWK MDY", VI: "SJF SPB SSB STT STX"
  })) {
    const local = airports.filter(x => x.country === country);
    assert.equal(local.map(x => x.code).sort().join(" "), codes);
    assert.ok(local.every(x => x.region === country));
  }
  assert.equal(byCode.get("AWK").scheduled, false);
});

test("city codes, surface transport, old airports and FAA-only alternatives are not added", () => {
  for (const code of "NYC CHI WAS ZYP ZFV QWM ZJO TXG ISN UNV JKA GSN AFE".split(" ")) {
    assert.equal(byCode.has(code), false, code);
  }
  for (const code of "JFK LGA EWR ORD MDW DCA IAD XWA SCE GUF SPN KAE".split(" ")) {
    assert.equal(byCode.get(code)?.scheduled, true, code);
  }
});
