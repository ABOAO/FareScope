"use strict";

const classes = { economy: "1", premium_economy: "2", business: "3", first: "4" };
const cabins = {
  economy: /^(?:economy(?: class)?|經濟艙)$/i,
  premium_economy: /^(?:premium[ _-]economy(?: class)?|(?:豪華|優選|高級|特選|尊榮)經濟艙)$/i,
  business: /^(?:business(?: class)?|商務艙)$/i,
  first: /^(?:first(?: class)?|頭等艙)$/i
};
const cabinNames = /\b(?:premium[ _-]economy|economy|business|first)(?: class)?\b|(?:豪華|優選|高級|特選|尊榮)?經濟艙|商務艙|頭等艙/gi;
const validPrice = value => Number.isFinite(value) && value > 0;
const validAirport = place => /^[A-Z]{3}$/.test(place?.id) &&
  /^\d{4}-\d{2}-\d{2} (?:[01]\d|2[0-3]):[0-5]\d$/.test(place?.time);

function matchesLeg(leg, from, to, date, direct, cabin) {
  const flights = leg?.flights;
  if (!Array.isArray(flights) || !flights.length || leg.separate_tickets || leg.mixed_cabin ||
      (leg.type && !/^(?:round trip|來回|來回機票|往返)$/i.test(leg.type)) ||
      (direct && (flights.length !== 1 || leg.layovers?.length))) return false;
  return flights.every(flight => validAirport(flight?.departure_airport) &&
    validAirport(flight.arrival_airport) && cabins[cabin].test(flight.travel_class) &&
    typeof flight.airline === "string" && flight.airline.trim()) &&
    flights[0].departure_airport.id === from &&
    flights[0].departure_airport.time.startsWith(date + " ") &&
    flights.at(-1).arrival_airport.id === to;
}

function lowest(page, tokenField, criteria) {
  const candidates = [page.best_flights, page.other_flights].filter(Array.isArray).flat();
  return candidates.filter(leg => typeof leg?.[tokenField] === "string" && leg[tokenField] &&
    validPrice(leg.price) && matchesLeg(leg, ...criteria)).sort((a, b) => a.price - b.price)[0];
}

function sameFlights(selected, requested) {
  return selected.flights.length === requested.flights.length && selected.flights.every((flight, i) => {
    const other = requested.flights[i];
    return flight.flight_number === other.flight_number &&
      flight.departure_airport.id === other.departure_airport.id &&
      flight.departure_airport.time === other.departure_airport.time &&
      flight.arrival_airport.id === other.arrival_airport.id &&
      flight.arrival_airport.time === other.arrival_airport.time;
  });
}

function googleLink(value) {
  if (typeof value !== "string" || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.port || url.username || url.password ||
      !/^(?:www\.)?google\.com(?:\.tw)?$/.test(url.hostname) ||
      !/^\/travel\/flights(?:\/|$)/.test(url.pathname) || url.searchParams.has("api_key")) return null;
  return value;
}

function describeFlight(flight) {
  const place = airport => [airport.name, airport.id, airport.time].filter(Boolean).join(" ");
  const operator = flight.plane_and_crew_by ? `（由${flight.plane_and_crew_by}執飛）` : "";
  return `${place(flight.departure_airport)} → ${place(flight.arrival_airport)} · ${flight.airline} ${flight.flight_number || ""}${operator}`.trim();
}

function carrierCode(number) {
  if (typeof number !== "string") return null;
  const match = number.trim().toUpperCase().match(/^([A-Z][A-Z0-9]|[0-9][A-Z])\s*\d{1,4}$/);
  return match?.[1] || null;
}

function marketingAirlines(flights, marketedAs) {
  const flightCodes = flights.map(f => carrierCode(f.flight_number));
  const names = flights.map(f => f.airline.trim());
  // A seller may market the same flights under different codeshare numbers.
  // Do not combine a partial list of that seller's numbers with the base itinerary.
  if (marketedAs != null && !Array.isArray(marketedAs)) return { airline: "行銷航空待確認" };
  const hasSellerNumbers = Array.isArray(marketedAs) && marketedAs.length > 0;
  const codes = hasSellerNumbers ? marketedAs.map(carrierCode) : flightCodes;
  if (codes.length !== flights.length || codes.includes(null)) {
    return { airline: hasSellerNumbers ? "行銷航空待確認" : [...new Set(names)].join("、") };
  }
  const carrierCodes = [...new Set(codes)];
  const labels = carrierCodes.map(code => names[flightCodes.indexOf(code)] || code);
  const airline = labels.map((label, i) => labels.indexOf(label) !== labels.lastIndexOf(label)
    ? `${label}（${carrierCodes[i]}）` : label).join("、");
  return { airline, carrierCodes };
}

