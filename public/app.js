const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const LABEL = {
  muy_facil: "Muy fácil", facil: "Fácil", normal: "Normal", dificil: "Difícil", muy_dificil: "Muy difícil",
  muy_honesto: "Muy honesto", honesto: "Honesto", robon: "Robón", muy_robon: "Muy robón",
};
const GROUPS = { tier: "Tier", difficulty: "Dificultad", honesty: "Honestidad" };
if (location.pathname.startsWith("/esports/")) $("#back").classList.remove("hidden");
const ICONS = {"Steve":"steve","Sonic":"sonic","Snake":"snake","Mr. Game & Watch":"mr-game-watch","R.O.B.":"r-o-b","Min Min":"min-min","Kazuya":"kazuya","Diddy Kong":"diddy-kong","Aegis (Pyra / Mythra)":"pyra","Luigi":"luigi","Peach":"peach","Yoshi":"yoshi","Fox":"fox","Joker":"joker","Samus":"samus","Palutena":"palutena","Pikachu":"pikachu","Olimar":"olimar","Wario":"wario","Roy":"roy","Hero":"hero","Bayonetta":"bayonetta","Mario":"mario","Wolf":"wolf","Mii Brawler":"mii-brawler","Mega Man":"mega-man","Sora":"sora","Cloud":"cloud","Ryu":"ryu","Corrin":"corrin","Falco":"falco","Shulk":"shulk","Captain Falcon":"captain-falcon","Greninja":"greninja","Terry":"terry","Pokémon Trainer":"charizard","Lucina":"lucina","Ken":"ken","Zero Suit Samus":"zero-suit-samus","Pac-Man":"pac-man","Toon Link":"toon-link","Young Link":"young-link","Pit":"pit","Rosalina & Luma":"rosalina-luma","Ice Climbers":"ice-climbers","Donkey Kong":"donkey-kong","Pichu":"pichu","Inkling":"inkling","Ness":"ness","Sheik":"sheik","Byleth":"byleth","Meta Knight":"meta-knight","Sephiroth":"sephiroth","Duck Hunt":"duck-hunt","Isabelle":"isabelle","Mii Gunner":"mii-gunner","Lucas":"lucas","Wii Fit Trainer":"wii-fit-trainer","Robin":"robin","Ridley":"ridley","Banjo & Kazooie":"banjo-kazooie","Bowser Jr.":"bowser-jr","Lucario":"lucario","Jigglypuff":"jigglypuff","Chrom":"chrom","Link":"link","Bowser":"bowser","Incineroar":"incineroar","Kirby":"kirby","Piranha Plant":"piranha-plant","Mii Swordfighter":"mii-swordfighter","Mewtwo":"mewtwo","Zelda":"zelda","Marth":"marth","Dr. Mario":"dr-mario","Ike":"ike","King K. Rool":"king-k-rool","King Dedede":"king-dedede","Villager":"villager","Richter":"richter","Little Mac":"little-mac","Ganondorf":"ganondorf"};
const icon = (name, size) => Object.hasOwn(ICONS, name ?? "")
  ? `<img src="assets/chars/${ICONS[name]}.webp" alt="" title="${esc(name)}" width="96" height="96" loading="lazy" class="${size} shrink-0 object-contain">`
  : `<span class="${size} shrink-0 rounded-full bg-zinc-800" aria-hidden="true"></span>`;
