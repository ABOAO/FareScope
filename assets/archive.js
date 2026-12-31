"use strict";

// Group repeated metadata by route. Rehydrate only the requested airport pair.
(() => {
  function pack(offers, sources, readAt = new Date().toISOString()) {
    const templates = [], rows = [], index = new Map();
    for (const { origin, destination, departure, returnDate, price, ...fields } of offers) {
      const key = JSON.stringify(fields);
      if (!index.has(key)) index.set(key, templates.push(fields) - 1);
      rows.push([index.get(key), departure, returnDate, price]);
    }
    return { templates, rows, sources, readAt };
  }

  function read(archive, { origin, destination }, earliest, now = Date.now()) {
    const page = archive?.routes?.[origin + "-" + destination];
    if (!page || !earliest) return { offers: [], sources: [] };
    const fresh = time => now - Date.parse(time) < 7 * 86400000;
    const offers = [];
    for (const [i, departure, returnDate, price] of page.rows) {
      const fields = page.templates[i];
      if (departure >= earliest && fresh(fields.readAt)) {
        offers.push({ ...fields, origin, destination, departure, returnDate, price });
      }
    }
    return { offers, sources: fresh(page.readAt || archive.readAt) ? page.sources : [] };
  }

  if (typeof module !== "undefined") module.exports = { pack, read };
  else globalThis.FareArchive = { pack, read };
})();
