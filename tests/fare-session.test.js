"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { combine, recent, remember } = require("../assets/fare-session");
const { sites, linkFor } = require("../assets/sites");
const { cabins } = require("../assets/fares");

const now = Date.parse("2095-12-20T02:00:00Z");
const minute = 60_000;
const query = Object.freeze({
  origin: "TPE", destination: "SEA", departure: "2095-12-28", returnDate: "2096-01-01",
  adults: 1, cabin: "economy", direct: false
});

function tab() {
  const entries = new Map();
  return {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    dump: () => [...entries.values()].join("")
  };
}

function offer(overrides = {}, q = query) {
  return Object.freeze({
    origin: q.origin, destination: q.destination, departure: q.departure, returnDate: q.returnDate,
    cabin: cabins[q.cabin], adults: q.adults, airline: "達美航空", seller: "山富旅遊", kind: "exact",
    details: "去回程票價", price: 23500, stops: 0, duration: 658, taxes: "含稅",
    readAt: new Date(now).toISOString(), url: "https://invalid.example/ignored?tracking=do-not-save",
    ...overrides
  });
}

test("查價只在同分頁與同一組七項查詢條件重現，支援切換後再回來", () => {
  const storage = tab();
  remember(storage, query, [offer()], now);
  assert.deepEqual(recent(tab(), query, now), []);
  for (const change of [
    { origin: "TSA" }, { destination: "LAX" }, { departure: "2095-12-29" },
    { returnDate: "2096-01-02" }, { adults: 2 }, { cabin: "business" }, { direct: true }
  ]) {
    assert.deepEqual(recent(storage, { ...query, ...change }, now), []);
  }
  const other = { ...query, returnDate: "2096-01-02", adults: 2 };
  remember(storage, other, [offer({ price: 50000 }, other)], now + 1);
  assert.deepEqual(recent(storage, query, now + 2).map(o => o.price), [23500]);
  assert.deepEqual(recent(storage, other, now + 2).map(o => o.price), [50000]);
});

test("只保留最近六組行程，重新整理同一組不另占名額", () => {
  const storage = tab();
  const trips = Array.from({ length: 7 }, (_, i) => ({ ...query, adults: i + 1 }));
  for (const [index, trip] of trips.slice(0, 6).entries()) {
    remember(storage, trip, [offer({}, trip)], now + index);
  }
  remember(storage, trips[0], [offer({ price: 24900 })], now + 10);
  remember(storage, trips[6], [offer({}, trips[6])], now + 11);
  assert.deepEqual(recent(storage, trips[1], now + 12), []);
  assert.equal(recent(storage, trips[0], now + 12)[0].price, 24900);
  for (const trip of trips.slice(2)) assert.equal(recent(storage, trip, now + 12).length, 1);
});

test("逐筆依 readAt 計算十分鐘效期，重存不延長，拒收未來或無效時間", () => {
  const storage = tab();
  const at = offset => new Date(now + offset).toISOString();
  remember(storage, query, [
    offer({ readAt: at(-9 * minute), price: 20100 }), offer({ readAt: at(-10 * minute), price: 20200 }),
    offer({ readAt: at(1), price: 20300 }), offer({ readAt: "no date", price: 20400 }), offer()
  ], now);
  const valid = recent(storage, query, now);
  assert.deepEqual(valid.map(o => o.price), [20100, 23500]);
  remember(storage, query, valid, now + minute - 1);
  assert.deepEqual(recent(storage, query, now + minute).map(o => o.price), [23500]);
  assert.equal(recent(storage, query, now + 10 * minute - 1).length, 1);
  assert.deepEqual(recent(storage, query, now + 10 * minute), []);
  assert.deepEqual(recent(storage, query, now - 10 * minute), []);
});

test("五個公開來源可復原，查票網址重建，手動登記、貼上、合作 API 和公開快照不進快取", () => {
  const storage = tab();
  const ids = ["travel4u", "google", "jal", "starlux", "cathay"];
  const allowed = ids.map(id => sites.find(site => site.id === id));
  const valid = allowed.map((site, i) => offer({ seller: site.name, kind: i < 2 ? "exact" : "portal" }));
  const rejected = [
    offer({ kind: "manual", details: "手填測試" }),
    offer({ kind: "manual", pasted: true, details: "自行貼上測試" }),
    offer({ kind: "skyscanner", details: "合作一" }), offer({ kind: "serpapi", details: "合作二" }),
    offer({ kind: "reference", searched: true, details: "封存報價" }),
    offer({ seller: "未連接來源" })
  ];
  remember(storage, query, [...valid, ...rejected], now);
  assert.doesNotMatch(storage.dump(), /https?:|do-not-save|手填測試|自行貼上測試|合作一|合作二|封存報價|未連接來源/);
  const items = recent(storage, query, now);
  assert.deepEqual(items.map(o => o.seller), allowed.map(site => site.name));
  assert.deepEqual(items.map(o => o.url), allowed.map(site => linkFor(site, query).url));
  items[0].price = 1;
  assert.equal(recent(storage, query, now)[0].price, 23500);
  assert.match(valid[0].url, /do-not-save/);
});

