"use strict";

// Tablero del equipo de Mongli.mou. Sin dependencias: lee tareas.json y, para las metas del
// patrocinador, la historia pública de la cuenta en Horizon (testnet). El estado de la vista
// (idioma, vista y filtros) vive en el hash de la URL para poder compartir un enlace exacto.

const HORIZON = "https://horizon-testnet.stellar.org";
const STATUSES = ["todo", "doing", "waiting", "done"];
const PLAN_URL = "https://github.com/ALFA117/mongli-mou/blob/main/docs/sprint/PLAN-SPRINT.md";
const EDIT_URL = "https://github.com/ALFA117/mongli-mou/edit/main/equipo/tareas.json";

const T = {
  es: {
    skip: "Saltar a las tareas",
    subtitle: "Tablero del equipo · Instaward BAF × Stellar",
    title: "Qué falta y qué ya hicimos",
    lead: "Sprint de 30 días del SOW aprobado (20 órdenes). Todo es testnet y sandbox.",
    updated: (d) => `Datos actualizados el ${d}.`,
    metrics: "Metas del SOW",
    metricsHint: "Las transacciones del patrocinador se leen en vivo de Horizon (testnet). Las demás metas se actualizan a mano.",
    tasks: "Tareas",
    viewList: "Lista", viewBoard: "Tablero", viewWeeks: "Semanas",
    search: "Buscar", searchPh: "Buscar una tarea…",
    who: "Quién", status: "Estado", area: "Área",
    all: "Todos", allAreas: "Todas",
    clear: "Quitar filtros", share: "Copiar enlace a esta vista", copied: "Enlace copiado",
    copyFail: "No se pudo copiar; copia la dirección del navegador",
    count: (n, t) => (n === t ? `${t} tareas` : `${n} de ${t} tareas`),
    none: "Ninguna tarea con estos filtros.",
    dates: "Fechas clave",
    footEdit: "Los datos salen de equipo/tareas.json en el repo. Para marcar algo como hecho, se edita ese archivo y se vuelve a publicar.",
    footData: "Ver tareas.json", footScope: "Alcance aprobado", footSite: "Sitio de Mongli.mou",
    st: { todo: "Por hacer", doing: "En curso", waiting: "En espera", done: "Hecho" },
    doneOf: (d, t) => `${d} de ${t} hechas`,
    week: (n) => `Semana ${n}`,
    noWeek: "Antes del sprint o sin semana",
    weekRange: ["4–10 ene", "11–17 ene", "18–24 ene", "25 ene – 2 feb"],
    thisWeek: "esta semana",
    doneOn: (d) => `Hecho el ${d}`,
    clockBefore: (n) => (n === 1 ? "Falta 1 día" : `Faltan ${n} días`),
    clockBeforeSub: (d) => `para que empiece el sprint (${d})`,
    clockDuring: (n) => `Día ${n} de 30`,
    clockDuringSub: (n) => (n === 1 ? "Queda 1 día del sprint" : `Quedan ${n} días del sprint`),
    clockAfter: "El sprint terminó",
    clockAfterSub: (d) => `Terminó el ${d}`,
    live: "en vivo",
    liveLoading: "Leyendo Horizon…",
    liveFail: "No se pudo leer Horizon ahora.",
    preSprint: (n) => `Antes del sprint: ${n} (pruebas del equipo, no cuentan para la meta).`,
    sprintCount: "Se cuentan desde el 4 de enero.",
    sponsorLink: "Ver la cuenta del patrocinador",
    target: "meta",
    markDone: "Ya la terminé: marcarla en GitHub",
    hours: (n) => `${n} h`,
    now: "Se puede adelantar",
    nowHint: "Se puede escribir antes del 4 de enero (no se cobra).",
    planRef: "Plan",
    planDoc: "Ver el plan completo",
    taskId: "ID",
    howTitle: "¿Terminaste una tarea?",
    howSteps: ["Abre «Marcar en GitHub» (con tu cuenta de GitHub; Diego y Edgar tienen acceso).", "Busca el ID de la tarea (por ejemplo t-d1-cliente) con Cmd/Ctrl + F.", "Cambia \"status\": \"todo\" por \"done\" (o \"doing\" si va en curso) y agrega \"done\": \"AAAA-MM-DD\".", "Pulsa «Commit changes» y luego «Propose changes»: se abre un PR.", "Cuando el PR se fusiona, la página se actualiza sola en un minuto."],
    howLink: "Marcar en GitHub",
  },
  en: {
    skip: "Skip to tasks",
    subtitle: "Team board · BAF × Stellar Instaward",
    title: "What is left and what we have done",
    lead: "30-day sprint from the approved SOW (20 orders). Everything runs on testnet and sandbox.",
    updated: (d) => `Data updated on ${d}.`,
    metrics: "SOW targets",
    metricsHint: "Sponsor transactions are read live from Horizon (testnet). The other targets are updated by hand.",
    tasks: "Tasks",
    viewList: "List", viewBoard: "Board", viewWeeks: "Weeks",
    search: "Search", searchPh: "Search a task…",
    who: "Who", status: "Status", area: "Area",
    all: "Everyone", allAreas: "All",
    clear: "Clear filters", share: "Copy link to this view", copied: "Link copied",
    copyFail: "Could not copy; copy the address from the browser",
    count: (n, t) => (n === t ? `${t} tasks` : `${n} of ${t} tasks`),
    none: "No tasks match these filters.",
    dates: "Key dates",
    footEdit: "The data comes from equipo/tareas.json in the repo. To mark something as done, edit that file and publish again.",
    footData: "See tareas.json", footScope: "Approved scope", footSite: "Mongli.mou website",
    st: { todo: "To do", doing: "In progress", waiting: "Waiting", done: "Done" },
    doneOf: (d, t) => `${d} of ${t} done`,
    week: (n) => `Week ${n}`,
    noWeek: "Before the sprint or no week",
    weekRange: ["Jan 4–10", "Jan 11–17", "Jan 18–24", "Jan 25 – Feb 2"],
    thisWeek: "this week",
    doneOn: (d) => `Done on ${d}`,
    clockBefore: (n) => (n === 1 ? "1 day left" : `${n} days left`),
    clockBeforeSub: (d) => `until the sprint starts (${d})`,
    clockDuring: (n) => `Day ${n} of 30`,
    clockDuringSub: (n) => (n === 1 ? "1 sprint day left" : `${n} sprint days left`),
    clockAfter: "The sprint is over",
    clockAfterSub: (d) => `Ended on ${d}`,
    live: "live",
    liveLoading: "Reading Horizon…",
    liveFail: "Could not read Horizon right now.",
    preSprint: (n) => `Before the sprint: ${n} (team tests, not counted toward the target).`,
    sprintCount: "Counted from January 4.",
    sponsorLink: "See the sponsor account",
    target: "target",
    markDone: "I finished it: mark it on GitHub",
    hours: (n) => `${n} h`,
    now: "Can start early",
    nowHint: "Can be written before January 4 (not billed).",
    planRef: "Plan",
    planDoc: "See the full plan",
    taskId: "ID",
    howTitle: "Finished a task?",
    howSteps: ["Open “Mark on GitHub” (with your GitHub account; Diego and Edgar have access).", "Find the task ID (for example t-d1-cliente) with Cmd/Ctrl + F.", "Change \"status\": \"todo\" to \"done\" (or \"doing\" if in progress) and add \"done\": \"YYYY-MM-DD\".", "Click “Commit changes”, then “Propose changes”: a PR opens.", "When the PR is merged, the page updates by itself within a minute."],
    howLink: "Mark on GitHub",
  },
};

