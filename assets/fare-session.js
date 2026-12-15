"use strict";

// Retain date-specific public results within the tab. Never store an API
// response, manually entered price or text copied from a booking page.
(() => {
  const fares = typeof module === "undefined" ? globalThis.Fares : require("./fares");
  const { linkFor, sites } = typeof module === "undefined" ? globalThis.FareSites : require("./sites");
  const kinds = { google: "exact", travel4u: "exact", trip: "exact", eztravel: "exact", funtime: "exact", line: "exact", ezfly: "exact",
    colatour: "exact", lion: "exact", kayak: "exact", wego: "exact", jal: "portal", cathay: "portal", starlux: "portal", koreanair: "portal" };
  const allowed = new Map(sites.filter(s => kinds[s.id]).map(s => [s.name, s]));
  const storeKey = "FareScope.public.v1";
  const ttl = 10 * 60_000;
  const key = q => [q.origin, q.destination, q.departure, q.returnDate, q.adults, q.cabin, q.direct].join("/");
  function load(storage) {
    try {
      const rows = JSON.parse(storage.getItem(storeKey));
      return Array.isArray(rows) ? rows : [];
    } catch { return []; }
  }
  function accepted(item, q, now) {
    const site = allowed.get(item?.seller);
    if (!site || item.pasted || item.kind !== kinds[site.id] || typeof item.readAt !== "string") return false;
    const age = now - Date.parse(item.readAt);
    return age >= 0 && age < ttl && fares.sameTrip(item, q) && fares.matches(item, q) &&
      typeof item.airline === "string" && typeof item.details === "string";
  }
  // Keep only the public display fields, including on reads of older data.
  // Don't pass through arbitrary properties from a browser message.
  function fields(item) {
    const { origin, destination, departure, returnDate, adults, cabin, kind, seller, airline, price, details } = item;
    const row = { origin, destination, departure, returnDate, adults, cabin, kind, seller, airline, price, details };
    for (const name of ["duration", "stops", "outboundStops", "returnStops"]) {
      if (item[name] === null || Number.isInteger(item[name])) row[name] = item[name];
    }
    for (const name of ["departureTime", "returnTime", "cabinCode", "taxes"]) {
      if (typeof item[name] === "string") row[name] = item[name];
    }
    if (item.outboundOnly === true) row.outboundOnly = true;
    if (Array.isArray(item.carrierCodes)) {
      row.carrierCodes = item.carrierCodes.filter(code => typeof code === "string" && /^[A-Z0-9]{2}$/.test(code));
    }
    return row;
  }
  function recent(storage, q, now = Date.now()) {
    const entry = load(storage).find(row => row?.key === key(q));
    if (!Array.isArray(entry?.offers)) return [];
    return entry.offers.filter(item => accepted(item, q, now)).map(row =>
      ({ ...fields(row), readAt: row.readAt, url: linkFor(allowed.get(row.seller), q).url }));
  }
  function available(storage, q, now = Date.now()) {
    const rows = recent(storage, q, now);
    if (rows.length) return rows;
    // Reuse only verified nonstop round trips when toggling the direct filter.
    return recent(storage, { ...q, direct: !q.direct }, now).filter(row =>
      !row.outboundOnly && row.stops === 0).map(row =>
      ({ ...row, url: linkFor(allowed.get(row.seller), q).url }));
  }
  function remember(storage, q, offers, now = Date.now()) {
    // Dedupe only the small set of date-specific results being saved. Keep
    // distinct flight details even when the carrier and price are the same.
    const unique = new Map();
    for (const item of offers) {
      if (!accepted(item, q, now)) continue;
      const row = fields(item);
      const id = JSON.stringify(row);
      const old = unique.get(id);
      if (!old || Date.parse(item.readAt) > Date.parse(old.readAt)) {
        unique.set(id, { ...row, readAt: item.readAt });
      }
    }
    if (!unique.size) return;
    const other = load(storage).filter(row => row?.key !== key(q) && now - row?.saved < ttl);
    try {
      storage.setItem(storeKey, JSON.stringify([{ key: key(q), offers: [...unique.values()], saved: now }, ...other.slice(0, 5)]));
    } catch { /* Browsers with disabled or full storage can still show the live results. */ }
  }

  // A list of prices for other dates is not an update to this trip.
  // A pending return must not displace an already paired itinerary.
  function combine(older, newer) {
    const group = row => [row.seller, row.origin, row.destination, row.departure, row.returnDate,
      row.cabin, row.adults || 1, !!row.outboundOnly].join("/");
    const fresh = new Set(newer.map(group));
    return [...newer, ...older.filter(item => !fresh.has(group(item)))];
  }
  const api = { recent, available, remember, combine };
  if (typeof module !== "undefined") module.exports = api;
  else globalThis.FareSession = api;
})();
