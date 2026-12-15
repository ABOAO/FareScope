"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { linkFor, sites } = require("../assets/sites");
const { extract } = require("../assets/visible-fares");
const { search, previewReturns } = require("../server/exact-fares");

const query = { origin: "TPE", destination: "NRT", departure: "2027-03-11", returnDate: "2027-03-19",
  adults: 2, cabin: "economy", direct: false };
const urlFor = (id, q = query) => linkFor(sites.find(site => site.id === id), q).url;
const mountainHeader = "成人2位、孩童0位\n來回，經濟艙 出發日期：2027-03-11\n回程日期：2027-03-19\n" +
  "選擇出發航班 TPE  NRT 共找到 127 筆航班\n以下所有乘客來回總價皆為「含稅價」";
const returnHeader = mountainHeader.replace("選擇出發航班 TPE  NRT", "選擇回程航班 NRT  TPE");
const out = "泰國獅子航空 [廉航]\nSL-394/ 經濟艙(N)\n12:10\nTPE 台灣桃園國際機場\n3 小時 15 分\n直飛\n" +
  "16:25\nNRT 成田國際機場\n登入享山富嶺點數\nNT$12,749\n共 NT$25,498\n選擇去程";
const selected = out.replace("選擇去程", "去程已選擇");
const back = "酷航 [廉航]\nTR-875/ 經濟艙(B)\n19:45\nNRT 成田國際機場\n4 小時 15 分\n直飛\n" +
  "23:00\nTPE 台灣桃園國際機場\n登入享山富嶺點數\n+NT$1,301\n每人 NT$14,050\n共 NT$28,100\n選擇回程";
const googleHeader = "航班搜尋 來回 2 經濟艙 臺北市 TPE 東京都 NRT 熱門去程航班 " +
  "依據價格和便利性排序2 位成人的價格 (含稅及其他費用)。 可能須支付額外費用和行李費用。 幣別TWD";
const googleRow = "下午5:15 – 晚上9:30 樂桃航空 3 小時 15 分鐘 TPE–NRT 直達 150 公斤 CO2e $20,040 來回票價";

function fixture(id, header, cards, href = urlFor(id)) {
  const node = (innerText, hidden = false) => ({ innerText, getClientRects: () => hidden ? [] : [{}] });
  return {
    location: { href }, title: "",
    get body() { throw Error("do not read account navigation or the whole document"); },
    querySelectorAll(selector) {
      if (selector.includes("captcha")) return [];
      if (selector === (id === "google" ? '[role="main"] li, main li' : ".flight-wrap")) {
        return cards.map(c => typeof c === "string" ? node(c) : node(c.hidden, true));
      }
      if (selector.includes(id === "google" ? '[role="search"]' : ".searched-info-summarize")) return [node(header)];
      throw Error("unexpected selector " + selector);
    }
  };
}

test("山富以每組回程的全體含稅總價配對，保留兩程航空與轉機數", () => {
  const doc = fixture("travel4u", returnHeader, [selected, back, { hidden: back }], urlFor("travel4u") + "&tracking=unused#unused");
  const { offers, sources } = extract({ ...query, direct: true }, doc);
  assert.deepEqual(sources, [{ name: "山富旅遊", status: "ok", count: 1 }]);
  const [offer] = offers;
  assert.equal(offer.price, 28100);
  assert.equal(offer.adults, 2);
  assert.equal(offer.cabin, "經濟艙");
  assert.equal(offer.duration, 195);
  assert.equal(offer.stops, 0);
  assert.equal(offer.returnTime, "2027-03-19 19:45");
  assert.equal(offer.airline, "泰國獅子航空、酷航");
  assert.deepEqual(offer.carrierCodes, ["SL", "TR"]);
  assert.equal(offer.url, urlFor("travel4u"));
  assert.match(offer.details, /SL-394.*\n.*TR-875/);
  assert.doesNotMatch(offer.details, /登入|點數/);
});

test("相同的票價卡只算一筆，班號不同時即使同價也各自保留", () => {
  const doc = fixture("travel4u", mountainHeader, [out, out, out.replace("SL-394", "SL-398")]);
  const { offers, sources } = extract(query, doc);
  assert.equal(offers.length, 2);
  assert.equal(sources[0].count, 2);
  assert.match(offers[1].details, /SL-398/);
});