test("錯誤機場、日期、人數、艙等、票價或無法確定來回直飛的紀錄不覆蓋有效票價", () => {
  const storage = tab();
  const direct = { ...query, direct: true };
  remember(storage, direct, [offer()], now);
  const invalid = [
    { origin: "TSA" }, { destination: "LAX" }, { departure: "2095-12-29" }, { returnDate: "2096-01-02" },
    { adults: 2 }, { cabin: "商務艙" }, { price: "23456" }, { price: -1 }, { price: NaN },
    { stops: 1 }, { stops: null, outboundOnly: true, outboundStops: 0 }, { airline: null }, { details: null }
  ].map(change => offer(change));
  remember(storage, direct, invalid, now + 1);
  remember(storage, direct, [], now + 2);
  assert.deepEqual(recent(storage, direct, now + 3).map(o => o.price), [23500]);
});

test("拒收來源類別不符或帶有貼上標記的紀錄，額外個資與來源網址不寫入也不從舊資料讀出", () => {
  const storage = tab();
  const extras = { email: "private@example.test", notes: "額外備註", rawText: "複製頁面", payload: { name: "旅客" } };
  const row = offer({ ...extras, carrierCodes: ["DL", "其他", extras], departureTime: "2095-12-28 10:55" });
  remember(storage, query, [
    row, offer({ seller: "星宇航空", details: "錯誤來源類別" }),
    offer({ seller: "Google 航班", kind: "portal", details: "錯誤來源類別" }),
    offer({ pasted: true, details: "自行貼上內容" })
  ], now);
  assert.doesNotMatch(storage.dump(), /private|額外備註|複製頁面|旅客|其他|錯誤來源類別|自行貼上內容|do-not-save/);
  const [entry] = JSON.parse(storage.dump());
  assert.equal(entry.offers.length, 1);
  const oldStorage = { getItem: () => JSON.stringify([{ ...entry, offers: [row, offer({ pasted: true })] }]) };
  const restored = recent(oldStorage, query, now);
  assert.equal(restored.length, 1);
  assert.deepEqual(restored[0].carrierCodes, ["DL"]);
  assert.equal(restored[0].departureTime, row.departureTime);
  assert.doesNotMatch(JSON.stringify(restored), /private|額外備註|複製頁面|旅客|其他|do-not-save/);
});

test("同批相同報價只保留最新讀取時間，不合併同額不同班次或回程待選價", () => {
  const storage = tab();
  const older = offer({ readAt: new Date(now - minute).toISOString() });
  const newer = offer({ url: "https://invalid.example/another", debug: "discard" });
  const flight = offer({ details: "同價另一班" });
  const outbound = offer({ outboundOnly: true, stops: null, outboundStops: 0 });
  remember(storage, query, [older, newer, older, flight, outbound, flight], now);
  const restored = recent(storage, query, now + 9 * minute);
  assert.equal(restored.length, 3);
  assert.equal(restored[0].readAt, newer.readAt);
  assert.equal(restored[1].details, flight.details);
  assert.equal(restored[2].outboundOnly, true);
  assert.equal(restored[2].stops, null);
});

test("合併只取代同站、同條件與同回程狀態的舊批次，保留不同航班及其他來源", () => {
  const paired = offer();
  const previous = offer({ price: 22100, outboundOnly: true, stops: null });
  const next = offer({ price: 22300, outboundOnly: true, stops: null });
  const alternative = offer({ price: 25000, airline: "中華航空", outboundOnly: true, stops: null });
  const different = [
    { seller: "Google 航班" }, { origin: "TSA" }, { destination: "LAX" },
    { departure: "2095-12-29" }, { returnDate: "2096-01-02" }, { adults: 2 }, { cabin: "商務艙" }
  ].map(change => offer({ ...previous, ...change }));
  const older = Object.freeze([paired, previous, ...different]);
  const newer = Object.freeze([next, alternative]);
  const merged = combine(older, newer);
  assert.deepEqual(merged, [next, alternative, paired, ...different]);
  assert.deepEqual(combine(merged, newer), merged);
  assert.deepEqual(combine(older, []), older);

  // The app combines before saving. A subsequent outbound-only refresh
  // must not displace an already paired itinerary on this tab.
  const storage = tab();
  remember(storage, query, merged, now);
  assert.deepEqual(recent(storage, query, now).map(o => o.price), [22300, 25000, 23500, 22100]);
  const updatedPair = offer({ price: 24000 });
  const final = combine(merged, [updatedPair]);
  assert.ok(!final.includes(paired) && final.includes(updatedPair) && final.includes(next));
});

test("儲存空間停用、已滿或內容受損時保留正常查價能力", () => {
  const fail = () => { throw new Error("storage unavailable"); };
  for (const storage of [
    null, undefined, { getItem: fail, setItem: fail },
    { getItem: () => "invalid JSON", setItem: fail },
    { getItem: () => "{}", setItem: fail },
    { getItem: () => "[null,{}]", setItem: fail }
  ]) {
    assert.deepEqual(recent(storage, query, now), []);
    assert.doesNotThrow(() => remember(storage, query, [offer()], now));
  }
});

test("切換直飛選項時只沿用可以確認雙程直飛的票價", () => {
  const { available } = require("../assets/fare-session");
  const storage = tab();
  remember(storage, query, [offer(), offer({ stops: 1 }), offer({ stops: null, outboundOnly: true })], now);
  const direct = { ...query, direct: true };
  const rows = available(storage, direct, now);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].stops, 0);
  assert.deepEqual(available(storage, { ...direct, adults: 2 }, now), []);
  assert.deepEqual(available(storage, direct, now + 10 * minute), []);
});
