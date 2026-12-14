"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { catalog, find, byCode, states, pickerChoices } = require("../assets/places");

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

test("mixed-language input, full-width codes and country prefixes resolve consistently", () => {
  for (const [text, code] of [
    ["  ｓｆｏ ", "SFO"], [" ＫＬＡＸ", "LAX"], ["ＴＰＥ桃園", "TPE"],
    ["臺灣台北桃園國際機場", "TPE"], ["Taiwan Taoyuan International Airport", "TPE"],
    ["美國加州洛杉磯國際機場 LAX", "LAX"], ["美國華盛頓州西雅圖", "SEA"],
    ["Washington DC", "IAD"], ["日本東京成田機場", "NRT"], ["Tokyo Haneda", "HND"],
    ["Tokyo NRT", "NRT"], ["San José", "SJC"], ["London Heathrow", "LHR"],
    ["Korea Busan", "PUS"], ["Hong Kong", "HKG"]
  ]) assert.equal(find({ text })[0]?.code, code, text);
  assert.deepEqual(find({ text: " ＴＹＯ " }).map(x => x.code), ["NRT", "HND"]);
  assert.deepEqual(find({ text: "ＣＨＩ" }).map(x => x.code), ["ORD", "MDW"]);
  assert.deepEqual(find({ text: "✈️" }), []);
});

test("typed locations do not match unrelated countries or similarly named states", () => {
  assert.deepEqual(find({ text: "美國" }), find({ group: "美國" }));
  assert.deepEqual(find({ text: "台灣" }), find({ group: "台灣" }));
  for (const [text, state] of [["美國加州", "CA"], ["加利福尼亞州", "CA"], ["阿拉斯加州", "AK"], ["美國德州", "TX"]]) {
    assert.deepEqual(find({ text }), find({ group: "美國", state }), text);
  }
  assert.deepEqual(find({ text: "加州", state: "AK" }), []);
  assert.equal(find({ text: "日本" }).length, 14);
  assert.deepEqual(find({ text: "韓國" }).map(x => x.code).sort(), ["CJU", "GMP", "ICN", "PUS"]);
  assert.ok(find({ group: "其他" }).every(x => x.title && x.subtitle));
});

test("reopening puts the current airport first without changing catalog order or filters", () => {
  const previous = catalog.map(x => x.code);
  const result = pickerChoices({ text: "" }, "ZZV");
  assert.equal(result.rows[0].code, "ZZV");
  assert.equal(result.rows.length, result.count);
  assert.equal(result.count, catalog.length);
  assert.equal(result.quick, false);
  assert.deepEqual(catalog.map(x => x.code), previous);
  assert.deepEqual(pickerChoices({ text: "TYO" }, "HND").rows.map(x => x.code), ["NRT", "HND"]);
  assert.ok(!pickerChoices({ text: "", group: "台灣" }, "LAX").rows.some(x => x.code === "LAX"));
  assert.ok(!pickerChoices({ text: "", scheduled: true }, "HSZ").rows.some(x => x.code === "HSZ"));
});

test("Enter uses an exact or unique result and never silently chooses an ambiguous manual code", () => {
  for (const text of ["", "  ", "NYC", "ＴＹＯ", "tok", "USA", "日本", "✈️"]) {
    assert.equal(pickerChoices({ text }, "LAX").quick, false, text);
  }
  for (const text of ["TPE", "ＫＬＡＸ", "Taiwan Taoyuan", "金門尚義"]) {
    assert.equal(pickerChoices({ text }, "LAX").quick, true, text);
  }
  // SFO is outside Michigan. A partial match in Kingsford cannot replace it.
  assert.equal(pickerChoices({ text: "SFO", state: "MI" }, "LAX").quick, false);
  const ambiguous = pickerChoices({ text: "tok" }, "LAX");
  assert.equal(ambiguous.rows[0].code, "NRT");
  assert.ok(ambiguous.rows.some(x => x.code === "TOK" && x.manual));
  const manual = pickerChoices({ text: "ｘｙｚ" }, "LAX");
  assert.deepEqual(manual.rows, [{ code: "XYZ", manual: true }]);
  assert.equal(manual.quick, true);
  assert.equal(manual.count, 0);
  assert.equal(pickerChoices({ text: "" }, "XYZ").rows[0].code, "XYZ");
  for (const filters of [{ group: "美國" }, { state: "AK" }, { scheduled: true }]) {
    assert.deepEqual(pickerChoices({ ...filters, text: "XYZ" }, "XYZ").rows, []);
  }
  for (const text of ["ＷＡＳ", "TYO", "TX!", "TPE", "ＫＬＡＸ"]) {
    assert.ok(!pickerChoices({ text }, "LAX").rows.some(x => x.manual), text);
  }
});
