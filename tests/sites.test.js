"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { sites, linkFor } = require("../assets/sites");
const { airports } = require("../assets/airports");

const search = { origin: "TPE", destination: "NRT", departure: "2027-03-01", returnDate: "2027-03-15", direct: true };
const siteFor = id => sites.find(site => site.id === id);
const result = (id, change) => linkFor(siteFor(id), { ...search, ...change });
const url = (id, change) => new URL(result(id, change).url);
const params = (id, change) => url(id, change).searchParams;

test("the directory has distinct providers and never leaves the selected HTTPS site", () => {
  for (const key of ["id", "name", "url"]) {
    assert.equal(new Set(sites.map(site => site[key])).size, sites.length);
  }
  assert.deepEqual(new Set(sites.map(s => s.category)), new Set(["台灣旅行社", "國際訂票", "比價平台", "航空公司"]));
  for (const site of sites) {
    const homepage = new URL(site.url);
    assert.equal(homepage.protocol, "https:");
    for (const direct of [true, false]) {
      const link = result(site.id, { direct });
      assert.equal(new URL(link.url).origin, homepage.origin);
      if (!link.fields.length) assert.equal(link.url, site.url);
      if (!direct) assert.ok(!link.fields.some(field => field.includes("直飛")));
    }
  }
  assert.ok(sites.slice(0, 12).every(site => result(site.id).fields.includes("日期")));
});

test("invalid dates and airports produce only the provider's own landing page", () => {
  for (const site of sites) {
    for (const change of [
      { origin: "" }, { destination: "NRT?ref=x" }, { destination: "TPE" },
      { departure: "2027-02-29" }, { returnDate: "2027-02-27" },
      { adults: 0 }, { adults: -1 }, { adults: 10 }, { adults: 2.5 }, { adults: "2" },
      { cabin: "unknown" }, { cabin: "constructor" }, { cabin: null }
    ]) {
      assert.deepEqual(result(site.id, change), { url: site.url, fields: [] });
    }
  }
});

test("airport-specific queries preserve the actual terminals and return legs", () => {
  const route = { origin: "TSA", destination: "HND" };
  const ez = url("eztravel", route);
  assert.equal(ez.pathname, "/tickets-roundtrip-TPE-TYO/");
  assert.equal(ez.searchParams.get("dport"), "TSA");
  assert.equal(ez.searchParams.get("aport"), "HND");
  assert.equal(ez.searchParams.get("outbounddate"), "01/03/2027");
  assert.equal(ez.searchParams.get("inbounddate"), "15/03/2027");
  const lion = params("lion", route);
  assert.equal(lion.get("DepCountry1"), "TW");
  assert.equal(lion.get("DepCountry2"), "JP");
  assert.equal(lion.get("Depart2"), "HND");
  assert.equal(lion.get("Arrive2"), "TSA");
  assert.equal(lion.get("NoTrans"), "T");
  assert.equal(params("lion", { direct: false }).get("NoTrans"), "F");
  assert.deepEqual(result("lion").fields, ["航線", "日期", "人數", "艙等", "直飛含中停"]);
  assert.equal(params("trip", route).get("aairport"), "hnd");
  assert.equal(params("trip", route).get("acity"), "tyo");
  assert.equal(params("expedia", route).get("leg2"), "from:HND,to:TSA,departure:2027-03-15TANYT");
  const settour = params("settour", route);
  assert.equal(settour.get("arrAirportCode"), "HND,TSA");
  assert.equal(settour.get("depDate"), "20270301,20270315");
  assert.equal(params("lifetour").get("classcode"), "5");
  assert.equal(params("lifetour").get("trans"), "false");
  assert.equal(params("travel4u").get("return_date"), search.returnDate);
  assert.deepEqual(result("xotours").fields, ["航線"]);
});

test("city forms and unsupported routes never promise airport-level precision", () => {
  for (const id of ["startravel", "ezfly", "besttour"]) {
    assert.ok(result(id).fields.includes("城市"));
    assert.ok(!result(id).fields.includes("航線"));
  }
  assert.equal(params("startravel").get("CtyT1"), "TYO");
  assert.equal(params("startravel").get("Cab2"), "5");
  assert.equal(params("ezfly").get("Date2"), "20270315");
  assert.equal(params("besttour").get("date"), "2027/03/01,2027/03/15");
  assert.equal(params("besttour").get("direct_fly"), "true");
  for (const destination of ["MZG", "XYZ"]) {
    assert.deepEqual(result("lion", { destination }).fields, []);
    assert.deepEqual(result("eztravel", { destination }).fields, []);
    assert.ok(url("kayak", { destination }).pathname.includes(destination));
  }
  assert.equal(params("funtime", { origin: "KHH" }).get("bfrom_city"), "HS");
  assert.equal(params("funtime").get("city"), "TYO_NRT");
  assert.equal(params("funtime").get("forward[]"), "NSTOP");
  // Without forward[] the result page filters some cities to direct flights.
  assert.equal(params("funtime", { direct: false }).get("forward[]"), "none");
  assert.equal(params("funtime", { destination: "ICN" }).get("city"), "SEL");
});