const state = { lang: "es", view: "lista", person: "", status: "", group: "", q: "", open: new Set() };
let DATA = null;
let LIVE = { status: "loading" };

// ---------- utilidades ----------
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k === "style") el.style.cssText = v; // CSSOM: la CSP no permite atributos style
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
  return el;
}
const t = () => T[state.lang];
const loc = (o) => (o && typeof o === "object" ? o[state.lang] ?? o.es : o);
const parseDay = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const fmtDate = (s) => parseDay(s).toLocaleDateString(state.lang === "es" ? "es-MX" : "en-US", { day: "numeric", month: "long", year: "numeric" });
const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
const DAY = 86400000;
const personName = (id) => loc(DATA.people.find((p) => p.id === id)?.name) ?? id;
const groupOf = (id) => DATA.groups.find((g) => g.id === id);

function currentWeek() {
  const start = parseDay(DATA.sprint.start);
  const n = Math.floor((today() - start) / DAY);
  if (n < 0 || n > 29) return 0;
  return Math.min(4, Math.floor(n / 7) + 1);
}

// ---------- hash ----------
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  let lang = p.get("lang");
  if (!lang) { try { lang = localStorage.getItem("mongli-equipo-lang"); } catch { lang = null; } }
  state.lang = lang === "en" ? "en" : "es";
  state.view = ["lista", "tablero", "semanas"].includes(p.get("v")) ? p.get("v") : "lista";
  state.person = p.get("p") || "";
  state.status = STATUSES.includes(p.get("s")) ? p.get("s") : "";
  state.group = p.get("g") || "";
  state.q = p.get("q") || "";
}
function writeHash() {
  const p = new URLSearchParams();
  if (state.lang !== "es") p.set("lang", state.lang);
  if (state.view !== "lista") p.set("v", state.view);
  if (state.person) p.set("p", state.person);
  if (state.status) p.set("s", state.status);
  if (state.group) p.set("g", state.group);
  if (state.q) p.set("q", state.q);
  const s = p.toString();
  history.replaceState(null, "", s ? `#${s}` : location.pathname + location.search);
}

