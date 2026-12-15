"use strict";

function createSource({ validDate }) {
  const host = "https://cheapfly.gocarry.tw";
  const name = "GoCarry";
  // Airport pairs listed in the public search form's route_pairs on 2026-12-14.
  const destinations = {
    TPE: "AMS BCN BKI BKK BOM BOS BWN CAI CAN CDG CEB CGK CJJ CJU CMB CNX CRK CTS CXR DAD DEL DMK DOH DPS DXB EWR FCO FRA FUK GMP HAN HGH HIJ HKG HKT HND IAD ICN ISG IST ITM JFK KHH KIX KLO KMJ KMQ KNH KNO KOJ KTM KUL LAX LGW LHR LPQ MAD MFM MMY MNL MUC MXP MYJ MZG NGO NGS NKG NRT OKA PEK PEN PKX PNH PQC PUS PVG RGN RMQ SAI SAW SDJ SEA SFO SGN SHA SHI SIN SUB SZX TAE TAG TAK TAO TFU VIE VTE WUH XMN YIA ZRH",
    KHH: "BKI BKK BWN CAN CEB CGK CJJ CJU CNX CRK CTS CXR DAD DMK DPS FUK GMP HAN HIJ HKG HKT ICN ISG KIX KLO KMJ KNH KOJ KUL MFM MMY MNL MZG NGO NRT OKA PEK PEN PKX PNH PQC PUS PVG SAI SGN SHA SHI SIN SUB SZX TAE TAG TAK TPE VTE XMN",
    RMQ: "BKI BKK CJJ CJU CRK DAD DMK FUK HAN HKG ICN ISG KIX MFM MMY NRT OKA PNH SGN TAE",
    TSA: "FUK GMP HND KHH KNH MZG SHA XMN"
  };
  const routes = Object.entries(destinations).flatMap(([from, list]) => list.split(" ").map(to => from + "-" + to));

  function searchUrl({ origin, destination, departure, returnDate, direct, adults = 1 }) {
    const params = { trip_mode: "roundtrip", origin, destination };
    if (departure || returnDate) {
      if (!validDate(departure) || !validDate(returnDate) || returnDate < departure) {
        throw new Error("GoCarry 日期不完整");
      }
      params.dep_from = departure;
      params.ret_to = returnDate;
    }
    params.passengers = adults;
    if (direct) params.direct_only = 1;
    if (departure) params.date_flex_days = 0;
    params.sort = "price_asc";
    return host + "/snapshots?" + Object.entries(params).map(([key, value]) => key + "=" + encodeURIComponent(value)).join("&");
  }

  function parseCard(card, { origin, destination, adults = 1 }, direct) {
    const route = card.match(/deal-route-main">\s*([A-Z]{3})(?:｜[^<→]*)?\s*→\s*([A-Z]{3})(?:｜[^<]*)?\s*<\/div>/);
    const dates = card.match(/>日期<\/span>\s*<span class="deal-meta-value">\s*(\d{4}-\d\d-\d\d)\s*\/\s*(\d{4}-\d\d-\d\d)(?: (\d\d:\d\d))?\s*<\/span>/);
    const path = card.match(/href="(\/snapshot\/\d+\?passengers=[1-8])"/)?.[1];
    if (!path?.endsWith("passengers=" + adults)) return null;
    // Multi-person cards also contain an estimated total in a small tag.
    // Retain the original per-person price, not the estimate or the bag fee.
    const amount = card.match(/class="price-tag-sm">\s*NT\$\s*(\d{1,3}(?:,\d{3})+|\d+)\s*(?:<small\b[^>]*>[^<]*<\/small>\s*)?<\/div>/)?.[1];
    const price = Number(amount?.replace(/,/g, ""));
    if (!path || route?.[1] !== origin || route[2] !== destination || !Number.isSafeInteger(price) || price <= 0 ||
        !dates || !validDate(dates[1]) || !validDate(dates[2]) || dates[1] > dates[2]) return null;

    const airline = card.match(/deal-airline-chip">([^<]{1,100})<\/span>/)?.[1].trim() || "";
    // The airline chip can include an explicit two-character marketing code.
    // Other labels on this card refer to the seller or to estimates.
    const codes = [...airline.matchAll(/\(([A-Z0-9]{2})\)/g)].map(match => match[1]);
    if (/^[A-Z0-9]{2}$/.test(airline)) codes.push(airline);
    const carrierCodes = [...new Set(codes.filter(code => /[A-Z]/.test(code)))];
    const source = card.match(/>來源<\/span>\s*<span class="deal-meta-value">([^<]{1,180})<\/span>/)?.[1].trim();
    const observedAt = card.match(/>更新時間<\/span>\s*<span class="deal-meta-value">(\d\d-\d\d \d\d:\d\d)<\/span>/)?.[1];
    // Local departure times of both legs. The outbound label repeats only the
    // month and day, which must agree with the card's own departure date.
    const clock = value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value || "");
    const leave = card.match(/>去程時間<\/span>\s*<strong>\s*(\d\d)\/(\d\d)\s+(\d\d:\d\d)\s*<\/strong>/);
    const departureTime = leave && clock(leave[3]) && leave[1] === dates[1].slice(5, 7) &&
      leave[2] === dates[1].slice(8) ? dates[1] + " " + leave[3] : null;
    const returnTime = clock(dates[3]) ? dates[2] + " " + dates[3] : null;
    return {
      origin, destination, departure: dates[1], returnDate: dates[2], price, seller: name,
      airline, ...(carrierCodes.length ? { carrierCodes } : {}),
      cabin: null, duration: null, stops: direct ? 0 : null, url: host + path, observedAt,
      ...(departureTime ? { departureTime } : {}), ...(returnTime ? { returnTime } : {}),
      details: source ? "GoCarry 所列票價來源為 " + source : ""
    };
  }

  function requests(query) {
    const { origin, destination, adults = 1, cabin = "economy" } = query;
    if (!routes.includes(origin + "-" + destination)) return [{ name, status: "unsupported" }];
    if (cabin !== "economy") return [{ name, status: "cabin" }];
    if (!Number.isInteger(adults) || adults < 1 || adults > 8) return [{ name, status: "adults" }];
    return [{ name, url: searchUrl(query) }];
  }

  function parse(query, request, html, earliest = "", includeNearby = false) {
    const { origin, destination, direct, adults = 1 } = query;
    const onlyDirect = /<select name="direct_only">[^<]*<option[^>]*>不限<\/option>\s*<option value="1" selected>只看直飛<\/option>/.test(html);
    if (!html.includes('name="trip_mode" value="roundtrip" checked') || !html.includes(`人數：${adults} 人`) ||
        !html.includes("出發：" + origin) || !html.includes("目的地：" + destination) || (direct && !onlyDirect)) {
      throw new Error("GoCarry 回傳的條件不符");
    }
    // A search can also return nearby dates. Keep each card's own dates and
    // source price. Never use the estimated checked-baggage cost or /go/ links.
    const offers = new Map();
    const cards = html.matchAll(/<article\b[^>]*data-ticket-card>([\s\S]*?)<\/article>/g);
    for (const [, card] of cards) {
      const offer = parseCard(card, query, onlyDirect);
      if (offer) offers.set(offer.url, offer);
    }
    if (!offers.size && !html.includes("共 0 筆")) throw new Error("GoCarry 無法辨識票價");
    return [...offers.values()].filter(offer => offer.departure >= earliest && (includeNearby ||
      (offer.departure === query.departure && offer.returnDate === query.returnDate)));
  }
  return { routes, requests, parse };
}

const { routes, requests, parse } = createSource(require("../assets/fares"));
async function search(query, { fetchImpl = globalThis.fetch, signal = AbortSignal.timeout(8000) } = {}) {
  const [request] = requests(query);
  const result = (offers, status) => ({ offers, sources: [{ name: request.name, status, count: offers.length }] });
  if (request.status) return result([], request.status);
  const response = await fetchImpl(request.url, { signal, credentials: "omit", redirect: "error" });
  if (!response.ok) throw new Error("GoCarry 搜尋頁無法讀取");
  const offers = parse(query, request, await response.text(), "", true);
  return result(offers, offers.length ? "ok" : "empty");
}

module.exports = { search, routes, createSource };
