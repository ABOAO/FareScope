"use strict";

// Optional, explicit one-passenger check for one pair of dates. The output is
// published only when a maintainer deploys the generated file.
const { read, pack } = require("../assets/archive");
const { sameTrip, matches, validate, today } = require("../assets/fares");
const { sites, linkFor } = require("../assets/sites");
const { save } = require("./snapshot");
const exact = require("./exact-fares");
const portal = require("./portal-fares");

function append(archive, query, pages) {
  const date = today();
  if (validate(query, date) || query.adults !== 1 || query.cabin !== "economy" || query.direct !== false) {
    throw new Error("請提供正確的機場與去回程日期。僅支援單人經濟艙。");
  }
  const previous = read(archive, query, date);
  const key = query.origin + "-" + query.destination;
  const offers = [];
  for (const page of pages) {
    for (const row of page.offers) {
      if (!sameTrip(row, query) || !matches(row, query, date)) continue;
      const site = sites.find(s => s.name === row.seller);
      if (!site || !["google", "travel4u", "jal", "starlux", "cathay"].includes(site.id)) continue;
      const readAt = row.readAt || page.readAt;
      if (!Number.isFinite(Date.parse(readAt))) continue;
      const { seller, airline, price, carrierCodes, details, stops, outboundStops, returnStops, duration,
        departureTime, returnTime, outboundOnly, taxes, departure, returnDate, cabin, adults } = row;
      offers.push({
        seller, airline, price, carrierCodes, details, stops, outboundStops, returnStops, duration,
        departureTime, returnTime, outboundOnly, taxes, departure, returnDate, cabin, adults, readAt,
        kind: "reference", searched: true, url: linkFor(site, query).url
      });
    }
  }
  if (!offers.length) return 0;
  // A partial refresh may have read the outbound list but no return page.
  // Keep prior complete pairs until we actually receive replacement pairs.
  const group = item => item.seller + "/" + Boolean(item.outboundOnly);
  const updated = new Set(offers.map(group));
  const keep = previous.offers.filter(item => !item.searched || !sameTrip(item, query) || !updated.has(group(item)));
  archive.routes[key] = pack([...keep, ...offers], previous.sources, archive.routes[key]?.readAt || archive.readAt);
  return offers.length;
}

async function main([origin, destination, departure, returnDate]) {
  const query = { origin, destination, departure, returnDate, adults: 1, cabin: "economy", direct: false };
  if (validate(query)) throw new Error(validate(query));
  if (!exact.available()) throw new Error("請先安裝 Chrome 並執行 npm ci。");
  require("../assets/reference");
  const archive = globalThis.FareData;
  const pages = await Promise.all([exact, portal].map(async provider => ({
    ...await provider.search(query, { signal: AbortSignal.timeout(48000) }), readAt: new Date().toISOString()
  })));
  const count = append(archive, query, pages);
  if (!count) throw new Error("未查到符合條件的行程，已保留原檔。");
  await save(archive);
  console.log(origin, destination, departure, returnDate, count);
}
if (require.main === module) main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { append };