// ---------- filtros ----------
function matches(task, skip) {
  if (skip !== "person" && state.person && task.owner !== state.person) return false;
  if (skip !== "status" && state.status && task.status !== state.status) return false;
  if (skip !== "group" && state.group && task.group !== state.group) return false;
  if (state.q) {
    const q = state.q.toLowerCase();
    const txt = [task.es.title, task.es.detail, task.en.title, task.en.detail, personName(task.owner)].join(" ").toLowerCase();
    if (!txt.includes(q)) return false;
  }
  return true;
}
const visible = () => DATA.tasks.filter((x) => matches(x));

// ---------- render ----------
function renderStatic() {
  document.documentElement.lang = state.lang;
  document.title = state.lang === "es" ? "Mongli.mou · Tablero del equipo" : "Mongli.mou · Team board";
  for (const el of document.querySelectorAll("[data-t]")) {
    const v = t()[el.dataset.t];
    if (typeof v === "string") el.textContent = v;
  }
  for (const el of document.querySelectorAll("[data-tp]")) el.placeholder = t()[el.dataset.tp];
  for (const el of document.querySelectorAll("[data-ta]")) el.setAttribute("aria-label", t()[el.dataset.ta]);
  for (const b of document.querySelectorAll("[data-lang]")) b.setAttribute("aria-pressed", String(b.dataset.lang === state.lang));
  for (const b of document.querySelectorAll("[data-view]")) b.setAttribute("aria-pressed", String(b.dataset.view === state.view));
  document.getElementById("updated").textContent = t().updated(fmtDate(DATA.updated));
  const q = document.getElementById("q");
  if (q.value !== state.q) q.value = state.q;
}

function renderClock() {
  const el = document.getElementById("clock");
  const start = parseDay(DATA.sprint.start);
  const end = parseDay(DATA.sprint.end);
  const now = today();
  let big, small, pct;
  if (now < start) {
    const n = Math.round((start - now) / DAY);
    big = t().clockBefore(n); small = t().clockBeforeSub(fmtDate(DATA.sprint.start)); pct = 0;
  } else if (now <= end) {
    const day = Math.floor((now - start) / DAY) + 1;
    big = t().clockDuring(Math.min(day, 30)); small = t().clockDuringSub(Math.max(0, 30 - day)); pct = Math.min(100, (day / 30) * 100);
  } else {
    big = t().clockAfter; small = t().clockAfterSub(fmtDate(DATA.sprint.end)); pct = 100;
  }
  el.replaceChildren(h("div", { class: "big", text: big }), h("div", { class: "small", text: small }),
    h("div", { class: "bar", role: "presentation" }, h("span", { style: `width:${pct}%` })));
}