test("轉機時保留已知航段，兩程中任一非直飛不得當作直飛來回", () => {
  const doc = fixture("travel4u", returnHeader, [selected, back.replace("直飛", "轉機1次\nKIX 關西國際機場")]);
  const [offer] = extract(query, doc).offers;
  assert.equal(offer.stops, 1);
  assert.equal(offer.returnStops, 1);
  assert.equal(offer.outboundStops, 0);
  assert.equal(offer.carrierCodes, undefined);
  assert.match(offer.details, /首段/);
  assert.deepEqual(extract({ ...query, direct: true }, doc).offers, []);
});

test("預覽只選第一個去程，航班號不誤取日期，回程按鈕只等待顯示", async () => {
  const initial = extract(query, fixture("travel4u", mountainHeader, [out, out.replace("SL-394", "SL-398")]));
  const paired = fixture("travel4u", returnHeader, [selected, back.replace("28,100", "25,498")]);
  const actions = [];
  const page = {
    locator(selector) { assert.equal(selector, ".flight-wrap"); return this; },
    filter({ hasText }) { assert.match(out, hasText); return this; },
    first() { return this; },
    getByText(text) { return {
      click() { actions.push("choose " + text); },
      first() { return this; },
      waitFor() { actions.push("wait " + text); }
    }; },
    evaluate(fn, q) { return fn(q, paired); }
  };
  const result = await previewReturns(page, query, initial);
  assert.deepEqual(actions, ["choose 選擇去程", "wait 選擇回程"]);
  assert.equal(result.offers.length, 2);
  assert.equal(result.offers[0].stops, 0);
  assert.equal(result.offers[1].outboundOnly, true);
  assert.match(result.offers[1].details, /SL-398/);
});

test("山富僅有去程時保留來回總價，不宣稱已確定回程", () => {
  const { offers } = extract(query, fixture("travel4u", mountainHeader, [out]));
  assert.equal(offers[0].price, 25498);
  assert.equal(offers[0].outboundOnly, true);
  assert.equal(offers[0].outboundStops, 0);
  assert.equal(offers[0].stops, null);
  assert.equal(offers[0].returnStops, null);
  assert.match(offers[0].details, /回程待選/);
});

test("山富排除人數、日期、機場、艙等與稅費不符以及缺少總價的結果", () => {
  for (const header of [returnHeader.replace("成人2", "成人1"), returnHeader.replace("來回，經濟艙", "來回，商務艙"),
    returnHeader.replace("03-19", "03-20"), returnHeader.replace("03-11", "03-10"),
    returnHeader.replace("含稅價", "未稅價"), returnHeader.replace("NRT", "HND")]) {
    assert.deepEqual(extract(query, fixture("travel4u", header, [selected, back])).offers, []);
  }
  for (const altered of [back.replace("NRT", "HND"), back.replace("TPE", "TSA"), back.replace("經濟艙", "豪華經濟艙"),
    back.replace("共 NT$28,100", ""), back.replace("28,100", "28,10"), back + "\n混合艙等"]) {
    assert.deepEqual(extract(query, fixture("travel4u", returnHeader, [selected, altered])).offers, []);
  }
  for (const href of [urlFor("travel4u").replace("child=0", "child=1"), urlFor("travel4u") + "&adult=1",
    urlFor("travel4u").replace("cabin_class=2", "cabin_class=3"), urlFor("travel4u").replace("03-11", "03-10")]) {
    assert.deepEqual(extract(query, fixture("travel4u", returnHeader, [selected, back], href)).offers, []);
  }
});

test("Google 僅讀取可見來回票價，分開行銷航空和承運資訊，保留直飛未確認狀態", () => {
  const transfer = googleRow.replace("樂桃航空", "聯合航空承運方：SkyWest DBA United Express")
    .replace("直達", "轉機 1 次").replace("下午5:15", "中午12:15").replace("3 小時 15 分鐘", "14 小時");
  const doc = fixture("google", googleHeader, [googleRow, transfer, { hidden: googleRow }], urlFor("google") + "&tracking=unused");
  const { offers, sources } = extract({ ...query, expectedUrl: urlFor("google") }, doc);
  assert.deepEqual(sources, [{ name: "Google 航班", status: "ok", count: 2 }]);
  assert.equal(offers[0].url, urlFor("google"));
  assert.equal(offers[0].price, 20040);
  assert.equal(offers[0].duration, 195);
  assert.equal(offers[0].stops, null);
  assert.equal(offers[0].outboundOnly, true);
  assert.equal(offers[0].outboundStops, 0);
  assert.equal(offers[1].airline, "聯合航空");
  assert.equal(offers[1].duration, 840);
  assert.equal(offers[1].outboundStops, 1);
  assert.match(offers[1].details, /SkyWest/);
  const direct = { ...query, direct: true };
  assert.equal(extract(direct, fixture("google", googleHeader, [googleRow, transfer], urlFor("google", direct))).offers.length, 1);
});

