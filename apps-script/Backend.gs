// Public reference fares only. No user-provided URLs, tokens or callbacks.
// Deploy the generated Code.gs (npm run gas), not this file by itself.
function doGet(e) {
  const send = body => ContentService.createTextOutput(JSON.stringify({ schema: "farescope-v1", ...body }))
    .setMimeType(ContentService.MimeType.JSON);
  try {
    const args = e && e.parameter || {};
    const keys = Object.keys(args);
    if (keys.length === 1 && args.health === "1" &&
        (!e.parameters || e.parameters.health?.length === 1)) return send({ ok: true });
    const fields = ["origin", "destination", "departure", "returnDate", "cabin", "adults", "direct"];
    const q = { ...args, adults: Number(args.adults), direct: args.direct === "true" };
    const earliest = originToday(q.origin);
    if (keys.length !== fields.length || fields.some(key => typeof args[key] !== "string" ||
        (e.parameters && e.parameters[key]?.length !== 1)) ||
        !/^[1-9]$/.test(args.adults) || !/^(true|false)$/.test(args.direct) ||
        validate(q, earliest)) return send({ error: "invalid" });
    return send(routeFares_(q, earliest));
  } catch {
    return send({ error: "unavailable" });
  }
}

// Reserve request units before contacting any site. The limit is per project,
// including all anonymous visitors. Never hold the lock during network I/O.
function reserve_(count, date) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return false;
  try {
    const props = PropertiesService.getScriptProperties();
    const current = JSON.parse(props.getProperty("fareBudget") || "{}");
    const used = current.date === date ? current.used : 0;
    if (used + count > 5000) return false;
    props.setProperty("fareBudget", JSON.stringify({ date, used: used + count }));
    return true;
  } finally {
    lock.releaseLock();
  }
}

function routeFares_(q, earliest) {
  const cache = CacheService.getScriptCache();
  const sources = [], offers = [], jobs = [];
  const readAt = new Date().toISOString();
  function add(name, rows) {
    const selected = rows.filter(row => row.seller === name && row.origin === q.origin &&
      row.destination === q.destination && row.departure === q.departure && row.returnDate === q.returnDate &&
      Number.isSafeInteger(row.price) && row.price > 0 && (!q.direct || row.stops === 0) &&
      (row.cabin ? row.cabin === cabins[q.cabin] : q.cabin === "economy"));
    offers.push(...selected);
    sources.push({ name, status: selected.length ? "ok" : "empty", count: selected.length });
  }
  for (const req of gasRequests(q)) {
    if (req.status) {
      sources.push({ name: req.name, status: req.status, count: 0 });
      continue;
    }
    if (!isPublicSource(req.name, req.url)) throw new Error("Unexpected fare source");
    const key = ["v1", req.name, q.origin, q.destination, q.cabin,
      ...(req.name === "GoCarry" ? [q.departure, q.returnDate, q.adults, q.direct] : [])].join("/");
    const saved = cache.get(key);
    if (saved) add(req.name, JSON.parse(saved));
    else jobs.push({ req, key });
  }
  const result = () => ({ offers, sources, readAt });
  if (!jobs.length) return result();
  if (!reserve_(jobs.length, Utilities.formatDate(new Date(), "Asia/Taipei", "yyyy-MM-dd"))) {
    for (const { req } of jobs) sources.push({ name: req.name, status: "busy", count: 0 });
    return result();
  }
  let responses;
  try {
    responses = UrlFetchApp.fetchAll(jobs.map(({ req }) => ({
      url: req.url, method: "get", muteHttpExceptions: true, followRedirects: false,
      escaping: false, timeoutSeconds: 12
    })));
  } catch {
    // Transport exceptions may cancel the entire batch. Retain cached results.
    responses = [];
  }
  jobs.forEach(({ req, key }, i) => {
    const name = req.name;
    try {
      const res = responses[i];
      const code = res.getResponseCode();
      if (code !== 200) {
        sources.push({ name, status: code === 429 ? "busy" : code === 403 ? "blocked" : "error", count: 0 });
        return;
      }
      const rows = gasParse(q, req, res.getContentText(), earliest)
        .map(row => ({ ...row, kind: "reference", readAt }));
      add(name, rows);
      try { cache.put(key, JSON.stringify(rows), 600); } catch { /* A large page can exceed the cache limit. */ }
    } catch {
      sources.push({ name, status: "error", count: 0 });
    }
  });
  return result();
}
