"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { today, sameTrip, matches, validate, sortOffers, manualPrice, pastedPrices, splitReferences, cabins } = require("../assets/fares");
const { createWorkbook } = require("../assets/workbook");

const q = { origin: "TPE", destination: "NRT", departure: "2027-01-01", returnDate: "2027-01-05", direct: false };

test("adults and cabins must be explicit supported values when present", () => {
  for (const adults of [1, 5, 9]) for (const cabin of Object.keys(cabins)) {
    assert.equal(validate({ ...q, adults, cabin }, q.departure), "");
  }
  for (const adults of [0, -1, 1.2, "3", 10, null, NaN]) {
    assert.ok(validate({ ...q, adults }, q.departure));
  }
  for (const cabin of ["", "Business", "toString", "constructor", ["economy"], null]) {
    assert.ok(validate({ ...q, cabin }, q.departure));
  }
});

test("unknown cabins and single-person estimates never compete with a matching party total", () => {
  const economy = { ...q, cabin: "經濟艙", price: 12345, stops: 0 };
  const unknown = { ...economy, cabin: null };
  const other = { ...economy, departure: "2027-01-02" };
  const business = { ...economy, cabin: "商務艙", price: 23456 };
  const split = opts => splitReferences([unknown, economy, other, business],
    { ...q, adults: 1, cabin: "economy", ...opts }, q.departure);
  assert.deepEqual(split({}), { matching: [economy], supplementary: [unknown], otherDates: [other] });
  assert.deepEqual(split({ adults: 3 }), { matching: [], supplementary: [unknown, economy], otherDates: [other] });
  assert.deepEqual(split({ cabin: "business" }), { matching: [business], supplementary: [], otherDates: [] });
  assert.deepEqual(split({ cabin: "first" }), { matching: [], supplementary: [], otherDates: [] });
  const offer = { ...business, adults: 3, kind: "manual" };
  const query = { ...q, adults: 3, cabin: "business" };
  assert.ok(matches(offer, query, q.departure));
  assert.equal(matches(offer, { ...query, adults: 2 }, q.departure), false);
  assert.equal(matches(offer, { ...query, cabin: "economy" }, q.departure), false);
});

test("round-trip filters respect Taiwan midnight and reject impossible dates", () => {
  const earliest = today(new Date("2026-12-31T16:00:00Z"));
  assert.equal(earliest, "2027-01-01");
  assert.equal(validate(q, earliest), "");
  for (const override of [{ returnDate: "2027-02-29" }, { departure: "2026-12-31" },
    { destination: "TPE" }, { origin: "Taipei" }, { direct: 1 }]) {
    assert.ok(validate({ ...q, ...override }, earliest));
  }
});

test("only matching return dates and known direct flights qualify", () => {
  const filter = { ...q, direct: true };
  const item = { ...q, price: 8150, stops: 0 };
  const visible = x => matches(x, filter, "2027-01-01") && sameTrip(x, filter);
  assert.ok(visible(item));
  for (const override of [{ returnDate: "2027-01-06" }, { destination: "HND" }, { stops: null },
    { origin: "TSA" }, { price: 0 }, { price: NaN }, { stops: 1 }]) {
    assert.equal(visible({ ...item, ...override }), false);
  }
});

test("price and duration sorts keep missing durations last in either direction", () => {
  const rows = [{ price: 30, duration: null }, { price: 20, duration: 150 }, { price: 10, duration: 180 }];
  const amounts = order => sortOffers(rows, order).map(x => x.price);
  assert.deepEqual(amounts("duration-asc"), [20, 10, 30]);
  assert.deepEqual(amounts("duration-desc"), [10, 20, 30]);
  assert.deepEqual(amounts("price-asc"), [10, 20, 30]);
  assert.deepEqual(amounts("price-desc"), [30, 20, 10]);
});

test("pasted amounts accept one TWD price only", () => {
  for (const input of ["NT$ 12,500", "TWD12500", "１２，５００ 元", "新台幣 12500", "12,500 TWD"]) {
    assert.equal(manualPrice(input), 12500);
  }
  for (const invalid of ["USD 5,000", "1,11", "-1", "0", "1.75", "5000/8000", "12,500起"]) {
    assert.equal(manualPrice(invalid), null);
  }
});

test("workbooks use numeric prices, seller names stay literal", async () => {
  const book = createWorkbook("來回票價", [["說明"], ["時間"], ["網站", "價格"], ["=1+2 & 測試", 12500]],
    [["說明"], ["機場", "TPE"]], [20, 12]);
  const xml = await book.text();
  assert.match(xml, /<sheet name="來回票價"/);
  assert.match(xml, /<v>12500<\/v>/);
  assert.match(xml, />=1\+2 &amp; 測試<\/t>/);
  assert.doesNotMatch(xml, /<f>/);
});

test("pasted travel site text offers distinct TWD choices without selecting a price", () => {
  assert.deepEqual(pastedPrices("含稅總價 NT$ 12,500，選位費 NT$ 500"), [12500, 500]);
  assert.deepEqual(pastedPrices("去程 2027-01-02 NT$ 13,100\nTWD13100 / ＮＴ＄１４，０００ USD 620 稅金 $800"), [13100, 14000]);
  assert.deepEqual(pastedPrices("HK$ 1,000 USD 15,600 TWD 123.45 NT$ 1,25"), []);
});

test("origin calendar follows IANA local midnight and DST with explicit unsupported airport", () => {
  const {originToday}=require("../assets/fares");
  const date=new Date("2027-03-15T04:30:00Z");
  assert.equal(originToday("JFK",date),"2027-03-15");
  assert.equal(originToday("SFO",date),"2027-03-14");
  assert.equal(originToday("NRT",new Date("2027-03-14T15:01Z")),"2027-03-15");
  assert.equal(originToday("TPE",new Date("2027-03-14T15:01Z")),"2027-03-14");
  assert.equal(originToday("JFK",new Date("2027-01-15T04:30Z")),"2027-01-14");
  assert.equal(originToday("XYZ",date),null);
  assert.match(validate({...q,origin:"XYZ"}),/時區/);
});
