"use strict";

const { cabins, validDate } = require("../assets/fares");
const sources = [
  require("../server/airline-fares"),
  require("../server/public-fares"),
  require("../server/soar"),
  require("../server/gocarry")
];

// Serialize only the self-contained, synchronous factories. The generated
// functions have no module loader and leave all network I/O to UrlFetchApp.
function buildSources() {
  const factories = sources.map(source => source.createSource.toString());
  return `
const gasFareSources_ = (function () {
  const shared = { cabins: ${JSON.stringify(cabins)}, validDate: ${validDate} };
  return [
${factories.join(",\n")}
  ].map(create => create(shared));
})();

function gasRequests(query) {
  return gasFareSources_.flatMap(source => source.requests(query));
}

function gasParse(query, request, html, earliest) {
  for (const source of gasFareSources_) {
    const expected = source.requests(query).find(item => item.name === request.name);
    if (!expected) continue;
    if (expected.status || expected.url !== request.url) break;
    return source.parse(query, expected, html, earliest).map(offer => ({ ...offer, adults: 1 }));
  }
  throw new Error("票價來源與查詢條件不符");
}
`;
}

module.exports = { buildSources };
