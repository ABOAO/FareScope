"use strict";

const { setTimeout: delay } = require("node:timers/promises");

const endpoint = "https://partners.api.skyscanner.net/apiservices/v3/flights/live/search/";
const cabinClasses = {
  economy: "CABIN_CLASS_ECONOMY", premium_economy: "CABIN_CLASS_PREMIUM_ECONOMY",
  business: "CABIN_CLASS_BUSINESS", first: "CABIN_CLASS_FIRST"
};
const scales = {
  PRICE_UNIT_WHOLE: 1, PRICE_UNIT_CENTI: 100, PRICE_UNIT_MILLI: 1000, PRICE_UNIT_MICRO: 1_000_000
};
const pad = value => String(value).padStart(2, "0");
const localDate = time => time && `${time.year}-${pad(time.month)}-${pad(time.day)}`;

function localTime(time) {
  if (!time) return null;
  const { year, month, day, hour, minute } = time;
  if (![year, month, day, hour, minute].every(Number.isInteger) ||
      month < 1 || month > 12 || day < 1 || day > 31 || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  return `${localDate(time)} ${pad(hour)}:${pad(minute)}`;
}

function queryLeg(from, to, date) {
  const [year, month, day] = date.split("-").map(Number);
  return {
    originPlaceId: { iata: from }, destinationPlaceId: { iata: to },
    date: { year, month, day }
  };
}

function priceInTwd(price) {
  if (!price || (price.currency != null && price.currency !== "TWD") || !Object.hasOwn(scales, price.unit) ||
      !["string", "number"].includes(typeof price.amount) || !/^\d+$/.test(price.amount)) return null;
  const amount = Number(price.amount);
  return Number.isSafeInteger(amount) && amount > 0 ? amount / scales[price.unit] : null;
}

// Live v3 scopes the search by cabinClass. Some providers omit cabin data at
// segment level. Never infer a cabin from airline-specific booking codes.
function matchesCabin(record, cabinClass) {
  if (!record || record.mixedCabin || record.isMixedCabin) return false;
  if (record.cabinClass == null) return true;
  const code = String(record.cabinClass).toUpperCase().replace(/[ -]/g, "_");
  return code === cabinClass || `CABIN_CLASS_${code}` === cabinClass;
}

function bookingLink(value) {
  if (typeof value !== "string" || !/^https:\/\//i.test(value) || !URL.canParse(value)) return null;
  const link = new URL(value);
  // Preserve the provider's original query string and encoding for referral tracking.
  return link.hostname && !link.username && !link.password ? value : null;
}

function carrierCode(carrier) {
  const code = typeof carrier.iata === "string" ? carrier.iata.trim().toUpperCase() : "";
  return /^(?:[A-Z][A-Z0-9]|[0-9][A-Z])$/.test(code) ? code : null;
}

function describeLeg(results, legId, from, to, date, cabinClass) {
  const { legs, places, carriers, segments } = results;
  const leg = legs?.[legId];
  if (!matchesCabin(leg, cabinClass) || places?.[leg.originPlaceId]?.iata !== from ||
      places?.[leg.destinationPlaceId]?.iata !== to || localDate(leg.departureDateTime) !== date) {
    return null;
  }
  const ids = Array.isArray(leg.segmentIds) ? leg.segmentIds : [];
  const stops = Number.isInteger(leg.stopCount) && leg.stopCount >= 0
    ? leg.stopCount : ids.length ? ids.length - 1 : null;
  const duration = Number.isInteger(leg.durationInMinutes) && leg.durationInMinutes > 0
    ? leg.durationInMinutes : null;
  const lines = [];
  const airlines = new Set();
  const codes = new Set();
  const listed = Array.isArray(leg.marketingCarrierIds) ? leg.marketingCarrierIds : [];
  const airport = place => [place?.name, place?.iata].filter(Boolean).join(" ");
  const flights = ids.map(id => segments?.[id]);
  if (flights.length === 0 && stops === 0) flights.push(leg);
  if (!flights.length || flights.some(flight => !matchesCabin(flight, cabinClass)) ||
      places[flights[0].originPlaceId]?.iata !== from ||
      places[flights.at(-1).destinationPlaceId]?.iata !== to ||
      localDate(flights[0].departureDateTime) !== date || flights.length !== stops + 1) return null;

  for (const flight of flights) {
    const origin = airport(places[flight.originPlaceId]);
    const destination = airport(places[flight.destinationPlaceId]);
    const departure = localTime(flight.departureDateTime);
    const arrival = localTime(flight.arrivalDateTime);
    // A leg can contain several airlines. The first one need not market this segment.
    const id = flight.marketingCarrierId || (listed.length === 1 ? listed[0] : null);
    const carrier = id != null ? carriers?.[id] : null;
    const operator = carriers?.[flight.operatingCarrierId]?.name;
    if (!origin || !destination || !departure || !arrival) return null;
    if (!carrier && (id != null || !listed.length)) return null;
    if (!carrier) codes.add(null);
    const names = [];
    for (const marketing of carrier ? [carrier] : listed.map(code => carriers?.[code])) {
      if (typeof marketing?.name !== "string" || !marketing.name.trim()) return null;
      names.push(marketing.name.trim());
      airlines.add(marketing.name.trim());
      codes.add(carrierCode(marketing));
    }
    const code = carrier && carrierCode(carrier);
    const number = code && flight.marketingFlightNumber ? ` ${code}${flight.marketingFlightNumber}` : "";
    const operated = operator && operator !== carrier?.name ? `（由${operator}執飛）` : "";
    const label = carrier ? names[0] : `此程航空為${names.join("、")}，此段行銷航空待確認`;
    lines.push(`${origin} ${departure} → ${destination} ${arrival} · ${label}${number}${operated}`);
  }
  return { airlines, codes, lines, stops, duration, departure: localTime(flights[0].departureDateTime) };
}

function collectOffers(results, query, cabinClass) {
  const offers = [];
  const { origin, destination, departure, returnDate, direct } = query;
  for (const itinerary of Object.values(results.itineraries)) {
    if (!matchesCabin(itinerary, cabinClass) || !Array.isArray(itinerary.legIds) || itinerary.legIds.length !== 2 ||
        !Array.isArray(itinerary.pricingOptions)) continue;
    const outbound = describeLeg(results, itinerary.legIds[0], origin, destination, departure, cabinClass);
    const inbound = describeLeg(results, itinerary.legIds[1], destination, origin, returnDate, cabinClass);
    if (!outbound || !inbound) continue;
    const stops = Math.max(outbound.stops, inbound.stops);
    if (direct && stops !== 0) continue;
    const airline = [...new Set([...outbound.airlines, ...inbound.airlines])].join("、");
    const codes = new Set([...outbound.codes, ...inbound.codes]);
    const details = [
      "去程（機場當地時間）", ...outbound.lines, "回程（機場當地時間）", ...inbound.lines,
      "Skyscanner 依指定艙等查詢，部分航段未列艙等，請在售票頁逐段確認。"
    ].join("\n");
    for (const option of itinerary.pricingOptions) {
      // A multi-link mash-up requires separate purchases. One link cannot buy both legs.
      if (!Array.isArray(option?.items) || option.items.length !== 1 || option.agentIds?.length > 1) continue;
      const item = option.items[0];
      if (!matchesCabin(option, cabinClass) || !matchesCabin(item, cabinClass) ||
          (Array.isArray(item.fares) && item.fares.some(fare => !matchesCabin(fare, cabinClass)))) continue;
      const url = bookingLink(item?.deepLink);
      // The quote is for the entire party. Scale the provider's price unit only.
      const price = priceInTwd(option.price);
      const seller = results.agents?.[item?.agentId ?? option.agentIds?.[0]]?.name;
      if (!url || !price || typeof seller !== "string" || !seller.trim()) continue;
      let notice = "";
      if (option.transferType === "TRANSFER_TYPE_SELF_TRANSFER") {
        notice = "\n自行轉機，航班延誤可能須自費改票，請確認行李重掛及入境要求。";
      } else if (option.transferType === "TRANSFER_TYPE_PROTECTED_SELF_TRANSFER") {
        notice = "\n自行轉機，請向售票商確認轉機保障範圍、行李重掛及入境要求。";
      }
      offers.push({
        seller, airline, price, duration: outbound.duration, stops, url, details: details + notice,
        ...(!codes.has(null) && { carrierCodes: [...codes] }),
        outboundStops: outbound.stops, returnStops: inbound.stops,
        departureTime: outbound.departure, returnTime: inbound.departure
      });
    }
  }
  return offers;
}

async function search(query, { apiKey, fetchImpl = globalThis.fetch, signal = AbortSignal.timeout(20_000) }) {
  if (!apiKey?.trim()) throw new Error("未設定 Skyscanner API 金鑰。");
  const { origin, destination, departure, returnDate, adults = 1, cabin = "economy" } = query;
  if (!Number.isInteger(adults) || adults < 1 || adults > 9 ||
      typeof cabin !== "string" || !Object.hasOwn(cabinClasses, cabin)) {
    throw new Error("Skyscanner 查詢人數或艙等無效。");
  }
  if (adults > 8) return { offers: [], partial: true, reason: "Skyscanner 最多支援 8 位成人，已略過此來源。" };
  const cabinClass = cabinClasses[cabin];
  const body = JSON.stringify({
    query: {
      market: "TW", locale: "zh-TW", currency: "TWD", adults, cabinClass, nearbyAirports: false,
      queryLegs: [queryLeg(origin, destination, departure), queryLeg(destination, origin, returnDate)]
    }
  });
  let results;
  let token;
  for (let poll = 0; poll <= 10; poll++) {
    if (poll) await delay(1000, undefined, { signal });
    signal.throwIfAborted();
    const path = poll ? `poll/${encodeURIComponent(token)}` : "create";
    const response = await fetchImpl(endpoint + path, {
      method: "POST", signal, redirect: "error",
      headers: { "x-api-key": apiKey, "Content-Type": "application/json" },
      body: poll ? undefined : body
    });
    if (!response.ok) {
      const message = [401, 403].includes(response.status) ? "授權失敗"
        : response.status === 429 ? "查詢次數超過限制" : "查詢失敗";
      throw Object.assign(new Error(`Skyscanner ${message}（HTTP ${response.status}）。`), { status: response.status });
    }
    const page = await response.json();
    if (page?.query && ((page.query.adults != null && page.query.adults !== adults) ||
        (page.query.currency != null && page.query.currency !== "TWD") || !matchesCabin(page.query, cabinClass))) {
      throw new Error("Skyscanner 回傳的查詢條件或幣別不符。");
    }
    const complete = page?.status === "RESULT_STATUS_COMPLETE";
    if (!complete && page?.status !== "RESULT_STATUS_INCOMPLETE") throw new Error("Skyscanner 查詢失敗。");
    if (page.action === "RESULT_ACTION_REPLACED" || (!results && page.content?.results)) {
      results = page.content?.results;
    }
    if (complete || poll === 10) {
      if (!results?.itineraries || typeof results.itineraries !== "object" || Array.isArray(results.itineraries)) {
        throw new Error("Skyscanner 沒有回傳可讀取的行程資料。");
      }
      return { offers: collectOffers(results, query, cabinClass), partial: !complete || page.action === "RESULT_ACTION_OMITTED" };
    }
    token = page.sessionToken || token;
    if (!token || typeof token !== "string") throw new Error("Skyscanner 未提供續查資料。");
  }
}

module.exports = { search };