test("verified comparison links use the right market, dates and stop filters", () => {
  assert.equal(url("kayak").pathname, "/flights/TPE-NRT/2027-03-01/2027-03-15");
  assert.equal(params("kayak").get("fs"), "stops=0");
  assert.equal(params("kayak", { direct: false }).has("fs"), false);
  assert.equal(url("skyscanner").pathname, "/transport/flights/TPE/NRT/20270301/20270315");
  assert.equal(params("skyscanner").get("currency"), "TWD");
  assert.deepEqual(result("skyscanner").fields, ["航線", "日期", "人數", "艙等"]);
  // This complete direct-flight payload was verified in Google Flights.
  assert.equal(params("google").get("tfs"),
    "CBwQAhogEgoyMDI3LTAzLTAxKABqBwgBEgNUUEVyBwgBEgNOUlQaIBIKMjAyNy0wMy0xNSgAagcIARIDTlJUcgcIARIDVFBFQAFIAXABmAEB");
  const roundtrip = params("google", { origin: "KHH", destination: "SIN", direct: false });
  assert.equal(roundtrip.get("curr"), "TWD");
  const decoded = Buffer.from(roundtrip.get("tfs"), "base64url").toString("latin1");
  assert.match(decoded, /2027-03-01.*KHH.*SIN.*2027-03-15.*SIN.*KHH/s);
  assert.ok(!decoded.includes("(\0"));
});

test("LINE round trips preserve both local dates, airport and city pairs, and optional direct filter", () => {
  const link = url("line", { destination: "SFO", returnDate: "2027-03-31" });
  const p = link.searchParams;
  assert.equal(link.pathname, "/flights/list");
  assert.equal(p.get("roundType"), "1");
  assert.equal(p.get("linePointsRebateOnly"), "0");
  assert.equal(p.get("maxTransferCount"), "0");
  assert.equal(params("line", { direct: false }).has("maxTransferCount"), false);
  assert.deepEqual(result("line").fields, ["航線", "日期", "人數", "艙等", "直飛含中停"]);
  assert.deepEqual(p.getAll("departureAirports"), ["TPE", "SFO"]);
  assert.deepEqual(p.getAll("arrivalAirports"), ["SFO", "TPE"]);
  const days = p.getAll("departureDates").map(value => new Date(Number(value)));
  assert.deepEqual(days.map(d => [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getUTCHours()]),
    [[2027, 3, 1, 0], [2027, 3, 31, 0]]);
  const tokyo = params("line", { origin: "TSA" });
  assert.deepEqual(tokyo.getAll("departureAirports"), ["TSA", "NRT"]);
  assert.deepEqual(tokyo.getAll("departureCities"), ["TPE", "TYO"]);
  assert.deepEqual(tokyo.getAll("arrivalCities"), ["TYO", "TPE"]);
  assert.deepEqual(result("line", { destination: "XYZ" }).fields, []);
});

test("GoCarry requests exact dates, with the direct filter only when selected", () => {
  assert.equal(url("gocarry").pathname, "/snapshots");
  assert.deepEqual(Object.fromEntries(params("gocarry")), {
    trip_mode: "roundtrip", origin: "TPE", destination: "NRT", dep_from: "2027-03-01",
    ret_to: "2027-03-15", passengers: "1", direct_only: "1", date_flex_days: "0", sort: "price_asc"
  });
  assert.equal(params("gocarry", { direct: false }).has("direct_only"), false);
  assert.deepEqual(result("gocarry", { direct: false }).fields, ["航線", "日期", "人數"]);
  assert.equal(params("gocarry", { adults: 8 }).get("passengers"), "8");
  assert.equal(params("gocarry", { adults: 9 }).has("passengers"), false);
  assert.deepEqual(result("gocarry", { adults: 9, cabin: "first" }).fields, ["航線", "日期", "直飛"]);
});