let data = null;
let minEntrants = 0;
let minTournaments = 3;
let from = "", to = "", order = "points", koaOnly = false;
let filling = false;
// Fase 4: simulación del ranking. `results` es null mientras se usan las reglas guardadas.
const PARAMS = [["position", "Posición"], ["seed", "Seed / SPR"], ["tier", "Tierlist"], ["difficulty", "Dificultad"], ["honesty", "Honestidad"]];
const sim = { off: new Set(), weight: null, results: null, req: 0 };
const simActive = () => sim.off.size > 0 || sim.weight !== null;
async function runSim() {
  const req = ++sim.req;
  if (!simActive()) { sim.results = null; return render(); }
  const q = new URLSearchParams();
  if (sim.off.size) q.set("off", [...sim.off].join(","));
  if (sim.weight !== null) q.set("weight", String(sim.weight / 100));
  try {
    const r = await api("/data?" + q);
    if (req !== sim.req) return;
    sim.results = r.results;
  } catch (e) {
    if (req !== sim.req) return;
    sim.off.clear(); sim.weight = null; sim.results = null;
    toast(e.message);
  }
  render();
}
const PARAM_INFO = {
  position: "Qué tan lejos llegó en el bracket. Ganar vale 10, salir a la primera ronda vale 0.",
  seed: "Si rindió más o menos de lo que esperaba su seed (el SPR). Es la base del mérito.",
  tier: "Ajusta el mérito según qué tan fuerte es su personaje en la tierlist (UltRank).",
  difficulty: "Ajusta el mérito según qué tan difícil es jugar su personaje.",
  honesty: "Ajusta el mérito según qué tan \"robón\" es su personaje.",
};
function paramsPanel() {
  const off = (k) => sim.off.has(k);
  const locked = (k) => (k === "position" && off("seed")) || (k === "seed" && off("position")) || (["tier", "difficulty", "honesty"].includes(k) && off("seed"));
  const w = sim.weight ?? Math.round((data.rules.weights?.position ?? 0.7) * 100);
  const noWeight = off("position") || off("seed");
  const toggle = ([k, l]) => `<label class="relative flex items-start gap-3 rounded-md border p-3 ${locked(k) ? "border-zinc-800 opacity-40" : off(k) ? "cursor-pointer border-zinc-800" : "cursor-pointer border-ember/50 bg-ember/5"}">
      <span class="relative mt-0.5 block h-5 w-9 shrink-0">
        <input type="checkbox" role="switch" class="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed" data-param="${k}" ${off(k) ? "" : "checked"} ${locked(k) ? "disabled" : ""}>
        <span class="block h-full w-full rounded-full bg-zinc-700 transition-colors peer-checked:bg-ember"></span>
        <span class="absolute left-0.5 top-0.5 size-4 rounded-full bg-white transition-transform peer-checked:translate-x-4"></span>
      </span>
      <span class="min-w-0"><span class="flex items-center gap-2 text-sm font-medium ${off(k) ? "text-zinc-500" : "text-zinc-100"}">${l}<span class="text-[10px] font-normal uppercase tracking-wide ${locked(k) ? "text-zinc-600" : off(k) ? "text-rose-400" : "text-emerald-400"}">${locked(k) ? "sin efecto" : off(k) ? "apagado" : "activo"}</span></span>
      <span class="mt-0.5 block text-xs text-zinc-500">${PARAM_INFO[k]}</span></span></label>`;
  return `<details id="params" class="mt-4 rounded-md border ${simActive() ? "border-ember/60" : "border-zinc-800"} p-3" ${simActive() || paramsOpen ? "open" : ""}>
    <summary class="cursor-pointer text-sm text-zinc-300">Parámetros del ranking${simActive() ? ' <span class="text-ember">· simulación</span>' : ' <span class="text-xs text-zinc-500">· enciende o apaga lo que cuenta</span>'}</summary>
    <p class="mt-3 text-xs text-zinc-500">Apaga un parámetro para ver cómo cambiaría el ranking sin él. Junto al lugar aparece ▲ o ▼ con lo que sube o baja contra el ranking oficial. Es solo una vista: no guarda nada ni cambia las Reglas.</p>
    <div class="mt-3 grid gap-2 sm:grid-cols-2">${PARAMS.map(toggle).join("")}</div>
    <div class="mt-4 rounded-md border border-zinc-800 p-3 sm:max-w-md ${noWeight ? "opacity-40" : ""}">
      <p class="text-xs text-zinc-500">Peso en los puntos</p>
      <div class="mt-1 flex items-baseline justify-between text-sm"><span>Posición <b id="sim-weight-label" class="text-ember">${noWeight ? (off("seed") ? 100 : 0) : w}%</b></span><span>Mérito <b id="sim-merit-label" class="text-ember">${100 - (noWeight ? (off("seed") ? 100 : 0) : w)}%</b></span></div>
      <input id="sim-weight" type="range" min="0" max="100" step="5" value="${w}" class="mt-2 w-full accent-[#feba17]" ${noWeight ? "disabled" : ""} aria-label="Peso de la posición en los puntos">
      <p class="mt-1 text-xs text-zinc-500">${noWeight ? "Con " + (off("seed") ? "Seed / SPR" : "Posición") + " apagado el peso queda fijo." : "Oficial: " + Math.round((data.rules.weights?.position ?? 0.7) * 100) + "% posición."}</p>
    </div>
    ${simActive() ? `<button type="button" class="btn2 mt-3" id="sim-reset">Volver al ranking oficial</button>` : ""}
  </details>`;
}
const METRICS = [
  ["points", "Puntos", "0 a 10", "El puntaje final del ranking. Es el promedio por torneo de la posición (qué tan lejos llegó) y el mérito (qué tanto superó su seed), con el peso de las Reglas: 70% posición y 30% mérito."],
  ["merit", "Mérito", "se suma o resta", "El SPR ajustado por el personaje. Si el SPR es positivo se multiplica por la dificultad del personaje (tierlist, dificultad, honestidad); si es negativo se divide. Los personajes fáciles o muy fuertes pesan menos."],
  ["spr", "SPR", "rondas", "Seed Performance Rating: rondas de diferencia entre lo que se esperaba por su seed y donde quedó. +3 es terminar 3 rondas arriba de su seed; 0 es cumplir; -2 es quedar 2 rondas abajo. Es el dato crudo, sin personaje."],
];
function glossary() {
  return `<details id="glossary" class="mt-4 rounded-md border border-zinc-800 p-3" ${glossaryOpen ? "open" : ""}>
    <summary class="cursor-pointer text-sm text-zinc-300">¿Qué significan Puntos, Mérito y SPR?</summary>
    <div class="mt-3 grid gap-2 sm:grid-cols-3">${METRICS.map(([k, name, unit, text]) => `<div class="rounded-md border p-3 ${order === k ? "border-ember/60" : "border-zinc-800"}">
      <p class="flex items-baseline justify-between gap-2 text-sm font-medium">${name}<span class="text-[10px] font-normal uppercase tracking-wide ${order === k ? "text-ember" : "text-zinc-500"}">${order === k ? "ordenando por esto" : unit}</span></p>
      <p class="mt-1 text-xs leading-relaxed text-zinc-400">${text}</p></div>`).join("")}</div>
  </details>`;
}
let glossaryOpen = false;
let paramsOpen = false;
document.addEventListener("toggle", (e) => { if (e.target.id === "params") paramsOpen = e.target.open; if (e.target.id === "glossary") glossaryOpen = e.target.open; }, true);
const isPending = (p) => p.startgg_user_id.startsWith("pending:");