function renderSummary() {
  const el = document.getElementById("summary");
  el.replaceChildren(...DATA.groups.map((g) => {
    const items = DATA.tasks.filter((x) => x.group === g.id);
    const done = items.filter((x) => x.status === "done").length;
    const pct = items.length ? (done / items.length) * 100 : 0;
    const on = state.group === g.id;
    return h("button", {
      type: "button", class: "area", "aria-pressed": String(on),
      onclick: () => { state.group = on ? "" : g.id; update(); },
    },
    g.usd ? h("span", { class: "usd", text: `USD ${g.usd.toLocaleString("en-US")}` }) : null,
    h("div", { class: "name", text: loc(g) }),
    h("div", { class: "nums", text: t().doneOf(done, items.length) }),
    h("div", { class: `bar${done === items.length && items.length ? " done" : ""}` }, h("span", { style: `width:${pct}%` })));
  }));
}

function renderMetrics() {
  const el = document.getElementById("metrics");
  el.replaceChildren(...DATA.metrics.map((m) => {
    const g = groupOf(m.group);
    let current = m.current ?? 0;
    let note = null;
    const tag = h("div", { class: "tag" }, loc(g).split(" · ")[0]);
    if (m.live) {
      tag.append(h("span", { class: "live", text: t().live }));
      if (LIVE.status === "ok") {
        current = LIVE[m.live].sprint;
        note = h("div", { class: "note" }, `${t().sprintCount} ${t().preSprint(LIVE[m.live].pre)} `,
          h("a", { href: `https://stellar.expert/explorer/testnet/account/${DATA.sponsor}`, target: "_blank", rel: "noopener", text: t().sponsorLink }));
      } else {
        note = h("div", { class: "note", text: LIVE.status === "loading" ? t().liveLoading : t().liveFail });
      }
    }
    const unit = m.unit === "%" ? "%" : m.unit === "d" ? (state.lang === "es" ? " días" : " days") : "";
    const pct = Math.min(100, (current / m.target) * 100);
    return h("div", { class: "card metric" }, tag,
      h("div", { class: "label", text: loc(m) }),
      h("div", { class: "value" }, `${current}${m.unit === "%" ? "%" : ""}`, h("small", { text: ` / ${m.target}${unit} ${t().target}` })),
      h("div", { class: `bar${current >= m.target ? " done" : ""}`, role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(m.target), "aria-valuenow": String(current), "aria-label": loc(m) },
        h("span", { style: `width:${pct}%` })),
      note);
  }));
}

function chip(label, n, on, onclick) {
  return h("button", { type: "button", class: "chip", "aria-pressed": String(on), onclick }, label, n == null ? null : h("span", { class: "n", text: n }));
}

function renderFilters() {
  const countBy = (skip, pred) => DATA.tasks.filter((x) => matches(x, skip) && pred(x)).length;
  document.getElementById("f-person").replaceChildren(
    chip(t().all, null, !state.person, () => { state.person = ""; update(); }),
    ...DATA.people.map((p) => chip(loc(p.name), countBy("person", (x) => x.owner === p.id), state.person === p.id,
      () => { state.person = state.person === p.id ? "" : p.id; update(); })));
  document.getElementById("f-status").replaceChildren(
    chip(t().all, null, !state.status, () => { state.status = ""; update(); }),
    ...STATUSES.map((s) => chip(t().st[s], countBy("status", (x) => x.status === s), state.status === s,
      () => { state.status = state.status === s ? "" : s; update(); })));
  document.getElementById("f-group").replaceChildren(
    chip(t().allAreas, null, !state.group, () => { state.group = ""; update(); }),
    ...DATA.groups.map((g) => chip(loc(g).split(" · ")[0], countBy("group", (x) => x.group === g.id), state.group === g.id,
      () => { state.group = state.group === g.id ? "" : g.id; update(); })));
  document.getElementById("count").textContent = t().count(visible().length, DATA.tasks.length);
  document.getElementById("clear").hidden = !(state.person || state.status || state.group || state.q);
}

