"use strict";

(() => {
  const { airports } = typeof module === "undefined" ? globalThis.FareAirports : require("./airports");
  const otherRegions = [
    ["加拿大", "Canada", "YVR YYZ"],
    ["日本", "Japan", "NRT HND KIX OKA CTS FUK NGO KMJ KOJ HIJ TAK ISG KMI TOY"],
    ["韓國", "South Korea", "ICN GMP PUS CJU"],
    ["香港", "Hong Kong 港澳", "HKG"], ["澳門", "Macau Macao 港澳", "MFM"],
    ["中國", "China", "PVG SHA PEK PKX CAN SZX XMN FOC HGH TFU CKG"],
    ["泰國", "Thailand 東南亞", "BKK DMK CNX HKT"], ["新加坡", "Singapore 東南亞", "SIN"],
    ["馬來西亞", "Malaysia 東南亞", "KUL BKI PEN"], ["越南", "Vietnam 東南亞", "HAN SGN DAD PQC"],
    ["菲律賓", "Philippines 東南亞", "MNL CEB"], ["印尼", "Indonesia 東南亞", "DPS CGK"],
    ["印度", "India 南亞", "DEL"], ["英國", "United Kingdom UK 歐洲", "LHR"],
    ["法國", "France 歐洲", "CDG"], ["荷蘭", "Netherlands 歐洲", "AMS"],
    ["德國", "Germany 歐洲", "FRA"], ["奧地利", "Austria 歐洲", "VIE"],
    ["義大利", "Italy 歐洲", "MXP FCO"], ["捷克", "Czechia 歐洲", "PRG"],
    ["西班牙", "Spain 歐洲", "MAD"], ["阿聯酋", "United Arab Emirates 中東", "DXB"],
    ["土耳其", "Turkey Türkiye", "IST"], ["澳洲", "Australia 大洋洲", "SYD MEL BNE PER"],
    ["紐西蘭", "New Zealand 大洋洲", "AKL"]
  ];

  const states = {
    AL:"阿拉巴馬 Alabama", AK:"阿拉斯加 Alaska", AZ:"亞利桑那 Arizona", AR:"阿肯色 Arkansas",
    CA:"加利福尼亞 California", CO:"科羅拉多 Colorado", CT:"康乃狄克 Connecticut", DE:"德拉瓦 Delaware",
    DC:"華盛頓特區 District of Columbia", FL:"佛羅里達 Florida", GA:"喬治亞 Georgia", HI:"夏威夷 Hawaii",
    ID:"愛達荷 Idaho", IL:"伊利諾 Illinois", IN:"印第安納 Indiana", IA:"愛荷華 Iowa", KS:"堪薩斯 Kansas",
    KY:"肯塔基 Kentucky", LA:"路易斯安那 Louisiana", ME:"緬因 Maine", MD:"馬里蘭 Maryland",
    MA:"麻薩諸塞 Massachusetts", MI:"密西根 Michigan", MN:"明尼蘇達 Minnesota", MS:"密西西比 Mississippi",
    MO:"密蘇里 Missouri", MT:"蒙大拿 Montana", NE:"內布拉斯加 Nebraska", NV:"內華達 Nevada",
    NH:"新罕布夏 New Hampshire", NJ:"紐澤西 New Jersey", NM:"新墨西哥 New Mexico", NY:"紐約 New York",
    NC:"北卡羅來納 North Carolina", ND:"北達科他 North Dakota", OH:"俄亥俄 Ohio", OK:"奧克拉荷馬 Oklahoma",
    OR:"奧勒岡 Oregon", PA:"賓夕法尼亞 Pennsylvania", RI:"羅德島 Rhode Island", SC:"南卡羅來納 South Carolina",
    SD:"南達科他 South Dakota", TN:"田納西 Tennessee", TX:"德克薩斯 Texas", UT:"猶他 Utah", VT:"佛蒙特 Vermont",
    VA:"維吉尼亞 Virginia", WA:"華盛頓 Washington", WV:"西維吉尼亞 West Virginia", WI:"威斯康辛 Wisconsin",
    WY:"懷俄明 Wyoming"
  };
  const territories = {
    GU:"關島 Guam", PR:"波多黎各 Puerto Rico", VI:"美屬維京群島 Virgin Islands", MP:"北馬里亞納 Northern Mariana Islands",
    AS:"美屬薩摩亞 American Samoa", UM:"美國本土外小島嶼 US Minor Outlying Islands"
  };
  const stateAliases = { CA:"加州", FL:"佛州", TX:"德州 德克萨斯", MA:"麻州", PA:"賓州", NC:"北卡", SC:"南卡", NJ:"新澤西", OR:"俄勒岡", NY:"紐約州", IL:"伊州" };
  const titles = {
    YVR:"溫哥華", YYZ:"多倫多",
    NRT:"東京成田", HND:"東京羽田", KIX:"大阪關西", OKA:"沖繩那霸", CTS:"札幌新千歲", FUK:"福岡", NGO:"名古屋", KMJ:"熊本", KOJ:"鹿兒島", HIJ:"廣島", TAK:"高松", ISG:"石垣", KMI:"宮崎", TOY:"富山", ICN:"首爾仁川", GMP:"首爾金浦", PUS:"釜山", CJU:"濟州",
    HKG:"香港", MFM:"澳門", PVG:"上海浦東", SHA:"上海虹橋", PEK:"北京首都", PKX:"北京大興", CAN:"廣州", SZX:"深圳", XMN:"廈門", FOC:"福州", HGH:"杭州", TFU:"成都天府", CKG:"重慶",
    BKK:"曼谷蘇凡納布", DMK:"曼谷廊曼", CNX:"清邁", HKT:"普吉", SIN:"新加坡", KUL:"吉隆坡", BKI:"亞庇", PEN:"檳城", HAN:"河內", SGN:"胡志明市", DAD:"峴港", PQC:"富國島", MNL:"馬尼拉", CEB:"宿霧", DPS:"峇里島", CGK:"雅加達", DEL:"新德里",
    LHR:"倫敦希斯洛", CDG:"巴黎戴高樂", AMS:"阿姆斯特丹", FRA:"法蘭克福", VIE:"維也納", MXP:"米蘭", FCO:"羅馬", PRG:"布拉格", MAD:"馬德里", DXB:"杜拜", IST:"伊斯坦堡",
    SYD:"雪梨", MEL:"墨爾本", BNE:"布里斯本", PER:"伯斯", AKL:"奧克蘭",
    TPE:"桃園", TSA:"台北松山", KHH:"高雄小港", RMQ:"台中清泉崗", TNN:"台南", HUN:"花蓮", TTT:"台東豐年",
    CYI:"嘉義水上", MZG:"澎湖馬公", KNH:"金門尚義", LZN:"馬祖南竿", MFK:"馬祖北竿", CMJ:"七美", WOT:"望安", GNI:"綠島", KYD:"蘭嶼", HCN:"恆春",
    LAX:"洛杉磯", SFO:"舊金山", SEA:"西雅圖", ONT:"安大略", JFK:"紐約甘迺迪", EWR:"紐華克", LGA:"紐約拉瓜迪亞",
    SJC:"聖荷西", ORD:"芝加哥歐海爾", MDW:"芝加哥中途", HNL:"檀香山", PHX:"鳳凰城", BOS:"波士頓",
    DFW:"達拉斯沃斯堡", DAL:"達拉斯愛田", LAS:"拉斯維加斯", IAD:"華盛頓杜勒斯", DCA:"華盛頓雷根",
    SAN:"聖地牙哥", SNA:"橙郡約翰韋恩", OAK:"奧克蘭", SMF:"沙加緬度", BUR:"好萊塢伯本克", LGB:"長灘",
    PSP:"棕櫚泉", FAT:"佛雷斯諾", PDX:"波特蘭", EUG:"尤金", GEG:"斯波坎", PAE:"艾佛瑞特",
    IAH:"休士頓布希", HOU:"休士頓霍比", AUS:"奧斯汀", SAT:"聖安東尼奧", ELP:"艾爾帕索",
    BWI:"巴爾的摩", PHL:"費城", PIT:"匹茲堡", BUF:"水牛城", ROC:"羅徹斯特", SYR:"雪城", ALB:"奧爾巴尼",
    ATL:"亞特蘭大", MIA:"邁阿密", MCO:"奧蘭多", FLL:"勞德岱堡", TPA:"坦帕", JAX:"傑克森維爾",
    CLT:"夏洛特", RDU:"羅利達拉姆", BNA:"納許維爾", MEM:"曼菲斯", MSY:"紐奧良", SLC:"鹽湖城",
    DEN:"丹佛", COS:"科羅拉多泉", MSP:"明尼阿波利斯", DTW:"底特律", CVG:"辛辛那提", CLE:"克里夫蘭",
    CMH:"哥倫布", IND:"印第安納波利斯", MCI:"堪薩斯城", STL:"聖路易", MKE:"密爾瓦基", OKC:"奧克拉荷馬市",
    ANC:"安克拉治", FAI:"費爾班克斯", JNU:"朱諾", OGG:"茂宜島卡胡盧伊", KOA:"科納", ITO:"希洛", LIH:"考艾島利胡埃",
    GUM:"關島", SPN:"塞班島", SJU:"聖胡安", STT:"聖湯瑪斯", PPG:"帕果帕果"
  };
  const aliases = {
    TPE:"台北桃園 桃機 Taipei", TSA:"松機", KHH:"高雄", JFK:"NYC 紐約市 肯尼迪", LGA:"NYC 紐約市", EWR:"NYC 紐約 紐瓦克 New York",
    SFO:"三藩市 舊金山灣區 San Francisco", SJC:"聖荷西 聖何塞 矽谷", ONT:"洛杉磯 Los Angeles", LAX:"洛城",
    SEA:"西雅圖塔科馬", HNL:"火奴魯魯 歐胡島 Honolulu", IAD:"華府 Washington DC", DCA:"華府 Washington DC",
    BWI:"華府 華盛頓 Washington DC", IAH:"休斯頓", HOU:"休斯頓", SAN:"聖迭戈", ANC:"安克雷奇", LAS:"拉斯維加斯 賭城",
    YVR:"Vancouver", YYZ:"Toronto", NRT:"Tokyo Narita 東京", HND:"Tokyo Haneda 東京", KIX:"Osaka Kansai",
    OKA:"Okinawa Naha", CTS:"Sapporo Chitose", FUK:"Fukuoka", NGO:"Nagoya", KMJ:"Kumamoto", KOJ:"Kagoshima",
    HIJ:"Hiroshima", TAK:"Takamatsu", ISG:"Ishigaki", KMI:"Miyazaki", TOY:"Toyama", ICN:"Seoul Incheon",
    GMP:"Seoul Gimpo", PUS:"Busan", CJU:"Jeju", HKG:"Hong Kong", MFM:"Macau Macao", PVG:"Shanghai Pudong",
    SHA:"Shanghai Hongqiao", PEK:"Beijing Capital", PKX:"Beijing Daxing", CAN:"Guangzhou", SZX:"Shenzhen",
    XMN:"Xiamen", FOC:"Fuzhou", HGH:"Hangzhou", TFU:"Chengdu Tianfu", CKG:"Chongqing", BKK:"Bangkok Suvarnabhumi",
    DMK:"Bangkok Don Mueang", CNX:"Chiang Mai", HKT:"Phuket", SIN:"Singapore", KUL:"Kuala Lumpur",
    BKI:"Kota Kinabalu", PEN:"Penang", HAN:"Hanoi", SGN:"Ho Chi Minh Saigon", DAD:"Da Nang", PQC:"Phu Quoc",
    MNL:"Manila", CEB:"Cebu", DPS:"Bali Denpasar", CGK:"Jakarta", DEL:"Delhi", LHR:"London Heathrow",
    CDG:"Paris Charles de Gaulle", AMS:"Amsterdam", FRA:"Frankfurt", VIE:"Vienna", MXP:"Milan Malpensa",
    FCO:"Rome Fiumicino", PRG:"Prague", MAD:"Madrid", DXB:"Dubai", IST:"Istanbul", SYD:"Sydney",
    MEL:"Melbourne", BNE:"Brisbane", PER:"Perth", AKL:"Auckland"
  };
  const popular = "TPE TSA KHH RMQ LAX SFO SEA ONT JFK EWR ORD IAH DFW PHX IAD HNL BOS ATL DEN LAS MIA NRT HND KIX ICN HKG BKK SIN".split(" ");
  const metro = {
    NYC:["JFK", "EWR", "LGA"], WAS:["IAD", "DCA", "BWI"], CHI:["ORD", "MDW"], DTT:["DTW"],
    TYO:["NRT", "HND"], OSA:["KIX"], SEL:["ICN", "GMP"], SPK:["CTS"], BJS:["PEK", "PKX"],
    LON:["LHR"], PAR:["CDG"], ROM:["FCO"], MIL:["MXP"], YTO:["YYZ"], JKT:["CGK"]
  };
  const norm = text => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("臺", "台").replace(/[^a-z0-9\p{Script=Han}]/gu, " ");
  const rank = code => popular.includes(code) ? popular.indexOf(code) : 100;
  const catalog = airports.map(item => {
    const { code, name, country, city, region } = item;
    const group = country === "TW" ? "台灣" : country === "US" ? "美國" : "美屬地";
    const area = states[region] || territories[country] || region;
    const title = titles[code] || (country === "TW" ? name : city) || name;
    const subtitle = [area, code in titles || country === "TW" ? city : "", title === name ? "" : name, item.icao].filter(Boolean).join(" · ");
    const restricted = code === "DSX" || code === "HSZ";
    return { ...item, group, title, subtitle, restricted, search: norm([code, item.icao, group, title, city, name, region, country,
      area, stateAliases[region], aliases[code],
      country === "US" ? "USA United States" : country === "TW" ? "Taiwan" : "",
      states[region] && region !== "DC" ? area.split(" ")[0] + "州" : ""].join(" ")) };
  });
  for (const [region, tags, codes] of otherRegions) {
    for (const code of codes.split(" ")) {
      const title = titles[code];
      catalog.push({ code, title, group:"其他", region, subtitle:region, search:norm([code, title, region, tags, aliases[code]].join(" ")) });
    }
  }
  catalog.sort((a, b) => rank(a.code) - rank(b.code) ||
    Number(a.scheduled === false) - Number(b.scheduled === false) || a.code.localeCompare(b.code));
  const byCode = new Map(catalog.map(item => [item.code, item]));
  const byIcao = new Map(catalog.filter(x => x.icao).map(x => [x.icao, x]));
  const normalizedCode = (text = "") => text.normalize("NFKC").trim().toUpperCase();
  const regionPrefix = new RegExp("^(" + ["台灣", "美國", "美屬地", ...otherRegions.map(([name]) => name)].join("|") + ")", "u");
  // A substring search for 加州 also matches 阿拉斯加州. Treat explicit state
  // names and country filters as locations rather than parts of airport names.
  const stateNames = new Map();
  for (const [code, label] of Object.entries(states)) {
    if (code !== "DC") stateNames.set(label.split(" ")[0] + "州", code);
    for (const alias of stateAliases[code]?.split(" ") || []) {
      if (alias.endsWith("州")) stateNames.set(alias, code);
    }
  }
  const groupNames = new Map([["美國", "美國"], ["us", "美國"], ["usa", "美國"], ["台灣", "台灣"], ["tw", "台灣"], ["美屬地", "美屬地"]]);
  function find({ text = "", group = "", state = "", scheduled = false } = {}) {
    const match = normalizedCode(text);
    const terms = norm(text).trim()
      .replace(regionPrefix, "$1 ")
      .replace(/州(?=\p{Script=Han})/gu, "州 ")
      .replace(/(?<=[a-z\p{Script=Han}])(?:國際)?機場(?=\s|$|[a-z])/gu, "")
      .replace(/\s+(?:international\s+)?airport$/u, "")
      .replace(/(?<=[a-z])(?=\p{Script=Han})|(?<=\p{Script=Han})(?=[a-z])/gu, " ")
      .split(/\s+/).filter(Boolean);
    if (match && !terms.length) return [];
    const cityCodes = metro[match];
    const matches = terms.map(term => {
      if (stateNames.has(term)) return x => x.region === stateNames.get(term);
      if (groupNames.has(term)) return x => x.group === groupNames.get(term);
      return x => x.search.includes(term);
    });
    const rows = catalog.filter(x => (!group || x.group === group) && (!state || x.region === state) &&
      (!scheduled || x.scheduled === true) && (cityCodes ? cityCodes.includes(x.code) : matches.every(test => test(x))));
    if (!terms.length) return rows;
    if (cityCodes) return rows.sort((a, b) => cityCodes.indexOf(a.code) - cityCodes.indexOf(b.code));
    const score = x => x.code === match || x.icao === match ? 0 : x.region === match ? 1 : x.code.startsWith(match) ? 2 :
      x.scheduled === false ? 5 : x.title.startsWith(text.trim()) || x.city?.toUpperCase().startsWith(match) ||
        aliases[x.code]?.toUpperCase().startsWith(match) ? 3 : 4;
    return rows.sort((a,b) => score(a) - score(b));
  }

  // Keep the selection visible without changing the shared catalog or reordering search hits.
  function pickerChoices(filters, current) {
    const match = normalizedCode(filters.text);
    const rows = find(filters);
    const count = rows.length;
    const unfiltered = !filters.group && !filters.state && !filters.scheduled;
    const manual = match || current;
    if (unfiltered && /^[A-Z]{3}$/.test(manual) && !byCode.has(manual) && !metro[manual]) {
      rows.splice(match ? Math.min(3, count) : 0, 0, { code: manual, manual: true });
    }
    if (!match) {
      const position = rows.findIndex(row => row.code === current);
      if (position > 0) rows.unshift(rows.splice(position, 1)[0]);
    }
    // A filter may exclude the exact code but leave unrelated partial matches.
    // USA also identifies a specific airport; allow the user to disambiguate.
    const exact = byCode.get(match) || byIcao.get(match);
    const quick = !!match && (exact ? exact === rows[0] && match !== "USA" : rows.length === 1);
    return { rows, count, quick };
  }
  const api = { states, catalog, byCode, find, metro, pickerChoices };
  if (typeof module !== "undefined") module.exports = api;
  else globalThis.FarePlaces = api;
})();