// Baja el historial de los players del roster que todavía no lo tienen, uno por uno.
async function fillPending() {
  if (filling) return;
  filling = true;
  const failed = new Set();
  let next;
  while (data && (next = data.players.find((p) => isPending(p) && !failed.has(p.id)))) {
    toast(`Bajando el historial de ${next.tag}...`);
    try { await api(`/players/${next.id}/sync`, "POST"); }
    catch (e) { failed.add(next.id); toast(`${next.tag}: ${e.message}`); await new Promise((r) => setTimeout(r, 2500)); }
    if (!data) break;
    try {
      data = await api("/data");
      if (!document.activeElement?.matches("input, select")) render();
    } catch { break; }
  }
  filling = false;
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.add("hidden"), 4500);
}

async function api(path, method = "GET", body) {
  const res = await fetch("api" + path, {
    method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== "/login") showLogin();
    throw new Error(json.error || `Error ${res.status}`);
  }
  return json;
}

function showLogin() { $("#app").classList.add("hidden"); $("#login").classList.remove("hidden"); }
async function load() {
  data = await api("/data");
  $("#login").classList.add("hidden");
  $("#app").classList.remove("hidden");
  render();
  if (simActive()) runSim();
  fillPending();
}
async function act(fn, ok) {
  try { await fn(); await load(); if (ok) toast(ok); } catch (e) { toast(e.message); }
}

const fmt = (n, d = 1) => n === null ? "n/a" : (n > 0 ? "+" : "") + n.toFixed(d);
const tone = (n) => n === null || n === 0 ? "text-zinc-400" : n > 0 ? "text-emerald-400" : "text-rose-400";
const inRange = (r) => (!from || r.date >= from) && (!to || r.date <= to);
const counts = (r) => r.spr !== null && !r.excluded && inRange(r) && (!koaOnly || r.koa) && (r.entrants ?? 0) >= minEntrants;
const pts = (n) => n === null ? "n/a" : n.toFixed(1);
const day = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(d);
function monthsAgo(n) {
  const [y, m, d] = day(new Date()).split("-").map(Number);
  const last = new Date(Date.UTC(y, m - n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 - n, Math.min(d, last))).toISOString().slice(0, 10);
}
const PRESETS = [["1", "Último mes"], ["3", "3 meses"], ["6", "6 meses"], ["12", "1 año"], ["", "Todo"]];
const period = () => `<div class="grid gap-3">
  <div class="flex flex-wrap gap-2">${PRESETS.map(([v, l]) => `<button type="button" class="btn2 ${!to && from === (v ? monthsAgo(+v) : "") ? "border-ember text-ember" : ""}" data-preset="${v}">${l}</button>`).join("")}</div>
  <div class="grid grid-cols-2 gap-3 sm:max-w-md">
    <label class="grid gap-1 text-xs text-zinc-500">Desde<input id="from" type="date" class="min-w-0" value="${from}"></label>
    <label class="grid gap-1 text-xs text-zinc-500">Hasta<input id="to" type="date" class="min-w-0" value="${to}"></label>
  </div></div>`;
const avg = (xs) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
const charOptions = (selected, empty) => `<option value="">${esc(empty)}</option>` +
  Object.keys(data.rules.characters).sort((a, b) => a.localeCompare(b, "es"))
    .map((c) => `<option ${c === selected ? "selected" : ""}>${esc(c)}</option>`).join("");
const sizeFilter = () => `<label class="flex items-center gap-2 text-sm text-zinc-400">Mínimo de entrants
  <input id="min" type="number" min="0" class="w-20" value="${minEntrants}"></label>
  <label class="flex items-center gap-2 text-sm text-zinc-400"><input id="koa-only" type="checkbox" ${koaOnly ? "checked" : ""}> Solo torneos KOA</label>`;