const pill = (s) => h("span", { class: `pill s-${s}`, text: t().st[s] });
const avatar = (id) => h("span", { class: "who" }, h("span", { class: `av av-${id}`, "aria-hidden": "true", text: id === "nadie" ? "?" : personName(id).slice(0, 1) }), personName(id));
const chevron = () => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 20 20"); svg.setAttribute("class", "chev"); svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", "M7 4l6 6-6 6"); p.setAttribute("fill", "none"); p.setAttribute("stroke", "currentColor"); p.setAttribute("stroke-width", "2"); p.setAttribute("stroke-linecap", "round");
  svg.append(p); return svg;
};

function taskRow(x) {
  const open = state.open.has(x.id);
  const L = x[state.lang];
  const id = `d-${x.id}`;
  const meta = h("span", { class: "meta" }, pill(x.status), avatar(x.owner),
    x.week ? h("span", { text: t().week(x.week) }) : null,
    x.hours ? h("span", { text: t().hours(x.hours) }) : null,
    x.now && x.status !== "done" ? h("span", { class: "tag-now", title: t().nowHint, text: t().now }) : null);
  const btn = h("button", { type: "button", "aria-expanded": String(open), "aria-controls": id,
    onclick: () => { if (state.open.has(x.id)) state.open.delete(x.id); else state.open.add(x.id); renderView(); } },
  chevron(), h("span", { class: "title", text: L.title }), meta);
  const detail = h("div", { class: "detail", id, hidden: !open },
    ...(L.detail ? L.detail.split("\n\n").map((p) => h("p", { text: p })) : []),
    x.done ? h("p", { text: t().doneOn(fmtDate(x.done)) }) : null,
    x.links ? h("div", { class: "links" }, x.links.map((l) => h("a", { href: l.href, target: "_blank", rel: "noopener", text: loc(l) }))) : null,
    h("p", { class: "task-id" }, `${t().taskId}: `, h("code", { text: x.id }),
      x.plan ? h("a", { href: PLAN_URL, target: "_blank", rel: "noopener", text: `${t().planRef} ${x.plan}` }) : null,
      x.status !== "done" ? h("a", { href: EDIT_URL, target: "_blank", rel: "noopener", text: t().markDone }) : null));
  return h("li", { class: `card task${x.status === "done" ? " is-done" : ""}` }, btn, detail);
}

function renderList(items) {
  const out = [];
  for (const g of DATA.groups) {
    const gi = items.filter((x) => x.group === g.id);
    if (!gi.length) continue;
    gi.sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || (a.week ?? 0) - (b.week ?? 0));
    const all = DATA.tasks.filter((x) => x.group === g.id);
    out.push(h("section", { class: "group" },
      h("h3", { class: "group-h" }, h("span", { text: loc(g) }), h("span", { class: "nums", text: t().doneOf(all.filter((x) => x.status === "done").length, all.length) })),
      h("ul", { class: "list" }, gi.map(taskRow))));
  }
  return out;
}

function renderBoard(items) {
  return [h("div", { class: "board" }, STATUSES.map((s) => {
    const si = items.filter((x) => x.status === s);
    return h("section", { class: "col", "aria-label": t().st[s] },
      h("h3", {}, pill(s), h("span", { class: "n", text: si.length })),
      si.length ? h("ul", { class: "list" }, si.map((x) => h("li", { class: "card mini" },
        h("div", { class: "title", text: x[state.lang].title }),
        h("div", { class: "meta" }, avatar(x.owner), h("span", { text: loc(groupOf(x.group)).split(" · ")[0] })))))
        : h("p", { class: "empty", text: "—" }));
  }))];
}

function renderWeeks(items) {
  const now = currentWeek();
  const blocks = [0, 1, 2, 3, 4].map((w) => {
    const wi = items.filter((x) => (x.week ?? 0) === w);
    if (!wi.length) return null;
    const title = w ? `${t().week(w)}` : t().noWeek;
    return h("section", { class: `card week${w && w === now ? " now" : ""}` },
      h("h3", {}, h("span", { text: title }), h("small", { text: w ? `${t().weekRange[w - 1]}${w === now ? ` · ${t().thisWeek}` : ""}` : "" })),
      h("ul", { class: "list" }, wi.map((x) => h("li", {}, pill(x.status), h("span", { class: "t", text: x[state.lang].title }), avatar(x.owner)))));
  }).filter(Boolean);
  return [h("div", { class: "weeks" }, blocks)];
}

