"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { Duplex, PassThrough } = require("node:stream");
const { createServer } = require("../server");
const { createReader } = require("../server/references");
const soar = require("../server/soar");

const trip = {
  origin: "TPE", destination: "NRT", departure: "2095-12-30", returnDate: "2096-01-03", direct: false
};

// Exercise Node's real request/response parser without opening a listening port.
function request(server, path, body, type = "application/json", origin) {
  const input = new PassThrough();
  const output = new PassThrough();
  const client = Duplex.from({ writable: input, readable: output });
  server.emit("connection", Duplex.from({ writable: output, readable: input }));
  return new Promise((resolve, reject) => {
    const req = http.request({
      path, method: body === undefined ? "GET" : "POST", createConnection: () => client,
      headers: { ...(origin ? { Origin: origin } : {}), "Content-Type": type, Connection: "close" }
    }, res => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", piece => { text += piece; });
      res.on("error", reject);
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    req.on("error", reject);
    req.end(typeof body === "string" ? body : JSON.stringify(body));
  });
}

const daily = `<tr><td>12/30<!-- -->（五）</td><td class="num">$<!-- -->9,480</td>
  <td><a href="https://soar.com.tw/g/tpe-nrt-951230-4">查票</a></td></tr>`;
function soarPage(rows = daily) {
  return `價格為直航總價。最後查核 <time dateTime="2095-11-22T13:45:00+08:00"></time>
    <table><caption>各出發日最低價（<!-- -->5 天<!-- -->來回、含稅總價）</caption>${rows}</table>`;
}

test("SOAR checks row dates, route and trip length, including year boundaries and indirect fares", async () => {
  const rows = daily + daily.replace("12/30", "12/29") + daily.replace("tpe-nrt", "tsa-hnd") +
    daily.replace("951230-4", "951230-3") + daily.replace("9,480", "0") +
    daily.replace("12/30", "2/30").replace("951230", "960230");
  const calls = [];
  const result = await soar.search(trip, { fetchImpl: async (url, options) => {
    calls.push([url, options.redirect]);
    return new Response(soarPage(rows) + "<footer>" + soarPage());
  } });
  assert.deepEqual(calls, [["https://soar.com.tw/routes/tpe-nrt", "error"]]);
  assert.deepEqual(result.sources, [{ name: "SOAR 旅行情報", status: "ok", count: 1 }]);
  const [offer] = result.offers;
  assert.equal(offer.departure, trip.departure);
  assert.equal(offer.returnDate, trip.returnDate);
  assert.equal(offer.stops, 0);
  assert.equal(offer.price, 9480);
  assert.equal(offer.taxes, "含稅");
  assert.equal(offer.observedAt, "2095-11-22 13:45");
  assert.equal(offer.url, calls[0][0]);

  const longHaul = soarPage().replace("價格為直航總價", "").replace("5 天", "10 天")
    .replace("tpe-nrt-951230-4", "tpe-lax-951230-9?s=1");
  const { offers } = await soar.search({ ...trip, destination: "LAX" }, {
    fetchImpl: async () => new Response(longHaul)
  });
  assert.equal(offers[0].stops, null);
  assert.equal(offers[0].returnDate, "2096-01-08");
});

test("public route cache shares in-flight requests across dates, isolates routes and expires", async t => {
  let clock = Date.now();
  t.mock.method(Date, "now", () => clock);
  const calls = [];
  const lookups = [];
  const read = createReader(async url => {
    if (url.includes("gocarry")) {
      const params = new URL(url).searchParams;
      lookups.push(params.get("dep_from"));
      return new Response(`name="trip_mode" value="roundtrip" checked 人數：1 人 共 0 筆
        出發：${params.get("origin")} 目的地：${params.get("destination")}`);
    }
    if (!url.includes("soar.com.tw")) return new Response("");
    const pair = url.split("/").at(-1);
    calls.push(pair);
    return new Response(soarPage().replace("tpe-nrt", pair));
  });
  const query = { ...trip, destination: "DMK" };
  const [first, second] = await Promise.all([
    read(query), read({ ...query, departure: "2095-12-23" })
  ]);
  assert.deepEqual(calls, ["tpe-dmk"]);
  assert.deepEqual(first.offers, second.offers);
  assert.deepEqual(lookups, ["2095-12-30", "2095-12-23"]);
  assert.equal(first.sources.at(-1).status, "empty");
  assert.equal(first.offers[0].kind, "reference");
  assert.equal(first.offers[0].readAt, first.readAt);
  assert.equal((await read({ ...trip, origin: "KHH", destination: "PUS" })).offers[0].origin, "KHH");
  await read(query);
  assert.equal(lookups.length, 3);
  clock += 10 * 60_000 + 1;
  await read(query);
  assert.deepEqual(calls, ["tpe-dmk", "khh-pus", "tpe-dmk"]);
  assert.equal(lookups.length, 4);
});

test("public cache isolates cabin changes and GoCarry group size while sharing individual route prices", async () => {
  const calls = [];
  const read = createReader(async url => {
    if (url.includes("gocarry")) {
      const adults = new URL(url).searchParams.get("passengers");
      calls.push(adults);
      return new Response(`name="trip_mode" value="roundtrip" checked 人數：${adults} 人 共 0 筆 出發：TPE 目的地：DMK`);
    }
    if (!url.includes("soar.com.tw")) return new Response("");
    calls.push("route");
    return new Response(soarPage().replace("tpe-nrt", "tpe-dmk"));
  });
  const query = { ...trip, destination: "DMK", adults: 1, cabin: "economy" };
  const one = await read(query);
  const several = await read({ ...query, adults: 3 });
  assert.equal(several.offers[0].adults, 1);
  assert.deepEqual(one.offers, several.offers);
  assert.equal(several.sources.at(-1).status, "empty");
  const business = await read({ ...query, cabin: "business" });
  assert.deepEqual(business.offers, []);
  assert.deepEqual(business.sources.slice(-2).map(s => s.status), ["cabin", "cabin"]);
  assert.equal((await read({ ...query, adults: 9 })).sources.at(-1).status, "adults");
  await read(query);
  assert.deepEqual(calls.sort(), ["1", "3", "route"]);
});

test("one unreadable public source preserves the other fares and allows immediate retry", async () => {
  let attempts = 0;
  const server = createServer({ env: {}, fetchImpl: async url => {
    if (url.includes("china-airlines")) {
      const data = { widget: { fares: [{
        __typename: "Fare", originAirportCode: "TPE", destinationAirportCode: "NRT",
        flightType: "ROUND_TRIP", travelClass: "ECONOMY", currencyCode: "TWD",
        departureDate: trip.departure, returnDate: trip.returnDate, totalPrice: 14500
      }] } };
      const props = { pageProps: { tenant: "ci", apolloState: { data } } };
      return new Response(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({props})}</script>`);
    }
    if (url.includes("farethai")) return new Response("查價時間：2095/11/22 13:45（台灣時間）· TPE → NRT 來回 · 新台幣");
    if (url.includes("gocarry")) return new Response("unavailable", { status: 503 });
    if (!url.includes("soar.com.tw")) return new Response("");
    return new Response(++attempts === 1 ? "incomplete page" : soarPage());
  } });
  const response = await request(server, "/api/public", trip);
  assert.equal(response.status, 200);
  const first = JSON.parse(response.text);
  assert.equal(first.sources.length, 10);
  assert.deepEqual(first.sources.filter(x => ["中華航空", "FareThai", "SOAR 旅行情報", "GoCarry"].includes(x.name)).map(x => x.status), ["ok", "empty", "error", "error"]);
  assert.deepEqual(first.offers.map(x => x.price), [14500]);
  const retry = JSON.parse((await request(server, "/api/public", trip)).text);
  assert.deepEqual(retry.offers.map(x => x.price), [14500, 9480]);
  assert.equal(retry.sources.find(s => s.name === "SOAR 旅行情報").status, "ok");
  await request(server, "/api/public", trip);
  assert.equal(attempts, 2);
});

test("HTTP rejects invalid searches and disabled providers without calling any upstream", async () => {
  let calls = 0;
  const server = createServer({ env: { SERPAPI_KEY: "  " }, fetchImpl: () => { calls++; } });
  const page = await request(server, "/");
  assert.match(page.text, /data-providers="public"/);
  for (const body of [
    undefined, "{", null, { ...trip, departure: "2095-02-29" },
    { ...trip, adults: 10 }, { ...trip, adults: 0 }, { ...trip, adults: "2" },
    { ...trip, cabin: null }, { ...trip, cabin: "constructor" },
    { ...trip, origin: "TPE1" }, { ...trip, destination: "TPE" }, { ...trip, direct: "false" },
    { ...trip, departure: "2000-05-05" }, { ...trip, returnDate: "2095-12-29" }
  ]) {
    const result = await request(server, "/api/public", body);
    assert.equal(result.status, 400);
    assert.ok(JSON.parse(result.text).error);
  }
  assert.equal((await request(server, "/api/public", trip, "text/plain")).status, 400);
  assert.equal((await request(server, "/api/public", "x".repeat(1025))).status, 413);
  for (const path of ["/api/serpapi", "/api/skyscanner", "/api/unknown"]) {
    assert.equal((await request(server, path, trip)).status, 404);
  }
  assert.equal(calls, 0);
});

test("only enabled provider names reach the page, upstream errors do not expose keys", async () => {
  const env = { SERPAPI_KEY: "example-serp-key", SKYSCANNER_API_KEY: "example-sky-key" };
  const seen = [];
  const server = createServer({ env, fetchImpl: async (url, options) => {
    const key = options.headers?.["x-api-key"] || new URL(url).searchParams.get("api_key");
    seen.push(key);
    return new Response("upstream diagnostic " + key, { status: seen.length === 1 ? 403 : 429 });
  } });
  const page = await request(server, "/index.html");
  assert.match(page.text, /data-providers="public,skyscanner,serpapi"/);
  assert.doesNotMatch(page.text, /example-(sky|serp)-key/);
  for (const path of ["/.env", "/server/index.js"]) assert.equal((await request(server, path)).status, 404);
  for (const [id, error] of [["skyscanner", "授權失敗"], ["serpapi", "已達查詢上限"]]) {
    const result = await request(server, "/api/" + id, trip);
    assert.equal(result.status, 502);
    assert.equal(result.headers["cache-control"], "no-store");
    assert.deepEqual(JSON.parse(result.text), { error });
  }
  assert.deepEqual(seen, [env.SKYSCANNER_API_KEY, env.SERPAPI_KEY]);
});

test("successful partner requests are never served from the public cache", async () => {
  const leg = (from, to, year, month, day) => ({
    originPlaceId: from, destinationPlaceId: to, stopCount: 0, durationInMinutes: 150,
    departureDateTime: { year, month, day, hour: 8, minute: 0 },
    arrivalDateTime: { year, month, day, hour: 10, minute: 30 }, marketingCarrierIds: ["air"]
  });
  let calls = 0;
  const server = createServer({ env: { SKYSCANNER_API_KEY: "example-sky-key" }, fetchImpl: async () => {
    const results = {
      places: { t: { iata: "TPE" }, n: { iata: "NRT" } },
      legs: { out: leg("t", "n", 2095, 12, 30), back: leg("n", "t", 2096, 1, 3) },
      carriers: { air: { name: "測試航空" } }, agents: { a: { name: "測試旅行社" } },
      itineraries: { trip: { legIds: ["out", "back"], pricingOptions: [{
        price: { amount: 10000 + ++calls, unit: "PRICE_UNIT_WHOLE" },
        items: [{ agentId: "a", deepLink: "https://example.org/ticket" }]
      }] } }
    };
    return Response.json({ status: "RESULT_STATUS_COMPLETE", content: { results }, sessionToken: "private-session" });
  } });
  for (const price of [10001, 10002]) {
    const result = await request(server, "/api/skyscanner", trip);
    assert.equal(result.status, 200);
    assert.doesNotMatch(result.text, /example-sky-key|private-session/);
    const { offers: [offer], readAt, partial } = JSON.parse(result.text);
    assert.equal(partial, false);
    assert.equal(offer.kind, "skyscanner");
    assert.equal(offer.readAt, readAt);
    assert.equal(offer.cabin, "經濟艙");
    assert.equal(offer.adults, 1);
    assert.equal(offer.price, price);
    for (const key of ["origin", "destination", "departure", "returnDate"]) assert.equal(offer[key], trip[key]);
  }
  const result = await request(server, "/api/skyscanner", { ...trip, cabin: "business", adults: 3 });
  const [party] = JSON.parse(result.text).offers;
  assert.deepEqual([party.adults, party.cabinCode, party.cabin, party.price], [3, "business", "商務艙", 10003]);
  const skipped = await request(server, "/api/skyscanner", { ...trip, adults: 9 });
  assert.ok(JSON.parse(skipped.text).reason);
  assert.equal(calls, 3);
});

test("local website serves the chart, hero and airline icons offline with matching content types", async () => {
  const server = createServer({ env: {}, fetchImpl: () => assert.fail("no external requests") });
  for (const [path, mime] of [["flight.jpg","image/jpeg"], ["airlines/BR.png","image/png"],
    ["airlines/7C.png","image/png"], ["chart.js","text/javascript"], ["compare.js","text/javascript"]]) {
    const result = await request(server, "/assets/" + path);
    assert.equal(result.status,200);
    assert.equal(result.headers["content-type"].split(";")[0],mime);
    if (mime.startsWith("image/")) assert.match(result.headers["cache-control"], /max-age=/);
  }
});

test("live sites validate both dates, party, direct flights and cabin before showing a total", async () => {
  const origin = "https://aboao.github.io";
  const query = { ...trip, cabin: "economy", adults: 2, direct: true };
  let calls = 0;
  const exact = async q => {
    calls++;
    assert.deepEqual(q, query);
    const one = { ...q, seller: "山富旅遊", cabin: "經濟艙", stops: 0, price: 55420 };
    return { offers: [one, { ...one, departure: "2095-12-31" }, { ...one, stops: null },
      { ...one, adults: 1 }, { ...one, returnDate: "2096-02-03" }, { ...one, cabin: "頭等艙" }],
      sources: [{ name: "山富旅遊", count: 6, status: "ok" }] };
  };
  const server = createServer({ env: { SKYSCANNER_API_KEY: "unit-test" }, exact, portal: exact });
  const page = await request(server, "/");
  assert.match(page.text, /data-providers="public,exact,portal,skyscanner"/);
  for (const id of ["exact", "portal"]) {
    const data = await request(server, "/api/" + id, query, "application/json", origin);
    assert.equal(data.headers["access-control-allow-origin"], origin);
    const result = JSON.parse(data.text);
    assert.equal(result.offers.length, 1);
    assert.equal(result.offers[0].price, 55420);
    assert.equal(result.offers[0].kind, id);
    assert.equal(result.sources[0].name, "山富旅遊");
  }
  assert.equal((await request(server, "/api/skyscanner", query, "application/json", origin)).status, 403);
  assert.equal((await request(server, "/api/exact", query, "application/json", "https://example.org")).status, 403);
  assert.equal(calls, 2);
});

test("personal FlightList prices stay on localhost and preserve upstream read time", async () => {
  const readAt = "2095-11-10T12:03:00.000Z";
  let calls = 0;
  const server = createServer({ env: {}, flightlist: async q => {
    calls++;
    const row = { ...q, seller: "FlightList", cabin: "經濟艙", price: 36000, stops: 0 };
    return { offers: [row, { ...row, departure: "2095-12-29" }], readAt };
  }});
  const path = "/api/flightlist";
  assert.equal((await request(server, path, trip, "application/json", "https://aboao.github.io")).status, 403);
  assert.equal(calls, 0);
  const res = await request(server, path, trip, "application/json", "http://127.0.0.1:4173");
  assert.equal(res.status, 200);
  const { offers } = JSON.parse(res.text);
  assert.equal(offers.length, 1);
  assert.equal(offers[0].readAt, readAt);
  assert.equal(offers[0].kind, "flightlist");
  assert.equal(res.headers["cache-control"], "no-store");
});
