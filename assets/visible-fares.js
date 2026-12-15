"use strict";

(() => {
  // Keep this function self-contained. Playwright serialises it for page.evaluate,
  // and a browser extension can run the same reader in its isolated world.
  function extract(query, doc = document) {
    const { origin, destination, departure, returnDate, adults = 1, cabin = "economy" } = query;
    const cabinName = { economy: "經濟艙", premium_economy: "豪華經濟艙", business: "商務艙", first: "頭等艙" }[cabin];
    const location = new URL(doc.location.href);
    const mountain = location.origin === "https://www.travel4u.com.tw" && location.pathname === "/flight/search/";
    const google = location.origin === "https://www.google.com" && location.pathname === "/travel/flights/search";
    const trip = location.origin === "https://tw.trip.com" && location.pathname === "/flights/showfarefirst";
    const ez = location.origin === "https://flight.eztravel.com.tw" && /^\/tickets-roundtrip-[A-Z]{3}-[A-Z]{3}\/$/.test(location.pathname);
    const lion = location.origin === "https://flight.liontravel.com" && location.pathname === "/search";
    const name = mountain ? "山富旅遊" : google ? "Google 航班" : trip ? "Trip.com" : ez ? "易遊網 ezTravel" : "雄獅旅遊";
    const result = (status, offers = []) => ({ offers, sources: [{ name, status, count: offers.length }] });
    if (!mountain && !google && !trip && !ez && !lion) return { offers: [], sources: [] };
    const compact = s => s.replace(/\s+/g, " ").trim();
    const visible = selector => Array.from(doc.querySelectorAll(selector)).filter(node => node.getClientRects().length);
    const textOf = selector => compact(visible(selector).map(node => node.innerText).join(" "));
    // Only read the flight search, fare list and currency control. Account
    // menus and the rest of the browser tab are outside these selectors.
    const heading = mountain
      ? textOf(".searched-info-summarize, .IATA-code, .fz-08.primary-color")
      : google ? textOf('[role="search"], [role="main"], main, footer button')
      : trip ? textOf('[data-testid="trip_info_area"], .new-m-main-tit__content')
      : ez ? textOf(".list-main-title, .list-main-desc, .passenger-select .search-term__content, .cabin-select")
      : textOf(".breadcrumb, li.active");
    if (/驗證碼|異常情況|確認要求確實|請確認您是人類|unusual traffic|verify you are human|captcha|just a moment|challenge validation|request unsuccessful|incapsula|access denied|身分驗證|維護網路安全/i
      .test(doc.title + " " + heading.slice(0, 550)) || visible('iframe[title*="captcha" i], iframe[title*="challenge" i], ' +
        'iframe[src*="captcha-delivery.com"], #DATADOME-CHALLENGE, .g-recaptcha').length) {
      return result("blocked");
    }
    const amount = value => {
      if (!/^(?:\d{1,3}(?:,\d{3})+|\d+)$/.test(value)) return null;
      const price = Number(value.replaceAll(",", ""));
      return Number.isSafeInteger(price) && price > 0 && price <= 99999999 ? price : null;
    };
    const duration = value => {
      const m = value.match(/(\d+)\s*小時(?:\s*(\d+)\s*分)?|(\d+)\s*分/);
      return m ? Number(m[1] || 0) * 60 + Number(m[2] || m[3] || 0) : null;
    };
    const stops = text => {
      if (/直飛|直達/.test(text)) return 0;
      const count = text.match(/轉機\s*(\d+)\s*次/)?.[1];
      return count ? Number(count) : null;
    };
    const clean = new URL(location.pathname, location.origin);
    const expected = query.expectedUrl && new URL(query.expectedUrl);
    if (expected && (expected.origin !== location.origin || expected.pathname !== location.pathname)) return result("empty");
    // Only forward search fields. Never forward a whole tab URL or page.
    const keys = mountain
      ? ["adult", "arr_location_codes", "arr_location_types", "cabin_class", "child", "dep_dates",
        "dep_location_codes", "dep_location_types", "return_date", "trip"]
      : google ? ["tfs", "hl", "gl", "curr"]
      : trip ? ["dcity", "acity", "dairport", "aairport", "ddate", "rdate", "triptype", "class", "quantity", "adult", "child",
        "infant", "curr"]
      : ez ? ["adults", "children", "infants", "cabintype", "airline", "direct", "dport", "aport", "outbounddate", "inbounddate"]
      : ["Adt", "ArrCity1", "ArrCity2", "ArrCountry1", "ArrCountry2", "Arrive1", "Arrive2", "Chd", "ClsType", "DepCity1", "DepCity2",
        "DepCountry1", "DepCountry2", "DepDate1", "DepDate2", "Depart1", "Depart2", "Inf", "NoTrans", "Rtow"];
    for (const key of keys) {
      const values = location.searchParams.getAll(key);
      if (values.length !== 1 || (expected && expected.searchParams.get(key) !== values[0])) return result("empty");
      clean.searchParams.set(key, values[0]);
    }
    // Trip.com does not say in the fare list whether its prices include tax.
    const base = { origin, destination, departure, returnDate, adults, cabin: cabinName, cabinCode: cabin,
      seller: name, ...(trip ? {} : { taxes: "含稅" }), url: clean.href };
    const pending = "回程待選，航空公司、轉機及價格依搭配而變動。";
    const offers = [];
    const reference = (out, price) => ({
      ...base, airline: out.airline, price, duration: out.duration, stops: null, outboundOnly: true,
      outboundStops: out.stops, returnStops: null, departureTime: out.time,
      details: "去程 " + out.summary + "\n此為全部成人的含稅來回參考價。回程待選，航空公司、轉機及價格依搭配而變動。"
    });

    if (mountain) {
      const params = location.searchParams;
      const trip = heading.match(/成人\s*(\d+)\s*位、孩童\s*0\s*位\s*來回，(\S+艙)\s*出發日期：\s*(\d{4}-\d\d-\d\d)\s*回程日期：\s*(\d{4}-\d\d-\d\d)/);
      if (!trip || Number(trip[1]) !== adults || trip[2] !== cabinName || trip[3] !== departure || trip[4] !== returnDate ||
          params.get("dep_location_codes") !== origin || params.get("arr_location_codes") !== destination ||
          params.get("dep_dates") !== departure || params.get("return_date") !== returnDate ||
          params.get("adult") !== String(adults) || params.get("child") !== "0" || params.get("trip") !== "2" ||
          params.get("dep_location_types") !== "1" || params.get("arr_location_types") !== "1" ||
          params.get("cabin_class") !== { economy: "2", premium_economy: "3", business: "1", first: "0" }[cabin] ||
          !heading.includes("所有乘客來回總價皆為「含稅價」")) return result("empty");

      function readLeg(card, from, to, date) {
        const lines = card.innerText.split("\n").map(compact).filter(Boolean);
        const flight = lines[1]?.match(/^([A-Z0-9]{2})-(\d{1,4})\s*\/\s*([^ (]+艙)/);
        if (!flight || !/[A-Z]/.test(flight[1]) || flight[3] !== cabinName || lines[0].length > 80 ||
            lines[1].length > 60 || /混艙|混合艙|不同艙等/.test(card.innerText) ||
            !/^\d\d:\d\d$/.test(lines[2]) || !lines[3]?.startsWith(from + " ")) return null;
        const end = lines.findIndex((line, i) => i > 4 && line.startsWith(to + " ") && /^\d\d:\d\d(?:\+\d)?$/.test(lines[i - 1]));
        if (end < 0 || end > 20) return null;
        const airline = lines[0].replace(/\s*\[廉航\]$/, "").trim();
        const total = lines.find(line => /^共\s*NT\$/.test(line));
        const price = amount(total?.match(/^共\s*NT\$\s*([\d,]+)$/)?.[1]);
        const route = lines.slice(2, end + 1).join(" ");
        return { airline, price, code: flight[1], stops: stops(route), duration: duration(route),
          summary: date + " " + airline + " " + lines[1] + " " + route, time: date + " " + lines[2] };
      }

      const cards = visible(".flight-wrap");
      const selected = cards.find(card => card.innerText.includes("去程已選擇"));
      if (selected) {
        const out = readLeg(selected, origin, destination, departure);
        if (!out || !heading.includes("選擇回程航班 " + destination + " " + origin)) return result("empty");
        for (const card of cards) {
          if (!card.innerText.includes("選擇回程")) continue;
          const back = readLeg(card, destination, origin, returnDate);
          if (!back?.price) continue;
          const known = out.stops !== null && back.stops !== null;
          const count = known ? Math.max(out.stops, back.stops) : null;
          if (query.direct && count !== 0) continue;
          offers.push({
            ...base, price: back.price, duration: out.duration, stops: count,
            airline: [...new Set([out.airline, back.airline])].join("、"),
            ...(count === 0 && { carrierCodes: [...new Set([out.code, back.code])] }),
            outboundStops: out.stops, returnStops: back.stops, departureTime: out.time, returnTime: back.time,
            details: "去程 " + out.summary + "\n回程 " + back.summary +
              (count === 0 ? "" : "\n轉機行程只列各程首段航空，請至山富確認其餘航段。")
          });
        }
      } else if (heading.includes("選擇出發航班 " + origin + " " + destination)) {
        for (const card of cards) {
          if (!card.innerText.includes("選擇去程")) continue;
          const out = readLeg(card, origin, destination, departure);
          if (out?.price && (!query.direct || out.stops === 0)) offers.push(reference(out, out.price));
        }
      }
    } else if (trip) {
      // Each card states the outbound date, time and the total for all
      // adults in its label. The visible amount is the price per adult.
      const params = location.searchParams;
      const code = { economy: "y", premium_economy: "s", business: "c", first: "f" }[cabin];
      if (params.get("dairport") !== origin.toLowerCase() || params.get("aairport") !== destination.toLowerCase() ||
          params.get("ddate") !== departure || params.get("rdate") !== returnDate || params.get("triptype") !== "rt" ||
          params.get("class") !== code || params.get("adult") !== String(adults) || params.get("quantity") !== String(adults) ||
          params.get("child") !== "0" || params.get("infant") !== "0" || params.get("curr") !== "TWD" ||
          !heading.includes(adults + " 成人 · " + cabinName) || !heading.includes("1. 前往")) return result("empty");
      const legPattern = new RegExp("(\\d\\d:\\d\\d) " + origin + "(?: [A-Z0-9]{1,3})? (\\d+ 小時(?: \\d+ 分)?|\\d+ 分) " +
        "(.{1,120}?) (\\d\\d:\\d\\d)(?: ?\\+\\d+天?)? " + destination + "(?: |$)");
      for (const card of visible('[data-testid^="u-flight-card-"]')) {
        const text = compact(card.innerText);
        if (text.length > 600 || /混艙|混合艙|不同艙等/.test(text)) continue;
        const label = compact(card.querySelector('.flight-info[role="group"]')?.getAttribute("aria-label") || "");
        const said = label.match(/^航班於 (\d{4}-\d\d-\d\d) (\d\d:\d\d):00 從 .{1,80}? 出發，.{1,200} 來回價格：TWD([\d,]+)$/);
        const leg = text.match(legPattern);
        const each = amount(text.match(/ TWD([\d,]+)(?: \S{1,8})? 來回(?: |$)/)?.[1] || "");
        const total = amount(said?.[3] || "");
        if (!leg || !said || !each || said[1] !== departure || said[2] !== leg[1] || total !== each * adults) continue;
        const count = leg[3] === "直飛" ? 0 : (leg[3].match(/停留/g) || []).length || null;
        if (query.direct && count !== 0) continue;
        const airline = compact(Array.from(card.querySelectorAll(".flight-info-airline [aria-label]"))
          .map(node => node.getAttribute("aria-label")).filter(Boolean).join("、"));
        if (!airline || airline.length > 80) continue;
        const codes = [...new Set(Array.from(card.querySelectorAll(".flt-card-airline-logo img"))
          .map(img => (img.getAttribute("src") || "").match(/\/([a-z0-9]{2})\.(?:webp|png)$/)?.[1]?.toUpperCase())
          .filter(code => code && /[A-Z]/.test(code)))];
        const bags = text.match(/託運行李 (\d+ x \d+ 公斤|\d+ 公斤)/)?.[1];
        offers.push({
          ...base, airline, price: total, duration: duration(leg[2]), stops: null, outboundOnly: true,
          outboundStops: count, returnStops: null, departureTime: departure + " " + leg[1],
          ...(codes.length ? { carrierCodes: codes } : {}),
          details: "去程 " + departure + " " + airline + " " + leg[1] + " " + origin + " → " + leg[4] + " " + destination +
            " · " + leg[2] + " · " + leg[3] + (bags ? " · 託運行李 " + bags : "") +
            "\n此為全部成人的來回參考價，Trip.com 列表未註明是否含稅。" + pending
        });
      }
    } else if (ez) {
      // ezTravel lists an average price per adult, including tax, for the
      // cheapest return that can be paired with each outbound flight.
      const params = location.searchParams;
      const code = { economy: "tourist", premium_economy: "seniortourist", business: "business", first: "first" }[cabin];
      const dayFirst = iso => iso.slice(8) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4);
      const [year, month, day] = departure.split("-");
      if (params.get("dport") !== origin || params.get("aport") !== destination ||
          params.get("outbounddate") !== dayFirst(departure) || params.get("inbounddate") !== dayFirst(returnDate) ||
          params.get("adults") !== String(adults) || params.get("children") !== "0" || params.get("infants") !== "0" ||
          params.get("cabintype") !== code || params.get("direct") !== String(!!query.direct) ||
          !heading.includes("去程:" + year + "年" + month + "月" + day + "日") || !heading.includes("(" + origin + ")") ||
          !heading.includes("(" + destination + ")") || !heading.includes("價格為每人均價") ||
          !heading.includes(adults + " 成人 · 0 孩童 · 0 嬰兒") || !heading.includes(cabinName)) return result("empty");
      const rowPattern = new RegExp("^(.{1,60}?) (\\d\\d:\\d\\d) " + origin + "[A-Z0-9]{0,3} (?:(?:轉機|中停)(\\d)次 )?" +
        "(\\d\\d:\\d\\d)(?: ?\\+\\d)? " + destination + "[A-Z0-9]{0,3} (\\d+)h(?:(\\d+)m)? 航班資訊 TWD([\\d,]+)起 來回含稅價");
      for (const card of visible("li.flight-list-item")) {
        const row = compact(card.querySelector(".flight-single-head")?.innerText || "").match(rowPattern);
        const each = amount(row?.[7] || "");
        if (!row || !each || !Number.isSafeInteger(each * adults)) continue;
        const direct = !row[3] && !!card.querySelector(".flight-transfer .icon-arrow-direct");
        const count = row[3] ? Number(row[3]) : direct ? 0 : null;
        if (query.direct && count !== 0) continue;
        const flights = Array.from(card.querySelectorAll(".airline-popover li"))
          .map(li => compact(li.innerText).match(/([A-Z0-9]{2})(\d{1,4})$/)).filter(Boolean);
        const codes = [...new Set(flights.map(m => m[1]).filter(c => /[A-Z]/.test(c)))];
        const minutes = Number(row[5]) * 60 + Number(row[6] || 0);
        offers.push({
          ...base, airline: row[1], price: each * adults, duration: minutes, stops: null, outboundOnly: true,
          outboundStops: count, returnStops: null, departureTime: departure + " " + row[2],
          ...(codes.length ? { carrierCodes: codes } : {}),
          details: "去程 " + departure + " " + row[1] + (flights.length ? " " + flights.map(m => m[0]).join("/") : "") + " " +
            row[2] + " " + origin + " → " + row[4] + " " + destination + " · " + row[5] + " 小時" + (row[6] ? " " + row[6] + " 分" : "") +
            " · " + (count === 0 ? "直飛" : count ? "轉機 " + count + " 次" : "轉機未確認") +
            "\n易遊網列出每人均價 NT$" + each.toLocaleString("en-US") + " 起（含稅），此為乘以 " + adults + " 位成人的來回參考價。" + pending
        });
      }
    } else if (lion) {
      // Lion pairs an outbound and a return on each card and lists the
      // round-trip price per adult, tax included. The card's hidden flight
      // details give each leg's start date and flight numbers.
      const params = location.searchParams;
      const fields = visible(".inputSkin_group_content input").map(input => compact(input.value || ""));
      const slash = iso => iso.replaceAll("-", "/");
      if (params.get("Depart1") !== origin || params.get("Arrive1") !== destination || params.get("Depart2") !== destination ||
          params.get("Arrive2") !== origin || params.get("DepDate1") !== departure || params.get("DepDate2") !== returnDate ||
          params.get("Adt") !== String(adults) || params.get("Chd") !== "0" || params.get("Inf") !== "0" || params.get("Rtow") !== "1" ||
          params.get("ClsType") !== String({ economy: 1, premium_economy: 2, business: 3, first: 4 }[cabin]) ||
          params.get("NoTrans") !== (query.direct ? "T" : "F") || !/(?:^| )來回(?: |$)/.test(heading) ||
          !fields.includes(slash(departure)) || !fields.includes(slash(returnDate)) ||
          !fields.some(value => value.replace(/\s/g, "") === "共" + adults + "人，" + cabinName)) return result("empty");
      // Prices still change while the search is running.
      if (!doc.querySelector(".progress-bar__inner.complete")) return result("empty");
      const leg = (from, to) => "(\\d\\d:\\d\\d) " + from + " \\S+ (\\d+h(?:\\d+m)?|\\d+m)(?: ((?:轉機|中停)\\d次)\\S*)? " +
        "(\\d\\d:\\d\\d(?:[+-]\\d)?) " + to + " \\S+";
      const pattern = new RegExp("(?:^| )" + leg(origin, destination) + " " + leg(destination, origin) +
        " (.{1,40}?)(?: 廉價航空)? TWD([\\d,]+) 大人來回含稅價(?: |$)");
      const minutes = text => Number(text.match(/(\d+)h/)?.[1] || 0) * 60 + Number(text.match(/(\d+)m/)?.[1] || 0);
      const hours = text => text.replace(/(\d+)h/, "$1 小時 ").replace(/(\d+)m/, "$1 分").trim();
      const starts = (date, time) => new RegExp("^" + date.slice(5).replace("-", "/") + "\\(.\\) " + time + "$");
      for (const card of visible(".flightCard")) {
        const row = compact(card.innerText).match(pattern);
        const each = amount(row?.[10] || "");
        if (!row || !each || !Number.isSafeInteger(each * adults)) continue;
        const blocks = Array.from(card.querySelectorAll('[class*="flightDetails--"]'));
        const legs = blocks.map(block => ({
          start: compact(block.querySelector('[class*="segmentInfo--"] span')?.textContent || ""),
          flights: Array.from(block.querySelectorAll('[class*="airportInfo--"] span'))
            .map(span => compact(span.textContent).match(/ ([A-Z0-9]{2})(\d{1,4})$/))
        }));
        if (legs.length !== 2 || legs.some(l => !l.flights.length || l.flights.some(f => !f)) ||
            !starts(departure, row[1]).test(legs[0].start) || !starts(returnDate, row[5]).test(legs[1].start)) continue;
        const [out, back] = [[row[3], legs[0]], [row[7], legs[1]]].map(([text, l]) =>
          text ? Number(text.match(/\d/)[0]) : l.flights.length === 1 ? 0 : null);
        const stops = out === null || back === null ? null : Math.max(out, back);
        if (query.direct && stops !== 0) continue;
        const codes = [...new Set(legs.flatMap(l => l.flights.map(f => f[1])).filter(c => /[A-Z]/.test(c)))];
        const say = (count, text) => count === 0 ? "直飛" : text ? text.replace(/(\d)次/, " $1 次") : "轉機未確認";
        offers.push({
          ...base, airline: row[9], price: each * adults, duration: minutes(row[2]), stops, outboundStops: out, returnStops: back,
          departureTime: departure + " " + row[1], returnTime: returnDate + " " + row[5], carrierCodes: codes,
          details: "去程 " + departure + " " + legs[0].flights.map(f => f[1] + f[2]).join("/") + " " + row[1] + " " + origin + " → " +
            row[4] + " " + destination + " · " + hours(row[2]) + " · " + say(out, row[3]) +
            "\n回程 " + returnDate + " " + legs[1].flights.map(f => f[1] + f[2]).join("/") + " " + row[5] + " " + destination + " → " +
            row[8] + " " + origin + " · " + hours(row[6]) + " · " + say(back, row[7]) +
            "\n雄獅列出每位成人來回含稅價 NT$" + each.toLocaleString("en-US") + "，此為 " + adults + " 位成人的總價。行李與票價規定請至原站確認。"
        });
      }
    } else {
      const token = location.searchParams.get("tfs");
      if (!token || !/^[A-Za-z0-9_-]{1,200}$/.test(token) || location.searchParams.get("curr") !== "TWD" ||
          location.searchParams.get("gl") !== "TW" || location.searchParams.get("hl") !== "zh-TW" ||
          !heading.includes("來回 " + adults + " " + cabinName) || !heading.includes("去程航班") ||
          !heading.includes(adults + " 位成人的價格 (含稅及其他費用)") ||
          !/幣別\s*TWD|貨幣\s*TWD|新台幣|新臺幣|NT\$/.test(heading)) return result("empty");
      // The public search link carries both airport pairs and full ISO dates.
      // Avoid assigning these totals to a changed search or a different year.
      let trip;
      try { trip = atob(token.replaceAll("-", "+").replaceAll("_", "/")); }
      catch { return result("empty"); }
      const fields = trip.match(/\d{4}-\d\d-\d\d|[A-Z]{3}/g);
      if (fields?.join() !== [departure, origin, destination, returnDate, destination, origin].join()) {
        return result("empty");
      }
      const timePattern = "((?:凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|晚間|深夜)?\\d{1,2}:\\d{2}(?:\\+\\d)?)";
      const flightPattern = new RegExp(timePattern + "\\s*[–-]\\s*" + timePattern + "\\s+(.{1,100}?)\\s+\\d+\\s*(?:小時|分鐘)");
      for (const row of visible('[role="main"] li, main li')) {
        const text = compact(row.innerText);
        if (!text.includes(origin + "–" + destination) || text.length > 600 || /混艙|混合艙|不同艙等/.test(text)) continue;
        const price = amount(text.match(/(?:^|\s)(?:NT)?\$\s*([\d,]+)\s*來回票價/)?.[1]);
        const flight = text.match(flightPattern);
        if (!price || !flight || (query.direct && stops(text) !== 0)) continue;
        const time = flight[1];
        const carriers = flight[3].replace(/(航空)(?=[\u4e00-\u9fff])(?!承運方)/g, "$1、");
        const airline = carriers.split(/承運方[：:]/)[0].trim();
        if (!airline) continue;
        offers.push(reference({ airline, duration: duration(text), stops: stops(text), time: departure + " " + time,
          summary: departure + " " + origin + " → " + destination + " " + carriers + " " + time + " – " + flight[2] }, price));
      }
    }
    // Some sites repeat the same visible itinerary and fare. Count identical
    // cards once, keeping distinct flights even if prices are the same.
    const unique = new Map(offers.map(offer => [JSON.stringify(offer), offer]));
    return result(unique.size ? "ok" : "empty", [...unique.values()]);
  }

  if (typeof module !== "undefined" && module.exports) module.exports = { extract };
  else globalThis.VisibleFares = { extract };
})();
