"use strict";

// Public search links only. Opening a link never creates an offer in FareScope.
(() => {
  const fares = typeof module === "undefined" ? globalThis.Fares : require("./fares.js");
  const { airports } = typeof module === "undefined" ? globalThis.FareAirports : require("./airports.js");
  const group = (category, rows) => rows.map(([id, name, url]) => ({ id, name, category, url }));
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
      ["china-airlines", "中華航空", "https://www.china-airlines.com/tw/zh"],
      ["evaair", "長榮航空", "https://www.evaair.com/zh-tw/index.html"],
      ["starlux", "星宇航空", "https://www.starlux-airlines.com/zh-TW/booking/book-flight/search-a-flight"],
      ["tigerair", "台灣虎航", "https://www.tigerairtw.com/zh-TW/"],
      ["mandarin", "華信航空", "https://www.mandarin-airlines.com/"],
      ["uniair", "立榮航空", "https://www.uniair.com.tw/"],
      ["dailyair", "德安航空", "https://www.dailyair.com.tw/"],
      ["jal", "日本航空 JAL", "https://www.jal.co.jp/zh-tw/"],
      ["ana", "全日空 ANA", "https://www.ana.co.jp/zh/tw/"],
      ["peach", "樂桃航空", "https://www.flypeach.com/tw"],
      ["jetstar", "捷星航空", "https://www.jetstar.com/tw/zh/home"],
      ["koreanair", "大韓航空", "https://www.koreanair.com/tw/zh-tw"],
      ["asiana", "韓亞航空", "https://flyasiana.com/C/TW/ZH/index"],
      ["jeju", "濟州航空", "https://www.jejuair.net/zh-tw/main/base/index.do"],
      ["cathay", "國泰航空", "https://www.cathaypacific.com/cx/zh_TW.html"],
      ["hkexpress", "香港快運", "https://www.hkexpress.com/zh/flights"],
      ["hongkongairlines", "香港航空", "https://www.hongkongairlines.com/zh_TW/homepage"],
      ["airmacau", "澳門航空", "https://www.airmacau.com.mo/index.tw.html"],
      ["airchina", "中國國際航空", "https://www.airchina.com.tw/"],
      ["ceair", "中國東方航空", "https://tw.ceair.com/"],
      ["csair", "中國南方航空", "https://www.csair.com/tw/tc/"],
      ["xiamenair", "廈門航空", "https://www.xiamenair.com/tw-tw/"],
      ["scoot", "酷航", "https://www.flyscoot.com/zhtw"],
      ["singapore", "新加坡航空", "https://www.singaporeair.com/zh_TW/tw/home"],
      ["malaysia", "馬來西亞航空", "https://www.malaysiaairlines.com/tw/zh_tw/home.html"],
      ["thai", "泰國航空", "https://www.thaiairways.com/flights/zh-tw/"],
      ["vietnam", "越南航空", "https://www.vietnamairlines.com/tw/zh/home"],
      ["vietjet", "越捷航空", "https://www.vietjetair.com/zh-tw"],
      ["pal", "菲律賓航空", "https://flights.philippineairlines.com/zh-tw/flights-from-taiwan"],
      ["cebu", "宿霧太平洋航空", "https://www.cebupacificair.com/"],
      ["united", "聯合航空", "https://www.united.com/zh-hant/tw/book-flight/united-reservations/"],
      ["delta", "達美航空", "https://www.delta.com/"],
      ["aircanada", "加拿大航空", "https://www.aircanada.com/tw/zh/aco/home.html"],
      ["emirates", "阿聯酋航空", "https://www.emirates.com/tw/chinese/"],
      ["klm", "荷蘭皇家航空", "https://www.klm.com.tw/deals"]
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
    }

    // Do not guess a city/country or send domestic trips to international forms.
    if (!fromCountry || !toCountry || from === to || fromCountry === toCountry) return manual;
    switch (site.id) {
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
          type: "ROU", adt: adults, chd: 0, bclass: cabinCode, ...(direct ? { "forward[]": "NSTOP" } : {})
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
