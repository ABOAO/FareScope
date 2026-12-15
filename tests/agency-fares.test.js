"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const agency = require("../assets/agency-fares");

const query = { origin: "TPE", destination: "NRT", departure: "2027-02-20", returnDate: "2027-02-25",
  adults: 2, cabin: "economy", direct: false };
const byId = id => agency.agencies.find(item => item.id === id);

// Shortened from a FunTime result list read on 2026-12-15.
function funBox({ price = 14437, shown = price.toLocaleString("en-US"), go = "2027-02-20_TPE_NRT_JX804",
  back = "2027-02-25_NRT_TPE_JX805", path = "TPE@NRT===NRT@TPE@@@JX===JX@@@EC===EC", adt = 2, airline = "星宇航空",
  goRow = ["15:00", "3小時0分鐘", "19:00", ""], backRow = ["20:10", "4小時10分鐘", "23:20", ""], via = ["", ""] } = {}) {
  const row = (name, [from, span, to, next], stop) =>
    `<div class="flight_row ${name} top"> <div class="flight_cell from">${from}</div> <div class="flight_cell arrow"><span>${span}</span></div> ` +
    `<div class="flight_cell to">${to}${next}</div> </div> <div class="flight_row ${name} bottom"> <div class="flight_cell from">` +
    `<span>X</span></div> <div class="flight_cell arrow">${stop}</div> <div class="flight_cell to"><span>Y</span></div> </div>`;
  return `<div class='result_box x' data-price='${price}'> <div class="fly_box"> <div class="fly_airline clearfix"><div>` +
    `<img src='images/airline/JX.png?v6' title='${airline}' alt='${airline}'><br/>${airline}</div></div> <div class="fly_content">` +
    `<div class="flight_table">${row("GO", goRow, via[0])}${row("BACK", backRow, via[1])}</div></div> <div class="fly_right">` +
    `<div class="fly_price"><span>含稅$</span>${shown}</div> <a href="result_oveticket.php?startdate=2027-02-20&amp;backdate=2027-02-25` +
    `&amp;path=${path}&amp;go_id=${go}&amp;back_id=${back}&amp;adt=${adt}&amp;chd=0" class="go_link" target="_blank"></a></div></div></div>`;
}
const funStop = { price: 14184, airline: "澳門航空", go: "2027-02-20_TPE_NRT_NX621@NX862", back: "2027-02-25_NRT_TPE_NX861@NX616",
  path: "TPE@MFM@NRT===NRT@MFM@TPE@@@NX@NX===NX@NX@@@EC@EC===EC@EC", via: ["轉機1次 MFM", "轉機1次 MFM"],
  goRow: ["21:30", "16小時0分鐘", "14:30", "<span>(跨日)</span>"], backRow: ["15:30", "28小時40分鐘", "19:10", "<span>(跨日)</span>"] };
const banner = "<div class='to_oh_2'><div class=\"fly_airline\"><img title='酷航'></div><div class=\"flight_row GO top\">" +
  "<div class=\"flight_cell from\">14:25</div></div><div class=\"fly_price\">總價$8,803 不含托運行李</div></div>";
const funDone = (body, status = "DONE", st = "2027-02-20", ed = "2027-02-25") => body +
  `<div id="search_date" data-date_st="${st}"  data-date_ed="${ed}"  data-route="" data-token='361E9650B1E9B06CECA46417B47D2293' data-status='${status}'></div>`;

