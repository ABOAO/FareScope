"use strict";

const { originToday } = require("../assets/fares");

function createSource({ cabins, validDate }) {
  // Static city paths from the airlines' Taiwan market sitemaps. A city can
  // cover several airports. The individual fare must name both exact IATA codes.
  const origins = { TPE: "taipei", TSA: "taipei", KHH: "kaohsiung", RMQ: "taichung" };
  const cities = {
    NRT: "tokyo", HND: "tokyo", KIX: "osaka", ITM: "osaka", UKB: "kobe", HKD: "hakodate",
    OKA: "okinawa", NGO: "nagoya", CTS: "sapporo", FUK: "fukuoka", KMJ: "kumamoto", SDJ: "sendai",
    KOJ: "kagoshima", HIJ: "hiroshima", TAK: "takamatsu", ISG: "ishigaki", KMI: "miyazaki",
    TOY: "toyama", SHI: "miyakojima", MYJ: "matsuyama", KIJ: "niigata", KMQ: "komatsu",
    OIT: "oita", NGS: "nagasaki", OKJ: "okayama", AKJ: "asahikawa", AXT: "akita", KKJ: "kitakyushu",
    KUH: "kushiro", OBO: "obihiro", MMB: "memanbetsu",
    PUS: "busan", HKG: "hong-kong", MFM: "macau", MNL: "manila", CEB: "cebu", CRK: "clark",
    DVO: "davao-city", GUM: "agana-guam", SPN: "saipan", ROR: "koror", PPS: "puerto-princesa-city",
    USU: "coron-busuanga", TAG: "tagbilaran-city", KLO: "kalibo", MPH: "boracay-caticlan",
    ILO: "iloilo-city", BCD: "bacolod-city", TAC: "tacloban-city", LAO: "laoag-city",
    CGY: "cagayan-de-oro-city", DRP: "legazpi-daraga", DGT: "dumaguete-city", GES: "general-santos-city",
    BKK: "bangkok", HKT: "phuket", USM: "ko-samui", CNX: "chiang-mai", KBV: "krabi", KUL: "kuala-lumpur",
    SIN: "singapore", CGK: "jakarta", DPS: "bali-denpasar", HAN: "hanoi", SGN: "ho-chi-minh-city",
    DAD: "da-nang", PQC: "phu-quoc", CXR: "nha-trang", HUI: "hue", DLI: "da-lat", HPH: "hai-phong",
    VDO: "van-don", VCA: "can-tho", VCS: "con-dao", UIH: "quy-nhon", VCL: "chu-lai", BMV: "buon-ma-thuot",
    VDH: "dong-hoi", DIN: "dien-bien", PXU: "pleiku", VII: "vinh", THD: "thanh-hoa", TBB: "tuy-hoa",
    SAI: "siem-reap", KTI: "phnom-penh", LPQ: "luang-prabang", VTE: "vientiane", AUH: "abu-dhabi",
    DEL: "delhi", BOM: "mumbai", BLR: "bangalore", AMD: "ahmedabad", HYD: "hyderabad-1", CMB: "colombo",
    LAX: "los-angeles", SFO: "san-francisco", SEA: "seattle", ONT: "ontario", PHX: "phoenix",
    LAS: "las-vegas", SAN: "san-diego", SJC: "san-jose-1", PDX: "portland-1", MFR: "medford",
    BOI: "boise", ABQ: "albuquerque", FLG: "flagstaff", GEG: "spokane", ELP: "el-paso", SBA: "santa-barbara",
    SMF: "sacramento", SNA: "orange-county", SGU: "st-george", SBP: "san-luis-obispo", TUS: "tucson",
    RNO: "reno", RDM: "redmond", YUM: "yuma", ANC: "anchorage", HNL: "honolulu", SLC: "salt-lake-city",
    DEN: "denver", MCI: "kansas-city", DSM: "des-moines", AUS: "austin", DFW: "dallas", IAH: "houston",
    ORD: "chicago", MSP: "minneapolis", ATL: "atlanta", BNA: "nashville", MCO: "orlando", MIA: "miami",
    TPA: "tampa", CLT: "charlotte", RDU: "raleigh", IAD: "washington-dc", PHL: "philadelphia",
    JFK: "new-york", EWR: "newark", BOS: "boston", YVR: "vancouver", YYZ: "toronto", YUL: "montréal",
    YYC: "calgary", YEG: "edmonton", YLW: "kelowna", YWG: "winnipeg", YYJ: "victoria",
    YYG: "charlottetown", YZF: "yellowknife", MEX: "mexico-city", CUN: "cancun", SJD: "cabo-san-lucas",
    HMO: "hermosillo", MTY: "monterrey", SYD: "sydney", BNE: "brisbane", PER: "perth", MEL: "melbourne",
    CNS: "cairns", ADL: "adelaide", CBR: "canberra", OOL: "gold-coast", HBA: "hobart", BNK: "ballina",
    MCY: "sunshine-coast", AKL: "auckland", ZQN: "queenstown", WLG: "wellington", CHC: "christchurch",
    NAN: "nadi", POM: "port-moresby", BRU: "brussels", MAD: "madrid", BCN: "barcelona", PRG: "prague",
    LHR: "london", CDG: "paris", AMS: "amsterdam", FRA: "frankfurt", MUC: "munich", VIE: "vienna",
    FCO: "rome", MXP: "milan", ZRH: "zurich", GVA: "geneva", HEL: "helsinki", CPH: "copenhagen",
    ARN: "stockholm", OSL: "oslo", WAW: "warsaw", BER: "berlin", DUB: "dublin", LIS: "lisbon", BUD: "budapest"
  };

  const cathayCities = {
    HKG: "香港", BKK: "曼谷", KUL: "吉隆坡", SIN: "新加坡", NRT: "東京", HND: "東京",
    KIX: "大阪", NGO: "名古屋", CTS: "札幌", FUK: "福岡", ICN: "首爾", CEB: "宿霧", MNL: "馬尼拉",
    SGN: "胡志明市", HAN: "河內", KTI: "金邊", HKT: "布吉", PEN: "檳城", CGK: "雅加達", DPS: "登巴薩",
    SUB: "泗水", PEK: "北京", PVG: "上海", SHA: "上海", CAN: "廣州", XMN: "廈門", FOC: "福州",
    NKG: "南京", CGO: "鄭州", HGH: "杭州", WUH: "武漢", WNZ: "溫州", CKG: "重慶", TAO: "青島",
    NGB: "寧波", TFU: "成都", HAK: "海口", CSX: "長沙", XIY: "西安", HRB: "harbin", URC: "烏魯木齊",
    DEL: "德里", BOM: "孟買", HYD: "海得拉巴", MAA: "真奈", BLR: "班加羅爾", KTM: "加德滿都",
    DAC: "達卡", CMB: "科倫坡", DXB: "杜拜", ALA: "阿拉木圖", RUH: "利雅得", TLV: "特拉維夫",
    LAX: "洛杉磯", SFO: "三藩市", SEA: "西雅圖", DFW: "達拉斯", ORD: "芝加哥", BOS: "波士頓",
    JFK: "紐約市", YVR: "溫哥華", YYZ: "多倫多", LHR: "倫敦", MAN: "曼徹斯特", CDG: "巴黎",
    AMS: "阿姆斯特丹", BRU: "布魯塞爾", FRA: "法蘭克福", MUC: "慕尼黑", ZRH: "蘇黎世", MAD: "馬德里",
    BCN: "巴塞羅那", MXP: "米蘭", FCO: "羅馬", SYD: "悉尼市", BNE: "布里斯本", PER: "珀斯",
    MEL: "墨爾本", CNS: "開恩茲", ADL: "阿德萊德", AKL: "奧克蘭", CHC: "基督城", JNB: "約翰內斯堡"
  };

  const ana = "NRT HND KIX ITM OKA NGO CTS FUK KMJ HKD SDJ KOJ HIJ TAK ISG KMI TOY MYJ KIJ KMQ OIT NGS OKJ AKJ AXT KKJ KUH OBO MMB LAX SFO SJC SEA JFK ORD IAD IAH HNL YVR MEX";
  const vietnam = "HAN SGN DAD PQC CXR HUI DLI HPH VDO VCA VCS UIH VCL BMV VDH DIN PXU VII THD TBB BKK HKT KUL SIN CGK DPS MNL CEB SAI KTI LPQ VTE DEL BOM BLR AMD HYD CMB SFO SYD MEL PER AKL WLG CHC BRU MAD BCN PRG LHR CDG AMS FRA MUC VIE FCO MXP ZRH GVA HEL CPH ARN OSL WAW BER DUB LIS BUD";
  const cathay = Object.keys(cathayCities).join(" ");
  const providers = [
    {
      code: "JX", name: "星宇航空", base: "https://www.starlux-airlines.com/flights/zh-tw/",
      override: { MEL: "melbourne-1" },
      from: {
        TPE: "NRT KIX UKB HKD OKA NGO CTS FUK KMJ SDJ SHI PUS HKG MFM MNL CEB CRK BKK HKT USM CNX KBV KUL SIN CGK DPS HAN SGN DAD PQC AUH LAX SFO SEA ONT PHX LAS SAN PDX MFR BOI ABQ FLG GEG ELP SBA SMF SNA SGU SBP TUS RNO RDM YUM ANC SLC DEN MCI DSM AUS DFW ORD MSP ATL MCO MIA TPA CLT RDU IAD PHL JFK EWR BOS MEX CUN SJD HMO MTY SYD BNE PER MEL CNS ADL CBR OOL HBA BNK MCY AKL ZQN WLG CHC NAN BRU MAD BCN PRG",
        KHH: "OKA UKB", RMQ: "NRT UKB KMJ PUS CTS TAK MFM NGO SHI PQC OKA DAD"
      }
    },
    {
      code: "CX", name: "國泰航空", base: "https://flights.cathaypacific.com/destinations/zh_TW/",
      from: { TPE: cathay, KHH: cathay }
    },
    { code: "NH", name: "全日空", base: "https://www.ana.co.jp/plan-book/zh-tw/", from: { TPE: ana, TSA: ana } },
    {
      code: "PR", name: "菲律賓航空", base: "https://flights.philippineairlines.com/zh/",
      override: { CRK: "clark-angeles-city" },
      from: {
        TPE: "MNL CEB CRK DVO GUM SPN ROR PPS USU TAG KLO MPH ILO BCD TAC LAO CGY DRP DGT GES NRT HND FUK NGO KIX CTS BKK KUL SIN HAN SGN DAD CGK DPS KTI SYD BNE PER MEL POM HNL LAX SFO SEA ORD JFK YVR YYZ",
        KHH: "MNL"
      }
    },
    {
      code: "AC", name: "加拿大航空", base: "https://www.aircanada.com/zh-tw/",
      override: { PDX: "portland" },
      from: { TPE: "YVR YYZ YUL YYC YEG YLW YWG YYJ YYG YZF MEX LAX SFO SEA PDX SAN LAS DEN DFW ORD BNA MCO MIA EWR JFK BOS" }
    },
    { code: "VN", name: "越南航空", base: "https://www.vietnamairlines.com/en-tw/", from: { TPE: vietnam, KHH: vietnam } }
  ];

  const names = providers.map(provider => provider.name);
  const routes = [...new Set(providers.flatMap(({ from }) =>
    Object.entries(from).flatMap(([origin, codes]) => codes.split(" ").map(code => origin + "-" + code))))];

  function routeUrl(provider, origin, destination) {
    if (!Object.prototype.hasOwnProperty.call(provider.from, origin) || !provider.from[origin].split(" ").includes(destination)) return null;
    if (provider.code === "CX") {
      const from = origin === "KHH" ? "高雄" : "台北";
      return provider.base + encodeURIComponent("從" + from + "到" + cathayCities[destination] + "的航班");
    }
    const city = provider.override?.[destination] ?? cities[destination];
    return provider.base + encodeURIComponent("flights-from-" + origins[origin] + "-to-" + city);
  }

  // Accept only the date format observed on each Taiwan-market calendar.
  // Neither monthly minima nor cells without an exact return date qualify.
  function calendarDate(code, value, label) {
    if (code === "JX" || code === "PR") {
      return /^\d{4}\/\d\d\/\d\d$/.test(value) ? value.replace(/\//g, "-") : null;
    }
    if (code === "CX") {
      const match = value.match(/^(\d\d)\/(\d\d)\/(\d{4})$/);
      if (match) return [match[3], match[2], match[1]].join("-");
    }
    if (code === "NH") {
      const match = value.match(/^週[一二三四五六日] (\d\d?)月 (\d\d?), (\d{4})$/);
      if (match) return [match[3], match[1].padStart(2, "0"), match[2].padStart(2, "0")].join("-");
    }
    if (code === "AC") {
      const year = label.match(/\b(20\d\d)\b/)?.[1];
      const match = value.match(/^(\d\d)年(\d\d)月(\d\d)日$/);
      if (year && match && [year, String(+year + 1)].includes("20" + match[1])) {
        return ["20" + match[1], match[2], match[3]].join("-");
      }
    }
    return null;
  }

  function readCalendar(html, code, { origin, destination }, cabin, add) {
    const chart = html.split('data-em-cmp="fare-daily-histogram"')[1]?.split("data-em-cmp=", 1)[0];
    if (!chart) return;
    const label = chart.match(/aria-current="true" aria-label="([^"]+)"/)?.[1];
    const title = label?.match(/(?:來回|往返) \/ ([^,]+)$/)?.[1];
    if (!title || (title !== cabins[cabin] &&
        !(cabin === "economy" && (title === "經濟客艙" || title === "經濟")))) return;
    const cells = /data-att="bar-fare-text">([A-Z]{3})–([A-Z]{3}), ([^<]{1,32}) – ([^<]{1,32}): (?:從|最低價格|最低) (TWD|NT\$) ?(\d{1,3}(?:,\d{3})+|\d+)<\/span>/g;
    for (const [, from, to, dep, ret, currency, amount] of chart.matchAll(cells)) {
      if (from !== origin || to !== destination || (currency !== "TWD" && code !== "AC")) continue;
      add(calendarDate(code, dep, label), calendarDate(code, ret, label), Number(amount.replace(/,/g, "")));
    }
  }

  function parse(query, { name, url }, html, earliest) {
    const { origin, destination, cabin = "economy" } = query;
    const { code } = providers.find(provider => provider.name === name);
    const json = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    const page = json && JSON.parse(json[1])?.props?.pageProps;
    const data = page?.apolloState?.data;
    if (page?.tenant !== code.toLowerCase() || !data || typeof data !== "object") {
      throw new Error("航空公司票價頁格式不符");
    }

    // The page's own disclaimer gives the age of the displayed fares.
    const recent = /data-(?:att|test)="(?:fare-)?disclaimer"[^>]*>[^<]*(?:過去\s*48\s*小時內|within the last 48\s*hrs?\b)/i.test(html);
    const offers = new Map();
    function add(departure, returnDate, price) {
      if (!validDate(departure) || departure < earliest || !validDate(returnDate) || returnDate < departure ||
          !Number.isSafeInteger(price) || price <= 0) return;
      const key = [departure, returnDate, price].join("/");
      offers.set(key, {
        seller: name, airline: name, carrierCodes: [code], origin, destination, departure, returnDate, price,
        cabin: cabins[cabin], adults: 1, duration: null, stops: null, url,
        ...(recent ? { details: "官網標示為過去 48 小時內查得的票價，訂位時可能已變動。" } : {})
      });
    }

    // The HTML includes the initial values displayed in the fare cards and
    // page header. Do not follow booking links or request a separate API.
    for (const block of Object.values(data)) {
      const headline = block?.metaData?.headline?.lowestFare;
      const cards = Array.isArray(block?.fares) ? block.fares : [];
      for (const fare of [...cards, headline]) {
        if (fare?.__typename !== "Fare" || fare.originAirportCode !== origin ||
            fare.destinationAirportCode !== destination || fare.flightType !== "ROUND_TRIP" ||
            (fare.farenetTravelClass ?? fare.travelClass) !== cabin.toUpperCase() ||
            fare.currencyCode !== "TWD" || fare.redemption || fare.promoCode) continue;
        add(fare.departureDate, fare.returnDate, fare.totalPrice);
      }
    }
    readCalendar(html, code, query, cabin, add);
    return [...offers.values()];
  }

  function requests({ origin, destination, cabin = "economy" }) {
    return providers.map(provider => {
      const { name } = provider;
      const url = routeUrl(provider, origin, destination);
      if (!url) return { name, status: "unsupported" };
      if (!Object.prototype.hasOwnProperty.call(cabins, cabin)) return { name, status: "cabin" };
      return { name, url };
    });
  }

  return { routes, names, requests, parse };
}

const { routes, names, requests, parse } = createSource(require("../assets/fares"));
async function search(query, { fetchImpl = globalThis.fetch, signal, now = new Date() } = {}) {
  const earliest = originToday(query.origin, now);
  const results = await Promise.all(requests(query).map(async request => {
    const result = (status, offers = []) => ({
      source: { name: request.name, status, count: offers.length }, offers
    });
    if (request.status) return result(request.status);
    try {
      const response = await fetchImpl(request.url, {
        signal: signal ?? AbortSignal.timeout(8000), redirect: "error", credentials: "omit"
      });
      if (!response.ok) return result("error");
      const offers = parse(query, request, await response.text(), earliest);
      return result(offers.length ? "ok" : "empty", offers);
    } catch {
      return result("error");
    }
  }));
  return { offers: results.flatMap(r => r.offers), sources: results.map(r => r.source) };
}

module.exports = { search, routes, names, createSource };