test("Google 日期與機場必須和查詢相符，外幣、未稅、非來回及人數不合都排除", () => {
  const doc = fixture("google", googleHeader, [googleRow]);
  for (const change of [{ origin: "TSA" }, { destination: "HND" }, { returnDate: "2028-03-19" },
    { departure: "2027-03-12" }, { adults: 1 }, { cabin: "first" }, { expectedUrl: urlFor("google", { ...query, adults: 1 }) }]) {
    assert.deepEqual(extract({ ...query, ...change }, doc).offers, []);
  }
  for (const header of [googleHeader.replace("TWD", "USD"), googleHeader.replace("含稅", "未稅"),
    googleHeader.replace("2 位成人", "1 位成人"), googleHeader.replace("經濟艙", "商務艙")]) {
    assert.deepEqual(extract(query, fixture("google", header, [googleRow])).offers, []);
  }
  for (const row of [googleRow.replace("來回", "單程"), googleRow.replace("$", "US$"),
    googleRow.replace("TPE–NRT", "TPE–HND"), googleRow + " 混艙"]) {
    assert.deepEqual(extract(query, fixture("google", googleHeader, [row])).offers, []);
  }
});

test("範圍僅限公開搜尋頁，驗證頁不擷取，結果可以重複讀取", () => {
  assert.deepEqual(extract(query, fixture("google", googleHeader, [googleRow], "https://example.org/")), { offers: [], sources: [] });
  const doc = fixture("travel4u", mountainHeader, []);
  assert.equal(extract(query, doc).sources[0].status, "empty");
  doc.title = "驗證碼";
  assert.deepEqual(extract(query, doc).sources, [{ name: "山富旅遊", status: "blocked", count: 0 }]);
});

// Trip.com and ezTravel cards are read through a few named child nodes.
function cardsPage(id, headers, cards, href = urlFor(id)) {
  const shown = (innerText = "") => ({ innerText, getClientRects: () => [{}] });
  const attr = value => ({ getAttribute: () => value });
  const list = id === "trip" ? '[data-testid^="u-flight-card-"]' : "li.flight-list-item";
  const top = id === "trip" ? '[data-testid="trip_info_area"], .new-m-main-tit__content'
    : ".list-main-title, .list-main-desc, .passenger-select .search-term__content, .cabin-select";
  const card = c => ({
    innerText: c.text || "", getClientRects: () => [{}],
    querySelector(selector) {
      if (selector === '.flight-info[role="group"]') return c.label ? attr(c.label) : null;
      if (selector === ".flight-single-head") return c.head ? shown(c.head) : null;
      if (selector === ".flight-transfer .icon-arrow-direct") return c.direct ? {} : null;
      throw Error("unexpected card selector " + selector);
    },
    querySelectorAll(selector) {
      if (selector === ".flight-info-airline [aria-label]") return (c.airlines || []).map(attr);
      if (selector === ".flt-card-airline-logo img") return (c.logos || []).map(attr);
      if (selector === ".airline-popover li") return (c.flights || []).map(shown);
      throw Error("unexpected card selector " + selector);
    }
  });
  return {
    location: { href }, title: "",
    get body() { throw Error("do not read account navigation or the whole document"); },
    querySelectorAll(selector) {
      if (selector.includes("captcha")) return [];
      if (selector === list) return cards.map(card);
      if (selector === top) return headers.map(shown);
      throw Error("unexpected selector " + selector);
    }
  };
}
const tripHeaders = ["2 成人 · 經濟艙", "1. 前往東京"];
const tripLabel = (time, total, date = "2027-03-11") => "航班於 " + date + " " + time + ":00 從 臺灣桃園國際機場 T1 出發，" +
  "並於 " + date + " 18:30:00 抵達 成田國際機場 T1。\n此為飛行時間 3 小時 5 分 的直飛航班\n來回價格：TWD" + total;