test("FunTime 以每人含稅價乘以人數，兩程機場、日期、人數、艙等全部相符才採用", () => {
  const html = funDone(funBox() + banner + funBox(funStop) +
    funBox({ adt: 1 }) + funBox({ path: "TPE@NRT===NRT@TPE@@@JX===JX@@@EC===BS" }) + funBox({ shown: "14,999" }) +
    funBox({ go: "2027-02-21_TPE_NRT_JX804" }) + funBox({ back: "2027-02-25_HND_TPE_JX805" }) +
    funBox({ path: "TPE@NRT===HND@TPE@@@JX===JX@@@EC===EC" }));
  const offers = byId("funtime").parse(query, html);
  assert.deepEqual(offers.map(o => [o.airline, o.price, o.outboundStops, o.returnStops, o.stops, o.duration,
    o.departureTime, o.returnTime, o.carrierCodes, o.taxes]), [
    ["星宇航空", 28874, 0, 0, 0, 180, "2027-02-20 15:00", "2027-02-25 20:10", ["JX"], "含稅"],
    ["澳門航空", 28368, 1, 1, 1, 960, "2027-02-20 21:30", "2027-02-25 15:30", ["NX"], "含稅"]
  ]);
  assert.match(offers[0].details, /^去程 2027-02-20 JX804 15:00 TPE → 19:00 NRT · 3 小時 · 直飛\n回程 2027-02-25 JX805 20:10/);
  assert.match(offers[1].details, /NX621\/NX862 21:30 TPE → 14:30\(\+1\) NRT · 16 小時 · 轉機1次 MFM/);
  assert.match(offers[1].details, /每人含稅價 NT\$14,184，此為 2 位成人的總價/);
});

test("FunTime 輪詢到 DONE 才回傳，條件改變、阻擋頁和不支援的出發地都不採用", async () => {
  const calls = [];
  const replies = [funDone("", "WAIT"), "\n", funDone(funBox(), "RUN"), funDone(funBox() + funBox(funStop))];
  const fetchImpl = async (url, init) => {
    calls.push(url);
    assert.equal(init.redirect, "error");
    return new Response(replies.shift());
  };
  const { setTimeout: realTimeout } = globalThis;
  globalThis.setTimeout = fn => realTimeout(fn, 0);
  try {
    const found = await agency.search(query, { fetchImpl, only: ["funtime"] });
    assert.deepEqual(found.sources, [{ name: "FunTime 趣旅行", status: "ok", count: 2 }]);
    assert.ok(found.offers.every(o => o.seller === "FunTime 趣旅行" && o.adults === 2 && o.cabin === "經濟艙" &&
      o.origin === "TPE" && o.destination === "NRT"));
    const first = new URL(calls[0]);
    assert.equal(first.origin + first.pathname, "https://www.funtime.com.tw/oveticket/ajax_search_v5.php");
    assert.deepEqual(["bfrom_city", "city", "adt", "bclass", "forward[]"].map(k => first.searchParams.get(k)), ["TY", "TYO_NRT", "2", "EC", "none"]);
    assert.equal(new URL(calls[1]).searchParams.get("token_type"), "empty");
    assert.equal(new URL(calls[3]).searchParams.get("token_type"), "wait");

    const moved = await agency.search(query, { only: ["funtime"],
      fetchImpl: async () => new Response(funDone(funBox(), "DONE", "2027-02-21")) });
    assert.equal(moved.sources[0].status, "error");
    const refused = await agency.search(query, { only: ["funtime"],
      fetchImpl: async () => new Response("<title>Just a moment...</title>", { status: 403 }) });
    assert.deepEqual(refused.sources, [{ name: "FunTime 趣旅行", status: "blocked", count: 0 }]);
    const elsewhere = await agency.search({ ...query, origin: "HND", destination: "TPE" }, { only: ["funtime"], fetchImpl: assert.fail });
    assert.equal(elsewhere.sources[0].status, "unsupported");
  } finally {
    globalThis.setTimeout = realTimeout;
  }
});

// Shortened from an 易飛 ezfly query answered on 2026-12-15.
const ezSeg = (from, to, date, time, arrDate, arrTime, block, code, number, extra = {}) => ({ DEPT_AIRPORT_CODE: from,
  ARR_AIRPORT_CODE: to, DEP_DATE: date, DEP_TIME: time, ARR_DATE: arrDate, ARR_TIME: arrTime, FLIGHT_TIME: block, AIRLINE: code,
  AIRLINE_NAME: { NX: "澳門航空", TR: "酷航", SL: "泰國獅子航空" }[code], FLIGHT_NUMBER: number, SERVICE_CLASS: "Economy",
  ADT_Baggage: code === "NX" ? "1件共32公斤" : "30公斤", ...extra });
