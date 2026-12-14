"use strict";

const { cabins, validDate, validate } = require("../assets/fares");

// One personal, user-initiated MCP request. No crawling, scheduled refreshes,
// published snapshots or shared session data. https://www.flightlist.io/terms/
// https://www.flightlist.io/documentation/mcp-server/
const endpoint = "https://www.flightlist.io/mcp";
const name = "FlightList";
const protocol = "2025-06-18";
const result = (status, reason, offers = [], readAt, partial = true) => ({
  offers, sources: [{ name, status, count: offers.length }], partial, reason, readAt
});

// A Streamable HTTP method may respond with plain JSON or a finite series of
// server-sent events. Ignore progress notifications without our request ID.
async function messageFor(response, id) {
  if (!response.headers.get("content-type")?.startsWith("text/event-stream")) return response.json();
  for (const event of (await response.text()).split(/\r?\n\r?\n/)) {
    const value = event.split(/\r?\n/).filter(s => s.startsWith("data:"))
      .map(s => s.slice(5).trimStart()).join("\n");
    if (!value) continue;
    const message = JSON.parse(value);
    if (message.id === id) return message;
  }
  throw new Error("Missing MCP response");
}

function bookingLink(raw) {
  if (typeof raw !== "string" || raw.length > 8192 || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !["www.flightlist.io", "flightlist.io"].includes(url.hostname)) return null;
  return url.href;
}

function optionsMatch(data, q) {
  return (!data.mixed_cabin && (data.cabin == null || data.cabin === q.cabin) &&
    (data.adults == null || data.adults === q.adults) && !data.children && !data.infants);
}

function localTime(value) {
  return typeof value === "string" && validDate(value.slice(0, 10)) &&
    /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value);
}

function readLeg(leg, from, to, date, q) {
  // Departure dates are local to each airport. Do not convert them to UTC.
  if (!leg || !optionsMatch(leg, q) || !localTime(leg.departs) || leg.departs.slice(0, 10) !== date ||
      !localTime(leg.arrives) || (leg.from && leg.from.airport !== from) || (leg.to && leg.to.airport !== to)) return null;
  const stops = Number.isInteger(leg.stops) && leg.stops >= 0 ? leg.stops : null;
  const via = leg.via || [];
  if ((q.direct && stops !== 0) || !Array.isArray(via) || via.some(stop => !/^[A-Z]{3}$/.test(stop?.airport)) ||
      (leg.via && stops !== null && via.length !== stops)) return null;
  const flights = leg.flights;
  if (!Array.isArray(flights) || !flights.length || (stops !== null && flights.length !== stops + 1) ||
      !flights.every(n => typeof n === "string" && /^(?:[A-Z][A-Z0-9]|\d[A-Z]) ?\d{1,4}[A-Z]?$/.test(n))) return null;
  const route = [from, ...via.map(stop => stop.airport), to].join(" → ");
  return {
    time: leg.departs.replace("T", " "), stops, flights,
    minutes: Number.isInteger(leg.duration_minutes) && leg.duration_minutes > 0 ? leg.duration_minutes : null,
    details: `${route} · ${leg.departs.replace("T", " ")} 至 ${leg.arrives.replace("T", " ")} · ${flights.join("、")}`
  };
}

function offersFor(data, q, readAt) {
  if (data.currency !== "TWD" || !optionsMatch(data, q)) return [];
  const offers = [];
  for (const row of data.flights.slice(0, 10)) {
    if (row?.from?.airport !== q.origin || row.to?.airport !== q.destination || !optionsMatch(row, q) ||
        row.currency !== "TWD" || !Number.isSafeInteger(row.price) || row.price <= 0 || row.price > 99999999) continue;
    const url = bookingLink(row.book_url);
    const out = readLeg(row.outbound, q.origin, q.destination, q.departure, q);
    const back = readLeg(row.return, q.destination, q.origin, q.returnDate, q);
    if (!url || !out || !back) continue;
    const carrierCodes = [...new Set([...out.flights, ...back.flights].map(n => n.slice(0, 2)))];
    // FlightList prices the whole search party. Its max_price filter also uses
    // the total. The result does not itemize taxes or each segment's cabin.
    offers.push({
      origin: q.origin, destination: q.destination, departure: q.departure, returnDate: q.returnDate,
      adults: q.adults, cabin: cabins[q.cabin], cabinCode: q.cabin, seller: name,
      price: row.price, taxIncluded: null, taxes: "稅費未確認", url, readAt,
      airline: carrierCodes.join("、"), carrierCodes, duration: out.minutes,
      stops: out.stops === null || back.stops === null ? null : Math.max(out.stops, back.stops),
      outboundStops: out.stops, returnStops: back.stops, departureTime: out.time, returnTime: back.time,
      details: `去程 ${out.details}\n回程 ${back.details}\n${q.adults} 位成人的來回參考總價，稅費未確認。請至 FlightList 核對人數、各航段艙等與最終售價。`
    });
  }
  return offers;
}