test("provider links use the requested number of adults and each site's cabin codes", () => {
  const cases = [
    ["lion", "Adt", "ClsType", "1 2 3 4"],
    ["line", "numOfAdult", "cabinClass", "1 2 3 4"],
    ["ezfly", "Adt", "Class", "1 2 3 4"],
    ["eztravel", "adults", "cabintype", "tourist seniortourist business first"],
    ["trip", "adult", "class", "y s c f"],
    ["settour", "adtCount", "pfpClass", "Y W C F"],
    ["startravel", "Adt", "Cab1", "5 4 3 1"],
    ["lifetour", "adt", "classcode", "5 4 3 1"],
    ["travel4u", "adult", "cabin_class", "2 3 1 0"],
    ["besttour", "adt_num", "booking_class", "M W C F"],
    ["funtime", "adt", "bclass", "EC PE BS FR"],
    ["skyscanner", "adultsv2", "cabinclass", "economy premiumeconomy business first"]
  ];
  const cabins = ["economy", "premium_economy", "business", "first"];
  for (const [index, cabin] of cabins.entries()) {
    for (const adults of [1, 2, 9]) {
      const change = { adults, cabin, destination: "LAX" };
      for (const [id, count, seat, classes] of cases) {
        const query = params(id, change);
        assert.equal(query.get(count), String(adults), id);
        assert.equal(query.get(seat), classes.split(" ")[index], id);
        if (id === "startravel") assert.equal(query.get("Cab2"), query.get("Cab1"));
        if (id === "trip") assert.equal(query.get("quantity"), String(adults));
      }
      const expedia = params("expedia", change);
      assert.equal(expedia.get("passengers"), "adults:" + adults);
      const seat = cabin === "premium_economy" ? "premium" : cabin;
      assert.equal(expedia.get("options"), "cabinclass:" + seat);
      assert.equal(url("kayak", change).pathname, "/flights/TPE-LAX/2027-03-01/2027-03-15" +
        (cabin === "economy" ? "" : "/" + seat) + (adults === 1 ? "" : "/" + adults + "adults"));
      assert.equal(url("wego", change).pathname,
        "/flights/searches/TPE-LAX-2027-03-01:LAX-TPE-2027-03-15/" + cabin + "/" + adults + "a:0c:0i");
      assert.deepEqual(Object.fromEntries(params("wego", change)), { sort: "price", order: "asc" });
      const google = Buffer.from(params("google", change).get("tfs"), "base64url");
      assert.equal(google.toString("latin1").match(/\x40\x01/g).length, adults);
      assert.ok(google.includes(Buffer.from([72, index + 1])));
      const complete = sites.filter(site => site.category !== "航空公司").filter(site => {
        const { fields } = result(site.id, change);
        return fields.includes("人數") && fields.includes("艙等");
      });
      assert.equal(complete.length, cases.length + 4);
    }
  }
  for (const site of sites) {
    assert.deepEqual(result(site.id), result(site.id, { adults: 1, cabin: "economy" }));
  }
});

test("each airline has one marketing code, other sites do not claim a carrier", () => {
  const airlines = sites.filter(s => s.category === "航空公司");
  assert.equal(airlines.length, 35);
  assert.equal(new Set(airlines.map(s => s.carrierCode)).size, airlines.length);
  for (const site of airlines) assert.match(site.carrierCode, /^[A-Z0-9]{2}$/);
  for (const site of sites.filter(s => s.category !== "航空公司")) assert.equal(site.carrierCode, undefined);
  assert.equal(siteFor("jetstar").carrierCode, "GK");
  assert.equal(siteFor("dailyair").carrierCode, "DA");
});

