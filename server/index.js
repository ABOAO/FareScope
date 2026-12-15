"use strict";

const http = require("node:http");
const { existsSync } = require("node:fs");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { validate, cabins, matches, sameTrip } = require("../assets/fares");
const { createReader } = require("./references");
const skyscanner = require("./skyscanner");
const serpapi = require("./serpapi");

const root = path.resolve(__dirname, "..");
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png"
};
const json = (res, status, data) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
};

function createServer({ env = process.env, fetchImpl = globalThis.fetch, exact, portal, flightlist } = {}) {
  const read = createReader(fetchImpl);
  const providers = {
    public: {},
    exact: { search: exact },
    portal: { search: portal },
    flightlist: { search: flightlist },
    skyscanner: { search: skyscanner.search, apiKey: env.SKYSCANNER_API_KEY?.trim() },
    serpapi: { search: serpapi.search, apiKey: env.SERPAPI_KEY?.trim() }
  };
  const active = Object.keys(providers).filter(id => id === "public" ||
    (["exact", "portal", "flightlist"].includes(id) ? providers[id].search : providers[id].apiKey));

  const pending = new Set();
  async function search(req, res, id) {
    // The optional Pages bridge is limited to free public sources. No keys or cookies.
    const origin = req.headers.origin;
    if (origin === "https://aboao.github.io" && ["public", "exact", "portal"].includes(id)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Methods", "POST");
      res.setHeader("Access-Control-Allow-Headers", "content-type");
      res.setHeader("Vary", "Origin");
      if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    } else if (origin && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) {
      return json(res, 403, { error: "請從本機 FareScope 查詢。" });
    }
    if (req.method !== "POST" || req.headers["content-type"] !== "application/json") {
      return json(res, 400, { error: "請用 JSON 送出查詢。" });
    }
    if (!active.includes(id)) return json(res, 404, { error: "尚未啟用這個來源。" });
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 1024) return json(res, 413, { error: "查詢內容過長。" });
    }
    let query;
    try {
      const { origin, destination, departure, returnDate, direct, adults = 1, cabin = "economy" } = JSON.parse(body);
      query = { origin, destination, departure, returnDate, direct, adults, cabin };
    } catch {
      return json(res, 400, { error: "查詢格式錯誤。" });
    }
    const error = validate(query);
    if (error) return json(res, 400, { error });
    if (id === "public") return json(res, 200, await read(query));

    const browserSource = ["exact", "portal"].includes(id);
    const single = browserSource || id === "flightlist";
    if (single && pending.has(id)) return json(res, 429, { error: "上一組仍在查詢，請稍後再試。" });
    if (single) pending.add(id);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), browserSource ? 48_000 : 28_000);
    res.once("close", () => controller.abort());
    try {
      const { search, apiKey } = providers[id];
      const { offers, partial, reason, sources, readAt: fetched } = await search(query, { apiKey, fetchImpl, signal: controller.signal });
      const readAt = id === "flightlist" && fetched ? fetched : new Date().toISOString();
      const valid = single ? offers.filter(offer => sameTrip(offer, query) && matches(offer, query)) : offers;
      json(res, 200, {
        offers: valid.map(offer => ({
          ...offer, origin: query.origin, destination: query.destination, departure: query.departure,
          returnDate: query.returnDate, adults: query.adults, cabinCode: query.cabin,
          cabin: cabins[query.cabin], kind: id, readAt
        })),
        partial, readAt, reason,
        sources: sources?.map(source => ({ ...source, count: valid.filter(x => x.seller === source.name).length }))
      });
    } catch (error) {
      // Never forward upstream response bodies or request URLs containing keys.
      const message = controller.signal.aborted ? "查詢逾時" : [401, 403].includes(error.status)
        ? "授權失敗" : error.status === 429 ? "已達查詢上限" : "目前無法取得資料";
      json(res, 502, { error: message });
    } finally {
      if (single) pending.delete(id);
      clearTimeout(timer);
    }
  }

  return http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    try {
      const pathname = new URL(req.url, "http://localhost").pathname;
      if (pathname.startsWith("/api/")) return await search(req, res, pathname.slice(5));
      const file = pathname === "/" ? "/index.html" : pathname;
      if (!["GET", "HEAD"].includes(req.method) ||
          !/^\/(?:index\.html|demo\.html|assets\/(?:[a-z0-9-]+\.(?:js|css|svg)|flight\.jpg|airlines\/[A-Z0-9]{2}\.png))$/.test(file)) {
        return json(res, 404, { error: "查無頁面。" });
      }
      let content = await readFile(path.join(root, file));
      if (file === "/index.html") {
        content = content.toString().replace('data-providers=""', `data-providers="${active.join(",")}"`);
      }
      if (/\.(?:svg|jpg|png)$/.test(file)) res.setHeader("Cache-Control", "public, max-age=86400");
      res.writeHead(200, { "Content-Type": types[path.extname(file)], "Content-Length": Buffer.byteLength(content) });
      res.end(content);
    } catch (error) {
      json(res, error.code === "ENOENT" ? 404 : 500, { error: "無法完成請求。" });
    }
  });
}

// Run the local Chrome readers and the agencies' own search requests
// together as one date-specific source. Either may be unavailable.
function combine(...searches) {
  const active = searches.filter(Boolean);
  if (!active.length) return null;
  return async (query, options) => {
    const results = await Promise.all(active.map(search => search(query, options).catch(() => null)));
    return { offers: results.flatMap(r => r?.offers || []), sources: results.flatMap(r => r?.sources || []) };
  };
}

if (require.main === module) {
  const file = path.join(root, ".env");
  if (existsSync(file)) process.loadEnvFile(file);
  const port = Number(process.env.PORT || 4173);
  const live = require("./exact-fares");
  const browser = process.env.FARESCOPE_BROWSER !== "0" && live.available();
  createServer({
    flightlist: require("./flightlist").search,
    exact: combine(browser && live.search, require("../assets/agency-fares").search),
    portal: browser && require("./portal-fares").search
  }).listen(port, "127.0.0.1", () => console.log(`FareScope  http://127.0.0.1:${port}/`));
}
module.exports = { createServer, combine };
