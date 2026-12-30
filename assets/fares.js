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

  // Explicit airport-level IANA timezone coverage. Unknown codes fail closed
  // rather than inheriting browser or Taiwan time. Keep today() for legacy
  // snapshot/reporting timestamps.
  // Airport code + country intersection with the published Aviasales directory.
  // Only valid IANA zones; conflicting/missing entries are not guessed.
  const zones = Object.freeze(Object.fromEntries(Object.entries({
    "America/Adak": "ADK AKB ATU KCN STG",
    "America/Anchorage": "ABL ADQ AET AIN AKI AKK AKN AKP ANC ANI ANV AOS AQY ARC ATK BCC BET BGQ BKC BKF BRW BTI BTT BVU BYA CDL CDV CEM CEX CHP CHU CIK CKD CKU CKX CLP CXC CXF CYT CZC CZN CZO DCK DJN DLG DRF EAA EGX ELW ENA ENN FAI FBK FLT FWL FYU GAL GBH GDH GKN GNU HCR HED HGZ HKB HOM HSL HUS IAN ICY IGG ILI IRC JBT JLA KAL KBC KBW KCG KCL KCQ KCR KDK KEB KEK KFP KGK KGX KGZ KIB KKA KKL KKU KLG KLL KMO KMY KNK KNW KPV KQA KTH KWN KWT KYK KYU LIV LKK LMA LVD MCG MCL MDO MLY MNT MRI MTX MXY MYK NCN NIB NIN NLG NNK NNL NUI NUL OBU ORT ORV PAQ PCA PDB PGM PIP PKA PPC PQS PTA PTH PTU PYL RBY RDV RMP SCC SDP SHG SHX SKK SKW SLQ SMU SNP SOV SRV SVS SWD SXQ SYB TAL TCT TEH TEK TKA TKJ TLF TLT TOG TSG TWA TYE UGB UGI UGS UMM UMT UNK UUK VDZ VEE WBQ WCR WKK WLK WNA WOW WSM WSN WWA ZNC",
    "America/Boise": "BOI BYI CHL DBS GNG ICS IDA MLD MYL ONO PIH REO RXE SMN SUN TWF",
    "America/Chicago": "ABI ABR ACT ADM ADS ADT AEL AEX AFW AGO AHD AHF AHH AIO AIV AIZ ALE ALI ALN ALO ALX AMA AMW ANB ANW ANY APT ARA ARG ARV ASL ASN ASX ASY ATE ATW ATY AUM AUO AUS AUW AUZ AWM AXG AXN AXS BBB BBC BBD BBW BCS BDE BDF BEC BFM BGD BHM BIE BIS BJI BKD BKG BKX BLV BMI BMT BNA BNW BPT BRD BRL BRO BTR BUB BUM BVO BVX BWD BWG BWL BXA BZT CBF CBK CCG CCY CDH CDS CEA CEW CEY CFD CFV CGI CHK CID CIN CIR CKA CKK CKM CKN CKV CLI CLK CLL CMI CMY CNK CNU CNW COM COT COU CPS CRP CRS CRT CRX CSM CSQ CSV CTK CUH CWA CWF CWI CXO CZT DAL DBQ DCU DDC DEC DEH DFW DHN DHT DLH DMO DNS DNV DPA DRI DRT DSI DSM DTL DTN DUA DUC DVL DVN DWH EAR EAU EBS ECP EDK EFD EFW EGI EGP EGV ELA ELD ELK EMP ENL ENW EOK EOS EPG ERV ESF EST ETB ETN ETS EUF EVM EVV EWK FAM FAR FBL FBY FCM FCY FDR FEP FET FFL FFM FLD FLP FMS FOD FOE FRM FSD FSK FSM FST FTW FXY FYM FYV GAD GAG GBD GBG GCK GFK GGG GHM GLE GLH GLS GLW GOK GPT GPZ GRB GRE GRI GRK GRM GTG GTR GUF GUY GVT GWO GYY HAB HBG HBR HCA HDE HEE HEY HEZ HIB HKA HKS HLC HON HOT HOU HPT HPY HRL HRO HSB HSI HSV HTV HUD HUJ HUM HUT HYR HYS IAH ICL ICT IDG IDP IFA IJX IKK ILE ILL INK INL IOW IRB IRK ISW IWS JAN JAS JBR JCI JCT JCY JEF JKV JLN JMS JOT JVL KIP KKT KNT LAW LBB LBF LBL LCH LFK LFT LIT LJN LMS LNK LNR LOR LOT LPO LRD LRJ LSE LUL LWC LWV LXN LYO LYU MAF MAW MBG MBY MCB MCI MCK MCW MDA MDD MDF MDH MDW MEI MEM MFE MFI MGC MGM MHE MHK MHL MIC MIF MIO MIQ MIW MJQ MKC MKE MKL MKO MKT MLC MLI MLU MML MMS MOB MOT MOX MPJ MPR MPS MPZ MQB MQY MRC MRF MSL MSN MSP MSY MTO MTW MUT MVC MVE MVN MWA MWC MWL MWM MXA MXO NEW NGW NHX NRI NSL NVD OCH OEO OFK OJC OKC OKM OLU OLV OLY OMA ONA ONL ONY OOA OPL ORD OSB OSH OSX OTG OTM OUN OWA OWB OZA PAH PBF PCD PCU PEQ PGL PGR PHT PIA PIB PIR PKD PKF PLK PLR PMB PNC PNS PNX POF POH PPA PPF PRO PRW PRX PSN PSX PTN PTS PTT PVW PWA PWK RAC RBD RCK RFD RFG RFK RGR RHI RIE RKP RKR RKW RLA RNC RNH RNZ ROG ROX RRL RRT RSL RSN RST RTL RVS RWF SAR SAT SBM SCB SEP SGF SGR SGT SHV SIK SJT SLB SLG SLN SLO SLR SNK SNL SPI SPW SPZ SQI SRC SSF STC STE STJ STL STP SUD SUE SUS SUW SUX SWO SWW SYI SYN TDW THA TNU TOI TOP TPL TRL TRX TTO TUH TUL TUP TVF TXK TYR UBS UCE UCY UES UGN UIN UKN ULM UNU UOS UOX UTM UVA VCT VEX VHN VIH VKS VLA VPS VPZ VRS VTN VYS WAH WDG WEA WHT WIB WLD WMH WWR XES XMD XNA XWA YKN",
    "America/Denver": "ABQ AFO AIA AKO ALM ALS AMK APA ASE ATS AXX BCE BDG BDX BFF BFG BFK BIL BJC BMC BPI BTF BTM BWM BYG BZN CAO CDC CDR CEZ CIG CNE CNM CNY COD COS CPR CSE CTB CUS CVN CYS DEN DGW DIK DLN DMN DRO DRU DTA EAN ECS EGE ELP EMM ENV ESO EVW FBR FCA FIL FMN FNL FSU GCC GDV GEY GGW GJT GLD GNT GRN GTF GUC GUP GWS GXY HBB HDN HLN HOB HVE HVR IML JAC JDN KNB LAA LAM LAR LEM LGU LIC LND LRU LSB LSK LVM LVS LWT LXV MHN MLF MLK MLS MSO MTJ MVM MXC NPH NTJ OGA OGD OKS OLF ONM PGO PHP PNU POY PUB PUC PVU PWD RAP RIF RIL RIW RKS ROL ROW RPX RTN RUI RVR RWL SAA SAF SBO SBS SBX SDY SGU SHR SLC SLT SNY SPF STK SVC TAD TBC TCC TCS TEX THM THP TOR TSM VEL WBU WPO WRL WYS XPR",
    "America/Detroit": "ACB ADG AMN APN ARB AZO BEH BTL CAD CIU CMX DET DRE DTW ECA ESC FNT GDW GLR GRR HAI HLM HTL IRS ISQ JXN LAN LDM MBL MBS MCD MKG MOP MQT NLE PHN PLN PTK TVC TZC WBK WBR YIP",
    "America/Indiana/Indianapolis": "AID ANQ BFR BMG CEV CLU EKI FRH FWA GFD GSH HLB HUF IND LAF MDN MIE MZZ OKK PLY RCR RID SBN SER SIV SMD",
    "America/Indiana/Vincennes": "HNB OEA OTN",
    "America/Juneau": "AGN BQV CGA CZP GST HBH HNH HNS HWI HYG JNU KBE KLW KPB KTB KWF KXA NKI PEC PPV PSG PTC SGW SGY TKL WHD WMK WWP",
    "America/Kentucky/Louisville": "LOU SDF",
    "America/Los_Angeles": "ACV AHM ALW APC APV ASQ AST AUN AVX BAM BDY BFI BFL BIH BKE BLD BLH BLI BLU BNG BNO BOK BTY BUR BWC BXS BYW BZF CCB CCD CCR CEC CHZ CIC CKE CKR CLD CLG CLM CLR CLS CNO COA COE CPM CRO CSN CVO CWS CXL CZK DAG DHB DLS DTH DTR EAT EED EKA EKO ELN ELY EMT EPH ESD ESW EUE EUG EYR FAT FBS FCH FLX FMU FOB FRD FUL GAB GCD GEG GNF GOL GTP HAF HES HHR HIO HLI HMT HQM HSH HTH HWD IDH IPL IYK JDA JID KEH KIC KLS KPT LAS LAX LGB LGD LKE LKV LMT LOL LPC LPS LSN LVK LWL LWS MAE MCE MDJ MEV MFH MFR MHR MHS MHV MIT MMH MOD MRY MVW MWH MYF MYV NKX NLN NOT NVN OAK OAR OCN ODC ODW OLM OMK ONP ONT OTH OTK OTS OVE OXR PAE PAO PDT PDX PFC PMD POC PRB PRZ PSC PSP PTV PUL PUW PVF PWT PYS RAL RBF RBG RBK RBL RCE RDD RDM RHV RIR RIV RLD RMY RNO RNT ROF RSJ SAC SAN SAS SBA SBP SCK SDM SEA SEE SFF SFO SHN SIY SJC SLE SMF SMO SMX SNA SNS SPQ SQA SQL SQV SSW STS SUO SVE SZN SZP TDO TIW TKF TLR TNP TOA TPH TRH TRM TSP TTD TVL TWD TWH UDD UIL UKI VGT VIS VNY WDN WHP WJF WLW WMC WSX WVI XSD YKM",
    "America/Menominee": "IMT IWD MNM",
    "America/Metlakatla": "ANN MTM TKI WSB",
    "America/New_York": "AAF ABE ABY ACK ACY ADR AFN AGC AGS AHN AIK AKC ALB AND ANP AOH AOO APF APH ART ASH ATL ATO AUG AVL AVO AVP AXB AXV AYS BAF BBX BCB BCT BDL BDR BED BFD BFP BFT BGE BGM BGR BHB BID BJJ BKL BKW BLF BLM BML BNH BNL BOS BOW BQK BRY BTN BTP BTV BUF BVY BWI CAE CAK CAR CBE CDK CDN CDW CEF CEU CGE CGF CGS CHA CHO CHS CKB CLE CLT CLW CMH CNH COI CON COP CRE CRG CRW CSG CTH CTO CTX CTY CTZ CUB CVG DAB DAN DAY DBN DCA DFI DJT DKK DLL DNL DNN DSV DUF DUJ DXR DYL ECG EDE EEN EFK EKN EKX ELM ELZ ERI ERR ESN EWB EWN EWR EYW FAY FDK FDY FFA FFT FID FKL FKN FLL FLO FMY FOK FPR FPY FRG FRR FRY FTY FXE GAI GBR GCY GDC GDM GED GFL GGE GIF GKT GMU GNV GON GQQ GRD GSO GSP GTY GVE GVL GWV HAO HAR HCC HCW HFD HGR HHH HIE HKY HLG HNC HPN HSP HTO HTS HTW HUL HVN HVS HWO HYA HZL IAD IAG IDI IKB ILG ILM ILN IMM INT IPT ISM ISO ISP ISS ITH JAX JFK JFN JHW JPN JRA JRB JST JVI KYO LAL LBE LBT LCI LCK LCQ LDJ LEB LEE LEW LEX LFN LGA LGC LHV LKP LLX LLY LNA LNN LNP LNS LOW LOZ LQK LTW LUK LVL LWB LWM LYH LZU MAC MCN MCO MDT MEJ MEO MFD MFV MGJ MGR MGW MGY MHT MIA MIV MJX MLB MLJ MLT MMI MMN MMU MNN MNZ MOR MPB MPO MPV MQW MRB MRK MRN MSS MSV MTH MTN MTP MUL MVL MVY MWO MXE MYR NEL NEN NPT NWH OAJ OBE OCA OCE OCF OCW OGB OGS OIC OLD OLE ONH OPF ORF ORH ORL OSU OWD OWK OXC OXD PBG PCT PDK PGC PGD PGV PHD PHF PHK PHL PIE PIM PIT PKB PMH PNE PNN POU PPM PQI PSB PSF PSK PSM PSQ PTB PTW PVC PVD PWM PYM RBW RDG RDU RED RIC RKD RKH RMG ROA ROC RSW RSX RUT RWI SAV SBY SCE SCH SEF SEG SFB SFM SFZ SGH SHD SLK SME SOP SPA SPG SRQ SRW SSI STQ SUA SUM SVH SWF SXY SYR SYV TBR TDZ TEB THV TIX TLH TMA TMB TNT TOC TOL TPA TPF TRI TSS TTN TVI TYS UKT USA UST UWA VDI VJI VLD VNC VQQ VRB VSF WAY WBW WDR WFK WGO WSG WSH WST WVL WWD YNG ZPH ZZV",
    "America/Nome": "ATT AUK CDB CIL CYF DIO DRG DUT EEK ELI EMK GAM GLV HPB KKH KOT KSM KTS KUK KVC KVL KWK MLL MOS MOU MYU NME NUP OME OOK OTZ PHO PIZ RDB SHH SMK SOL SVA SXP TLA TNK TWE VAK WAA WBB WMO WSF WTK WTL WWT",
    "America/Phoenix": "AVW AZA BGT BSQ BXK CFT CGZ CTW CWX DGL DUG DVT FHU FLG GCN GCW GLB GYR HAE HBK HII IFP IGM INW MSC MYH MZJ OLS PGA PGS PHX PJB PRC PXL SAD SCF SDX SJN SOW TUS TYZ VLE WTR YUM",
    "America/Puerto_Rico": "ARE BQN CPX HUC MAZ PSE SIG SJU VQS",
    "America/Sitka": "BNF CYM EDA FAK HYL KCC KTN PTD PWR SIT WFB WLR WYB",
    "America/St_Thomas": "SJF SPB SSB STT STX",
    "America/Yakutat": "YAK",
    "Asia/Bangkok": "BKK",
    "Asia/Hong_Kong": "HKG",
    "Asia/Seoul": "ICN",
    "Asia/Singapore": "SIN",
    "Asia/Taipei": "CMJ CYI DSX GNI HCN HSZ HUN KHH KNH KYD LZN MFK MZG RMQ TNN TPE TSA TTT WOT",
    "Asia/Tokyo": "CTS FUK HND ITM KIX NGO NRT OKA",
    "Europe/London": "LHR",
    "Europe/Paris": "CDG",
    "Pacific/Guam": "GUM",
    "Pacific/Honolulu": "BKH HDH HNL HNM HPV ITO JHM JRF KOA LIH LNY LUP MKK MUE OGG PAK UPP WKL",
    "Pacific/Midway": "MDY",
    "Pacific/Pago_Pago": "FTI OFU PPG",
    "Pacific/Saipan": "ROP SPN TIQ",
    "Pacific/Wake": "AWK"
  }).flatMap(([zone,codes])=>codes.split(" ").map(code=>[code,zone]))));
  function originToday(origin, date = new Date()) {
    if (!Object.prototype.hasOwnProperty.call(zones, origin) || !Number.isFinite(+date)) return null;
    return new Intl.DateTimeFormat("sv-SE", {timeZone:zones[origin]}).format(date);
  }

  function validDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value);
    return Number.isFinite(+date) && date.toISOString().startsWith(value);
  }

  function validate(query, earliest = originToday(query?.origin)) {
    if (![query?.origin, query?.destination].every(x => typeof x === "string" && /^[A-Z]{3}$/.test(x))) {
      return "請輸入三碼英文機場代碼，例如 TPE、NRT。";
    }
    if (earliest == null) return "無法確認出發機場時區，請選擇已支援的出發機場。";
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
  function matchesRoute(offer, query, earliest = originToday(query?.origin)) {
    return earliest != null && offer.origin === query.origin && offer.destination === query.destination &&
      validDate(offer.departure) && offer.departure >= earliest &&
      validDate(offer.returnDate) && offer.returnDate >= offer.departure &&
      Number.isFinite(offer.price) && offer.price > 0 && (!query.direct || offer.stops === 0);
  }

  function matches(offer, query, earliest = originToday(query?.origin)) {
    return matchesRoute(offer, query, earliest) && (offer.adults ?? 1) === (query.adults ?? 1) &&
      (query.cabin === undefined || offer.cabin === cabins[query.cabin]);
  }

  // Published route prices are per-person observations. Keep estimates and
  // unspecified cabins out of price rankings for the selected party.
  function splitReferences(offers, query, earliest = originToday(query?.origin)) {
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

  const api = { cabins, maxAdults, today, zones, originToday, validDate, validate, sameTrip, matchesRoute, matches,
    splitReferences, sortOffers, manualPrice, pastedPrices };
  if (typeof module !== "undefined") module.exports = api;
  else globalThis.Fares = api;
})();