function home() {
  const statsOf = (results) => data.players.map((p) => {
    const rs = results.filter((r) => r.player_id === p.id && counts(r));
    return { p, n: rs.length, koa: rs.filter((r) => r.koa).length, spr: avg(rs.map((r) => r.spr)), merit: avg(rs.map((r) => r.merit)), points: avg(rs.map((r) => r.points)) };
  });
  const stats = statsOf(sim.results ?? data.results);
  const min = Math.max(1, minTournaments);
  const byOrder = (a, b) => b[order] - a[order] || b.n - a.n || a.p.tag.localeCompare(b.p.tag, "es");
  const positions = (list) => {
    let at = 0;
    return new Map(list.map((x, i) => { if (!i || x[order].toFixed(6) !== list[i - 1][order].toFixed(6)) at = i + 1; return [x.p.id, at]; }));
  };
  const roster = stats.filter((x) => !x.p.contender);
  const ranked = roster.filter((x) => x.n >= min).sort(byOrder);
  const rest = roster.filter((x) => x.n < min);
  const contenders = stats.filter((x) => x.p.contender).sort((a, b) => (b.n > 0) - (a.n > 0) || (b.n ? byOrder(a, b) : 0));
  const cols = "grid grid-cols-[1.5rem_1fr_2rem_3rem] items-center gap-2 sm:grid-cols-[2rem_1fr_4rem_4rem_4rem_4rem] sm:gap-4";
  const sub = (x) => {
    const parts = [x.p.main || "Sin main"];
    if (isPending(x.p)) parts.push("historial pendiente");
    if (x.p.contender) {
      parts.push(`${x.koa} KOA`);
      if (x.n >= min && ranked.length) parts.push(`le va mejor que ${ranked.filter((r) => x[order] > r[order]).length} de ${ranked.length} del roster`);
    }
    return parts.join(" · ");
  };
  const official = sim.results && positions(statsOf(data.results).filter((x) => !x.p.contender && x.n >= min).sort(byOrder));
  const moved = (x, pos) => {
    if (!official || !pos) return "";
    const d = official.get(x.p.id) - pos;
    return `<span data-delta="${d}" class="block font-sans text-[10px] ${d > 0 ? "text-emerald-400" : d < 0 ? "text-rose-400" : "text-zinc-600"}">${d > 0 ? "▲" + d : d < 0 ? "▼" + -d : "="}</span>`;
  };
  const row = (x, pos) => `<a href="#/player/${x.p.id}" data-row="${esc(x.p.tag)}" class="${cols} border-b border-zinc-800 py-3 hover:bg-zinc-900">
      <span class="font-display text-xl tabular-nums ${pos && pos <= 3 ? "text-ember" : "text-zinc-500"}">${pos ?? ""}${moved(x, pos)}</span>
      <span class="flex min-w-0 items-center gap-2 sm:gap-3">${icon(x.p.main, "size-8 sm:size-10")}<span class="min-w-0"><span class="block truncate font-medium">${esc(x.p.tag)}</span><span class="block text-xs text-zinc-500">${esc(sub(x))}</span></span></span>
      <span class="text-right text-sm text-zinc-400">${x.n}</span>
      <span class="hidden text-right tabular-nums sm:block ${tone(x.spr)}">${fmt(x.spr)}</span>
      <span class="hidden text-right tabular-nums sm:block ${tone(x.merit)}">${fmt(x.merit)}</span>
      <span class="text-right font-semibold tabular-nums">${pts(x.points)}</span></a>`;
  const pos = positions(ranked);
  const rows = ranked.map((x) => row(x, pos.get(x.p.id))).join("");
  if (!data.players.length) return addForm() + `<p class="py-16 text-center text-sm text-zinc-500">Todavía no hay players. Pega arriba el link de su perfil de start.gg.</p>`;
  const opt = (v, l) => `<option value="${v}" ${order === v ? "selected" : ""}>${l}</option>`;
  return `<h1 class="mb-4 text-3xl font-semibold">Ranking de rendimiento</h1>
    ${period()}
    <div class="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
      <label class="flex items-center gap-2 text-sm text-zinc-400">Ordenar por<select id="order">${opt("points", "Puntos (posición + mérito)")}${opt("merit", "Mérito (SPR con personaje)")}${opt("spr", "SPR (solo seed vs. lugar)")}</select></label>
      <label class="flex items-center gap-2 text-sm text-zinc-400">Mínimo de torneos<input id="min-t" type="number" min="1" class="w-16" value="${min}"></label>
      ${sizeFilter()}
    </div>
    ${glossary()}
    ${paramsPanel()}
    <div class="${cols} mt-6 border-b border-zinc-700 pb-2 text-xs text-zinc-500">
      <span>#</span><span>Player</span><span class="text-right"><span class="sm:hidden">T</span><span class="hidden sm:inline">Torneos</span></span><span class="hidden text-right sm:block" title="SPR: rondas arriba o abajo de su seed">SPR</span><span class="hidden text-right sm:block" title="Mérito: SPR ajustado por personaje">Mérito</span><span class="text-right" title="Puntos: promedio de posición y mérito, de 0 a 10">Puntos</span></div>
    <div id="ranked">${rows || `<p class="py-8 text-center text-sm text-zinc-500">Nadie tiene ${min} ${min === 1 ? "torneo" : "torneos"} que cuenten con estos filtros. Amplía el periodo o baja el mínimo.</p>`}</div>
    ${rest.length ? `<h2 class="mt-10 text-sm text-zinc-500">Sin suficientes torneos en este periodo</h2><div id="unranked">${rest.map((x) => row(x, null)).join("")}</div>` : ""}
    <h2 class="mt-12 text-xl font-semibold">Contendientes</h2>
    ${contenders.length ? `<div id="contenders" class="mt-2">${contenders.map((x) => row(x, null)).join("")}</div>` : `<p class="mt-2 text-sm text-zinc-500">Agrega aquí abajo a alguien de fuera del roster para compararlo con el equipo.</p>`}
    <div class="mt-12">${addForm()}</div>`;
}
const addForm = () => `<form id="add" class="flex flex-col gap-2 sm:flex-row">
      <input id="url" class="flex-1" placeholder="https://www.start.gg/user/..." required>
      <select id="add-as" aria-label="Agregar como"><option value="">Al roster</option><option value="1">Como contendiente</option></select>
      <button class="btn">Agregar player</button></form>`;