const tripDirect = {
  text: "最低價直飛 託運行李 2 x 23 公斤 - 20% CO2e 酷航 14:25 TPE T1 3 小時 5 分 直飛 18:30 NRT T1 TWD8,556 折扣票價 來回 選取",
  label: tripLabel("14:25", "17,112"), airlines: ["酷航 "], logos: ["https://pic.tripcdn.com/airline/tr.webp"]
};
const tripStop = {
  text: "美國聯合航空 11:10 TPE T2 15 小時 20 分 舊金山停留 2 小時 10 分 10:30 NRT T1 TWD24,480 來回 選取",
  label: "航班於 2027-03-11 11:10:00 從 臺灣桃園國際機場 T2 出發，並於 2027-03-12 10:30:00 抵達 成田國際機場 T1。\n" +
    "飛行時間為 2 小時 10 分鐘，含${2}中轉的 舊金山\n來回價格：TWD48,960",
  airlines: ["美國聯合航空"], logos: ["https://pic.tripcdn.com/airline/ua.webp"]
};

test("Trip.com 以卡片標示的全體來回總價核對每人票價，只確認去程", () => {
  const doc = cardsPage("trip", tripHeaders, [tripDirect, tripStop,
    { ...tripDirect, label: tripLabel("14:25", "8,556") },
    { ...tripDirect, label: tripLabel("14:25", "17,112", "2027-03-12") },
    { ...tripDirect, label: tripLabel("09:00", "17,112") },
    {}]);
  const { offers, sources } = extract(query, doc);
  assert.deepEqual(sources, [{ name: "Trip.com", status: "ok", count: 2 }]);
  assert.deepEqual(offers.map(o => [o.airline, o.price, o.outboundStops, o.duration, o.departureTime, o.carrierCodes]), [
    ["酷航", 17112, 0, 185, "2027-03-11 14:25", ["TR"]],
    ["美國聯合航空", 48960, 1, 920, "2027-03-11 11:10", ["UA"]]
  ]);
  assert.ok(offers.every(o => o.outboundOnly && o.stops === null && o.returnStops === null && o.taxes === undefined &&
    o.seller === "Trip.com" && o.url === urlFor("trip")));
  assert.match(offers[0].details, /託運行李 2 x 23 公斤/);
  assert.match(offers[0].details, /未註明是否含稅/);
  assert.deepEqual(extract({ ...query, direct: true }, cardsPage("trip", tripHeaders, [tripDirect, tripStop],
    urlFor("trip", { ...query, direct: true }))).offers.map(o => o.airline), ["酷航"]);
});

test("Trip.com 人數、艙等、日期不符或出現驗證頁時不讀取", () => {
  for (const headers of [["1 成人 · 經濟艙", "1. 前往東京"], ["2 成人 · 商務艙", "1. 前往東京"], ["2 成人 · 經濟艙"]]) {
    assert.equal(extract(query, cardsPage("trip", headers, [tripDirect])).sources[0].status, "empty");
  }
  const moved = urlFor("trip").replace("ddate=2027-03-11", "ddate=2027-03-12");
  assert.equal(extract(query, cardsPage("trip", tripHeaders, [tripDirect], moved)).sources[0].status, "empty");
  const doc = cardsPage("trip", tripHeaders, [tripDirect]);
  doc.title = "Challenge Validation";
  assert.deepEqual(extract(query, doc).sources, [{ name: "Trip.com", status: "blocked", count: 0 }]);
});

const ezHeaders = ["去程:2027年03月11日桃園國際機場(TPE) 成田機場(NRT) 共找到43筆航班",
  "以下皆為當地時間（24小時制），價格為每人均價。", "2 成人 · 0 孩童 · 0 嬰兒", "經濟艙"];
const ezDirect = { head: "酷航 14:25 TPE 18:30 NRT 3h5m 航班資訊 TWD8,536起 來回含稅價 選擇", direct: true,
  flights: ["酷航TR874"] };
const ezStop = { head: "美國聯合航空 23:20 TPET2 轉機1次 08:09 NRTT1 7h49m 航班資訊 TWD25,442起 來回含稅價 選擇",
  flights: ["美國聯合航空UA852", "美國聯合航空UA2179"] };

