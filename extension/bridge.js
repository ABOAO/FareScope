"use strict";

(() => {
  const byId = id => document.getElementById(id);
  const emit = (name, detail) => document.dispatchEvent(new CustomEvent("farescope:" + name, { detail }));
  let pending;

  // A page event alone is never permission to open a tab. Take the seven
  // values from the visible controls at the moment of the trusted gesture.
  function authorize(event) {
    if (!event.isTrusted || document.visibilityState !== "visible") return;
    const form = byId("filters-form");
    const button = byId("search");
    if (!form || !button || button.disabled || button.form !== form) return;
    if (event.type === "click") {
      if (event.button !== 0 || !button.contains(event.target)) return;
    } else if (event.key !== "Enter" || event.repeat || event.isComposing ||
        event.altKey || event.metaKey || event.ctrlKey || !form.contains(event.target)) return;
    const query = {
      origin: byId("origin")?.value, destination: byId("destination")?.value,
      departure: byId("departure-date")?.value, returnDate: byId("return-date")?.value,
      adults: Number(byId("adults")?.value), cabin: byId("cabin")?.value, direct: byId("direct-only")?.checked
    };
    pending = { query, until: performance.now() + 2000 };
    setTimeout(() => { if (pending?.query === query) pending = null; }, 2000);
  }
  window.addEventListener("click", authorize, true);
  window.addEventListener("keydown", authorize, true);
  document.addEventListener("farescope:probe", () => emit("ready"));
  document.addEventListener("farescope:query", event => {
    if (!pending || performance.now() > pending.until || document.visibilityState !== "visible") return;
    const { requestId, query } = event.detail ?? {};
    if (!(typeof requestId === "string" && /^[\w.:-]{1,96}$/.test(requestId)) &&
        !(Number.isSafeInteger(requestId) && requestId >= 0)) return;
    const approved = pending.query;
    if (!Object.keys(approved).every(key => query?.[key] === approved[key])) return;
    pending = null;
    // Each site's results arrive as soon as it finishes. The final message
    // repeats all of them. A reload or disabled extension ends the lookup.
    let finished = false;
    const finish = (offers = [], sources = []) => {
      if (finished) return;
      finished = true;
      emit("result", { requestId, offers, sources });
    };
    let port;
    try {
      port = chrome.runtime.connect({ name: "lookup" });
    } catch {
      finish();
      return;
    }
    port.onMessage.addListener(message => {
      if (finished || !Array.isArray(message?.offers) || !Array.isArray(message?.sources)) return;
      if (message.type === "partial") emit("partial", { requestId, offers: message.offers, sources: message.sources });
      if (message.type === "done") {
        finish(message.offers, message.sources);
        port.disconnect();
      }
    });
    port.onDisconnect.addListener(() => finish());
    port.postMessage({ type: "lookup", query: approved });
  });
})();
