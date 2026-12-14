"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { catalog, find, byCode, states } = require("../assets/places");

test("every airport is unique and an exact code always ranks first", () => {
  assert.equal(catalog.length, byCode.size);
  for (const { code } of catalog) assert.equal(find({ text: code.toLowerCase() })[0]?.code, code);
  const withIcao = catalog.filter(x => x.icao);
  assert.equal(withIcao.length, 1768);
  for (const { code, icao } of withIcao) assert.equal(find({ text: icao })[0]?.code, code);
});

test("region and service filters cover all states, DC, territories and Taiwan", () => {
  assert.equal(Object.keys(states).length, 51);
  for (const state of Object.keys(states)) assert.ok(find({ group:"美國", state }).length, state);
  assert.equal(find({ group:"美國", state:"AK", scheduled:true }).length, 217);
  assert.equal(find({ group:"美屬地" }).length, 25);
  assert.equal(find({ group:"台灣" }).length, 19);
  assert.deepEqual(find({ group:"台灣" }).filter(x => x.restricted).map(x => x.code), ["DSX", "HSZ"]);
  assert.equal(find({ group:"台灣", scheduled:true }).length, 16);
  assert.equal(find({ scheduled:true }).length, 720);
  assert.ok(find({ scheduled:true }).every(x => x.scheduled === true));
});

test("local names, search terms, metro areas and established international routes", () => {
  for (const [text, code] of [["臺北松山","TSA"], ["美國加州","LAX"], ["洛杉磯","LAX"], ["東京成田","NRT"],
    ["洛杉磯國際機場","LAX"], ["RCTP","TPE"], ["klax","LAX"], ["台灣桃園國際機場","TPE"],
    ["San Francisco","SFO"], ["臺灣 蘭嶼","KYD"], ["華盛頓州","SEA"], ["關島","GUM"]]) {
    assert.equal(find({ text })[0]?.code, code, text);
  }
  assert.deepEqual(find({ text:"NYC" }).map(x => x.code).sort(), ["EWR", "JFK", "LGA"]);
  assert.deepEqual(find({ text:"WAS" }).map(x => x.code).sort(), ["BWI", "DCA", "IAD"]);
  assert.deepEqual(find({ text:"CHI" }).map(x => x.code).sort(), ["MDW", "ORD"]);
});
