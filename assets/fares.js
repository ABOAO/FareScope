"use strict";

(() => {
  const cabins = Object.freeze({
    economy: "經濟艙", premium_economy: "豪華經濟艙", business: "商務艙", first: "頭等艙"
  });
  const maxAdults = 9;
  const taipei = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" });
  function today(date = new Date()) {
    return taipei.format(date);
  }

  function validDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value);
    return Number.isFinite(+date) && date.toISOString().startsWith(value);
  }

  function validate(query, earliest = today()) {
    if (![query?.origin, query?.destination].every(x => typeof x === "string" && /^[A-Z]{3}$/.test(x))) {
      return "請輸入三碼英文機場代碼，例如 TPE、NRT。";
    }
    if (query.origin === query.destination) return "出發與抵達機場不能相同。";
    if (!validDate(query.departure) || !validDate(query.returnDate)) return "請填寫完整的去程和回程日期。";
    if (query.departure < earliest) return "請選擇今天或之後的去程日期。";
    if (query.returnDate < query.departure) return "回程日期不能早於去程日期。";
    if (typeof query.direct !== "boolean") return "請確認直飛條件。";
    const { adults = 1, cabin = "economy" } = query;
    if (!Number.isInteger(adults) || adults < 1 || adults > maxAdults) return `請選擇 1 到 ${maxAdults} 位成人。`;
    if (typeof cabin !== "string" || !Object.prototype.hasOwnProperty.call(cabins, cabin)) return "請選擇有效的艙等。";
    return "";
  }

  const sameTrip = (a, b) => ["origin", "destination", "departure", "returnDate"].every(k => a[k] === b[k]);
  function matchesRoute(offer, query, earliest = today()) {
    return offer.origin === query.origin && offer.destination === query.destination &&
      validDate(offer.departure) && offer.departure >= earliest &&
      validDate(offer.returnDate) && offer.returnDate >= offer.departure &&
      Number.isFinite(offer.price) && offer.price > 0 && (!query.direct || offer.stops === 0);
  }

  function matches(offer, query, earliest = today()) {
    return matchesRoute(offer, query, earliest) && (offer.adults ?? 1) === (query.adults ?? 1) &&
      (query.cabin === undefined || offer.cabin === cabins[query.cabin]);
  }

  // Published route prices are per-person observations. Keep estimates and
  // unspecified cabins out of price rankings for the selected party.
  function splitReferences(offers, query, earliest = today()) {
    const groups = { matching: [], supplementary: [], otherDates: [] };
    if (validate(query, earliest)) return groups;
    for (const item of offers) {
      if (!matchesRoute(item, query, earliest)) continue;
      if (item.cabin ? item.cabin !== cabins[query.cabin] : query.cabin !== "economy") continue;
      if (!sameTrip(item, query)) groups.otherDates.push(item);
      else if (matches(item, query, earliest)) groups.matching.push(item);
      else groups.supplementary.push(item);
    }
    return groups;
  }

  function sortOffers(offers, order) {
    const [field, direction] = order.split("-");
    return [...offers].sort((a, b) => {
      if (a[field] == null || b[field] == null) return Number(a[field] == null) - Number(b[field] == null);
      return (a[field] - b[field]) * (direction === "asc" ? 1 : -1) || a.price - b.price;
    });
  }

  function manualPrice(value) {
    const match = value.normalize("NFKC").trim().match(/^(?:NT\$?|TWD|新台幣|\$)?\s*(\d+|\d{1,3}(?:,\d{3})+)\s*(?:元|TWD)?$/i);
    const price = match && Number(match[1].replaceAll(",", ""));
    return price > 0 && price <= 99999999 ? price : null;
  }

  // Keep the user's pasted text local. Only explicit TWD amounts are candidates.
  function pastedPrices(value) {
    const prices = new Set();
    const pattern = /(?:NT\$|TWD|新台幣)\s*(\d+(?:,\d+)*)(?!\d|[.,]\d)/gi;
    for (const match of value.slice(0, 50000).normalize("NFKC").matchAll(pattern)) {
      const price = manualPrice(match[1]);
      if (price) prices.add(price);
      if (prices.size >= 20) break;
    }
    return [...prices];
  }

  const api = { cabins, maxAdults, today, validDate, validate, sameTrip, matchesRoute, matches,
    splitReferences, sortOffers, manualPrice, pastedPrices };
  if (typeof module !== "undefined") module.exports = api;
  else globalThis.Fares = api;
})();