function renderView() {
  const items = visible();
  const el = document.getElementById("view");
  if (!items.length) { el.replaceChildren(h("p", { class: "empty card", style: "padding:16px", text: t().none })); return; }
  el.replaceChildren(...(state.view === "tablero" ? renderBoard(items) : state.view === "semanas" ? renderWeeks(items) : renderList(items)));
}

function renderDates() {
  const now = today();
  let nextMarked = false;
  document.getElementById("dates").replaceChildren(...DATA.dates.map((d) => {
    const past = parseDay(d.date) < now;
    const isNext = !past && !nextMarked;
    if (isNext) nextMarked = true;
    return h("li", { class: past ? "past" : isNext ? "next" : "" },
      h("time", { datetime: d.date, text: fmtDate(d.date) }), h("span", { text: loc(d) }));
  }));
}

function renderHow() {
  const el = document.getElementById("how");
  el.replaceChildren(h("h2", { text: t().howTitle }),
    h("ol", {}, t().howSteps.map((x) => h("li", { text: x }))),
    h("a", { class: "btn", href: EDIT_URL, target: "_blank", rel: "noopener", text: t().howLink }));
}

function update() {
  writeHash();
  renderStatic(); renderClock(); renderSummary(); renderMetrics(); renderFilters(); renderView(); renderDates(); renderHow();
}

// ---------- datos en vivo del patrocinador ----------
async function loadLive() {
  const start = parseDay(DATA.sprint.start).toISOString();
  const counts = { tx: { pre: 0, sprint: 0 }, wallets: { pre: 0, sprint: 0 } };
  let url = `${HORIZON}/accounts/${DATA.sponsor}/operations?limit=200&order=asc`;
  try {
    for (let page = 0; page < 15 && url; page++) {
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(String(res.status));
      const body = await res.json();
      const recs = body._embedded?.records ?? [];
      for (const r of recs) {
        if (r.type !== "invoke_host_function" || r.source_account !== DATA.sponsor || r.transaction_successful === false) continue;
        const k = r.created_at >= start ? "sprint" : "pre";
        counts.tx[k]++;
        if (String(r.function).includes("CreateContract")) counts.wallets[k]++;
      }
      url = recs.length === 200 ? body._links?.next?.href : null;
    }
    LIVE = { status: "ok", ...counts };
  } catch {
    LIVE = { status: "fail" };
  }
  renderMetrics();
}

// ---------- arranque ----------
async function main() {
  readHash();
  const res = await fetch("tareas.json", { cache: "no-cache" });
  DATA = await res.json();
  for (const b of document.querySelectorAll("[data-lang]")) b.addEventListener("click", () => {
    state.lang = b.dataset.lang;
    try { localStorage.setItem("mongli-equipo-lang", state.lang); } catch { /* sin almacenamiento */ }
    update();
  });
  for (const b of document.querySelectorAll("[data-view]")) b.addEventListener("click", () => { state.view = b.dataset.view; update(); });
  let timer;
  document.getElementById("q").addEventListener("input", (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => { state.q = e.target.value.trim(); writeHash(); renderFilters(); renderView(); }, 150);
  });
  document.getElementById("clear").addEventListener("click", () => {
    Object.assign(state, { person: "", status: "", group: "", q: "" }); update();
  });
  document.getElementById("share").addEventListener("click", async () => {
    const toast = document.getElementById("toast");
    try { await navigator.clipboard.writeText(location.href); toast.textContent = t().copied; } catch { toast.textContent = t().copyFail; }
    toast.classList.add("show"); setTimeout(() => toast.classList.remove("show"), 1800);
  });
  window.addEventListener("hashchange", () => { readHash(); update(); });
  update();
  loadLive();
}

main();