test("易遊網以每人含稅均價乘以人數，保留班號、航空公司代碼與轉機次數", () => {
  const { offers, sources } = extract(query, cardsPage("eztravel", ezHeaders, [ezDirect, ezStop, { text: "會員優惠" },
    { ...ezDirect, direct: false }]));
  assert.deepEqual(sources, [{ name: "易遊網 ezTravel", status: "ok", count: 3 }]);
  assert.deepEqual(offers.map(o => [o.airline, o.price, o.outboundStops, o.duration, o.departureTime, o.carrierCodes]), [
    ["酷航", 17072, 0, 185, "2027-03-11 14:25", ["TR"]],
    ["美國聯合航空", 50884, 1, 469, "2027-03-11 23:20", ["UA"]],
    ["酷航", 17072, null, 185, "2027-03-11 14:25", ["TR"]]
  ]);
  assert.ok(offers.every(o => o.outboundOnly && o.taxes === "含稅" && o.seller === "易遊網 ezTravel" &&
    o.url === urlFor("eztravel")));
  assert.match(offers[1].details, /UA852\/UA2179/);
  assert.match(offers[0].details, /每人均價 NT\$8,536 起（含稅）/);
});

test("易遊網頁首人數、日期、機場或每人均價說明不符時不讀取", () => {
  const swap = (i, text) => ezHeaders.map((h, j) => j === i ? text : h);
  for (const headers of [swap(0, ezHeaders[0].replace("03月11日", "03月12日")), swap(0, ezHeaders[0].replace("(NRT)", "(HND)")),
    swap(1, "以下皆為當地時間（24小時制）。"), swap(2, "1 成人 · 0 孩童 · 0 嬰兒"), swap(3, "商務艙")]) {
    assert.equal(extract(query, cardsPage("eztravel", headers, [ezDirect])).sources[0].status, "empty");
  }
  const moved = urlFor("eztravel").replace("adults=2", "adults=3");
  assert.equal(extract(query, cardsPage("eztravel", ezHeaders, [ezDirect], moved)).sources[0].status, "empty");
  const doc = cardsPage("eztravel", ezHeaders, [ezDirect]);
  doc.title = "Request unsuccessful. Incapsula incident ID";
  assert.equal(extract(query, doc).sources[0].status, "blocked");
});

test("可單獨執行山富，任一站失敗不丟棄其他來源，離線測試不開 Chrome", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push(url);
    assert.equal(options.credentials, "omit");
    if (url === urlFor("travel4u")) return fixture("travel4u", returnHeader, [selected, back], url);
    throw Error("offline");
  };
  const single = await search(query, { fetchImpl, providers: ["travel4u", "travel4u", "unsupported"] });
  assert.deepEqual(calls, [urlFor("travel4u")]);
  assert.equal(single.offers.length, 1);
  const both = await search(query, { fetchImpl });
  assert.deepEqual(both.sources, [...single.sources, { name: "Google 航班", status: "error", count: 0 }]);
  assert.deepEqual(both.offers, single.offers);
  const invalid = await search({ ...query, adults: 0 }, { fetchImpl });
  assert.ok(invalid.sources.every(item => item.status === "unsupported"));
  await assert.rejects(search(query, { fetchImpl, signal: AbortSignal.abort() }), { name: "AbortError" });
  assert.equal(calls.length, 3);
});

// Lion Travel cards were read in Chrome on 2026-12-15. The card's hidden
// flight details carry each leg's start date and flight numbers.
function lionPage(cards, { href = urlFor("lion"), fields = ["", "", "2027/03/11", "2027/03/19", "共2人， 經濟艙", ""],
  heading = ["雄獅首頁 > 國際機票 > 搜尋結果頁", "來回", "1"], done = true } = {}) {
  const shown = (innerText = "") => ({ innerText, getClientRects: () => [{}] });
  const block = ([start, flights]) => ({
    querySelector(selector) {
      if (selector === '[class*="segmentInfo--"] span') return { textContent: start };
      throw Error("unexpected block selector " + selector);
    },
    querySelectorAll(selector) {
      if (selector === '[class*="airportInfo--"] span') return flights.map(textContent => ({ textContent }));
      throw Error("unexpected block selector " + selector);
    }
  });
  const card = c => ({
    innerText: c.text, getClientRects: () => [{}],
    querySelectorAll(selector) {
      if (selector === '[class*="flightDetails--"]') return c.legs.map(block);
      throw Error("unexpected card selector " + selector);
    }
  });
  return {
    location: { href: href + "&Platform=APP" }, title: "台北-東京機票｜2026即時比價預訂｜雄獅旅遊",
    get body() { throw Error("do not read account navigation or the whole document"); },
    querySelector(selector) {
      if (selector === ".progress-bar__inner.complete") return done ? {} : null;
      throw Error("unexpected selector " + selector);
    },
    querySelectorAll(selector) {
      if (selector.includes("captcha")) return [];
      if (selector === ".breadcrumb, li.active") return heading.map(shown);
      if (selector === ".inputSkin_group_content input") return fields.map(value => ({ value, getClientRects: () => [{}] }));
      if (selector === ".flightCard") return cards.map(card);
      throw Error("unexpected selector " + selector);
    }
  };
}
const lionDirect = {
  text: "最省時最低價 13:30 TPE 桃園機場 3h 17:30 NRT 東京成田機場 20:25 NRT 東京成田機場 4h 23:25 TPE 桃園機場 " +
    "台灣虎航 廉價航空 TWD10,920 大人來回含稅價 航班資訊 票價規定 立即訂位",
  legs: [["03/11(四) 13:30", ["台灣虎航 IT202"]], ["03/19(五) 20:25", ["台灣虎航 IT203"]]]
};
const lionStop = {
  text: "08:10 TPE 桃園機場 7h20m 轉機1次,更換航廈 17:30 NRT 東京成田機場 16:00 NRT 東京成田機場 6h 轉機1次 21:00 TPE 桃園機場 " +
    "國泰航空 TWD24,480 大人來回含稅價 航班資訊 票價規定 立即訂位",
  legs: [["03/11(四) 08:10", ["國泰航空 CX565", "國泰航空 CX524"]], ["03/19(五) 16:00", ["國泰航空 CX527", "國泰航空 CX474"]]]
};

