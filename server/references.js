"use strict";

const published = require("./public-fares");
const airlines = require("./airline-fares");
const soar = require("./soar");
const goCarry = require("./gocarry");
const { originToday, matchesRoute } = require("../assets/fares");

const statusError = name => ({ offers: [], sources: [{ name, status: "error", count: 0 }] });

// Public pages only. Coalesce repeated lookups, including in-flight requests.
// GoCarry uses the travel dates and party size. The other tables are scoped
// to airport pairs and cabin, and always return single-passenger prices.
function cached(load) {
  const pages = new Map();
  return async (key, query) => {
    const previous = pages.get(key);
    if (previous?.expires > Date.now()) return previous.value;
    const value = load(query, AbortSignal.timeout(10_000)).then(results => {
      const sources = results.flatMap(result => result.sources);
      const readAt = new Date().toISOString();
      const earliest = originToday(query.origin);
      const offers = results.flatMap(result => result.offers)
        .filter(offer => matchesRoute(offer, { origin: query.origin, destination: query.destination }, earliest))
        .map(offer => ({ ...offer, readAt, kind: "reference", adults: 1 }));
      for (const source of sources) {
        source.count = offers.filter(item => item.seller === source.name).length;
        if (!source.count && source.status === "ok") source.status = "empty";
      }
      if (sources.some(source => source.status === "error")) pages.delete(key);
      return { sources, offers, readAt };
    });
    if (pages.size >= 64) pages.delete(pages.keys().next().value);
    pages.set(key, { value, expires: Date.now() + 10 * 60_000 });
    return value;
  };
}

function createReader(fetchImpl = globalThis.fetch) {
  const readRoute = cached((query, signal) => Promise.all([
    published.search(query, { fetchImpl, signal }),
    soar.search(query, { fetchImpl, signal }).catch(() => statusError("SOAR 旅行情報"))
  ]));
  const readAirlines = cached(async (query, signal) => [
    await airlines.search(query, { fetchImpl, signal }).catch(() => ({
      offers: [], sources: airlines.names.map(name => statusError(name).sources[0])
    }))
  ]);
  const readDates = cached(async (query, signal) => [
    await goCarry.search(query, { fetchImpl, signal }).catch(() => statusError("GoCarry"))
  ]);
  return async query => {
    const route = [query.origin, query.destination, query.cabin ?? "economy"].join("-");
    const [routePage, datePage, airlinePage] = await Promise.all([
      readRoute(route, query),
      readDates([route, query.departure, query.returnDate, query.direct, query.adults ?? 1].join("/"), query),
      readAirlines(route, query)
    ]);
    return {
      sources: [...airlinePage.sources, ...routePage.sources, ...datePage.sources],
      offers: [...airlinePage.offers, ...routePage.offers, ...datePage.offers],
      readAt: routePage.readAt
    };
  };
}

module.exports = { createReader };