test("airline booking forms preserve the cross-year round trip with airline-specific cabin choices", () => {
  const trip = { destination: "LAX", departure: "2026-12-28", returnDate: "2027-01-01" };
  for (const id of ["china-airlines", "evaair", "starlux", "jal", "cathay", "koreanair", "vietnam"]) {
    assert.deepEqual(Object.fromEntries(params(id, trip)), {
      em_o: "TPE", em_d: "LAX", em_jt: "ROUND_TRIP", em_dd: "2026-12-28", em_rd: "2027-01-01",
      em_pc: "1", em_fc: "ECONOMY"
    }, id);
    assert.deepEqual(result(id, trip).fields, ["航線", "日期", "人數", "艙等"]);
  }
  for (const id of ["china-airlines", "evaair", "starlux", "cathay", "jal"]) {
    const change = { origin: "LAX", destination: "TPE", adults: 2, cabin: "premium_economy" };
    assert.equal(params(id, change).get("em_fc"), "PREMIUM_ECONOMY");
    assert.equal(params(id, change).get("em_o"), "LAX");
    assert.equal(params(id, change).get("em_pc"), "2");
    assert.equal(params(id, { ...change, cabin: "business" }).get("em_fc"), "BUSINESS");
  }
  for (const id of ["starlux", "ana", "cathay"]) {
    assert.equal(params(id, { cabin: "first" }).get("em_fc"), "FIRST");
  }
  assert.deepEqual(result("ana", trip).fields, ["城市", "日期", "人數", "艙等"]);
  for (const id of ["aircanada", "pal", "thai"]) {
    assert.deepEqual(result(id, trip).fields, ["航線", "日期", "人數"]);
  }
  for (const id of ["evaair", "china-airlines", "jal", "koreanair"]) {
    assert.equal(params(id, { cabin: "first" }).has("em_fc"), false);
    assert.deepEqual(result(id, { cabin: "first" }).fields, ["航線", "日期", "人數"]);
  }
  assert.deepEqual(Object.fromEntries(params("united", trip)), {
    f: "TPE", t: "LAX", d: "2026-12-28", r: "2027-01-01", tt: "0", px: "1"
  });
  assert.deepEqual(result("united", trip).fields, ["航線", "日期", "人數"]);
});

test("partial booking links and fare calendars only report fields they actually accept", () => {
  assert.deepEqual(Object.fromEntries(params("tigerair", { adults: 2 })), {
    adult: "2", children: "0", departureDate: "2027-03-01", infant: "0", languageCode: "zh-tw",
    outbound: "TPE-NRT", inbound: "NRT-TPE", returnDate: "2027-03-15", type: "roundTrip"
  });
  assert.deepEqual(result("tigerair", { cabin: "business" }).fields, ["航線", "日期", "人數"]);
  assert.equal(params("tigerair", { origin: "NRT", destination: "TPE" }).get("inbound"), "TPE-NRT");
  assert.equal(params("tigerair", { origin: "TNN", destination: "OKA" }).get("outbound"), "TNN-OKA");
  assert.deepEqual(Object.fromEntries(params("uniair", { origin: "TSA", destination: "KNH" })), { DEP: "TSA", ARR: "KNH" });
  assert.deepEqual(result("uniair", { origin: "LZN", destination: "TSA" }).fields, ["航線"]);
  assert.deepEqual(result("uniair", { origin: "KHH", destination: "LZN" }).fields, []);
  assert.equal(url("soar").pathname, "/routes/tpe-nrt");
  assert.equal(url("farethai").pathname, "/flights/tpe-nrt/");
  for (const id of ["soar", "farethai"]) {
    assert.deepEqual(result(id).fields, ["航線"]);
    assert.deepEqual(result(id, { origin: "LAX", destination: "TPE" }).fields, []);
  }
  assert.deepEqual(result("jetstar").fields, ["航線", "人數"]);
  assert.deepEqual(result("hkexpress", { destination: "HKG" }).fields, ["航線", "日期", "人數"]);
  for (const id of ["jetstar", "hkexpress", "scoot", "uniair", "tigerair"]) {
    assert.deepEqual(result(id, { destination: "LAX" }).fields, []);
  }
  for (const id of ["starlux", "evaair", "jal", "cathay", "united"]) {
    assert.deepEqual(result(id, { destination: "MZG" }).fields, []);
  }
});

test("airport countries work in both directions and preserve airport versus city distinctions", () => {
  const reverse = { origin: "JFK", destination: "TPE", adults: 2, cabin: "business" };
  const ez = url("eztravel", reverse);
  assert.equal(ez.pathname, "/tickets-roundtrip-NYC-TPE/");
  assert.equal(ez.searchParams.get("dport"), "JFK");
  assert.equal(ez.searchParams.get("aport"), "TPE");
  assert.equal(params("startravel", reverse).get("CtyF1"), "NYC");
  assert.equal(params("lion", reverse).get("Arrive2"), "JFK");
  assert.equal(params("trip", reverse).get("dairport"), "jfk");
  assert.equal(params("trip", { ...reverse, origin: "IAH" }).get("dcity"), "hou");
  assert.deepEqual(result("funtime", reverse).fields, []);
  assert.deepEqual(result("xotours", reverse).fields, ["航線"]);
  for (const { code, country } of airports) {
    const other = country === "TW" ? "LAX" : "TPE";
    const there = params("lion", { origin: other, destination: code });
    const back = params("lion", { origin: code, destination: other });
    assert.equal(there.get("ArrCountry1"), country, code);
    assert.equal(back.get("DepCountry1"), country, code);
    assert.equal(there.get("Arrive1"), code);
    assert.equal(back.get("Depart1"), code);
  }
});