test("雄獅以每位成人含稅來回價乘以人數，兩程日期、時間、班號和轉機都從票卡讀取", () => {
  const { offers, sources } = extract(query, lionPage([lionDirect, lionStop,
    { ...lionDirect, legs: [["03/12(五) 13:30", ["台灣虎航 IT202"]], lionDirect.legs[1]] },
    { ...lionDirect, text: lionDirect.text.replace("17:30 NRT", "17:30 HND").replace("20:25 NRT", "20:25 HND") },
    { ...lionDirect, legs: [lionDirect.legs[0], ["03/19(五) 20:25", ["台灣虎航"]]] },
    { ...lionDirect, legs: [lionDirect.legs[0]] }]));
  assert.deepEqual(sources, [{ name: "雄獅旅遊", status: "ok", count: 2 }]);
  assert.deepEqual(offers.map(o => [o.airline, o.price, o.outboundStops, o.returnStops, o.stops, o.duration,
    o.departureTime, o.returnTime, o.carrierCodes, o.taxes, o.outboundOnly]), [
    ["台灣虎航", 21840, 0, 0, 0, 180, "2027-03-11 13:30", "2027-03-19 20:25", ["IT"], "含稅", undefined],
    ["國泰航空", 48960, 1, 1, 1, 440, "2027-03-11 08:10", "2027-03-19 16:00", ["CX"], "含稅", undefined]
  ]);
  assert.ok(offers.every(o => o.seller === "雄獅旅遊" && o.url === urlFor("lion")));
  assert.equal(offers[1].details, "去程 2027-03-11 CX565/CX524 08:10 TPE → 17:30 NRT · 7 小時 20 分 · 轉機 1 次\n" +
    "回程 2027-03-19 CX527/CX474 16:00 NRT → 21:00 TPE · 6 小時 · 轉機 1 次\n" +
    "雄獅列出每位成人來回含稅價 NT$24,480，此為 2 位成人的總價。行李與票價規定請至原站確認。");
  assert.deepEqual(extract({ ...query, direct: true }, lionPage([lionDirect, lionStop],
    { href: urlFor("lion", { ...query, direct: true }) })).offers.map(o => o.price), [21840]);
});

test("雄獅仍在查詢、人數艙等日期不符或網址被改動時不讀取", () => {
  assert.equal(extract(query, lionPage([lionDirect], { done: false })).sources[0].status, "empty");
  for (const fields of [["2027/03/11", "2027/03/19", "共3人， 經濟艙"], ["2027/03/11", "2027/03/19", "共2人， 商務艙"],
    ["2027/03/12", "2027/03/19", "共2人， 經濟艙"]]) {
    assert.equal(extract(query, lionPage([lionDirect], { fields })).sources[0].status, "empty");
  }
  assert.equal(extract(query, lionPage([lionDirect], { heading: ["單程"] })).sources[0].status, "empty");
  assert.equal(extract(query, lionPage([lionDirect], { href: urlFor("lion").replace("Adt=2", "Adt=3") })).sources[0].status, "empty");
  const doc = lionPage([lionDirect]);
  doc.title = "Just a moment...";
  assert.equal(extract(query, doc).sources[0].status, "blocked");
});
