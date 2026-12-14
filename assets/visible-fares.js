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
    const name = mountain ? "山富旅遊" : "Google 航班";
    const result = (status, offers = []) => ({ offers, sources: [{ name, status, count: offers.length }] });
    if (!mountain && !google) return { offers: [], sources: [] };
    const compact = s => s.replace(/\s+/g, " ").trim();
    const visible = selector => Array.from(doc.querySelectorAll(selector)).filter(node => node.getClientRects().length);
    const textOf = selector => compact(visible(selector).map(node => node.innerText).join(" "));
    // Only read the flight search, fare list and currency control. Account
    // menus and the rest of the browser tab are outside these selectors.
    const heading = mountain
      ? textOf(".searched-info-summarize, .IATA-code, .fz-08.primary-color")
      : textOf('[role="search"], [role="main"], main, footer button');
    if (/驗證碼|異常情況|確認要求確實|請確認您是人類|unusual traffic|verify you are human|captcha|just a moment/i
      .test(doc.title + " " + heading.slice(0, 550)) || visible('iframe[title*="captcha" i], .g-recaptcha').length) {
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
      : ["tfs", "hl", "gl", "curr"];
    for (const key of keys) {
      const values = location.searchParams.getAll(key);
      if (values.length !== 1 || (expected && expected.searchParams.get(key) !== values[0])) return result("empty");
      clean.searchParams.set(key, values[0]);
    }
    const base = { origin, destination, departure, returnDate, adults, cabin: cabinName, cabinCode: cabin,
      seller: name, taxes: "含稅", url: clean.href };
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