function rosterControls(p) {
  if (!p.contender) return `<div class="mt-6"><button type="button" class="btn2" data-demote="${p.id}">Pasar a contendientes</button></div>`;
  const roster = data.players.filter((x) => !x.contender);
  return `<div class="mt-6 flex flex-wrap items-end gap-3 rounded-md border border-ember/40 p-4">
    <p class="w-full text-sm text-zinc-300">${esc(p.tag)} es contendiente.</p>
    <label class="grid min-w-0 flex-1 gap-1 text-xs text-zinc-500">Entra en lugar de<select id="swap-out"><option value="">Nadie, solo agregarlo al roster</option>${roster.map((x) => `<option value="${x.id}">${esc(x.tag)}</option>`).join("")}</select></label>
    <button type="button" class="btn" data-promote="${p.id}">Meter al roster</button></div>`;
}

function player(id) {
  const p = data.players.find((x) => x.id === id);
  if (!p) return `<p class="text-sm text-zinc-400">Ese player no existe.</p>`;
  const all = data.results.filter((r) => r.player_id === id && inRange(r)), rs = all.filter(counts);
  const s = avg(rs.map((r) => r.spr)), m = avg(rs.map((r) => r.merit)), pt = avg(rs.map((r) => r.points));
  const c = data.rules.characters[p.main];
  return `<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
      ${icon(p.main, "size-16")}
      <h1 class="text-3xl font-semibold">${esc(p.tag)}</h1>
      <a class="text-sm text-zinc-400 underline" target="_blank" rel="noopener" href="https://www.start.gg/${esc(p.slug)}">start.gg</a>
      ${p.supermajor_url ? `<a class="text-sm text-zinc-400 underline" target="_blank" rel="noopener" href="${esc(p.supermajor_url)}">SuperMajor</a>` : ""}
      <button class="btn2 ml-auto" id="sync" data-id="${id}">Actualizar</button>
    </div>
    ${rosterControls(p)}
    <div class="mt-6">${period()}</div>
    <p class="mt-6 text-xs text-zinc-500">Puntos promedio <span id="points" class="ml-2 font-display text-4xl text-ember tabular-nums">${pts(pt)}</span></p>
    <dl class="mt-6 grid grid-cols-3 gap-4 border-y border-zinc-800 py-4">
      <div><dt class="text-xs text-zinc-500">Torneos que cuentan</dt><dd class="text-2xl tabular-nums">${rs.length}</dd></div>
      <div><dt class="text-xs text-zinc-500">SPR promedio</dt><dd class="text-2xl tabular-nums ${tone(s)}">${fmt(s)}</dd></div>
      <div><dt class="text-xs text-zinc-500">Mérito promedio</dt><dd class="text-2xl tabular-nums ${tone(m)}">${fmt(m)}</dd></div>
    </dl>
    <form id="edit" data-id="${id}" class="mt-6 grid gap-3 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end">
      <label class="grid gap-1 text-xs text-zinc-500">Main<select name="main">${charOptions(p.main, "Sin main")}</select></label>
      <label class="grid gap-1 text-xs text-zinc-500">Link de SuperMajor (opcional)<input name="supermajor_url" value="${esc(p.supermajor_url)}" placeholder="https://supermajor.gg/..."></label>
      <button class="btn2">Guardar</button>
    </form>
    ${c ? `<p class="mt-3 text-xs text-zinc-500">Tier ${esc(c.tier)}, ${esc(LABEL[c.difficulty])}, ${esc(LABEL[c.honesty])}. Flashiness ${esc(c.flash)}.</p>` : ""}
    <h2 class="mt-10 font-medium">Evolución</h2>
    <div class="relative mt-3 hidden h-56 sm:h-72"><canvas id="evolution" role="img" aria-label="SPR y mérito por torneo"></canvas></div>
    <p id="evolution-empty" class="mt-3 text-sm text-zinc-500">Se necesitan al menos 2 torneos que cuenten para dibujar la gráfica.</p>
    <section id="rivals" data-id="${id}" class="mt-10"></section>
    <div class="mt-10 flex flex-wrap items-center justify-between gap-2"><h2 class="font-medium">Torneos</h2>${sizeFilter()}</div>
    ${all.length ? all.map((r) => `<div class="border-b border-zinc-800 py-4 ${counts(r) ? "" : "opacity-50"}" data-event="${esc(r.event_id)}">
      <div class="flex items-start gap-3 sm:gap-4">
        ${icon(r.used_character, "size-12")}
        <div class="min-w-0 flex-1">
          <a class="font-medium hover:underline" target="_blank" rel="noopener" href="https://www.start.gg/${esc(r.event_slug)}">${esc(r.tournament)}</a>
          <p class="text-xs text-zinc-500">${esc(r.date)} · ${esc(r.event_name)} · ${r.entrants ?? "?"} entrants${r.koa ? ' · <span class="text-ember">KOA</span>' : ""}</p>
          <p class="mt-1 text-sm text-zinc-300">Seed ${r.seed ?? "?"}, quedó ${r.placement}°${r.disqualified ? " (DQ, no cuenta)" : ""}${!r.seed ? " (sin seed, no cuenta)" : ""}</p>
        </div>
        <div class="text-right tabular-nums"><p class="font-semibold">${r.points === null ? "" : pts(r.points) + " pts"}</p><p class="${tone(r.spr)}">SPR ${fmt(r.spr, 0)}</p><p class="text-sm ${tone(r.merit)}">Mérito ${fmt(r.merit)}</p><p class="text-xs text-zinc-500">×${r.multiplier.toFixed(2)}</p></div>
      </div>
      <div class="mt-2 flex flex-wrap items-center gap-3">
        <select data-char aria-label="Personaje en este torneo">${charOptions(r.character, p.main ? `Main (${p.main})` : "Sin personaje")}</select>
        <label class="flex items-center gap-2 text-xs text-zinc-400"><input data-excluded type="checkbox" ${r.excluded ? "checked" : ""}> Seed no confiable</label>
      </div></div>`).join("")
    : `<p class="py-10 text-center text-sm text-zinc-500">${from || to ? "No hay torneos en estas fechas." : "start.gg no tiene torneos terminados de singles de Ultimate para este perfil."}</p>`}
    <button class="mt-12 text-xs text-zinc-500 hover:text-rose-400" id="remove" data-id="${id}">Quitar a ${esc(p.tag)} del tracker</button>`;
}