const ezPack = ({ total = 29400, ticket = 8072, tax = 6628, type = "WAIR", out, back }) => ({ GRAND_TOTAL_PRICE: total,
  PACKAGE_TYPE: type, PRICE: [{ PAX_TYPE: "ADULT", TKT_PRICE: ticket, TAX: tax }],
  LEG: [...out.map(list => ({ LEG_GROUP: 1, SEGMENT_LIST: list })), ...back.map(list => ({ LEG_GROUP: 2, SEGMENT_LIST: list }))] });
const nxOut = [ezSeg("TPE", "MFM", "20270220", "2130", "20270220", "2325", "115", "NX", "621"),
  ezSeg("MFM", "NRT", "20270221", "0930", "20270221", "1430", "240", "NX", "862")];
const nxBack = [ezSeg("NRT", "MFM", "20270225", "1530", "20270225", "2005", "335", "NX", "861"),
  ezSeg("MFM", "TPE", "20270226", "0800", "20270226", "0935", "95", "NX", "632")];
const trOut = [ezSeg("TPE", "NRT", "20270220", "1425", "20270220", "1830", "185", "TR", "874")];
const slBack = [ezSeg("NRT", "TPE", "20270225", "1725", "20270225", "2035", "250", "SL", "395")];
const trBack = [ezSeg("NRT", "TPE", "20270225", "1945", "20270225", "2250", "245", "TR", "875")];
const ezReply = packs => ({ RESPONSE_SUMMARY: { IsSuccess: true }, WAIRPACKAGE_LIST: packs });

test("易飛以套票總價配對同套票的去回程，人數、日期、機場、艙等與稅金不符者不採用", () => {
  const offers = byId("ezfly").parse(query, ezReply([
    ezPack({ out: [nxOut], back: [nxBack] }),
    ezPack({ total: 23366, ticket: 5683, tax: 6000, type: "WAIR,WAIR", out: [trOut], back: [slBack, trBack] }),
    ezPack({ total: 24000, ticket: 6000, tax: 6000, out: [trOut], back: [slBack] }),
    ezPack({ total: 20000, ticket: 6000, tax: 6000, out: [trOut], back: [trBack] }),
    ezPack({ total: 10000, ticket: 2000, tax: 3000, out: [[{ ...trOut[0], SERVICE_CLASS: "Business" }]], back: [trBack] }),
    ezPack({ total: 10000, ticket: 2000, tax: 3000, out: [[{ ...trOut[0], DEP_DATE: "20270221" }]], back: [trBack] }),
    ezPack({ total: 10000, ticket: 2000, tax: 3000, out: [trOut], back: [[{ ...trBack[0], DEPT_AIRPORT_CODE: "HND" }]] })
  ]));
  assert.deepEqual(offers.map(o => [o.price, o.airline, o.carrierCodes, o.outboundStops, o.returnStops, o.stops, o.duration,
    o.departureTime, o.returnTime, o.taxes]), [
    [29400, "澳門航空", ["NX"], 1, 1, 1, 960, "2027-02-20 21:30", "2027-02-25 15:30", "含稅"],
    [23366, "酷航、泰國獅子航空", ["TR", "SL"], 0, 0, 0, 185, "2027-02-20 14:25", "2027-02-25 17:25", "含稅"],
    [23366, "酷航", ["TR"], 0, 0, 0, 185, "2027-02-20 14:25", "2027-02-25 19:45", "含稅"]
  ]);
  assert.match(offers[0].details, /^去程 NX621\/NX862 21:30 TPE → NRT · 轉機 1 次\n回程 NX861\/NX632 15:30 NRT → TPE · 轉機 1 次\n/);
  assert.match(offers[1].details, /2 位成人票價加稅金的總價，每位成人託運行李：30公斤。去回程分開開票。$/);
  assert.doesNotMatch(offers[0].details, /分開開票/);
  assert.throws(() => byId("ezfly").parse(query, { RESPONSE_SUMMARY: { IsSuccess: false } }));
});

