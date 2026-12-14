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
