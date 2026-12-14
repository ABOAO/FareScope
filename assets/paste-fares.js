"use strict";

(() => {
  const fares = typeof module === "undefined" ? globalThis.Fares : require("./fares");
  const { carriers } = typeof module === "undefined" ? globalThis.FareCompare : require("./compare");

  // A user's pasted departure list is a single search. Refuse ambiguous
  // headers, mixed pasted pages and any unconfirmed round-trip conditions.
  function parse(text, query) {
    if (typeof text !== "string" || !text || text.length > 150000 ||
        fares.validate(query, "") || query.direct) return [];
    const { origin, destination, adults = 1, cabin = "economy", departure, returnDate } = query;
    const title = fares.cabins[cabin];
    const page = text.normalize("NFKC").replace(/[\u200b\ufeff]/g, "").replace(/\s+/g, " ").trim();
    const heads = page.match(/成人 *\d+ *位 *、 *孩童/g);
    if (heads?.length !== 1 || /去程已選擇|選擇回程航班|混合艙|混艙|不同艙等|未含稅|未稅價/.test(page)) return [];
    if (page.match(/出發日期 *:/g)?.length !== 1 || page.match(/回程日期 *:/g)?.length !== 1) return [];
    const header = page.match(/成人 *(\d+) *位 *、 *孩童 *0 *位 *來回 *, *([^ ,]{1,8}艙) *出發日期 *: *(\d{4}-\d\d-\d\d) *回程日期 *: *(\d{4}-\d\d-\d\d)(?!\d)/);
    if (!header || +header[1] !== adults || header[2] !== title ||
        header[3] !== departure || header[4] !== returnDate) return [];
    const route = page.match(/選擇出發航班 *([A-Z]{3}) *(?:→|-)? *([A-Z]{3})(?![A-Z])/);
    if (!route || route[1] !== origin || route[2] !== destination || route.index < header.index ||
        page.match(/選擇出發航班/g)?.length !== 1) return [];
    const tax = page.match(/所有乘客來回總價皆為 *「含稅價」/);
    if (!tax || tax.index < route.index) return [];

    // Keep card boundaries before parsing prices. Other amounts (per-person
    // rates, surcharges, miles) must not become the group's return fare.
    const cards = page.slice(tax.index + tax[0].length).split("選擇去程");
    const tail = cards.pop();
    if (!cards.length || /共 *NT\$|[A-Z\d]{2}-\d{1,4} *\//.test(tail)) return [];
    const offers = new Map();
    for (const card of cards) {
      const flights = card.match(/[A-Z\d]{2}-\d{1,4} *\//g);
      const flight = card.match(/(?:^|[^A-Za-z\d])([A-Z\d]{2})-\d{1,4} *\/ *([^ ()]{1,8}艙) *(?:\([A-Z0-9]{1,3}\) *)?(?=\d\d:\d\d)/);
      if (flights?.length !== 1 || !flight || !/[A-Z]/.test(flight[1]) || flight[2] !== title) return [];
      const segment = card.slice(flight.index + flight[0].length);
      const endpoints = [...segment.matchAll(/(?:^| )(?:[01]\d|2[0-3]):[0-5]\d(?:\+\d)? *([A-Z]{3})(?![A-Z])/g)];
      if (endpoints.length !== 2 || endpoints[0].index !== 0 ||
          endpoints[0][1] !== origin || endpoints[1][1] !== destination) return [];
      const routeText = segment.slice(0, endpoints[1].index);
      const stop = routeText.match(/直飛|直達|轉機 *([1-9]) *次/);
      const elapsed = routeText.match(/(\d{1,3}) *小時(?: *(\d{1,2}) *分)?|(\d{1,3}) *分/);
      if (!stop || !elapsed || +elapsed[2] >= 60) return [];
      const duration = Number(elapsed[1] || 0) * 60 + Number(elapsed[2] || elapsed[3] || 0);
      const money = segment.slice(endpoints[1].index);
      const total = money.match(/ 共 *NT\$ *(\d{1,3}(?:,\d{3})+|\d{1,8}) *$/);
      if (!duration || !total || money.match(/共 *NT\$/g)?.length !== 1) return [];
      const price = Number(total[1].replace(/,/g, ""));
      if (!Number.isSafeInteger(price) || price <= 0 || price > 99999999) return [];

      // No pasted labels, account information, links or notes leave this
      // function. Only the outbound carrier and stops are known at this step.
      const code = flight[1];
      const offer = {
        origin, destination, departure, returnDate, adults, cabin: title,
        seller: "山富旅遊", airline: carriers[code]?.[0] || code, price, taxes: "含稅",
        outboundOnly: true, stops: null, outboundStops: Number(stop[1] || 0), returnStops: null, duration
      };
      offers.set(JSON.stringify(offer), offer);
    }
    return [...offers.values()];
  }
  if (typeof module !== "undefined") module.exports = { parse };
  else globalThis.FarePaste = { parse };
})();