test("易飛送出一次查詢，回應的直飛與筆數限制由共用流程處理", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push([url, JSON.parse(init.body)]);
    return new Response(JSON.stringify(ezReply([ezPack({ out: [nxOut], back: [nxBack] }),
      ezPack({ total: 20000, ticket: 6000, tax: 4000, out: [trOut], back: [trBack] })])));
  };
  const found = await agency.search({ ...query, direct: true }, { fetchImpl, only: ["ezfly"] });
  assert.deepEqual(calls.map(([url, body]) => [url, body.SEARCHLEG.map(l => l.DepCityOrAirport + l.ArrCityOrAirport + l.SEARCHDEPDATE),
    body.ADULT, body.CABINCLASS]), [["https://ed.ezfly.com/ProdWAIR4/api/proxy/query", ["TPENRT20270220", "NRTTPE20270225"], 2, "ECONOMY"]]);
  assert.deepEqual(found.offers.map(o => [o.price, o.seller, o.origin, o.adults, o.cabin]), [[20000, "易飛旅遊 ezfly", "TPE", 2, "經濟艙"]]);
  assert.deepEqual(found.sources, [{ name: "易飛旅遊 ezfly", status: "ok", count: 1 }]);
  const many = ezReply(Array.from({ length: 45 }, (_, i) => ezPack({ total: 20000 + 2 * i, ticket: 6000 + i, tax: 4000,
    out: [[{ ...trOut[0], FLIGHT_NUMBER: String(800 + i) }]], back: [trBack] })).reverse());
  const capped = await agency.search(query, { fetchImpl: async () => new Response(JSON.stringify(many)), only: ["ezfly"] });
  assert.equal(capped.offers.length, 40);
  assert.equal(capped.offers[0].price, 20000);
  assert.equal(capped.offers.at(-1).price, 20078);
});

// Shortened from a LINE 旅遊 search answered on 2026-12-15.
const lineAirport = code => ({ airportCode: code });
const lineSeg = (from, to, code, name, number, cls = 1) => ({ departAirport: from, arriveAirport: to, marketingAirline: code,
  marketingAirlineName: name, flightNumber: number, ...(cls ? { clsType: cls } : {}) });
const lineItem = ({ total = 16304, agent = "iWoFly", out = [lineSeg("TPE", "NRT", "TR", "酷航", "874")],
  back = [lineSeg("NRT", "TPE", "MM", "樂桃航空", "627")], depart = "2027-02-20T14:25:00", ret = "2027-02-25T22:05:00", currency = "TWD" } = {}) =>
  ({ totalFare: total, sellCurrCode: currency, agentName: agent, departTime: depart, returnDepartTime: ret, segmentDuration: [185, 260],
    itineraryInfo: [out, back] });
const lineReply = (items, status = "UpdatesComplete", airports = ["TPE", "NRT", "NRT", "TPE"]) =>
  ({ success: true, data: { status, query: airports.map(lineAirport), items } });

test("LINE 旅遊採用所有乘客的總價和售票商，機場、日期、幣別或艙等不符者不採用，也不標示含稅", () => {
  const offers = byId("line").parse(query, lineReply([
    lineItem(),
    lineItem({ total: 30100, agent: "Trip.com", out: [lineSeg("TPE", "HKG", "CX", "國泰航空", "565"), lineSeg("HKG", "NRT", "CX", "國泰航空", "524", null)],
      back: [lineSeg("NRT", "TPE", "CX", "國泰航空", "451")], depart: "2027-02-20T08:15:00", ret: "2027-02-25T15:40:00" }),
    lineItem({ back: [lineSeg("HND", "TPE", "MM", "樂桃航空", "1027")] }),
    lineItem({ ret: "2027-02-26T22:05:00" }),
    lineItem({ currency: "USD" }),
    lineItem({ out: [lineSeg("TPE", "NRT", "TR", "酷航", "874", 3)] })
  ]));
  assert.deepEqual(offers.map(o => [o.price, o.airline, o.carrierCodes, o.outboundStops, o.returnStops, o.stops, o.duration,
    o.departureTime, o.returnTime, o.taxes]), [
    [16304, "酷航、樂桃航空", ["TR", "MM"], 0, 0, 0, 185, "2027-02-20 14:25", "2027-02-25 22:05", undefined],
    [30100, "國泰航空", ["CX"], 1, 0, 1, 185, "2027-02-20 08:15", "2027-02-25 15:40", undefined]
  ]);
  assert.match(offers[0].details, /^去程 TR874 14:25 TPE → NRT · 直飛\n回程 MM627 22:05 NRT → TPE · 直飛\nLINE 旅遊列出 2 位成人的總價，售票商為 iWoFly。未註明是否含稅/);
  assert.throws(() => byId("line").parse(query, lineReply([lineItem()], "UpdatesComplete", ["TPE", "NRT", "NRT", "TSA"])));
});