// ---- Fase 2: evolución y head to head
let chart = null;
function drawEvolution(id) {
  chart?.destroy();
  chart = null;
  const canvas = $("#evolution");
  if (!canvas) return;
  const rs = data.results.filter((r) => r.player_id === id && counts(r)).sort((a, b) => a.start_at - b.start_at);
  $("#evolution-empty").classList.toggle("hidden", rs.length >= 2);
  canvas.parentElement.classList.toggle("hidden", rs.length < 2);
  if (rs.length < 2) return;
  const line = (label, key, color) => ({ label, data: rs.map((r) => Number(r[key].toFixed(2))), borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 3, pointHitRadius: 12, tension: 0.25 });
  chart = new Chart(canvas, {
    type: "line",
    data: { labels: rs.map((r) => r.date), datasets: [line("SPR", "spr", "#9a9aa6"), line("Mérito", "merit", "#feba17")] },
    options: {
      maintainAspectRatio: false, animation: false, interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { labels: { color: "#f4f3ef", boxWidth: 12 } },
        tooltip: { callbacks: { title: (items) => `${rs[items[0].dataIndex].tournament} (${rs[items[0].dataIndex].date})` } },
      },
      scales: {
        x: { ticks: { color: "#9a9aa6", maxRotation: 0, autoSkipPadding: 24 }, grid: { display: false } },
        y: { ticks: { color: "#9a9aa6" }, grid: { color: (c) => c.tick.value === 0 ? "rgba(244,243,239,.35)" : "rgba(244,243,239,.08)" } },
      },
    },
  });
}

const setsCache = new Map(); // id -> { sets, done, error, loading }
let rivalQuery = "";
async function loadSets(id, refresh = false) {
  let st = setsCache.get(id);
  if (st?.loading || (st && !refresh)) return;
  st = { sets: st?.sets ?? [], done: false, error: null, loading: true };
  setsCache.set(id, st);
  paintRivals(id);
  try {
    let r = await api(`/players/${id}/sets`);
    Object.assign(st, r);
    paintRivals(id);
    if (!r.done || refresh) {
      let done = false;
      do {
        ({ done } = await api(`/players/${id}/sets`, "POST"));
        r = await api(`/players/${id}/sets`);
        if (setsCache.get(id) !== st) return;
        Object.assign(st, r);
        paintRivals(id);
      } while (!done);
    }
  } catch (e) { st.error = e.message; }
  st.loading = false;
  paintRivals(id);
}

