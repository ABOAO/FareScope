"use strict";

function setupAirportPicker(onChange) {
  const { states, catalog, byCode, find, metro } = FarePlaces;
  const $ = id => document.getElementById(id);
  const picker = $("picker");
  const input = $("airport-search");
  const list = $("airport-options");
  const state = $("state");
  const scheduled = $("scheduled");
  const tabs = $("airport-groups");
  let group = "";
  let target;
  let rows = [];
  let index = 0;
  const text = (tag, value) => {
    const el = document.createElement(tag);
    el.textContent = value;
    return el;
  };

  function setAirport(field, code) {
    const place = byCode.get(code);
    field.value = code;
    field.replaceChildren(text("span", place?.title || "自訂機場"), text("strong", code));
    field.title = place?.subtitle || "請自行核對三碼機場代碼";
    const warnings = [$("origin"), $("destination")].map(button => byCode.get(button.value))
      .filter(x => x?.scheduled === false)
      .map(x => x.code + (x.restricted ? " 未開放一般旅客訂票" : " 沒有定期航班紀錄，請先確認是否有客運服務"));
    $("airport-warning").textContent = warnings.join("。");
  }

  function choose(code) {
    setAirport(target, code);
    picker.close();
    onChange();
  }

  function addRows() {
    const fragment = document.createDocumentFragment();
    for (const place of rows.slice(index, index + 50)) {
      const option = document.createElement("button");
      option.type = "button";
      option.dataset.code = place.code;
      option.setAttribute("aria-pressed", String(target.value === place.code));
      const description = text("span", place.title);
      description.append(text("small", place.subtitle));
      if (place.restricted) description.append(text("em", "未開放一般旅客訂票"));
      else if (place.scheduled === false) description.append(text("em", "無定期航班紀錄"));
      option.append(text("strong", place.code), description);
      option.onclick = () => choose(place.code);
      fragment.append(option);
      index++;
    }
    list.append(fragment);
    if (index < rows.length) {
      const more = text("button", "顯示更多機場");
      more.type = "button";
      more.className = "more";
      more.onclick = () => {
        const firstNew = list.children.length - 1;
        more.remove();
        addRows();
        list.children[firstNew].focus();
      };
      list.append(more);
    }
  }

  function render() {
    for (const tab of tabs.children) tab.setAttribute("aria-pressed", String(tab.value === group));
    state.hidden = group !== "美國";
    const code = input.value.trim().toUpperCase();
    scheduled.disabled = group === "其他";
    if (scheduled.disabled) scheduled.checked = false;
    rows = find({ text:input.value, group, state:state.hidden ? "" : state.value, scheduled:scheduled.checked });
    $("airport-count").textContent = rows.length.toLocaleString("zh-TW") + " 座機場 · 請另確認航班與空位";
    index = 0;
    list.replaceChildren();
    if (/^[A-Z]{3}$/.test(code) && !byCode.has(code) && !group && !scheduled.checked && !metro[code]) {
      const manual = text("button", "使用自訂代碼 " + code + "（未收錄，請核對）");
      manual.type = "button";
      manual.className = "manual-code";
      manual.onclick = () => choose(code);
      list.append(manual);
    }
    if (rows.length) addRows();
    if (!list.childElementCount) list.append(text("p", "找不到機場。請修改關鍵字或改選「全部」。"));
    list.scrollTop = 0;
  }

  function open(field) {
    target = field;
    group = "";
    state.value = "";
    scheduled.checked = false;
    input.value = "";
    $("picker-title").textContent = field.id === "origin" ? "選擇出發機場" : "選擇抵達機場";
    render();
    picker.showModal();
    input.focus();
  }

  for (const [code, title] of Object.entries(states).sort()) {
    state.append(new Option(code + " · " + title, code));
  }
  const counts = {};
  for (const place of catalog) counts[place.group] = (counts[place.group] || 0) + 1;
  const restricted = catalog.filter(x => x.group === "台灣" && x.restricted).length;
  $("airport-summary").textContent = `台灣 ${counts["台灣"]} 座（含 ${restricted} 座非一般客運）· 美國 ${counts["美國"].toLocaleString("zh-TW")} 座 · 美屬地 ${counts["美屬地"]} 座`;
  for (const name of ["", "台灣", "美國", "美屬地", "其他"]) {
    const tab = text("button", name ? name + " " + counts[name].toLocaleString("zh-TW") : "全部");
    tab.type = "button";
    tab.value = name;
    tab.className = "tab";
    tab.onclick = () => {
      group = name;
      state.value = "";
      render();
    };
    tabs.append(tab);
  }
  $("picker-close").onclick = () => picker.close();
  input.oninput = render;
  state.onchange = render;
  scheduled.onchange = render;
  input.onkeydown = event => {
    if (event.isComposing) return;
    if (event.key === "Enter" || event.key === "ArrowDown") {
      event.preventDefault();
      const first = list.querySelector("button");
      if (event.key === "Enter") first?.click();
      else first?.focus();
    }
  };
  list.onkeydown = event => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (event.key === "ArrowDown") event.target.nextElementSibling?.focus();
      else (event.target.previousElementSibling || input).focus();
    }
  };
  const origin = $("origin"), destination = $("destination");
  for (const field of [origin, destination]) {
    setAirport(field, field.value);
    field.onclick = () => open(field);
  }
  $("swap").onclick = () => {
    const previous = origin.value;
    setAirport(origin, destination.value);
    setAirport(destination, previous);
    onChange();
  };
}