test("LINE 旅遊重複同一查詢直到更新完成，過程中的價格不採用", async () => {
  const bodies = [];
  const replies = [lineReply([lineItem({ total: 9000 })], "UpdatesPending"), lineReply([lineItem()])];
  const fetchImpl = async (url, init) => {
    bodies.push([url, init.body]);
    return new Response(JSON.stringify(replies.shift()));
  };
  const originalTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn) => originalTimeout(fn, 0);
  try {
    const found = await agency.search({ ...query, direct: true }, { fetchImpl, only: ["line"] });
    assert.deepEqual(found.offers.map(o => [o.price, o.seller]), [[16304, "LINE 旅遊"]]);
  } finally {
    globalThis.setTimeout = originalTimeout;
  }
  assert.equal(bodies.length, 2);
  assert.equal(bodies[0][1], bodies[1][1]);
  const body = JSON.parse(bodies[0][1]);
  assert.equal(bodies[0][0], "https://travel.line.me/content-api/flights/tickets:search");
  assert.deepEqual([body.numOfAdult, body.cabinClass, body.maxTransferCount, body.flightSegments.map(s => s.fromAirport + s.toAirport + s.departDate)],
    [2, 1, 0, ["TPENRT2027-02-20", "NRTTPE2027-02-25"]]);
  const refused = await agency.search(query, { fetchImpl: async () => new Response("<title>Just a moment...</title>", { status: 403 }), only: ["line"] });
  assert.deepEqual(refused.sources, [{ name: "LINE 旅遊", status: "blocked", count: 0 }]);
});

test("LINE 旅遊保留同頁較後面的航空公司，排除人數總價與航段時間矛盾的票卡", async () => {
  const rows = Array.from({ length: 50 }, (_, i) => lineItem({ total: 16000 + i }));
  const other = lineItem({ total: 18000, out: [lineSeg("TPE", "NRT", "BR", "長榮航空", "198")] });
  other.adtPaxFare = 9000;
  const wrongDate = lineItem();
  wrongDate.itineraryInfo[1][0].departDate = "2027-02-26T22:05:00";
  const items = [...rows, other, wrongDate, { ...other, adtPaxFare: 18000 }, lineItem({ depart: "2027-02-20T" })];
  const calls = [];
  const found = await agency.search(query, { only: ["line"], fetchImpl: async (url, init) => {
    calls.push(JSON.parse(init.body).pageSize);
    return Response.json(lineReply(items));
  } });
  assert.deepEqual(calls, [100]);
  assert.equal(found.offers.length, 51);
  assert.equal(found.offers.at(-1).carrierCodes[0], "BR");
});

test("易飛限流時不重試，仍保留 LINE 旅遊的報價", async () => {
  const calls = [];
  const found = await agency.search(query, { only: ["ezfly", "line"], fetchImpl: async url => {
    calls.push(new URL(url).hostname);
    return url.includes("ezfly") ? new Response("", { status: 429 }) : Response.json(lineReply([lineItem()]));
  } });
  assert.deepEqual(calls.sort(), ["ed.ezfly.com", "travel.line.me"]);
  assert.deepEqual(found.sources.map(s => s.status), ["limited", "ok"]);
  assert.deepEqual(found.offers.map(row => row.seller), ["LINE 旅遊"]);
});