function paintRivals(id) {
  const box = $("#rivals");
  if (!box || Number(box.dataset.id) !== id) return;
  const st = setsCache.get(id);
  if (!st) return;
  const by = new Map();
  for (const s of st.sets) {
    if (!inRange(s) || (s.entrants ?? 0) < minEntrants) continue;
    let x = by.get(s.opponent_id);
    if (!x) by.set(s.opponent_id, x = { tag: s.opponent_tag, w: 0, l: 0, last: s.date });
    s.won ? x.w++ : x.l++;
  }
  const all = [...by.values()].sort((a, b) => (b.w + b.l) - (a.w + a.l) || a.tag.localeCompare(b.tag, "es"));
  const hard = all.filter((x) => x.w + x.l >= 2 && x.l > x.w).sort((a, b) => (b.l - b.w) - (a.l - a.w) || b.l - a.l).slice(0, 5);
  const shown = all.filter((x) => x.tag.toLowerCase().includes(rivalQuery.toLowerCase())).slice(0, 50);
  const row = (x, kind) => `<div class="flex items-baseline gap-3 border-b border-zinc-800 py-2 text-sm" data-${kind}="${esc(x.tag)}">
    <span class="min-w-0 flex-1 truncate">${esc(x.tag)}</span>
    <span class="text-xs text-zinc-500">${esc(x.last)}</span>
    <span class="w-14 text-right tabular-nums ${x.w > x.l ? "text-emerald-400" : x.w < x.l ? "text-rose-400" : "text-zinc-400"}">${x.w} - ${x.l}</span></div>`;
  const status = st.error
    ? `<p class="mt-3 text-sm text-rose-400">${esc(st.error)} <button type="button" class="btn2 ml-2" data-retry="${id}">Reintentar</button></p>`
    : st.loading && !st.done ? `<p class="mt-3 text-sm text-zinc-500">Bajando sus sets de start.gg (${st.sets.length} hasta ahora)...</p>` : "";
  const focused = document.activeElement?.id === "rival-search";
  box.innerHTML = `<h2 class="font-medium">Rivales que se le atoran</h2>${status}
    ${hard.length ? hard.map((x) => row(x, "hard")).join("") : st.done ? `<p class="mt-3 text-sm text-zinc-500">Nadie le lleva ventaja con 2 sets o más en estas fechas.</p>` : ""}
    <h2 class="mt-10 font-medium">Head to head</h2>
    ${all.length ? `<input id="rival-search" class="mt-3 w-full sm:w-64" placeholder="Buscar rival" value="${esc(rivalQuery)}">
      <div class="mt-2">${shown.map((x) => row(x, "h2h")).join("") || `<p class="py-4 text-sm text-zinc-500">Ningún rival con ese nombre.</p>`}</div>`
    : st.done ? `<p class="mt-3 text-sm text-zinc-500">No hay sets en estas fechas.</p>` : ""}`;
  if (focused) { const i = $("#rival-search"); i?.focus(); i?.setSelectionRange(i.value.length, i.value.length); }
}

function hydratePlayer(id) {
  drawEvolution(id);
  const p = data.players.find((x) => x.id === id);
  if (!p || isPending(p)) return;
  if (setsCache.has(id)) paintRivals(id); else loadSets(id);
}

function rules() {
  const m = data.rules.multipliers;
  const groups = Object.entries(GROUPS).map(([g, title]) => `<fieldset class="grid content-start gap-2">
    <legend class="mb-2 text-sm font-medium">${title}</legend>
    ${Object.entries(m[g]).map(([k, v]) => `<label class="flex items-center justify-between gap-2 text-sm text-zinc-400">${esc(LABEL[k] || k)}
      <input class="w-20" type="number" step="0.01" min="0.01" max="10" required data-mult="${g}" data-key="${esc(k)}" value="${v}"></label>`).join("")}
  </fieldset>`).join("");
  const select = (name, g, val) => `<select data-field="${g}" aria-label="${GROUPS[g]} de ${esc(name)}">${Object.keys(m[g]).map((k) => `<option value="${esc(k)}" ${k === val ? "selected" : ""}>${esc(LABEL[k] || k)}</option>`).join("")}</select>`;
  return `<form id="rules">
    <p class="max-w-prose text-sm text-zinc-400">Prototipo: tier de UltRank, dificultad y honestidad de las listas de la comunidad de Schustats. Mueve lo que no les cuadre. Si el SPR es positivo se multiplica; si es negativo se divide.</p>
    <label class="mt-6 flex flex-wrap items-center gap-3 text-sm text-zinc-400">Cuánto de los puntos es la posición (%)
      <input id="weight" type="number" min="0" max="100" step="1" required class="w-20" value="${Math.round((data.rules.weights?.position ?? 0.7) * 100)}">
      <span class="text-xs text-zinc-500">El resto es el mérito (seed y personaje).</span></label>
    <div class="mt-6 grid gap-8 sm:grid-cols-3">${groups}</div>
    <h2 class="mt-10 font-medium">Personajes</h2>
    <input id="search" class="mt-3 w-full sm:w-64" placeholder="Buscar personaje">
    <div class="mt-3">${Object.entries(data.rules.characters).map(([name, c]) => `<div class="grid grid-cols-2 items-center gap-2 border-b border-zinc-800 py-2 sm:grid-cols-[1fr_6rem_9rem_9rem]" data-character="${esc(name)}">
      <span class="col-span-2 flex items-center gap-2 text-sm sm:col-span-1">${icon(name, "size-8")}${esc(name)} <span class="text-xs text-zinc-500">flash ${esc(c.flash)}</span></span>
      ${select(name, "tier", c.tier)}${select(name, "difficulty", c.difficulty)}${select(name, "honesty", c.honesty)}</div>`).join("")}</div>
    <div class="sticky bottom-0 mt-4 flex flex-wrap gap-2 border-t border-zinc-800 bg-zinc-950 py-3">
      <button class="btn" value="from_today">Guardar de hoy en adelante</button>
      <button class="btn2" value="all">Guardar y recalcular todo el historial</button>
    </div></form>`;
}

