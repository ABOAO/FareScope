'use strict';

const { originToday } = require('../assets/fares');

function createSource({ validDate, cabins }) {
  // Route pages are published by city. Filter individual offers by both airport
  // codes. In particular, the same Taipei → Tokyo page also contains TSA → HND.
  const cities = {
    NRT: 'tokyo', HND: 'tokyo', KIX: 'osaka-1', CTS: 'sapporo', FUK: 'fukuoka',
    OKA: 'okinawa', NGO: 'nagoya', KMJ: 'kumamoto', KOJ: 'kagoshima', HIJ: 'hiroshima',
    TAK: 'takamatsu', ISG: 'ishigaki', KMI: 'miyazaki', TOY: 'toyama',
    ICN: 'seoul', GMP: 'seoul', PUS: 'busan', HKG: 'hong-kong',
    PEK: 'beijing', PVG: 'shanghai', SHA: 'shanghai', CAN: 'guangzhou-1',
    TFU: 'chengdu', XMN: 'xiamen', HGH: 'hangzhou', SZX: 'shenzhen', FOC: 'fuzhou',
    CKG: 'chongqing', WUH: 'wuhan', NKG: 'nanjing', WUX: 'wuxi', CSX: 'changsha',
    TAO: 'qingdao', XIY: 'xian', NGB: 'ningbo', CGO: 'zhengzhou', WNZ: 'wenzhou',
    BKK: 'bangkok', CNX: 'chiang-mai', HKT: 'phuket', USM: 'ko-samui', SIN: 'singapore',
    DAD: 'da-nang', SGN: 'ho-chi-minh-city', HAN: 'hanoi', DPS: 'bali-denpasar',
    MNL: 'manila', CEB: 'cebu', DVO: 'davao-city', KUL: 'kuala-lumpur', PEN: 'penang',
    CGK: 'jakarta', BKI: 'kota-kinabalu', RGN: 'yangon', DEL: 'delhi', KTI: 'phnom-penh',
    LAX: 'los-angeles', ONT: 'ontario', SFO: 'san-francisco', SEA: 'seattle',
    JFK: 'new-york', EWR: 'new-york-newark', YVR: 'vancouver', YYZ: 'toronto',
    HNL: 'honolulu', PHX: 'phoenix', ORD: 'chicago', BOS: 'boston', DFW: 'dallas',
    LAS: 'las-vegas', SAN: 'san-diego', PDX: 'portland-1', IAD: 'washington-dc',
    AMS: 'amsterdam', FRA: 'frankfurt', LHR: 'london', CDG: 'paris', MXP: 'milan',
    FCO: 'rome', VIE: 'vienna', PRG: 'prague', MAD: 'madrid', ZRH: 'zurich',
    BCN: 'barcelona', MUC: 'munich', BER: 'berlin', BUD: 'budapest', ATH: 'athens',
    SYD: 'sydney', PER: 'perth', BNE: 'brisbane', MEL: 'melbourne-1', AKL: 'auckland',
    GUM: 'agana-guam', ROR: 'koror', PPT: 'papeete-tahiti', CHC: 'christchurch'
  };
  const origins = {TPE: 'taipei', TSA: 'taipei', KHH: 'kaohsiung', RMQ: 'taichung'};
  const chinaAirlines = {
    TPE: Object.keys(cities).filter(code => !['HND', 'GMP', 'SHA', 'CSX'].includes(code)),
    TSA: ['HND', 'GMP', 'SHA', 'XMN', 'FOC', 'HGH', 'PVG', 'WUH'],
    KHH: 'BKK PEK CEB CSX CKG DVO FUK FOC HGH HAN SGN HKG USM KUL KMJ LHR MNL KMI OKA KIX PPT CDG HKT CTS ICN PVG SZX SIN NRT WUX XMN RGN'.split(' '),
    RMQ: 'HGH HAN SGN HKG OKA KIX NRT WUH'.split(' ')
  };
  const fareThai = {
    TPE: 'BKK CNX HKT HKG NRT KIX OKA ICN DAD SGN SIN FUK CTS PUS HAN DPS MNL PQC MFM CEB PVG SZX TFU PEK AMS LAX FRA SYD LHR CDG MXP JFK YVR SFO MAD PER ZRH BCN MUC'.split(' '),
    KHH: ['BKK', 'NRT', 'KIX'],
    RMQ: ['BKK']
  };

  function parseChinaAirlines(html, {origin, destination, cabin = 'economy'}) {
    const json = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    const page = json && JSON.parse(json[1])?.props?.pageProps;
    const data = page?.apolloState?.data;
    if (page?.tenant !== 'ci' || !data) throw new Error('Unexpected China Airlines page');
    const offers = [];
    for (const block of Object.values(data)) {
      const lowest = block?.metaData?.headline?.lowestFare;
      const cards = Array.isArray(block?.fares) ? block.fares : [];
      for (const fare of [...cards, lowest]) {
        if (fare?.__typename !== 'Fare' || fare.originAirportCode !== origin ||
            fare.destinationAirportCode !== destination || fare.flightType !== 'ROUND_TRIP' ||
            (fare.farenetTravelClass ?? fare.travelClass) !== cabin.toUpperCase() ||
            fare.currencyCode !== 'TWD' || fare.redemption || fare.promoCode) continue;
        offers.push({departure: fare.departureDate, returnDate: fare.returnDate, price: fare.totalPrice});
      }
    }

    // The daily calendar's accessible labels give exact dates and amounts.
    // Monthly "from" prices and days without an identifiable cabin are excluded.
    const chart = html.split('data-em-cmp="fare-daily-histogram"')[1]?.split('data-em-cmp=', 1)[0] ?? '';
    const label = chart.match(/aria-current="true" aria-label="[^"]*來回班機 \/ ([^"]+)"/)?.[1];
    if (label === cabins[cabin]) {
      const daily = /data-att="bar-fare-text">([A-Z]{3})–([A-Z]{3}), (\d{4}\/\d\d\/\d\d) – (\d{4}\/\d\d\/\d\d): 從 TWD(\d{1,3}(?:,\d{3})*)<\/span>/g;
      for (const [, from, to, out, back, amount] of chart.matchAll(daily)) {
        if (from === origin && to === destination) {
          offers.push({
            departure: out.replace(/\//g, '-'), returnDate: back.replace(/\//g, '-'),
            price: Number(amount.replace(/,/g, ''))
          });
        }
      }
    }
    // The page's own disclaimer gives the age of the displayed fares.
    const recent = /data-(?:att|test)="(?:fare-)?disclaimer"[^>]*>[^<]*(?:過去\s*48\s*小時內|within the last 48\s*hrs?\b)/i.test(html);
    return offers.map(offer => ({
      ...offer, airline: '中華航空', carrierCodes: ['CI'], cabin: cabins[cabin], stops: null,
      ...(recent ? {details: '官網標示為過去 48 小時內查得的票價，訂位時可能已變動。'} : {})
    }));
  }

  // FareThai embeds the dates and repeated airline codes in a Trip.com link.
  // Read its query locally. The link itself is never fetched or returned.
  function tripParams(href) {
    const path = href.split('#', 1)[0];
    const start = path.indexOf('?');
    if (start < 0) return null;
    const fields = new Map();
    try {
      for (const part of path.slice(start + 1).replace(/&amp;/g, '&').split('&')) {
        const index = part.indexOf('=');
        if (index < 0) continue;
        const key = decodeURIComponent(part.slice(0, index));
        if (!['flighttype', 'dcity', 'acity', 'ddate', 'rdate', 'airline'].includes(key)) continue;
        const value = decodeURIComponent(part.slice(index + 1).replace(/\+/g, ' '));
        if (!fields.has(key)) fields.set(key, []);
        fields.get(key).push(value);
      }
    } catch {
      return null;
    }
    return { get: key => fields.get(key)?.[0], getAll: key => fields.get(key) || [] };
  }

  function parseFareThai(html, {origin, destination}) {
    const header = html.match(/查價時間：(\d{4}\/\d\d\/\d\d) ([01]\d|2[0-3]):([0-5]\d)（台灣時間）· ([A-Z]{3}) → ([A-Z]{3}) 來回 · 新台幣/);
    const date = header?.[1].replace(/\//g, '-');
    if (!validDate(date) || header[4] !== origin || header[5] !== destination) {
      throw new Error('Unexpected FareThai page');
    }
    const observedAt = `${date} ${header[2]}:${header[3]}`;
    // The row tag says whether the airline is a low-cost carrier. The page
    // states once that low-cost fares are compared without checked baggage.
    const noBags = html.includes('廉價航空以不含行李的票價比較');
    const kinds = {
      lcc: noBags ? '廉價航空，FareThai 以不含託運行李的票價比較。' : '廉價航空。',
      fsc: '傳統航空。'
    };
    const offers = [];
    for (const row of html.split('<tr>').slice(1)) {
      const cells = row.split('</tr>', 1)[0].split('</td>');
      if (cells.length !== 6) continue;
      const airline = cells[1].match(/<td>([^<>]{1,90})<br>/)?.[1].trim();
      const stops = cells[2].match(/<td>(直飛|轉機 ([1-9]) 次)$/);
      const amount = cells[3].match(/<td class="p">NT\$ (\d{1,3}(?:,\d{3})*)$/)?.[1];
      // Use the row's itinerary for ISO year boundaries, never for navigation.
      const href = cells[4].match(/href="(https:\/\/tw\.trip\.com\/flights\/[^"]+)"/)?.[1];
      if (!airline || !stops || !amount || !href) continue;
      const params = tripParams(href);
      if (!params || params.get('flighttype') !== 'RT' || params.get('dcity')?.toUpperCase() !== origin ||
          params.get('acity')?.toUpperCase() !== destination) continue;
      const departure = params.get('ddate');
      const returnDate = params.get('rdate');
      const carriers = [...new Set(params.getAll('airline'))];
      const identified = carriers.length && carriers.every(code => /^[A-Z0-9]{2}$/.test(code) && /[A-Z]/.test(code));
      const dates = cells[0].match(/<td>(\d\d?)\/(\d\d?)（.） → (\d\d?)\/(\d\d?)（.）<br><span class="muted">(\d{4}) 年/u);
      if (!dates || !validDate(departure) || !validDate(returnDate) ||
          !departure.startsWith(dates[5]) ||
          +dates[1] !== +departure.slice(5, 7) || +dates[2] !== +departure.slice(-2) ||
          +dates[3] !== +returnDate.slice(5, 7) || +dates[4] !== +returnDate.slice(-2)) continue;
      const kind = cells[1].match(/<span class="tag (lcc|fsc)">(?:廉價航空|傳統航空)<\/span>$/)?.[1];
      offers.push({
        departure, returnDate, ...(identified ? {carrierCodes: carriers} : {}),
        airline, cabin: null, observedAt, price: Number(amount.replace(/,/g, '')),
        stops: stops[1] === '直飛' ? 0 : Number(stops[2]), ...(kind ? {details: kinds[kind]} : {})
      });
    }
    return offers;
  }

  const providers = [
    {
      name: '中華航空', routes: chinaAirlines, parse: parseChinaAirlines,
      url: (from, to) => `https://flights.china-airlines.com/zh-tw/flights-from-${origins[from]}-to-${cities[to]}`
    },
    {
      name: 'FareThai', routes: fareThai, parse: parseFareThai,
      url: (from, to) => `https://farethai.com/flights/${from.toLowerCase()}-${to.toLowerCase()}/`
    }
  ];
  const routes = [...new Set(providers.flatMap(provider => Object.entries(provider.routes)
    .flatMap(([from, destinations]) => destinations.map(to => `${from}-${to}`))))];

  function requests({origin, destination, cabin = 'economy'}) {
    return providers.map(provider => {
      const {name} = provider;
      if (!Object.prototype.hasOwnProperty.call(provider.routes, origin) || !provider.routes[origin].includes(destination)) {
        return {name, status: 'unsupported'};
      }
      if (!Object.prototype.hasOwnProperty.call(cabins, cabin) || (provider.routes === fareThai && cabin !== 'economy')) {
        return {name, status: 'cabin'};
      }
      return {name, url: provider.url(origin, destination)};
    });
  }

  function parse(query, {name, url}, html, earliest) {
    const {origin, destination} = query;
    const provider = providers.find(item => item.name === name);
    const offers = new Map();
    for (const offer of provider.parse(html, query)) {
      const {departure, returnDate, price, airline, stops} = offer;
      if (!validDate(departure) || !validDate(returnDate) || departure < earliest || returnDate < departure ||
          !Number.isSafeInteger(price) || price <= 0) continue;
      const key = [departure, returnDate, price, airline, stops].join('|');
      offers.set(key, {...offer, seller: name, origin, destination, duration: null, url});
    }
    return [...offers.values()];
  }

  return {requests, parse, routes};
}

const {requests, parse, routes} = createSource(require('../assets/fares'));
// Route snapshots are independent of selected dates. The caller separates
// date matches, other dates and unknown stop counts from live quotes.
async function search(query, {fetchImpl = globalThis.fetch, signal, now = new Date()} = {}) {
  const earliest = originToday(query.origin, now);
  const results = await Promise.all(requests(query).map(async request => {
    const {name} = request;
    const result = (status, offers = []) => ({source: {name, status, count: offers.length}, offers});
    if (request.status) return result(request.status);
    try {
      const response = await fetchImpl(request.url, {
        signal: signal ?? AbortSignal.timeout(8000), redirect: 'error', credentials: 'omit'
      });
      if (!response.ok) throw new Error('Public fare page unavailable');
      const offers = parse(query, request, await response.text(), earliest);
      return result(offers.length ? 'ok' : 'empty', offers);
    } catch {
      return result('error');
    }
  }));
  const sources = results.map(({source}) => source);
  return {
    sources, offers: results.flatMap(result => result.offers),
    partial: sources.some(source => source.status === 'error')
  };
}

module.exports = {search, routes, createSource};