// Shortened from a 可樂旅遊 MpQuery answer on 2026-12-15.
const colaItem = ({ total = 28832, each = 14416, from = "TPE", to = "NRT", at = "2027-02-20T14:25:00", stops = 0, flights = [["TR", "酷航", "TR874"]] } = {}) =>
  ({ Total_Price: total, Breakdown_Price: each, Segment_Content: { Departure_LocCode: from, Arrival_LocCode: to, Departure_DateTime: at,
    Transit_Count: stops, Segment_Time: 185, Flight_List: flights.map(([code, name, number]) => ({ Ticketing_Carrier: code,
      Ticketing_CarrierName: name, Carrier_Desc: number })) } });
const colaReply = (items, adults = 2, cls = "Y") => ({ Request_Details: { Service_Class: cls, Pax_Nos: { Adt_Count: adults, Chd_Count: 0, Inf_Count: 0 },
  Segment_List: [{ Departure_LocCode: "TPE", Arrival_LocCode: "NRT", Departure_Date: "2027/02/20" },
    { Departure_LocCode: "NRT", Arrival_LocCode: "TPE", Departure_Date: "2027/02/25" }] }, Item_Details: items });

test("可樂只列出去程，採用所有成人含稅的最低來回總價並標示回程待選", async () => {
  const offers = byId("colatour").parse(query, colaReply([
    colaItem(),
    colaItem({ total: 32000, each: 16000, stops: 1, at: "2027-02-20T07:30:00", flights: [["CX", "國泰航空", "CX565"], ["CX", "國泰航空", "CX524"]] }),
    colaItem({ total: 28000 }),
    colaItem({ to: "HND" }),
    colaItem({ at: "2027-02-21T14:25:00" })
  ]));
  assert.deepEqual(offers.map(o => [o.price, o.airline, o.carrierCodes, o.outboundOnly, o.outboundStops, o.stops, o.departureTime, o.taxes]), [
    [28832, "酷航", ["TR"], true, 0, null, "2027-02-20 14:25", "含稅"],
    [32000, "國泰航空", ["CX"], true, 1, null, "2027-02-20 07:30", "含稅"]
  ]);
  assert.match(offers[1].details, /^去程 2027-02-20 CX565\/CX524 07:30 TPE → NRT · 轉機 1 次\n可樂列出每人含稅 NT\$16,000 起，此為 2 位成人的來回總價。回程待選/);
  assert.throws(() => byId("colatour").parse(query, colaReply([colaItem()], 1)));
  assert.throws(() => byId("colatour").parse(query, colaReply([colaItem()], 2, "C")));
  assert.throws(() => byId("colatour").parse(query, { AlertMsg: "請重新註冊裝置" }));

  let sent;
  const found = await agency.search(query, { only: ["colatour"], fetchImpl: async (url, init) => {
    sent = [url, init.headers, JSON.parse(init.body)];
    return new Response(JSON.stringify(colaReply([colaItem()])));
  } });
  assert.equal(sent[0], "https://webapicmp.colatour.com.tw/AirTicket/v2/Products/MpQuery");
  assert.match(sent[1].Client_Request_Id, /^[0-9a-f-]{36}$/);
  assert.match(sent[1].Client_Request_Time, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3}$/);
  assert.deepEqual([sent[2].Service_Class, sent[2].Pax_Nos.Adt_Count, sent[2].Segment_List.map(s => s.Departure_Date)], ["Y", 2, ["2027/02/20", "2027/02/25"]]);
  assert.deepEqual(found.sources, [{ name: "可樂旅遊", status: "ok", count: 1 }]);
  // A direct return is never confirmed, so a direct-only search does not ask.
  const direct = await agency.search({ ...query, direct: true }, { only: ["colatour"], fetchImpl: () => assert.fail("no request") });
  assert.deepEqual(direct.sources, [{ name: "可樂旅遊", status: "direct", count: 0 }]);
  assert.equal(byId("colatour").browser, false);
});