function collectOffers(options, outbound, inbound, url, cabin) {
  const outboundStops = outbound.flights.length - 1;
  const returnStops = inbound.flights.length - 1;
  const flights = [...outbound.flights, ...inbound.flights];
  const duration = Number.isInteger(outbound.total_duration) && outbound.total_duration > 0
    ? outbound.total_duration : null;
  const itinerary = [
    "Google 航班僅比較這一組來回航班，資料可能來自一小時內的快取。",
    "去程（機場當地時間）", ...outbound.flights.map(describeFlight),
    "回程（機場當地時間）", ...inbound.flights.map(describeFlight)
  ];
  const offers = [];
  for (const option of options) {
    const fare = option?.together;
    if (option?.separate_tickets || !fare || !validPrice(fare.price) ||
        typeof fare.book_with !== "string" || !fare.book_with.trim() ||
        (fare.currency && fare.currency !== "TWD") || fare.mixed_cabin ||
        (fare.travel_class != null && !cabins[cabin].test(fare.travel_class))) continue;
    // Branded fares may omit the cabin. Reject any cabin named in the title
    // that conflicts with the verified cabin on the selected flight segments.
    const title = String(fare.option_title || "");
    if (/mixed cabin|混艙|混合艙/i.test(title) ||
        (title.match(cabinNames) || []).some(name => !cabins[cabin].test(name))) continue;
    const baggage = Array.isArray(fare.baggage_prices) ? fare.baggage_prices.join("、") : "";
    const carriers = marketingAirlines(flights, fare.marketed_as);
    const marketed = Array.isArray(fare.marketed_as) && fare.marketed_as.length
      ? `此售票方案的行銷班號為 ${fare.marketed_as.join("、")}` : "";
    const details = [...itinerary, marketed, fare.option_title, baggage].filter(Boolean).join("\n");
    // Google displays the total for all selected passengers, not a unit fare.
    offers.push({
      seller: fare.book_with.trim(), ...carriers, price: fare.price, duration,
      stops: Math.max(outboundStops, returnStops), outboundStops, returnStops, url, details,
      departureTime: outbound.flights[0].departure_airport.time, returnTime: inbound.flights[0].departure_airport.time
    });
  }
  return offers;
}

async function search(query, { apiKey, fetchImpl = globalThis.fetch, signal = AbortSignal.timeout(20_000) }) {
  if (!apiKey?.trim()) throw new Error("未設定 SerpApi 金鑰。");
  const { origin, destination, departure, returnDate, direct, adults = 1, cabin = "economy" } = query;
  if (!Number.isInteger(adults) || adults < 1 || adults > 9 ||
      typeof cabin !== "string" || !Object.hasOwn(classes, cabin)) {
    throw new Error("SerpApi 查詢人數或艙等無效。");
  }
  const base = {
    engine: "google_flights", api_key: apiKey, gl: "tw", hl: "zh-tw", currency: "TWD",
    departure_id: origin, arrival_id: destination, outbound_date: departure, return_date: returnDate,
    type: "1", adults: String(adults), travel_class: classes[cabin], sort_by: "2", show_hidden: "true", stops: direct ? "1" : "0"
  };
  async function lookup(extra) {
    signal.throwIfAborted();
    const params = new URLSearchParams({ ...base, ...extra });
    let response;
    try {
      response = await fetchImpl(`https://serpapi.com/search?${params}`, { signal, redirect: "error" });
    } catch {
      // A transport error can contain the full request URL, including api_key.
      signal.throwIfAborted();
      throw new Error("SerpApi 連線失敗。");
    }
    if (!response.ok) {
      const message = [401, 403].includes(response.status) ? "授權失敗"
        : response.status === 429 ? "查詢次數超過限制" : "查詢失敗";
      throw Object.assign(new Error(`SerpApi ${message}（HTTP ${response.status}）。`), { status: response.status });
    }
    const page = await response.json().catch(() => null);
    signal.throwIfAborted();
    if (page?.search_metadata?.status !== "Success" || page.error) throw new Error("SerpApi 查詢失敗。");
    const actual = page.search_parameters;
    if (actual?.currency !== "TWD" || (actual.gl && actual.gl !== "tw") ||
        String(actual.adults ?? 1) !== base.adults ||
        ["children", "infants_in_seat", "infants_on_lap"].some(key => Number(actual[key] ?? 0) !== 0) ||
        ["departure_id", "arrival_id", "outbound_date", "return_date", "travel_class", "type"]
          .some(key => actual[key] != null && String(actual[key]) !== base[key])) {
      throw new Error("SerpApi 回傳的查詢條件或幣別不符。");
    }
    return page;
  }

  // Only this one round-trip pairing is expanded, at most three requests per user search.
  const away = [origin, destination, departure, direct, cabin];
  const home = [destination, origin, returnDate, direct, cabin];
  const departures = await lookup();
  const outbound = lowest(departures, "departure_token", away);
  if (!outbound) return { offers: [], partial: true };
  const returns = await lookup({ departure_token: outbound.departure_token });
  const inbound = lowest(returns, "booking_token", home);
  if (!inbound) return { offers: [], partial: true };
  const page = await lookup({ booking_token: inbound.booking_token });
  if (!page.booking_options?.length) return { offers: [], partial: true };
  const selected = page.selected_flights;
  if (!Array.isArray(page.booking_options) || !Array.isArray(selected) || selected.length !== 2 ||
      !matchesLeg(selected[0], ...away) || !matchesLeg(selected[1], ...home) ||
      !sameFlights(selected[0], outbound) || !sameFlights(selected[1], inbound)) {
    throw new Error("SerpApi 訂票選項與選取的來回航班不符。");
  }
  // booking_request may require POST. A Google search link is never a seller checkout link.
  const url = googleLink(page.search_metadata.google_flights_url) ||
    googleLink(departures.search_metadata.google_flights_url);
  return { offers: collectOffers(page.booking_options, selected[0], selected[1], url, cabin), partial: true };
}

module.exports = { search };