function render() {
  const h = location.hash;
  const m = h.match(/^#\/player\/(\d+)$/);
  $("#view").innerHTML = h === "#/reglas" ? rules() : m ? player(Number(m[1])) : home();
  if (m) hydratePlayer(Number(m[1]));
}
addEventListener("hashchange", () => data && render());

document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, btn = e.submitter;
  if (btn) btn.disabled = true;
  if (f.id === "login-form") {
    try { await api("/login", "POST", { password: $("#password").value }); $("#password").value = ""; await load(); } catch (err) { toast(err.message); }
  } else if (f.id === "add") {
    toast("Bajando su historial de start.gg...");
    await act(async () => { const r = await api("/players", "POST", { url: $("#url").value, contender: $("#add-as").value === "1" }); location.hash = `#/player/${r.id}`; }, "Player agregado");
  } else if (f.id === "edit") {
    await act(() => api(`/players/${f.dataset.id}`, "PATCH", { main: f.main.value, supermajor_url: f.supermajor_url.value }), "Guardado");
  } else if (f.id === "rules") {
    const mode = btn?.value === "all" ? "all" : "from_today";
    if (mode === "from_today" || confirm("Esto recalcula el mérito de todos los torneos pasados y borra las versiones anteriores de las reglas. ¿Seguimos?")) {
      const next = structuredClone(data.rules);
      next.weights = { position: Number($("#weight").value) / 100 };
      f.querySelectorAll("[data-mult]").forEach((i) => next.multipliers[i.dataset.mult][i.dataset.key] = Number(i.value));
      f.querySelectorAll("[data-character]").forEach((row) => row.querySelectorAll("[data-field]").forEach((s) => next.characters[row.dataset.character][s.dataset.field] = s.value));
      await act(() => api("/rules", "PUT", { rules: next, mode }), "Reglas guardadas");
    }
  }
  if (btn) btn.disabled = false;
});

document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "from") { from = t.value; render(); }
  if (t.id === "to") { to = t.value; render(); }
  if (t.id === "order") { order = ["points", "merit", "spr"].includes(t.value) ? t.value : "points"; render(); }
  if (t.id === "koa-only") { koaOnly = t.checked; render(); }
  if (t.id === "min-t") { minTournaments = Math.max(1, Math.floor(Number(t.value)) || 1); render(); }
  if (t.id === "min") { minEntrants = Math.max(0, Number(t.value) || 0); render(); }
  if (t.dataset?.param) { t.checked ? sim.off.delete(t.dataset.param) : sim.off.add(t.dataset.param); runSim(); }
  if (t.id === "sim-weight") { sim.weight = Number(t.value); runSim(); }
  const row = t.closest?.("[data-event]");
  if (row && (t.matches("[data-char]") || t.matches("[data-excluded]"))) {
    const id = location.hash.match(/\d+/)[0];
    act(() => api(`/results/${id}/${row.dataset.event}`, "PATCH", { character: row.querySelector("[data-char]").value, excluded: row.querySelector("[data-excluded]").checked }));
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "rival-search") { rivalQuery = e.target.value; paintRivals(Number($("#rivals").dataset.id)); }
  if (e.target.id === "sim-weight") { $("#sim-weight-label").textContent = e.target.value + "%"; $("#sim-merit-label").textContent = 100 - e.target.value + "%"; }
  if (e.target.id !== "search") return;
  const q = e.target.value.trim().toLowerCase();
  document.querySelectorAll("[data-character]").forEach((r) => r.classList.toggle("hidden", !r.dataset.character.toLowerCase().includes(q)));
});
document.addEventListener("click", async (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.dataset.demote && confirm("Sale del ranking del roster y queda como contendiente. No se borra nada. ¿Seguimos?")) {
    await act(() => api(`/players/${t.dataset.demote}/roster`, "POST", { contender: true }), "Ahora es contendiente");
  }
  if (t.dataset.promote) {
    const sel = $("#swap-out"), out = sel.value ? Number(sel.value) : null;
    const msg = out ? `Entra al roster y ${sel.selectedOptions[0].textContent} pasa a contendientes. ¿Seguimos?` : "Entra al roster sin sacar a nadie. ¿Seguimos?";
    if (confirm(msg)) await act(() => api(`/players/${t.dataset.promote}/roster`, "POST", { contender: false, out }), "Cambio hecho");
  }
  if (t.id === "sim-reset") { sim.off.clear(); sim.weight = null; runSim(); }
  if (t.dataset.retry) { setsCache.delete(Number(t.dataset.retry)); loadSets(Number(t.dataset.retry)); }
  if (t.dataset.preset !== undefined) { from = t.dataset.preset ? monthsAgo(+t.dataset.preset) : ""; to = ""; render(); }
  if (t.id === "logout") { await api("/logout", "POST"); data = null; showLogin(); }
  if (t.id === "sync") { t.disabled = true; await act(() => api(`/players/${t.dataset.id}/sync`, "POST"), "Actualizado"); t.disabled = false; loadSets(Number(t.dataset.id), true); }
  if (t.id === "remove" && confirm("Se borran sus torneos y lo que haya editado el staff. ¿Seguimos?")) {
    await act(async () => { await api(`/players/${t.dataset.id}`, "DELETE"); setsCache.clear(); location.hash = "#/"; }, "Player eliminado");
  }
});

load().catch((e) => { showLogin(); if (e.message !== "Inicia sesión") toast(e.message); });