async function search(query, { fetchImpl = globalThis.fetch, signal = AbortSignal.timeout(28000) } = {}) {
  if (validate(query, "") || query.adults > 5) {
    return result("unsupported", "FlightList 支援 1 至 5 位成人，請確認查詢條件。");
  }
  const { origin, destination, departure, returnDate, adults = 1, cabin = "economy", direct } = query;
  const q = { origin, destination, departure, returnDate, adults, cabin, direct };
  let id = 0;
  let session;
  const headers = () => ({
    Accept: "application/json, text/event-stream",
    ...(session && { "Mcp-Session-Id": session, "MCP-Protocol-Version": protocol })
  });

  async function send(method, params) {
    const notification = method === "notifications/initialized";
    const message = { jsonrpc: "2.0", ...(!notification && { id: ++id }), method, params };
    const response = await fetchImpl(endpoint, {
      method: "POST", headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify(message), credentials: "omit", redirect: "error", signal
    });
    if (!response.ok) throw Object.assign(new Error("FlightList"), { status: response.status });
    if (notification) return;
    const data = await messageFor(response, id);
    if (data.jsonrpc !== "2.0" || data.id !== id || data.error || !data.result) throw new Error("Invalid MCP response");
    if (method === "initialize") {
      const value = response.headers.get("mcp-session-id");
      if (data.result.protocolVersion !== protocol || !/^[!-~]{1,512}$/.test(value || "")) {
        throw new Error("Unsupported MCP connection");
      }
      session = value;
      return;
    }
    if (data.result.isError) {
      const busy = /rate.limit|too many requests|try again in|每分鐘|頻率/i.test(data.result.content?.[0]?.text);
      throw Object.assign(new Error("Unavailable"), { status: busy ? 429 : 502 });
    }
    return data.result.structuredContent;
  }

  const call = (tool, args) => send("tools/call", { name: tool, arguments: { ...args, locale: "zh-TW" } });
  try {
    signal.throwIfAborted();
    await send("initialize", {
      protocolVersion: protocol, capabilities: {}, clientInfo: { name: "FareScope", version: "1.0" }
    });
    await send("notifications/initialized", {});
    for (const code of [origin, destination]) {
      const places = (await call("search_locations", { query: code }))?.places;
      if (!Array.isArray(places) || !places.some(place => place?.type === "airport" && place.id === code)) {
        return result("unsupported", "FlightList 無法確認指定機場。");
      }
    }
    const data = await call("search_flights", {
      from: origin, to: destination, trip: "round_trip",
      depart_from: departure, depart_to: departure, return_from: returnDate, return_to: returnDate,
      adults, cabin, currency: "TWD", sort: "price", ...(direct && { max_stops: 0 })
    });
    if (!Array.isArray(data?.flights)) throw new Error("Missing results");
    if (!data.flights.length) return result("empty", "FlightList 沒有相符的來回報價。", [], undefined, false);
    const timestamp = data.prices_fetched_at;
    if (typeof timestamp !== "string" || !validDate(timestamp.slice(0, 10)) || !/(?:Z|[+-]\d\d:\d\d)$/.test(timestamp) ||
        !Number.isFinite(Date.parse(timestamp))) throw new Error("Missing price timestamp");
    const readAt = new Date(timestamp).toISOString();
    const offers = offersFor(data, q, readAt);
    if (!offers.length) return result("empty", "FlightList 未提供可核對的台幣來回報價。", [], readAt);
    const partial = !!data.more_flights_exist || data.flights_found > offers.length || data.flights.length > offers.length;
    return result("ok", undefined, offers, readAt, partial);
  } catch (error) {
    signal.throwIfAborted();
    if (error.status === 429) return result("busy", "FlightList 已達查詢上限，請稍後再試。");
    if ([401, 403].includes(error.status)) return result("blocked", "FlightList 目前無法存取。");
    return result("error", "目前無法取得 FlightList 報價。");
  } finally {
    // Close only this lookup's MCP connection. A failed cleanup must not
    // discard already validated fares or start a second search.
    if (session && !signal.aborted) {
      try {
        await fetchImpl(endpoint, { method: "DELETE", headers: headers(), credentials: "omit", redirect: "error",
          signal: AbortSignal.any([signal, AbortSignal.timeout(1500)]) });
      } catch { /* The server may have already closed the connection. */ }
    }
  }
}

module.exports = { search };
