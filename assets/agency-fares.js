"use strict";

// Date-specific search results that travel agencies publish to their own
// result pages. The static site, Node and the extension each supply a fetch
// implementation and select the sources available to them.
(() => {
  const agencies = [];
  const compact = text => text.replace(/\s+/g, " ").trim();
  const decode = text => text.replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").replace(/&quot;/g, '"');
  const money = value => Number(value).toLocaleString("en-US");
  const wait = (ms, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("aborted"));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(timer); reject(new Error("aborted")); }, { once: true });
  });
  const blocked = response => Object.assign(new Error("blocked"), {
    status: response.status === 429 ? "limited" : "blocked"
  });
  // Cloudflare and similar services answer a refused request with a page of
  // their own. Report it as blocked and never try to get past it.
  const refused = (response, text) => [401, 403, 429].includes(response.status) ||
    /<title>(?:Just a moment|Attention Required|Access denied)|cf-mitigated|challenge-platform/i.test(text.slice(0, 4000));
  // IATA metropolitan codes used by search forms that take a city.
  const cities = {
    TSA: "TPE", NRT: "TYO", HND: "TYO", KIX: "OSA", ITM: "OSA", CTS: "SPK",
    ICN: "SEL", GMP: "SEL", DMK: "BKK", PVG: "SHA", PKX: "BJS", PEK: "BJS", TFU: "CTU",
    JFK: "NYC", EWR: "NYC", LGA: "NYC", ORD: "CHI", MDW: "CHI", IAD: "WAS", DCA: "WAS",
    IAH: "HOU", DTW: "DTT", DAL: "DFW", MCO: "ORL", YYZ: "YTO", YUL: "YMQ",
    LHR: "LON", LGW: "LON", CDG: "PAR", ORY: "PAR", MXP: "MIL", FCO: "ROM", CGK: "JKT"
  };
  const hours = minutes => Math.floor(minutes / 60) + " 小時" + (minutes % 60 ? " " + minutes % 60 + " 分" : "");

  // FunTime 趣旅行 compares several Taiwanese agencies and lists, for each
  // itinerary, the lowest price per adult including tax. Its result page
  // polls one search request every 3 seconds until the status is DONE.
  // robots.txt disallows search URLs for crawlers, so the daily snapshot
  // skips it. It is only asked when a visitor searches.
  {
    const origins = { TPE: "TY", TSA: "TP", RMQ: "TC", TNN: "TN", KHH: "HS" };
    const classes = { economy: "EC", premium_economy: "PE", business: "BS", first: "FR" };
    const endpoint = "https://www.funtime.com.tw/oveticket/ajax_search_v5.php";
    const leg = id => id?.match(/^(\d{4}-\d\d-\d\d)_([A-Z]{3})_([A-Z]{3})_([A-Z0-9@]{3,80})$/);
    const minutes = text => {
      const m = text?.match(/^(?:(\d+)小時)?(?:(\d+)分鐘)?$/);
      return m && (m[1] || m[2]) ? Number(m[1] || 0) * 60 + Number(m[2] || 0) : null;
    };
    const status = text => text.match(/<div id="search_date"[^>]*>/)?.[0] ?? "";
    const attr = (tag, name) => tag.match(new RegExp("data-" + name + "=['\"]([^'\"]*)['\"]"))?.[1] ?? null;

    function url(query) {
      const { destination, departure, returnDate, adults = 1, cabin = "economy", direct } = query;
      const city = ["NRT", "HND"].includes(destination) ? "TYO_" + destination : cities[destination] || destination;
      // The "none" placeholders follow the result page. Without forward[] the
      // page filters some cities to direct flights only.
      return endpoint + "?" + new URLSearchParams([
        ["bfrom_city", origins[query.origin]], ["departure", departure], ["backdate", returnDate], ["city", city],
        ["type", "ROU"], ["sort", "price"], ["order", "up"], ["adt", String(adults)], ["chd", "0"],
        ["lcc", "off"], ["airline[]", "none"], ["source_array[]", "none"], ["airport[]", "none"],
        ["bclass", classes[cabin]], ["turnpoint[]", "none"], ["forward[]", direct ? "NSTOP" : "none"],
        ["flytime[]", "none"], ["depart_time_go[]", "none"]
      ]).toString();
    }

    function row(box, name) {
      const m = box.match(new RegExp('flight_row ' + name + ' top">\\s*<div class="flight_cell from">(\\d\\d:\\d\\d)</div>\\s*' +
        '<div class="flight_cell arrow"><span>([^<]*)</span></div>\\s*<div class="flight_cell to">(\\d\\d:\\d\\d)(<span>\\(跨日\\)</span>)?'));
      const via = box.match(new RegExp('flight_row ' + name + ' bottom">[\\s\\S]*?<div class="flight_cell arrow"[^>]*>([^<]*)</div>'))?.[1];
      return m && { leave: m[1], duration: minutes(m[2].trim()), arrive: m[3] + (m[4] ? "(+1)" : ""), via: compact(via || "") };
    }

    function parse(query, text) {
      const { origin, destination, departure, returnDate, adults = 1, cabin = "economy" } = query;
      const offers = [];
      // The budget-airline banner links elsewhere and is not a result.
      for (const chunk of text.split("<div class='result_box").slice(1)) {
        const box = chunk.split("<div class='to_oh")[0];
        const href = box.match(/<a href="(result_oveticket\.php\?[^"]+)"\s+class="go_link"/)?.[1];
        if (!href) continue;
        const params = new URLSearchParams(decode(href).split("?")[1]);
        const go = leg(params.get("go_id"));
        const back = leg(params.get("back_id"));
        const [airports, carriers, seats] = (params.get("path") || "").split("@@@").map(part => part.split("===").map(x => x.split("@")));
        const each = Number(box.match(/data-price='(\d{1,8})'/)?.[1]);
        const shown = box.match(/<div class="fly_price"><span>含稅\$<\/span>([\d,]{1,12})<\/div>/)?.[1];
        if (!go || !back || go[1] !== departure || go[2] !== origin || go[3] !== destination ||
            back[1] !== returnDate || back[2] !== destination || back[3] !== origin ||
            params.get("adt") !== String(adults) || params.get("chd") !== "0" || !Number.isSafeInteger(each) || each <= 0 ||
            Number(shown?.replaceAll(",", "")) !== each || !seats || seats.flat().some(code => code !== classes[cabin]) ||
            airports?.[0]?.[0] !== origin || airports[0].at(-1) !== destination ||
            airports[1]?.[0] !== destination || airports[1].at(-1) !== origin) continue;
        const out = row(box, "GO");
        const ret = row(box, "BACK");
        const stops = path => path.length - 2;
        const codes = [...new Set((carriers || []).flat())].filter(code => /^[A-Z0-9]{2}$/.test(code) && /[A-Z]/.test(code));
        const names = [...new Set([...box.split('class="fly_content"')[0].matchAll(/<img [^>]*title='([^']{1,40})'/g)].map(m => m[1]))];
        if (!out || !ret || !names.length) continue;
        const describe = (label, id, part, date) => label + " " + date + " " + id[4].replaceAll("@", "/") + " " +
          part.leave + " " + id[2] + " → " + part.arrive + " " + id[3] + (part.duration ? " · " + hours(part.duration) : "") +
          " · " + (part.via ? part.via : "直飛");
        offers.push({
          departure, returnDate, price: each * adults, airline: names.join("、"), taxes: "含稅",
          ...(codes.length ? { carrierCodes: codes } : {}),
          outboundStops: stops(airports[0]), returnStops: stops(airports[1]),
          stops: Math.max(stops(airports[0]), stops(airports[1])), duration: out.duration,
          departureTime: departure + " " + out.leave, returnTime: returnDate + " " + ret.leave,
          details: describe("去程", go, out, departure) + "\n" + describe("回程", back, ret, returnDate) +
            "\nFunTime 列出每人含稅價 NT$" + money(each) + "，此為 " + adults + " 位成人的總價。比價結果未註明開票旅行社與行李額度。"
        });
      }
      return offers;
    }

    agencies.push({
      id: "funtime", name: "FunTime 趣旅行", snapshot: false,
      supports: ({ origin, adults = 1 }) => !origins[origin] ? "unsupported" : adults > 9 ? "adults" : true,
      parse,
      async search(query, fetchImpl, signal) {
        const first = url(query);
        const get = async address => {
          const response = await fetchImpl(address, { headers: { Accept: "text/html, */*" }, signal, redirect: "error" });
          const text = await response.text();
          if (refused(response, text)) throw blocked(response);
          if (!response.ok) throw new Error("FunTime 無法讀取");
          return text;
        };
        let body = await get(first);
        for (let i = 0; i < 19; i++) {
          const tag = status(body);
          if (attr(tag, "status") === "DONE") break;
          const token = attr(tag, "token");
          if (!token || !/^[A-Za-z0-9]{8,64}$/.test(token)) throw new Error("FunTime 查詢未開始");
          await wait(3000, signal);
          const next = await get(first + "&token=" + token + "&token_type=" + (parse(query, body).length ? "wait" : "empty"));
          if (next.trim()) body = next;
        }
        const tag = status(body);
        // Prices fall while agencies are still answering. Use only a finished
        // search for the requested dates.
        if (attr(tag, "status") !== "DONE" || attr(tag, "date_st") !== query.departure ||
            attr(tag, "date_ed") !== query.returnDate) throw new Error("FunTime 查詢未完成");
        return parse(query, body);
      }
    });
  }

  const uniq = list => [...new Set(list.filter(Boolean))];
  const clock = iso => typeof iso === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(iso) ? iso.slice(0, 10) + " " + iso.slice(11, 16) : null;
  async function readJson(response) {
    const text = await response.text();
    if (refused(response, text)) throw blocked(response);
    if (!response.ok) throw new Error("無法讀取");
    return JSON.parse(text);
  }

  // 易飛旅遊 ezfly answers one search request with fare packages. Any
  // outbound and return option inside a package sells at the package total,
  // which is the adults' fare plus tax.
  {
    const classes = { economy: "ECONOMY", premium_economy: "PREMIUM", business: "BUSINESS", first: "FIRST" };
    const labels = { economy: ["Economy"], premium_economy: ["Premium Economy", "Premium"], business: ["Business"], first: ["First"] };
    const day = date => date.replaceAll("-", "");
    const local = (date, time) => /^\d{8}$/.test(date) && /^\d{4}$/.test(time)
      ? date.slice(0, 4) + "-" + date.slice(4, 6) + "-" + date.slice(6) + " " + time.slice(0, 2) + ":" + time.slice(2) : null;
    const at = (date, time) => /^\d{8}$/.test(date) && /^\d{4}$/.test(time)
      ? Date.UTC(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6)) / 60000 + +time.slice(0, 2) * 60 + +time.slice(2) : NaN;
    // The *_GMT fields are not reliable. Add block times and the layovers,
    // whose two local times are at the same connecting airport.
    const elapsed = segments => {
      let total = 0;
      for (let i = 0; i < segments.length; i++) {
        const block = Number(segments[i].FLIGHT_TIME);
        if (!Number.isInteger(block) || block <= 0) return null;
        total += block;
        if (i) {
          const gap = at(segments[i].DEP_DATE, segments[i].DEP_TIME) - at(segments[i - 1].ARR_DATE, segments[i - 1].ARR_TIME);
          if (!Number.isFinite(gap) || gap < 0) return null;
          total += gap;
        }
      }
      return total;
    };

    function parse(query, json) {
      const { origin, destination, departure, returnDate, adults = 1, cabin = "economy" } = query;
      if (json?.RESPONSE_SUMMARY?.IsSuccess !== true || !Array.isArray(json.WAIRPACKAGE_LIST)) throw new Error("易飛查詢失敗");
      const best = new Map();
      for (const pack of json.WAIRPACKAGE_LIST) {
        const prices = Array.isArray(pack.PRICE) ? pack.PRICE : [];
        const adult = prices.find(p => p.PAX_TYPE === "ADULT");
        const total = Number(pack.GRAND_TOTAL_PRICE);
        if (!adult || prices.length !== 1 || !Number.isSafeInteger(total) || total <= 0 ||
            adults * (Number(adult.TKT_PRICE) + Number(adult.TAX)) !== total) continue;
        const legs = Array.isArray(pack.LEG) ? pack.LEG : [];
        for (const out of legs.filter(l => l.LEG_GROUP === 1)) {
          const o = out.SEGMENT_LIST || [];
          if (!o.length || o[0].DEPT_AIRPORT_CODE !== origin || o.at(-1).ARR_AIRPORT_CODE !== destination || o[0].DEP_DATE !== day(departure)) continue;
          for (const back of legs.filter(l => l.LEG_GROUP === 2)) {
            const r = back.SEGMENT_LIST || [];
            if (!r.length || r[0].DEPT_AIRPORT_CODE !== destination || r.at(-1).ARR_AIRPORT_CODE !== origin || r[0].DEP_DATE !== day(returnDate)) continue;
            const segments = [...o, ...r];
            if (segments.some(seg => !labels[cabin].includes(seg.SERVICE_CLASS))) continue;
            const flight = seg => seg.AIRLINE + seg.FLIGHT_NUMBER;
            const key = segments.map(seg => flight(seg) + "@" + seg.DEP_DATE + seg.DEP_TIME).join("|");
            if (best.has(key) && best.get(key).price <= total) continue;
            const bags = uniq(segments.map(seg => seg.ADT_Baggage));
            const separate = String(pack.PACKAGE_TYPE).includes(",");
            best.set(key, {
              departure, returnDate, price: total, taxes: "含稅",
              airline: uniq(segments.map(seg => seg.AIRLINE_NAME)).join("、"),
              carrierCodes: uniq(segments.map(seg => seg.AIRLINE)).filter(code => /^[A-Z0-9]{2}$/.test(code)),
              outboundStops: o.length - 1, returnStops: r.length - 1, stops: Math.max(o.length, r.length) - 1,
              duration: elapsed(o), departureTime: local(o[0].DEP_DATE, o[0].DEP_TIME), returnTime: local(r[0].DEP_DATE, r[0].DEP_TIME),
              details: "去程 " + o.map(flight).join("/") + " " + o[0].DEP_TIME.replace(/(\d\d)(\d\d)/, "$1:$2") + " " + origin +
                " → " + destination + (o.length > 1 ? " · 轉機 " + (o.length - 1) + " 次" : " · 直飛") +
                "\n回程 " + r.map(flight).join("/") + " " + r[0].DEP_TIME.replace(/(\d\d)(\d\d)/, "$1:$2") + " " + destination +
                " → " + origin + (r.length > 1 ? " · 轉機 " + (r.length - 1) + " 次" : " · 直飛") +
                "\n易飛列出 " + adults + " 位成人票價加稅金的總價" + (bags.length ? "，每位成人託運行李：" + bags.join(" / ") : "") +
                (separate ? "。去回程分開開票。" : "。")
            });
          }
        }
      }
      return [...best.values()];
    }

    agencies.push({
      id: "ezfly", name: "易飛旅遊 ezfly",
      supports: ({ adults = 1 }) => adults > 9 ? "adults" : true,
      parse,
      async search(query, fetchImpl, signal) {
        const { origin, destination, departure, returnDate, adults = 1, cabin = "economy" } = query;
        const leg = (n, from, to, date) => ({ SecNum: n, DepCityOrAirport: from, IsDepPreferCity: false,
          ArrCityOrAirport: to, IsArrPreferCity: false, SEARCHDEPDATE: day(date) });
        const response = await fetchImpl("https://ed.ezfly.com/ProdWAIR4/api/proxy/query", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal, redirect: "error",
          body: JSON.stringify({ SEARCHLEG: [leg(1, origin, destination, departure), leg(2, destination, origin, returnDate)],
            ADULT: adults, CHILD: 0, INFANT: 0, CHANNEL: "dyHRnV", AIRLINE: "", CABINCLASS: classes[cabin],
            PRODTYPE: "ALL", IP: "", BROWSER: "" })
        });
        return parse(query, await readJson(response));
      }
    });
  }

  // LINE 旅遊 is a metasearch. Each row names the travel agency or booking
  // site that sells it and the total for all passengers. Neither the data
  // nor the page says whether tax is included. The page repeats the same
  // search request every 3 seconds until the update is complete.
  {
    const classes = { economy: 1, premium_economy: 2, business: 3, first: 4 };
    // Different sellers can fill a short page with the same airline's fares.
    // Read one larger page instead of starting additional searches.
    const pageSize = 100;

    function parse(query, json) {
      const { origin, destination, departure, returnDate, adults = 1, cabin = "economy" } = query;
      const data = json?.success === true ? json.data : null;
      if (!data || !Array.isArray(data.items)) throw new Error("LINE 旅遊查詢失敗");
      const echo = (data.query || []).map(item => item?.airportCode).join();
      if (echo !== [origin, destination, destination, origin].join()) throw new Error("LINE 旅遊條件不符");
      const offers = [];
      for (const item of data.items) {
        const [out, back] = Array.isArray(item.itineraryInfo) && item.itineraryInfo.length === 2 ? item.itineraryInfo : [];
        const departureTime = clock(item.departTime), returnTime = clock(item.returnDepartTime);
        if (!out?.length || !back?.length || item.sellCurrCode !== "TWD" || !Number.isSafeInteger(item.totalFare) ||
            (item.adtPaxFare != null && item.adtPaxFare * adults !== item.totalFare) ||
            out[0].departAirport !== origin || out.at(-1).arriveAirport !== destination ||
            back[0].departAirport !== destination || back.at(-1).arriveAirport !== origin ||
            !departureTime?.startsWith(departure + " ") || !returnTime?.startsWith(returnDate + " ") ||
            (out[0].departDate && clock(out[0].departDate) !== departureTime) ||
            (back[0].departDate && clock(back[0].departDate) !== returnTime)) continue;
        const segments = [...out, ...back];
        // Some segments omit the cabin. Keep a row only if every stated cabin matches.
        if (segments.some(seg => seg.clsType != null && seg.clsType !== classes[cabin])) continue;
        const flight = seg => seg.marketingAirline + seg.flightNumber;
        const seller = typeof item.agentName === "string" ? compact(item.agentName).slice(0, 60) : "";
        offers.push({
          departure, returnDate, price: item.totalFare,
          airline: uniq(segments.map(seg => seg.marketingAirlineName)).join("、"),
          carrierCodes: uniq(segments.map(seg => seg.marketingAirline)).filter(code => /^[A-Z0-9]{2}$/.test(code)),
          outboundStops: out.length - 1, returnStops: back.length - 1, stops: Math.max(out.length, back.length) - 1,
          duration: Number.isInteger(item.segmentDuration?.[0]) ? item.segmentDuration[0] : null,
          departureTime, returnTime,
          details: "去程 " + out.map(flight).join("/") + " " + departureTime.slice(11) + " " + origin + " → " + destination +
            (out.length > 1 ? " · 轉機 " + (out.length - 1) + " 次" : " · 直飛") +
            "\n回程 " + back.map(flight).join("/") + " " + returnTime.slice(11) + " " + destination + " → " + origin +
            (back.length > 1 ? " · 轉機 " + (back.length - 1) + " 次" : " · 直飛") +
            "\nLINE 旅遊列出 " + adults + " 位成人的總價" + (seller ? "，售票商為 " + seller : "") +
            "。未註明是否含稅與行李額度。"
        });
      }
      return offers;
    }

    agencies.push({
      id: "line", name: "LINE 旅遊", limit: pageSize,
      supports: ({ adults = 1 }) => adults > 9 ? "adults" : true,
      parse,
      async search(query, fetchImpl, signal) {
        const { origin, destination, departure, returnDate, adults = 1, cabin = "economy", direct } = query;
        const body = JSON.stringify({ page: 1, pageSize,
          flightSegments: [{ departDate: departure, fromAirport: origin, toAirport: destination },
            { departDate: returnDate, fromAirport: destination, toAirport: origin }],
          airlines: [], roundType: 1, numOfAdult: adults, numOfChildren: 0, numOfBaby: 0, cabinClass: classes[cabin],
          order: "asc", orderBy: "priceAfterDiscount", linePointsRebateOnly: false, ...(direct ? { maxTransferCount: 0 } : {}) });
        for (let i = 0; i < 12; i++) {
          if (i) await wait(3000, signal);
          const json = await readJson(await fetchImpl("https://travel.line.me/content-api/flights/tickets:search", {
            method: "POST", headers: { "Content-Type": "application/json" }, body, signal, redirect: "error" }));
          // Prices change while sellers are still answering. Use the complete update only.
          if (json?.data?.status === "UpdatesComplete") return parse(query, json);
          if (json?.data?.status !== "UpdatesPending") throw new Error("LINE 旅遊查詢失敗");
        }
        throw new Error("LINE 旅遊查詢未完成");
      }
    });
  }

  // 可樂旅遊 answers with its outbound list. Each row is the lowest total for
  // all adults, tax included, among the returns that can be paired with it.
  // The API refuses requests from a browser extension, so only the local
  // server and the daily snapshot ask it.
  {
    const classes = { economy: "Y", premium_economy: "W", business: "C", first: "F" };
    const slash = date => date.replaceAll("-", "/");
    const taipei = () => new Date(Date.now() + 8 * 3600000).toISOString().replace("T", " ").replace("Z", "");

    function parse(query, json) {
      const { origin, destination, departure, returnDate, adults = 1, cabin = "economy" } = query;
      if (!json || json.AlertMsg || json.Error_Message || !Array.isArray(json.Item_Details)) throw new Error("可樂查詢失敗");
      const asked = json.Request_Details || {};
      const legs = asked.Segment_List || [];
      if (legs.length !== 2 || legs[0].Departure_LocCode !== origin || legs[0].Arrival_LocCode !== destination ||
          legs[0].Departure_Date !== slash(departure) || legs[1].Departure_LocCode !== destination ||
          legs[1].Arrival_LocCode !== origin || legs[1].Departure_Date !== slash(returnDate) ||
          asked.Pax_Nos?.Adt_Count !== adults || asked.Pax_Nos.Chd_Count || asked.Pax_Nos.Inf_Count ||
          asked.Service_Class !== classes[cabin]) throw new Error("可樂條件不符");
      const offers = [];
      for (const item of json.Item_Details) {
        const leg = item.Segment_Content;
        const flights = Array.isArray(leg?.Flight_List) ? leg.Flight_List : [];
        if (!flights.length || leg.Departure_LocCode !== origin || leg.Arrival_LocCode !== destination ||
            !String(leg.Departure_DateTime).startsWith(departure + "T") || !Number.isSafeInteger(item.Total_Price) ||
            item.Total_Price <= 0 || item.Total_Price !== item.Breakdown_Price * adults) continue;
        const stops = Number.isInteger(leg.Transit_Count) ? leg.Transit_Count : null;
        const numbers = flights.map(f => compact(String(f.Carrier_Desc || ""))).filter(Boolean);
        offers.push({
          departure, returnDate, price: item.Total_Price, taxes: "含稅", outboundOnly: true,
          airline: uniq(flights.map(f => f.Ticketing_CarrierName)).join("、"),
          carrierCodes: uniq(flights.map(f => f.Ticketing_Carrier)).filter(code => /^[A-Z0-9]{2}$/.test(code)),
          outboundStops: stops, returnStops: null, stops: null,
          duration: Number.isInteger(leg.Segment_Time) ? leg.Segment_Time : null, departureTime: clock(leg.Departure_DateTime),
          details: "去程 " + departure + " " + numbers.join("/") + " " + clock(leg.Departure_DateTime).slice(11) + " " + origin +
            " → " + destination + " · " + (stops === 0 ? "直飛" : stops ? "轉機 " + stops + " 次" : "轉機未確認") +
            "\n可樂列出每人含稅 NT$" + money(item.Breakdown_Price) + " 起，此為 " + adults +
            " 位成人的來回總價。回程待選，航空公司、轉機及價格依搭配而變動。"
        });
      }
      return offers;
    }

    agencies.push({
      id: "colatour", name: "可樂旅遊", browser: false,
      // Rows name the outbound flight only, so a direct return is never confirmed.
      supports: ({ adults = 1, direct }) => adults > 9 ? "adults" : direct ? "direct" : true,
      parse,
      async search(query, fetchImpl, signal) {
        const { origin, destination, departure, returnDate, adults = 1, cabin = "economy" } = query;
        const leg = (from, to, date) => ({ Departure_Date: slash(date), Departure_LocCode: from, Departure_LocType: "Airport",
          Arrival_LocCode: to, Arrival_LocType: "Airport" });
        const response = await fetchImpl("https://webapicmp.colatour.com.tw/AirTicket/v2/Products/MpQuery", {
          method: "POST", signal, redirect: "error",
          headers: { "Content-Type": "application/json", Client_Request_Id: globalThis.crypto.randomUUID(),
            Client_Request_Time: taipei(), Device_Name: "Browser", Web_Path: "/search" },
          body: JSON.stringify({ Journey_Type: "RoundTrip",
            Segment_List: [leg(origin, destination, departure), leg(destination, origin, returnDate)],
            Pax_Nos: { Adt_Count: adults, Chd_Count: 0, Inf_Count: 0 }, Service_Class: classes[cabin], Selected_Items: {},
            Airlines: [], DirectFlightMark: !!query.direct, Request_Mode: "WEB", Api_Key: "" })
        });
        return parse(query, await readJson(response));
      }
    });
  }

  const cabinNames = { economy: "經濟艙", premium_economy: "豪華經濟艙", business: "商務艙", first: "頭等艙" };
  const result = (name, status, offers = []) => ({ offers, sources: [{ name, status, count: offers.length }] });

  // Every fare must be for the searched dates. The route, party, cabin and
  // seller come from the query, never from the agency's response.
  function stamp(agency, query, rows) {
    const { origin, destination, departure, returnDate, adults = 1, cabin = "economy" } = query;
    // Some agencies cannot filter direct flights. Keep the cheapest rows.
    return rows.filter(row => row && row.departure === departure && row.returnDate === returnDate &&
        Number.isSafeInteger(row.price) && row.price > 0 && row.price <= 99999999 && (!query.direct || row.stops === 0))
      .sort((a, b) => a.price - b.price).slice(0, agency.limit ?? 40)
      .map(row => ({ ...row, origin, destination, adults, cabin: cabinNames[cabin], seller: agency.name }));
  }

  async function search(query, { fetchImpl = globalThis.fetch, signal, only } = {}) {
    const chosen = agencies.filter(agency => !only || only.includes(agency.id));
    const results = await Promise.all(chosen.map(async agency => {
      const support = agency.supports(query);
      if (support !== true) return result(agency.name, support);
      try {
        const offers = stamp(agency, query, await agency.search(query, fetchImpl, signal));
        return result(agency.name, offers.length ? "ok" : "empty", offers);
      } catch (error) {
        return result(agency.name, ["blocked", "limited"].includes(error?.status) ? error.status : "error");
      }
    }));
    return { offers: results.flatMap(r => r.offers), sources: results.flatMap(r => r.sources) };
  }

  const api = { agencies, search, names: agencies.map(agency => agency.name) };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.AgencyFares = api;
})();
