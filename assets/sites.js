"use strict";

// Public search links only. Opening a link never creates an offer in FareScope.
(() => {
  const fares = typeof module === "undefined" ? globalThis.Fares : require("./fares.js");
  const { airports } = typeof module === "undefined" ? globalThis.FareAirports : require("./airports.js");
  const group = (category, rows) => rows.map(([id, name, url, carrierCode]) =>
    ({ id, name, category, url, ...(carrierCode ? { carrierCode } : {}) }));
  const sites = [
    ...group("台灣旅行社", [
      ["eztravel", "易遊網 ezTravel", "https://flight.eztravel.com.tw/"],
      ["lion", "雄獅旅遊", "https://flight.liontravel.com/"],
      ["travel4u", "山富旅遊", "https://www.travel4u.com.tw/flight/"],
      ["lifetour", "五福旅遊", "https://flights.lifetour.com.tw/search"],
      ["ezfly", "易飛旅遊 ezfly", "https://ea.ezfly.com/ProdWAIR3/Search"],
      ["startravel", "燦星旅遊", "https://flights.startravel.com.tw/list"],
      ["besttour", "喜鴻假期", "https://flight.besttour.com.tw/"],
      ["settour", "東南旅遊", "https://flight.settour.com.tw/index.html"],
      ["xotours", "台灣新聯華假期", "https://xotourstaiwan.com/flight-booking"],
      ["colatour", "可樂旅遊", "https://www.colatour.com.tw/webDM/Portal/AirTicket/default.html"],
      ["everfun", "長汎假期", "https://www.everfuntravel.com/flight"],
      ["ggogo", "吉帝旅遊", "https://airticket.ggogo.com/GgogoBFM/Index.aspx"],
      ["ftstour", "良友旅行社", "https://www.ftstour.com.tw/home/ticketcenter/"]
    ]),
    ...group("比價平台", [
      ["google", "Google 航班", "https://www.google.com/travel/flights?hl=zh-TW&gl=TW&curr=TWD"],
      ["flightlist", "FlightList", "https://www.flightlist.io/zh-tw/"],
      ["funtime", "FunTime 趣旅行", "https://www.funtime.com.tw/oveticket/"],
      ["kayak", "KAYAK", "https://www.tw.kayak.com/flights/"],
      ["skyscanner", "Skyscanner", "https://www.skyscanner.com.tw/flights"],
      ["gocarry", "GoCarry 機票雷達", "https://cheapfly.gocarry.tw/snapshots"],
      ["backpackers", "背包客棧", "https://www.backpackers.com.tw/forum/airfare.php"],
      ["line", "LINE 旅遊", "https://travel.line.me/flights"],
      ["wego", "Wego 與我旅遊", "https://www.wego.tw/"],
      ["soar", "SOAR 旅行情報", "https://soar.com.tw/"],
      ["farethai", "FareThai", "https://farethai.com/flights/"],
      ["flicket", "Flicket", "https://www.flicket.me/zh/"]
    ]),
    ...group("國際訂票", [
      ["trip", "Trip.com", "https://tw.trip.com/flights/"],
      ["expedia", "Expedia 智遊網", "https://www.expedia.com.tw/Flights"],
      ["klook", "Klook 客路", "https://www.klook.com/zh-TW/flights/"],
      ["agoda", "Agoda", "https://www.agoda.com/zh-tw/flights"],
      ["traveloka", "Traveloka", "https://www.traveloka.com/zh-tw/flight"],
      ["airasia", "AirAsia MOVE", "https://www.airasia.com/zh/tw/"],
      ["kiwi", "Kiwi.com", "https://www.kiwi.com/tw/"],
      ["airpaz", "Airpaz", "https://www.airpaz.com/zh-tw"]
    ]),
    ...group("航空公司", [
      ["china-airlines", "中華航空", "https://flights.china-airlines.com/zh-tw/flights", "CI"],
      ["evaair", "長榮航空", "https://flights.evaair.com/zh-tw/", "BR"],
      ["starlux", "星宇航空", "https://www.starlux-airlines.com/flights/zh-tw/", "JX"],
      ["tigerair", "台灣虎航", "https://booking.tigerairtw.com/", "IT"],
      ["mandarin", "華信航空", "https://www.mandarin-airlines.com/b2c/bookingnpurchase", "AE"],
      ["uniair", "立榮航空", "https://www.uniair.com.tw/rwd/B2C/booking/ubk_search.aspx", "B7"],
      ["dailyair", "德安航空", "https://www.dailyair.com.tw/Dailyair/Page/", "DA"],
      ["jal", "日本航空 JAL", "https://www.jal.co.jp/flights/zh-tw/", "JL"],
      ["ana", "全日空 ANA", "https://www.ana.co.jp/plan-book/zh-tw/", "NH"],
      ["peach", "樂桃航空", "https://booking.flypeach.com/tw", "MM"],
      ["jetstar", "捷星日本航空", "https://www.jetstar.com/tw/zh/home", "GK"],
      ["koreanair", "大韓航空", "https://www.koreanair.com/flights/zh-tw/", "KE"],
      ["asiana", "韓亞航空", "https://flyasiana.com/I/TW/ZH/RevenueRegistTravel.do", "OZ"],
      ["jeju", "濟州航空", "https://www.jejuair.net/zh-tw/main/base/index.do", "7C"],
      ["cathay", "國泰航空", "https://flights.cathaypacific.com/destinations/zh_TW/", "CX"],
      ["hkexpress", "香港快運", "https://www.hkexpress.com/zh/flights", "UO"],
      ["hongkongairlines", "香港航空", "https://www.hongkongairlines.com/zh_TW/homepage", "HX"],
      ["airmacau", "澳門航空", "https://www.airmacau.com.mo/index.tw.html", "NX"],
      ["airchina", "中國國際航空", "https://www.airchina.com.tw/", "CA"],
      ["ceair", "中國東方航空", "https://tw.ceair.com/", "MU"],
      ["csair", "中國南方航空", "https://www.csair.com/tw/tc/", "CZ"],
      ["xiamenair", "廈門航空", "https://www.xiamenair.com/tw-tw/", "MF"],
      ["scoot", "酷航", "https://www.flyscoot.com/flights/en-sg/", "TR"],
      ["singapore", "新加坡航空", "https://www.singaporeair.com/zh_TW/tw/home", "SQ"],
      ["malaysia", "馬來西亞航空", "https://www.malaysiaairlines.com/tw/zh_tw/home.html", "MH"],
      ["thai", "泰國航空", "https://www.thaiairways.com/flights/zh-tw/", "TG"],
      ["vietnam", "越南航空", "https://www.vietnamairlines.com/en-tw/", "VN"],
      ["vietjet", "越捷航空", "https://www.vietjetair.com/zh-tw", "VJ"],
      ["pal", "菲律賓航空", "https://flights.philippineairlines.com/zh-tw/", "PR"],
      ["cebu", "宿霧太平洋航空", "https://www.cebupacificair.com/", "5J"],
      ["united", "聯合航空", "https://www.united.com/zh-hant/tw/book-flight/united-reservations/", "UA"],
      ["delta", "達美航空", "https://www.delta.com/", "DL"],
      ["aircanada", "加拿大航空", "https://www.aircanada.com/zh-tw/", "AC"],
      ["emirates", "阿聯酋航空", "https://www.emirates.com/tw/chinese/book/", "EK"],
      ["klm", "荷蘭皇家航空", "https://www.klm.com.tw/", "KL"]
    ])
  ];

  // Mix providers that accept round-trip searches in the collapsed directory.
  const featured = [
    "eztravel", "lion", "trip", "google", "funtime", "kayak",
    "settour", "travel4u", "expedia", "lifetour", "startravel", "skyscanner"
  ];
  const rank = new Map(featured.map((id, index) => [id, index]));
  sites.sort((a, b) => (rank.get(a.id) ?? featured.length) - (rank.get(b.id) ?? featured.length));

  // State and city names belong to the airport picker. The forms below need
  // country codes and sometimes an IATA metropolitan area instead of a city name.
  const countries = {
    JP: "NRT HND KIX ITM OKA CTS FUK NGO SDJ KOJ KMJ ISG HIJ TAK OKJ HKD KMI TOY",
    KR: "ICN GMP PUS CJU TAE", HK: "HKG", MO: "MFM",
    CN: "PVG SHA PEK PKX CAN SZX XMN CTU TFU CKG HGH NKG FOC WUH WUX CSX TAO XIY NGB CGO WNZ",
    TH: "BKK DMK CNX HKT USM", SG: "SIN", MY: "KUL BKI PEN JHB", VN: "HAN SGN DAD CXR PQC",
    PH: "MNL CEB CRK DVO", ID: "DPS CGK", AU: "SYD MEL BNE PER", NZ: "AKL CHC",
    IN: "DEL", KH: "KTI", MM: "RGN", PW: "ROR", PF: "PPT",
    CA: "YVR YYZ YUL", GB: "LHR LGW", FR: "CDG ORY", NL: "AMS", DE: "FRA MUC BER",
    AT: "VIE", IT: "MXP FCO", AE: "DXB AUH", TR: "IST", CZ: "PRG", ES: "MAD BCN",
    CH: "ZRH", HU: "BUD", GR: "ATH"
  };
  const country = new Map(Object.entries(countries).flatMap(([key, codes]) =>
    codes.split(" ").map(code => [code, key])));
  for (const airport of airports) country.set(airport.code, airport.country);
  const cities = {
    TSA: "TPE", NRT: "TYO", HND: "TYO", KIX: "OSA", ITM: "OSA", CTS: "SPK",
    ICN: "SEL", GMP: "SEL", DMK: "BKK", PVG: "SHA", PKX: "BJS", PEK: "BJS", TFU: "CTU",
    JFK: "NYC", EWR: "NYC", LGA: "NYC", ORD: "CHI", MDW: "CHI", IAD: "WAS", DCA: "WAS",
    IAH: "HOU", DTW: "DTT", DAL: "DFW", MCO: "ORL", YYZ: "YTO", YUL: "YMQ",
    LHR: "LON", LGW: "LON", CDG: "PAR", ORY: "PAR", MXP: "MIL", FCO: "ROM", CGK: "JKT"
  };
  const funTimeOrigins = { TPE: "TY", TSA: "TP", RMQ: "TC", TNN: "TN", KHH: "HS" };
  const compact = date => date.replaceAll("-", "");
  const dayFirst = date => date.split("-").reverse().join("/");

  // Website codes are not interchangeable, even when the labels match.
  const cabins = (economy, premium_economy, business, first) =>
    ({ economy, premium_economy, business, first });
  const cabinCodes = {
    google: cabins(1, 2, 3, 4),
    line: cabins(1, 2, 3, 4),
    skyscanner: cabins("economy", "premiumeconomy", "business", "first"),
    kayak: cabins("economy", "premium", "business", "first"),
    expedia: cabins("economy", "premium", "business", "first"),
    travel4u: cabins(2, 3, 1, 0),
    eztravel: cabins("tourist", "seniortourist", "business", "first"),
    trip: cabins("y", "s", "c", "f"),
    lion: cabins(1, 2, 3, 4),
    lifetour: cabins(5, 4, 3, 1),
    settour: cabins("Y", "W", "C", "F"),
    startravel: cabins(5, 4, 3, 1),
    besttour: cabins("M", "W", "C", "F"),
    ezfly: cabins(1, 2, 3, 4),
    funtime: cabins("EC", "PE", "BS", "FR")
  };

  // The airlines' public PROS search panels accept the same parameters but
  // use different cabin menus. Include a cabin label only for a distinct choice.
  const panelCabins = {
    economy: "ECONOMY", premium_economy: "PREMIUM_ECONOMY", business: "BUSINESS", first: "FIRST"
  };
  const panelClasses = {
    CI: ["economy", "premium_economy", "business"],
    BR: ["economy", "premium_economy", "business"],
    JX: Object.keys(panelCabins),
    CX: Object.keys(panelCabins),
    JL: ["economy", "premium_economy", "business"],
    NH: Object.keys(panelCabins),
    KE: ["economy", "business"],
    PR: ["premium_economy", "business"],
    VN: ["economy", "premium_economy"],
    TR: ["economy"],
    UO: [], AC: [], TG: []
  };
  // The two fare calendars use airport pairs; their dates may differ from
  // those requested. Domestic and Tigerair routes come from booking menus.
  const publishedRoutes = {
    soar: {
      TPE: "AMS BKK CDG CNX CTS DAD DMK DPS FUK HKG ICN KIX KUL LAX LHR MEL MFM NGO NRT OKA PUS SFO SGN SIN SYD",
      TSA: "GMP HND", KHH: "ICN KIX NRT PUS", RMQ: "HKG ICN"
    },
    farethai: {
      TPE: "BKK CNX HKT HKG NRT KIX OKA ICN DAD SGN SIN FUK CTS PUS HAN DPS MNL PQC MFM CEB PVG SZX TFU PEK AMS LAX FRA SYD LHR CDG MXP JFK YVR SFO MAD PER ZRH BCN MUC",
      KHH: "BKK NRT KIX", RMQ: "BKK"
    },
    tigerair: {
      TPE: "NRT HND KIX OKJ YGJ KCZ FUK HSG KMI OIT NGO KMQ SDJ AXT HNA FKS KIJ CTS HKD OKA ISG ICN PUS CJU DAD",
      KHH: "NRT HND KIX OKJ FUK KMJ NGO KMQ SDJ CTS OKA ISG GMP CJU DAD",
      RMQ: "NGO OKA CJU", TNN: "KMJ OKA"
    },
    uniair: {
      TSA: "KNH MZG LZN MFK HUN TTT", RMQ: "KNH MZG LZN", CYI: "KNH MZG", TNN: "KNH MZG", KHH: "KNH MZG",
      HUN: "TSA", TTT: "TSA", KNH: "TSA RMQ CYI TNN KHH MZG", MZG: "TSA RMQ CYI TNN KHH KNH",
      LZN: "TSA RMQ", MFK: "TSA"
    }
  };

  // Google Flights' public search URL contains a base64url-encoded protobuf.
  // Each adult is a separate passenger entry (field 8). Cabin is field 9.
  function googleTrip(origin, destination, departure, returnDate, direct, adults, cabinCode) {
    const ascii = text => Array.from(text, char => char.charCodeAt(0));
    const airport = code => [7, 8, 1, 18, 3, ...ascii(code)];
    const leg = (from, to, date) => {
      const bytes = [18, 10, ...ascii(date), ...(direct ? [40, 0] : []), 106, ...airport(from), 114, ...airport(to)];
      return [26, bytes.length, ...bytes];
    };
    const passengers = Array(adults).fill([64, 1]).flat();
    const bytes = [8, 28, 16, 2, ...leg(origin, destination, departure), ...leg(destination, origin, returnDate),
      ...passengers, 72, cabinCode, 112, 1, 152, 1, 1];
    return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  }

  function linkFor(site, query) {
    const manual = { url: site.url, fields: [] };
    if (fares.validate(query, "")) return manual;
    const { origin, destination, departure, returnDate, direct, adults = 1, cabin = "economy" } = query;
    const cabinCode = cabinCodes[site.id]?.[cabin];
    const from = cities[origin] || origin;
    const to = cities[destination] || destination;
    const fromCountry = country.get(origin);
    const toCountry = country.get(destination);
    const route = ["航線", "日期", "人數", "艙等"];
    const byCity = ["城市", "日期", "人數", "艙等"];
    const filtered = (fields, label = "直飛") => direct ? [...fields, label] : fields;
    const build = (path, params, fields = route) => {
      const url = new URL(path, site.url);
      url.search = new URLSearchParams(params);
      return { url: url.href, fields };
    };

    switch (site.id) {
      case "google":
        return build("/travel/flights/search", {
          tfs: googleTrip(origin, destination, departure, returnDate, direct, adults, cabinCode),
          hl: "zh-TW", gl: "TW", curr: "TWD"
        }, filtered(route));
      case "line": {
        if (!fromCountry || !toCountry || from === to) return manual;
        // LINE uses UTC midnight timestamps but renders each date in the
        // visitor's timezone. Pick the UTC midnight within each local day.
        const stamp = day => Math.ceil(Date.parse(day + "T00:00:00") / 86400000) * 86400000;
        const leg = (a, b, day) => [
          ["departureAirports", a], ["departureCities", cities[a] || a], ["departureDates", stamp(day)],
          ["arrivalAirports", b], ["arrivalCities", cities[b] || b]
        ];
        return build("/flights/list", [
          ["roundType", 1], ["cabinClass", cabinCode], ["numOfAdult", adults],
          ["numOfChildren", 0], ["numOfBaby", 0], ["linePointsRebateOnly", 0],
          ...(direct ? [["maxTransferCount", 0]] : []),
          ...leg(origin, destination, departure), ...leg(destination, origin, returnDate)
        ], filtered(route, "直飛含中停"));
      }
      case "skyscanner":
        return build(`/transport/flights/${origin}/${destination}/${compact(departure)}/${compact(returnDate)}`, {
          currency: "TWD", locale: "zh-TW", market: "TW", cabinclass: cabinCode, adultsv2: adults
        });
      case "kayak": {
        const seat = cabin === "economy" ? "" : "/" + cabinCode;
        const party = adults === 1 ? "" : `/${adults}adults`;
        return build(`/flights/${origin}-${destination}/${departure}/${returnDate}${seat}${party}`,
          direct ? { sort: "price_a", fs: "stops=0" } : { sort: "price_a" }, filtered(route));
      }
      case "wego":
        // The results route used by Wego's own search form, cheapest first.
        return build(`/flights/searches/${origin}-${destination}-${departure}:${destination}-${origin}-${returnDate}` +
          `/${cabin}/${adults}a:0c:0i`, { sort: "price", order: "asc" });
      case "gocarry":
        return build("/snapshots", {
          trip_mode: "roundtrip", origin, destination, dep_from: departure, ret_to: returnDate,
          ...(adults <= 8 ? { passengers: adults } : {}), ...(direct ? { direct_only: 1 } : {}),
          date_flex_days: 0, sort: "price_asc"
        }, filtered(adults <= 8 ? ["航線", "日期", "人數"] : ["航線", "日期"]));
      case "expedia":
        return build("/Flights-Search", {
          trip: "roundtrip", mode: "search", passengers: `adults:${adults}`, options: `cabinclass:${cabinCode}`,
          leg1: `from:${origin},to:${destination},departure:${departure}TANYT`,
          leg2: `from:${destination},to:${origin},departure:${returnDate}TANYT`
        });
      case "travel4u":
        return build("/flight/search/", {
          adult: adults, arr_location_codes: destination, arr_location_types: 1, cabin_class: cabinCode, child: 0,
          dep_dates: departure, dep_location_codes: origin, dep_location_types: 1, return_date: returnDate, trip: 2
        });
      case "xotours":
        return build("/flight-booking", { origin, destination }, ["航線"]);
      case "tigerair": {
        const flights = publishedRoutes.tigerair;
        if (!flights[origin]?.split(" ").includes(destination) &&
            !flights[destination]?.split(" ").includes(origin)) return manual;
        return build(site.url, {
          adult: adults, children: 0, departureDate: departure, infant: 0, languageCode: "zh-tw",
          outbound: `${origin}-${destination}`, inbound: `${destination}-${origin}`, returnDate, type: "roundTrip"
        }, ["航線", "日期", "人數"]);
      }
      case "soar":
      case "farethai":
      case "uniair": {
        if (!publishedRoutes[site.id][origin]?.split(" ").includes(destination)) return manual;
        if (site.id === "uniair") return build(site.url, { DEP: origin, ARR: destination }, ["航線"]);
        const pair = `${origin}-${destination}`.toLowerCase();
        return build(site.id === "soar" ? `/routes/${pair}` : `/flights/${pair}/`, {}, ["航線"]);
      }
    }

    // Do not guess a city/country or send domestic trips to international forms.
    if (!fromCountry || !toCountry || from === to || fromCountry === toCountry) return manual;
    const code = site.carrierCode;
    if (panelClasses[code]) {
      if (code === "UO" && ![origin, destination].includes("HKG")) return manual;
      if (code === "TR" && ![origin, destination].includes("SIN") &&
          !([origin, destination].includes("TPE") && [origin, destination].some(x => ["NRT", "ICN"].includes(x)))) return manual;
      const exactCabin = panelClasses[code].includes(cabin);
      const fields = [code === "NH" ? "城市" : "航線", "日期", "人數"];
      if (exactCabin) fields.push("艙等");
      // Thai groups economy and premium, and business and first. Philippine
      // Airlines' economy filter applies only to its deals, not the booking form.
      const seat = code === "TG" ? (["business", "first"].includes(cabin) ? "BUSINESS" : "ECONOMY")
        : exactCabin || (code === "PR" && cabin === "economy") ? panelCabins[cabin] : null;
      return build(site.url, {
        em_o: origin, em_d: destination, em_jt: "ROUND_TRIP", em_dd: departure, em_rd: returnDate,
        em_pc: adults, ...(seat && { em_fc: seat })
      }, fields);
    }
    switch (site.id) {
      case "united":
        return build("/zh-hant/tw/fsr/choose-flights", {
          f: origin, t: destination, d: departure, r: returnDate, tt: 0, px: adults
        }, ["航線", "日期", "人數"]);
      case "jetstar":
        if (!([origin, destination].some(x => ["TPE", "KHH"].includes(x)) &&
              [origin, destination].some(x => ["NRT", "KIX"].includes(x)))) return manual;
        return build(site.url, { origin, destination, adults, "flight-type": 2 }, ["航線", "人數"]);
      case "eztravel":
        return build(`/tickets-roundtrip-${from}-${to}/`, {
          adults, children: 0, infants: 0, cabintype: cabinCode, airline: "", direct,
          dport: origin, aport: destination, outbounddate: dayFirst(departure), inbounddate: dayFirst(returnDate)
        }, filtered(route));
      case "trip":
        return build("/flights/showfarefirst", {
          dcity: from.toLowerCase(), acity: to.toLowerCase(), dairport: origin.toLowerCase(),
          aairport: destination.toLowerCase(), ddate: departure, rdate: returnDate,
          triptype: "rt", class: cabinCode, quantity: adults, adult: adults, child: 0, infant: 0, curr: "TWD"
        });
      case "lion":
        return build("/search", {
          Adt: adults, ArrCity1: to, ArrCity2: from, ArrCountry1: toCountry, ArrCountry2: fromCountry,
          Arrive1: destination, Arrive2: origin, Chd: 0, ClsType: cabinCode,
          DepCity1: from, DepCity2: to, DepCountry1: fromCountry, DepCountry2: toCountry,
          DepDate1: departure, DepDate2: returnDate, Depart1: origin, Depart2: destination,
          Inf: 0, NoTrans: direct ? "T" : "F", Rtow: 1
        }, filtered(route, "直飛含中停"));
      case "lifetour":
        return build("/Search", {
          trvaltype: 1, dep1: origin, arr1: destination, godate1: compact(departure),
          dep2: destination, arr2: origin, godate2: compact(returnDate), adt: adults, chd: 0, classcode: cabinCode, trans: !direct
        }, filtered(route, "直飛含中停"));
      case "settour":
        return build("/availableSearchV2", {
          adtCount: adults, chdCount: 0, pfpClass: cabinCode, directFlightOnly: direct, lccOnly: false,
          depDate: [compact(departure), compact(returnDate)].join(","), tripType: "RT",
          depAirportCode: `${origin},${destination}`, arrAirportCode: `${destination},${origin}`
        }, filtered(route));
      case "startravel":
        return build("/list", {
          Qbt: 1, CtyF1: from, CtyT1: to, CtyF2: to, CtyT2: from, Adt: adults,
          Dt1: compact(departure), Cab1: cabinCode, Dt2: compact(returnDate), Cab2: cabinCode
        }, byCity);
      case "besttour":
        return build("/search/", {
          segment_type: 2, adt_num: adults, chd_num: 0, inf_num: 0, booking_class: cabinCode, calendar: true,
          city_from: `${from},${to}`, city_to: `${to},${from}`, date: [departure, returnDate].join(",").replaceAll("-", "/"),
          direct_fly: direct
        }, filtered(byCity));
      case "ezfly":
        return build("/ProdWAIR3/SearchFS/", {
          TripWay: "RT", From: from, To: to, Date1: compact(departure), Date2: compact(returnDate),
          Class: cabinCode, Adt: adults, Chd: 0, Inf: 0, AL: "", research: true
        }, byCity);
      case "funtime": {
        const bfrom = funTimeOrigins[origin];
        if (!bfrom) return manual;
        const airport = ["NRT", "HND"].includes(destination);
        return build("/oveticket/result.php", {
          bfrom_city: bfrom, departure, backdate: returnDate, city: airport ? `${to}_${destination}` : to,
          type: "ROU", adt: adults, chd: 0, bclass: cabinCode, "forward[]": direct ? "NSTOP" : "none"
        }, filtered(airport ? route : byCity));
      }
      default:
        return manual;
    }
  }

  const api = { sites, linkFor };
  if (typeof module !== "undefined") module.exports = api;
  else globalThis.FareSites = api;
})();
