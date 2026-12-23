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
let from = "", to = "", koaOnly = false;
let filling = false;
// Ranking estándar: rating por sets estilo Schustats. Los sets se piden aparte y el rating se calcula aquí,
// así cambia al instante con las fechas y filtros sin pedirle nada al servidor.
const MIN_SETS = 5;
const SCALE = 5000; // puntos del de más fuerza del roster; los demás son proporcionales
const COLS = [["main", "Personaje"], ["tier", "Tierlist"], ["honesty", "Honestidad"], ["difficulty", "Dificultad"]];
const hidden = new Set(); // al cargar la página todas las columnas están activadas
let sortKey = "total", sortDir = "desc"; // orden de la tabla; por defecto, por Total de mayor a menor
let setsData = null, setsFailed = false, rateFn = null, modFn = null, ratingMemo = { key: "", value: null };
const onHome = () => !location.hash || location.hash === "#/";
async function loadAllSets() {
  try {
    const [r, mod] = await Promise.all([api("/sets"), import("./rating.js")]);
    rateFn = mod.rate; modFn = mod.modifierFactor;
    const changed = !setsData || setsData.sets.length !== r.sets.length || Object.keys(setsData.events ?? {}).length !== Object.keys(r.events ?? {}).length || JSON.stringify(setsData.players) !== JSON.stringify(r.players);
    setsData = r; setsFailed = false;
    if (changed && onHome() && data) refreshTable();
  } catch { setsFailed = true; if (onHome() && data) refreshTable(); }
}
function ratings() {
  if (!setsData || !rateFn) return null;
  const key = [from, to, minEntrants, koaOnly, data.results.length, setsData.sets.length, Object.keys(setsData.events ?? {}).length].join("|");
  if (ratingMemo.key === key) return ratingMemo.value;
  const byResult = new Map(data.results.map((r) => [r.player_id + "|" + r.event_id, r]));
  const dbBySg = new Map();
  for (const [id, sg] of Object.entries(setsData.players)) if (sg && !dbBySg.has(sg)) dbBySg.set(sg, Number(id));
  const list = [];
  for (const [, pid, opp, won, ev] of setsData.sets) {
    // Torneos que start.gg no incluye en los resultados del player traen su fecha en setsData.events.
    const x = setsData.events?.[ev];
    const r = byResult.get(pid + "|" + ev) ?? (x && { start_at: x[0], date: day(new Date(x[0] * 1000)), entrants: x[1], koa: !!x[2] });
    if (!r || !inRange(r) || (r.entrants ?? 0) < minEntrants || (koaOnly && !r.koa)) continue;
    const other = dbBySg.get(opp);
    list.push({ a: "p" + pid, b: other ? "p" + other : "o" + opp, aWon: !!won, t: r.start_at });
  }
  const end = to ? Date.parse(to + "T23:59:59-06:00") / 1000 : Infinity;
  const value = rateFn(list, Math.min(Date.now() / 1000, end));
  ratingMemo = { key, value };
  return value;
}
const METRICS = [
  ["Puntos por torneo", "0 a 10", "El promedio por torneo de la posición (qué tan lejos llegó) y el mérito (qué tanto superó su seed), con el peso de las Reglas: 70% posición y 30% mérito."],
  ["Mérito", "se suma o resta", "El SPR ajustado por el personaje. Si el SPR es positivo se multiplica por el multiplicador del personaje (tierlist, dificultad, honestidad); si es negativo se divide."],
  ["SPR", "rondas", "Seed Performance Rating: rondas de diferencia entre lo que se esperaba por su seed y donde quedó. +3 es terminar 3 rondas arriba de su seed; 0 es cumplir; -2 es quedar 2 rondas abajo. Es el dato crudo, sin personaje."],
];
function glossary() {
  return `<details id="glossary" class="mt-4 rounded-md border border-zinc-800 p-3" ${glossaryOpen ? "open" : ""}>
    <summary class="cursor-pointer text-sm text-zinc-300">¿Qué significan Puntos, Mérito y SPR?</summary>
    <div class="mt-3 grid gap-2 sm:grid-cols-3">${METRICS.map(([name, unit, text]) => `<div class="rounded-md border border-zinc-800 p-3">
      <p class="flex items-baseline justify-between gap-2 text-sm font-medium">${name}<span class="text-[10px] font-normal uppercase tracking-wide text-zinc-500">${unit}</span></p>
      <p class="mt-1 text-xs leading-relaxed text-zinc-400">${text}</p></div>`).join("")}</div>
  </details>`;
}
let glossaryOpen = false, howOpen = false;
document.addEventListener("toggle", (e) => { if (e.target.id === "glossary") glossaryOpen = e.target.open; if (e.target.id === "how") howOpen = e.target.open; }, true);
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
function showSkeleton() {
  $("#login").classList.add("hidden");
  $("#app").classList.remove("hidden");
  $("#view").innerHTML = pageSkeleton();
}
async function load() {
  data = await api("/data");
  $("#login").classList.add("hidden");
  $("#app").classList.remove("hidden");
  render();
  loadAllSets();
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
from = monthsAgo(12); // periodo por defecto al cargar: último año
const PRESETS = [["1", "Último mes"], ["3", "3 meses"], ["6", "6 meses"], ["12", "1 año"], ["", "Todo"]];
const period = () => `<div class="grid gap-3">
  <div class="flex flex-wrap gap-2">${PRESETS.map(([v, l]) => `<button type="button" class="btn2 ${!to && from === (v ? monthsAgo(+v) : "") ? "border-ember text-ember" : ""}" data-preset="${v}">${l}</button>`).join("")}</div>
  <div class="grid grid-cols-2 gap-3 sm:max-w-md">
    <label class="grid gap-1 text-xs text-zinc-500">Desde<input id="from" type="date" class="min-w-0" value="${from}"></label>
    <label class="grid gap-1 text-xs text-zinc-500">Hasta<input id="to" type="date" class="min-w-0" value="${to}"></label>
  </div></div>`;
const avg = (xs) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
// Icono real de cada sitio (su favicon). Si no carga, se oculta y queda solo el texto.
const hostOf = (url, fallback) => { try { return new URL(url).hostname; } catch { return fallback; } };
const favicon = (domain) => `<img src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64" alt="" class="size-5 rounded" onerror="this.style.display='none'">`;
const charOptions = (selected, empty) => `<option value="">${esc(empty)}</option>` +
  Object.keys(data.rules.characters).sort((a, b) => a.localeCompare(b, "es"))
    .map((c) => `<option ${c === selected ? "selected" : ""}>${esc(c)}</option>`).join("");
const sizeFilter = () => `<label class="flex items-center gap-2 text-sm text-zinc-400">Mínimo de entrants
  <input id="min" type="number" min="0" class="w-20" value="${minEntrants}"></label>
  <label class="flex items-center gap-2 text-sm text-zinc-400"><input id="koa-only" type="checkbox" ${koaOnly ? "checked" : ""}> Solo torneos KOA</label>`;

// Esqueletos de carga: ocupan el lugar de lo que todavía no llega, para no enseñar datos a medias.
const bar = (cls) => `<span class="block animate-pulse rounded bg-zinc-800 motion-reduce:animate-none ${cls}"></span>`;
const tableSkeleton = () => `<div class="skeleton mt-4 rounded-md border border-zinc-800" role="status">
  <span class="sr-only">Cargando ranking</span>
  ${bar("h-9 w-full")}
  ${`<div class="flex items-center gap-4 border-t border-zinc-800 px-3 py-3">${bar("size-6 shrink-0")}${bar("h-4 w-32")}${bar("hidden h-4 flex-1 sm:block")}${bar("ml-auto h-4 w-16")}</div>`.repeat(8)}</div>`;
const pageSkeleton = () => `<div aria-busy="true">${bar("h-9 w-72 max-w-full")}${bar("mt-5 h-8 w-96 max-w-full")}${bar("mt-3 h-8 w-64 max-w-full")}${tableSkeleton()}</div>`;

function tableArea() {
  // Sin los sets no hay Puntos estándar ni el orden definitivo: mientras llegan se muestra el esqueleto.
  if (data.players.length && !setsData && !setsFailed) return tableSkeleton();
  const rt = ratings();
  const stats = data.players.map((p) => {
    const rs = data.results.filter((r) => r.player_id === p.id && counts(r));
    const g = rt?.get("p" + p.id);
    return { p, n: rs.length, koa: rs.filter((r) => r.koa).length, sets: g?.sets ?? 0, strength: g && g.sets >= MIN_SETS ? g.strength : null };
  });
  // Modificadores muy ligeros: se aplican los de las columnas que están visibles (Personaje solo se muestra).
  const active = ["honesty", "tier", "difficulty"].filter((k) => !hidden.has(k));
  const factorOf = (x, only = active) => modFn ? modFn(data.rules.characters[x.p.main], data.rules.multipliers, only) : 1;
  stats.forEach((x) => { x.factor = factorOf(x); });
  const min = Math.max(1, minTournaments);
  const score = (x) => x.strength === null ? -1 : x.strength * x.factor;
  const byStrength = (a, b) => score(b) - score(a) || b.n - a.n || a.p.tag.localeCompare(b.p.tag, "es");
  const roster = stats.filter((x) => !x.p.contender);
  const ranked = roster.filter((x) => x.n >= min).sort(byStrength);
  const rest = roster.filter((x) => x.n < min);
  const contenders = stats.filter((x) => x.p.contender).sort((a, b) => (b.n > 0) - (a.n > 0) || (b.n ? byStrength(a, b) : 0));
  // Puntos estándar: el de más fuerza del roster vale 5000 y los demás son proporcionales. Total = estándar × modificadores ligeros.
  const leader = ranked.reduce((m, x) => x.strength !== null && x.strength > m ? x.strength : m, 0) || null;
  const std = (x) => x.strength === null || leader === null ? null : (SCALE * x.strength) / leader;
  const total = (x) => { const v = std(x); return v === null ? null : v * x.factor; };
  const rated = ranked.filter((x) => x.strength !== null);
  const sub = (x) => {
    const parts = [];
    if (isPending(x.p)) parts.push("historial pendiente");
    else if (x.strength === null && rt) parts.push(`${x.sets} de ${MIN_SETS} sets para el rating`);
    if (x.p.contender) {
      parts.push(`${x.koa} KOA`);
      if (x.n >= min && x.strength !== null && rated.length) parts.push(`le va mejor que ${rated.filter((r) => x.strength > r.strength).length} de ${rated.length} del roster`);
    }
    return parts.join(" · ");
  };
  const posOf = new Map(); // posición oficial (por Total), aunque la tabla se ordene por otra columna
  ranked.forEach((x, i) => { const v = total(x); if (v === null) return; posOf.set(x, !i || v.toFixed(6) !== total(ranked[i - 1])?.toFixed(6) ? i + 1 : posOf.get(ranked[i - 1])); });
  const sortVal = (x, k) => {
    const c = data.rules.characters[x.p.main], m = data.rules.multipliers;
    switch (k) {
      case "player": return x.p.tag.toLowerCase();
      case "main": return x.p.main || null;
      case "tier": return c ? -(m.tier[c.tier] ?? 1) : null; // mayor = mejor tier
      case "honesty": return c ? m.honesty[c.honesty] ?? 1 : null; // mayor = más honesto
      case "difficulty": return c ? m.difficulty[c.difficulty] ?? 1 : null; // mayor = más difícil
      case "torneos": return x.n;
      case "sets": return x.sets;
      case "standard": return std(x);
      default: return total(x);
    }
  };
  const byColumn = (a, b) => {
    const va = sortVal(a, sortKey), vb = sortVal(b, sortKey);
    if (va === null || vb === null) return (va === null) - (vb === null); // sin dato siempre al final
    const d = typeof va === "string" ? va.localeCompare(vb, "es") : va - vb;
    return (sortDir === "asc" ? d : -d) || byStrength(a, b);
  };
  const custom = !(sortKey === "total" && sortDir === "desc");
  const shownRanked = custom ? [...ranked].sort(byColumn) : ranked;
  const shownContenders = custom ? [...contenders].sort(byColumn) : contenders;
  const visible = COLS.filter(([k]) => !hidden.has(k));
  const span = 2 + visible.length + 4;
  const cell = "border border-zinc-800 px-3 py-2";
  const dash = `<span class="text-zinc-600">—</span>`;
  const pending = rt === null && !setsFailed;
  const colCell = (k, x) => {
    if (k === "main") return `<td class="${cell}" data-cell="main" data-edit="main" title="Doble clic para editar"><span class="flex items-center gap-2">${icon(x.p.main, "size-6")}${x.p.main ? esc(x.p.main) : dash}</span></td>`;
    const c = data.rules.characters[x.p.main];
    const eff = (factorOf(x, [k]) - 1) * 100;
    const fx = c && modFn ? `<span class="ml-2 text-xs tabular-nums ${eff > 0.05 ? "text-emerald-400" : eff < -0.05 ? "text-rose-400" : "text-zinc-500"}" data-effect="${k}">${eff > 0 ? "+" : ""}${eff.toFixed(1)}%</span>` : "";
    return `<td class="${cell}" data-cell="${k}" ${c && k !== "tier" ? `data-edit="${k}" title="Doble clic para editar: cambia al personaje ${esc(x.p.main)} para todos los que lo usan"` : k === "tier" ? `title="La tierlist se cambia en Reglas"` : ""}>${c ? esc(k === "tier" ? c.tier : LABEL[c[k]] ?? c[k]) + fx : dash}</td>`;
  };
  const row = (x, pos) => {
    const v = std(x), shown = pending ? "…" : v === null ? dash : Math.round(v), t = total(x), shownTotal = pending ? "…" : t === null ? dash : Math.round(t), note = sub(x);
    return `<tr data-row="${esc(x.p.tag)}" data-href="#/player/${x.p.id}" class="cursor-pointer hover:bg-zinc-900">
      <td class="${cell} text-center font-display text-lg tabular-nums ${pos && pos <= 3 ? "text-ember" : "text-zinc-500"}">${pos ?? ""}</td>
      <td class="${cell}"><a href="#/player/${x.p.id}" class="font-medium hover:underline">${esc(x.p.tag)}</a>${note ? `<span class="block text-xs text-zinc-500">${esc(note)}</span>` : ""}</td>
      ${visible.map(([k]) => colCell(k, x)).join("")}
      <td class="${cell} text-right tabular-nums" data-cell="torneos">${x.n}</td>
      <td class="${cell} text-right tabular-nums" data-cell="sets">${pending ? "…" : x.sets}</td>
      <td class="${cell} text-right font-semibold tabular-nums" data-cell="standard">${shown}</td>
      <td class="${cell} text-right font-semibold tabular-nums" data-cell="total">${shownTotal}</td></tr>`;
  };
  const section = (t) => `<tr><th colspan="${span}" class="border border-zinc-800 bg-zinc-900 px-3 py-2 text-left text-xs font-medium text-zinc-400">${t}</th></tr>`;
  const message = (t) => `<tr><td colspan="${span}" class="${cell} text-center text-sm text-zinc-500">${t}</td></tr>`;
  const rows = shownRanked.map((x) => row(x, posOf.get(x) ?? null)).join("");
  if (!data.players.length) return `<p class="py-16 text-center text-sm text-zinc-500">Todavía no hay players. Pega abajo el link de su perfil de start.gg.</p>`;
  const chip = ([k, l]) => `<label class="relative flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${hidden.has(k) ? "border-zinc-800 text-zinc-500" : "border-ember/50 bg-ember/5 text-zinc-100"}">
    <span class="relative block h-4 w-7 shrink-0">
      <input type="checkbox" role="switch" class="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0" data-col="${k}" ${hidden.has(k) ? "" : "checked"}>
      <span class="block h-full w-full rounded-full bg-zinc-700 transition-colors peer-checked:bg-ember"></span>
      <span class="absolute left-0.5 top-0.5 size-3 rounded-full bg-white transition-transform peer-checked:translate-x-3"></span>
    </span>${l}</label>`;
  const th = (t, cls = "text-left", title = "", key = "") => {
    const on = key && key === sortKey, arrow = on ? (sortDir === "asc" ? " ▲" : " ▼") : "";
    return `<th class="${cell} ${cls} ${key ? "cursor-pointer select-none hover:text-white" : ""}" ${title ? `title="${esc(title)}"` : ""} ${key ? `data-sort="${key}" aria-sort="${on ? (sortDir === "asc" ? "ascending" : "descending") : "none"}" tabindex="0"` : ""}>${t}${arrow}</th>`;
  };
  return `<div class="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Columnas de la tabla"><span class="text-xs text-zinc-500">Columnas</span>${COLS.map(chip).join("")}</div>
    <div class="mt-4 overflow-x-auto rounded-md border border-zinc-700">
      <table id="ranking" class="w-full min-w-[640px] border-collapse text-sm">
        <thead class="bg-zinc-800 text-xs text-zinc-300"><tr>
          ${th("#", "w-10 text-center", "Posición oficial, por Total")}${th("Player", "text-left", "", "player")}${visible.map(([k, l]) => th(l, "text-left", "", k)).join("")}${th("Torneos", "text-right", "Torneos que cuentan en el periodo", "torneos")}${th("Sets", "text-right", "Sets que entran al rating en el periodo", "sets")}${th("Puntos estándar", "text-right text-ember", "Rating por sets estilo Schustats, en puntos propios de cada quien. El #1 del roster vale 5000", "standard")}${th("Total", "text-right", "Puntos estándar con los modificadores activos. Define la posición #", "total")}
        </tr></thead>
        <tbody id="ranked">${rows || message(`Nadie tiene ${min} ${min === 1 ? "torneo" : "torneos"} que cuenten con estos filtros. Amplía el periodo o baja el mínimo.`)}</tbody>
        ${rest.length ? `<tbody id="unranked">${section("Sin suficientes torneos en este periodo")}${rest.map((x) => row(x, null)).join("")}</tbody>` : ""}
        <tbody id="contenders">${section("Contendientes")}${shownContenders.length ? shownContenders.map((x) => row(x, null)).join("") : message("Agrega aquí abajo a alguien de fuera del roster para compararlo con el equipo.")}</tbody>
      </table>
    </div>
    ${setsFailed ? `<p class="mt-2 text-sm text-rose-400">No se pudieron leer los sets, por eso no hay Puntos estándar. Recarga la página.</p>` : ""}
    <details id="how" class="mt-4 rounded-md border border-zinc-800 p-3" ${howOpen ? "open" : ""}>
      <summary class="cursor-pointer text-sm text-zinc-300">¿Cómo se calcula Puntos estándar?</summary>
      <div class="mt-3 max-w-prose space-y-2 text-xs leading-relaxed text-zinc-400">
        <p>Es un rating por sets, parecido al de Schustats (modelo Bradley-Terry): cada set ganado o perdido cuenta según qué tan fuerte es el rival. Ganarle a alguien fuerte suma más que ganarle a alguien débil, y cuenta el récord directo contra cada quien.</p>
        <p>Los sets recientes pesan más (a un año pesan la mitad) y enfrentar a la misma persona más de 5 veces en el periodo pesa menos. Se necesitan al menos ${MIN_SETS} sets en el periodo. Cada player tiene sus propios puntos: el de más fuerza del roster vale 5000 y los demás son proporcionales a su fuerza (si alguien tiene la mitad de fuerza, tiene 2500).</p>
        <p><b class="text-zinc-300">Total</b> es Puntos estándar con ajustes muy ligeros, y es lo que ordena la tabla. Los resultados mandan; después pesan, en este orden, la honestidad (hasta ±5%), la tierlist del personaje (hasta unos −3% a +5%) y su dificultad (hasta −1.5% a +2.5%). Cada ajuste se aplica solo si su columna está activada, y el porcentaje aparece junto al dato. Los porcentajes se suman: −2.5% de honestidad y +2.5% de dificultad se cancelan. Personaje solo se muestra.</p>
        <p>Es una aproximación al método público de Schustats, no una copia exacta.</p>
      </div>
    </details>`;
}
function home() {
  return `<h1 class="mb-4 text-3xl font-semibold">Ranking de rendimiento</h1>
    ${period()}
    <div class="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
      <label class="flex items-center gap-2 text-sm text-zinc-400">Mínimo de torneos<input id="min-t" type="number" min="1" class="w-16" value="${Math.max(1, minTournaments)}"></label>
      ${sizeFilter()}
    </div>
    <div id="table-area">${tableArea()}</div>
    <div class="mt-12">${addForm()}</div>`;
}
// Solo se redibuja la tabla, para no borrar lo que se esté escribiendo en el resto de la página.
const refreshTable = () => { const el = $("#table-area"); if (el) el.innerHTML = tableArea(); else render(); };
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
      <a class="inline-flex items-center gap-2 text-sm text-zinc-400 underline" target="_blank" rel="noopener" href="https://www.start.gg/${esc(p.slug)}">${favicon("start.gg")}start.gg</a>
      ${p.supermajor_url ? `<a class="inline-flex items-center gap-2 text-sm text-zinc-400 underline" target="_blank" rel="noopener" href="${esc(p.supermajor_url)}">${favicon(hostOf(p.supermajor_url, "supermajor.gg"))}SuperMajor</a>` : ""}
      <button class="btn2 ml-auto" id="sync" data-id="${id}">Actualizar</button>
    </div>
    ${rosterControls(p)}
    <div class="mt-6">${period()}</div>
    <p class="mt-6 text-xs text-zinc-500">Puntos por torneo (promedio) <span id="points" class="ml-2 font-display text-4xl text-ember tabular-nums">${pts(pt)}</span></p>
    <dl class="mt-6 grid grid-cols-3 gap-4 border-y border-zinc-800 py-4">
      <div><dt class="text-xs text-zinc-500">Torneos que cuentan</dt><dd class="text-2xl tabular-nums">${rs.length}</dd></div>
      <div><dt class="text-xs text-zinc-500">SPR promedio</dt><dd class="text-2xl tabular-nums ${tone(s)}">${fmt(s)}</dd></div>
      <div><dt class="text-xs text-zinc-500">Mérito promedio</dt><dd class="text-2xl tabular-nums ${tone(m)}">${fmt(m)}</dd></div>
    </dl>
    ${glossary()}
    <form id="edit" data-id="${id}" class="mt-6 grid gap-3 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end">
      <label class="grid gap-1 text-xs text-zinc-500">${p.main_auto ? "Main (detectado en start.gg)" : "Main"}<select name="main">${charOptions(p.main, "Automático")}</select></label>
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

let openRival = null; // rival cuyo detalle de sets está abierto en el Head to Head
function paintRivals(id) {
  const box = $("#rivals");
  if (!box || Number(box.dataset.id) !== id) return;
  const st = setsCache.get(id);
  if (!st) return;
  const by = new Map();
  for (const s of st.sets) {
    if (!inRange(s) || (s.entrants ?? 0) < minEntrants) continue;
    let x = by.get(s.opponent_id);
    if (!x) by.set(s.opponent_id, x = { id: s.opponent_id, tag: s.opponent_tag, w: 0, l: 0, last: s.date, sets: [] });
    x.sets.push(s);
    if (s.excluded) continue; // excluido a mano: se ve en el detalle pero no cuenta
    s.won ? x.w++ : x.l++;
  }
  const all = [...by.values()].sort((a, b) => (b.w + b.l) - (a.w + a.l) || a.tag.localeCompare(b.tag, "es"));
  const hard = all.filter((x) => x.w + x.l >= 2 && x.l > x.w).sort((a, b) => (b.l - b.w) - (a.l - a.w) || b.l - a.l).slice(0, 5);
  const shown = all.filter((x) => x.tag.toLowerCase().includes(rivalQuery.toLowerCase())).slice(0, 50);
  const detail = (x) => `<div class="border-b border-zinc-800 bg-zinc-900/40 px-2 py-1 text-xs">${x.sets.map((s) => `<div class="flex items-center gap-3 py-1 ${s.excluded ? "text-zinc-600 line-through" : "text-zinc-400"}">
      <span class="w-24 shrink-0">${esc(s.date)}</span><span class="min-w-0 flex-1 truncate">${esc(s.score)}</span>
      <span class="${s.won ? "text-emerald-400" : "text-rose-400"}">${s.won ? "G" : "P"}</span>
      <button type="button" class="btn2" data-exclude="${esc(s.set_id)}" data-on="${s.excluded ? 0 : 1}" title="${s.excluded ? "Volver a contar este set" : "No contar este set (por ejemplo un DQ que start.gg no marca)"}">${s.excluded ? "Incluir" : "Excluir"}</button></div>`).join("")}</div>`;
  const row = (x, kind) => `<div class="flex cursor-pointer items-baseline gap-3 border-b border-zinc-800 py-2 text-sm hover:bg-zinc-900/40" data-${kind}="${esc(x.tag)}" data-rid="${esc(x.id)}">
    <span class="min-w-0 flex-1 truncate">${esc(x.tag)}</span>
    <span class="text-xs text-zinc-500">${esc(x.last)}</span>
    <span class="w-14 text-right tabular-nums ${x.w > x.l ? "text-emerald-400" : x.w < x.l ? "text-rose-400" : "text-zinc-400"}">${x.w} - ${x.l}</span></div>${kind === "h2h" && openRival === x.id ? detail(x) : ""}`;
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
    <div class="mt-3 flex flex-wrap items-center gap-2 text-sm text-zinc-400" id="char-sort">Ordenar por
      ${[["tier", "Tierlist"], ["honesty", "Honestidad"], ["difficulty", "Dificultad"], ["total", "Total"]].map(([k, t]) => `<button type="button" class="btn2" data-csort="${k}" data-label="${t}" aria-pressed="false">${t}</button>`).join("")}
      <span class="text-xs text-zinc-500">Otro clic en el mismo botón invierte el orden. Total = efecto neto de los 3 modificadores.</span></div>
    <div class="mt-3" id="chars">${Object.entries(data.rules.characters).map(([name, c]) => `<div class="grid grid-cols-2 items-center gap-2 border-b border-zinc-800 py-2 sm:grid-cols-[1fr_6rem_9rem_9rem_4.5rem]" data-character="${esc(name)}">
      <span class="col-span-2 flex items-center gap-2 text-sm sm:col-span-1">${icon(name, "size-8")}${esc(name)} <span class="text-xs text-zinc-500">flash ${esc(c.flash)}</span></span>
      ${select(name, "tier", c.tier)}${select(name, "difficulty", c.difficulty)}${select(name, "honesty", c.honesty)}<span class="text-right text-sm tabular-nums" data-total></span></div>`).join("")}</div>
    <div class="sticky bottom-0 mt-4 flex flex-wrap gap-2 border-t border-zinc-800 bg-zinc-950 py-3">
      <button class="btn" value="from_today">Guardar de hoy en adelante</button>
      <button class="btn2" value="all">Guardar y recalcular todo el historial</button>
    </div></form>`;
}

// Orden de los personajes en Reglas. Lee lo que hay en pantalla (también lo que aún no se guarda) y solo reordena las filas,
// así no se pierde ninguna edición. Mayor multiplicador = más beneficio; empates por nombre.
let charSort = "", charDir = "desc";
async function paintCharSort(key, reorder = true) {
  if (key && key === charSort) charDir = charDir === "desc" ? "asc" : "desc"; else if (key) charDir = "desc";
  const box = $("#chars");
  if (!box) return;
  const { LIGHT } = await import("./rating.js");
  if (key) charSort = key;
  const mult = {};
  document.querySelectorAll("[data-mult]").forEach((i) => (mult[i.dataset.mult] ??= {})[i.dataset.key] = Number(i.value));
  const rows = [...box.querySelectorAll("[data-character]")].map((row) => {
    const v = {};
    let total = 0;
    for (const g of Object.keys(LIGHT)) {
      v[g] = mult[g]?.[row.querySelector(`[data-field="${g}"]`).value] ?? 1;
      total += LIGHT[g] * (v[g] - 1);
    }
    v.total = Math.round(total * 1e6) / 1e6; // sin ruido de decimales, para que los empates se resuelvan por nombre
    const out = row.querySelector("[data-total]");
    out.textContent = `${total >= 0 ? "+" : ""}${(total * 100).toFixed(1)}%`;
    out.className = `text-right text-sm tabular-nums ${total > 0.0005 ? "text-emerald-400" : total < -0.0005 ? "text-red-400" : "text-zinc-400"}`;
    return { row, v, name: row.dataset.character };
  });
  if (charSort && reorder) rows.sort((a, b) => (charDir === "desc" ? b.v[charSort] - a.v[charSort] : a.v[charSort] - b.v[charSort]) || a.name.localeCompare(b.name));
  rows.forEach((r) => box.append(r.row));
  document.querySelectorAll("[data-csort]").forEach((b) => {
    const on = b.dataset.csort === charSort;
    b.setAttribute("aria-pressed", String(on));
    b.textContent = b.dataset.label + (on ? (charDir === "desc" ? " ▼" : " ▲") : "");
  });
}

function render() {
  const h = location.hash;
  const m = h.match(/^#\/player\/(\d+)$/);
  $("#view").innerHTML = h === "#/asistencia" ? attendancePage() : h === "#/reglas" ? rules() : m ? player(Number(m[1])) : home();
  if (m) hydratePlayer(Number(m[1]));
  if (h === "#/asistencia") loadAttendance();
  if (h === "#/reglas") { charSort = ""; charDir = "desc"; paintCharSort(); }
}
addEventListener("hashchange", () => { if (!data) return; render(); if (onHome()) loadAllSets(); });

function showPassword(on) {
  $("#password").type = on ? "text" : "password";
  $("#eye").setAttribute("aria-pressed", String(on));
  $("#eye").setAttribute("aria-label", on ? "Ocultar contraseña" : "Mostrar contraseña");
}
$("#eye").addEventListener("click", () => showPassword($("#password").type === "password"));

document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, btn = e.submitter;
  if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); }
  if (f.id === "login-form") {
    try { await api("/login", "POST", { password: $("#password").value }); $("#password").value = ""; showPassword(false); showSkeleton(); await load(); } catch (err) { showLogin(); toast(err.message); }
  } else if (f.id === "att-import") {
    await importAttendance();
  } else if (f.id === "att-config") {
    await saveAttConfig(f);
  } else if (f.id === "att-alias") {
    await saveAttAlias(f);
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
  if (btn) { btn.disabled = false; btn.removeAttribute("aria-busy"); }
});

document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "from") { from = t.value; render(); }
  if (t.id === "to") { to = t.value; render(); }
  if (t.dataset?.col) { t.checked ? hidden.delete(t.dataset.col) : hidden.add(t.dataset.col); refreshTable(); }
  if (t.matches?.("#rules [data-field], #rules [data-mult]")) paintCharSort(null, false); // el Total se actualiza al editar; el orden solo cambia al pulsar un botón, para que la fila no se mueva sola
  if (t.id === "koa-only") { koaOnly = t.checked; render(); }
  if (t.id === "min-t") { minTournaments = Math.max(1, Math.floor(Number(t.value)) || 1); render(); }
  if (t.id === "min") { minEntrants = Math.max(0, Number(t.value) || 0); render(); }
  const row = t.closest?.("[data-event]");
  if (row && (t.matches("[data-char]") || t.matches("[data-excluded]"))) {
    const id = location.hash.match(/\d+/)[0];
    act(() => api(`/results/${id}/${row.dataset.event}`, "PATCH", { character: row.querySelector("[data-char]").value, excluded: row.querySelector("[data-excluded]").checked }));
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "rival-search") { rivalQuery = e.target.value; paintRivals(Number($("#rivals").dataset.id)); }
  if (e.target.id !== "search") return;
  const q = e.target.value.trim().toLowerCase();
  document.querySelectorAll("[data-character]").forEach((r) => r.classList.toggle("hidden", !r.dataset.character.toLowerCase().includes(q)));
});
// Clic en un encabezado: ordena por esa columna; otro clic invierte. Texto A→Z primero, números de mayor a menor primero.
function sortTable(k) {
  if (sortKey === k) sortDir = sortDir === "asc" ? "desc" : "asc";
  else { sortKey = k; sortDir = ["player", "main"].includes(k) ? "asc" : "desc"; }
  refreshTable();
}
// Doble clic en Personaje, Honestidad o Dificultad: se edita ahí mismo. La tierlist se cambia solo en Reglas (se mueve poco, es anual).
// Personaje cambia el main del player; los otros dos cambian la regla de ese personaje (aplica a todos los que lo juegan, desde hoy).
let navTimer = null;
document.addEventListener("dblclick", (e) => {
  const td = e.target.closest("td[data-edit]");
  if (!td || td.querySelector("select")) return;
  clearTimeout(navTimer);
  const k = td.dataset.edit, id = Number(td.closest("tr[data-href]").dataset.href.split("/").pop());
  const p = data.players.find((x) => x.id === id);
  if (!p) return;
  const chars = Object.keys(data.rules.characters).sort((a, b) => a.localeCompare(b, "es"));
  const opts = k === "main" ? [["", "(automático)"], ...chars.map((c) => [c, c])]
    : Object.keys(data.rules.multipliers[k]).map((v) => [v, k === "tier" ? v : LABEL[v] ?? v]);
  const cur = k === "main" ? p.main ?? "" : data.rules.characters[p.main][k];
  td.innerHTML = `<select class="w-full" data-editing="${k}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === cur ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const sel = td.querySelector("select");
  sel.focus();
  sel.addEventListener("keydown", (ev) => { if (ev.key === "Escape") refreshTable(); });
  sel.addEventListener("blur", () => setTimeout(() => { if (sel.isConnected) refreshTable(); }, 150));
  sel.addEventListener("change", () => {
    if (k === "main") return act(() => api(`/players/${id}`, "PATCH", { main: sel.value, supermajor_url: p.supermajor_url }), `${p.tag}: personaje ${sel.value || "sin personaje"}`);
    const next = structuredClone(data.rules);
    next.characters[p.main][k] = sel.value;
    return act(() => api("/rules", "PUT", { rules: next, mode: "from_today" }), `${p.main}: ${k === "tier" ? "tierlist" : k === "honesty" ? "honestidad" : "dificultad"} ${sel.value} (aplica a todos los que juegan ${p.main})`);
  });
});
document.addEventListener("keydown", (e) => { const sh = e.target.closest?.("th[data-sort]"); if (sh && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); sortTable(sh.dataset.sort); } });
document.addEventListener("click", async (e) => {
  const cs = e.target.closest("[data-csort]");
  if (cs) { paintCharSort(cs.dataset.csort); return; }
  const ex = e.target.closest("[data-exclude]");
  if (ex) {
    const st = setsCache.get(Number($("#rivals")?.dataset.id)), on = ex.dataset.on === "1";
    try {
      await api(`/sets/${ex.dataset.exclude}/exclude`, on ? "POST" : "DELETE", on ? { reason: "excluido a mano desde el perfil" } : undefined);
      st?.sets.filter((s) => s.set_id === ex.dataset.exclude).forEach((s) => { s.excluded = on ? 1 : 0; });
      paintRivals(Number($("#rivals").dataset.id));
      loadAllSets(); // el ranking también cambia
      toast(on ? "Set excluido" : "Set incluido");
    } catch (err) { toast(`No se pudo: ${err.message}`); }
    return;
  }
  const rr = e.target.closest("[data-rid]");
  if (rr) { openRival = openRival === rr.dataset.rid ? null : rr.dataset.rid; paintRivals(Number($("#rivals").dataset.id)); return; }
  const sh = e.target.closest("th[data-sort]");
  if (sh) { sortTable(sh.dataset.sort); return; }
  const tr = e.target.closest("tr[data-href]");
  if (tr && !e.target.closest("a, select")) {
    // En las celdas editables se espera un instante: si llega un doble clic, se edita en vez de abrir el perfil.
    clearTimeout(navTimer);
    if (e.target.closest("[data-edit]")) navTimer = setTimeout(() => { location.hash = tr.dataset.href; }, 300);
    else location.hash = tr.dataset.href;
  }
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
  if (t.dataset.retry) { setsCache.delete(Number(t.dataset.retry)); loadSets(Number(t.dataset.retry)); }
  if (t.dataset.preset !== undefined) { from = t.dataset.preset ? monthsAgo(+t.dataset.preset) : ""; to = ""; render(); }
  if (t.id === "logout") { await api("/logout", "POST"); data = null; showLogin(); }
  if (t.id === "sync") { t.disabled = true; await act(() => api(`/players/${t.dataset.id}/sync`, "POST"), "Actualizado"); t.disabled = false; loadSets(Number(t.dataset.id), true); }
  if (t.id === "remove" && confirm("Se borran sus torneos y lo que haya editado el staff. ¿Seguimos?")) {
    await act(async () => { await api(`/players/${t.dataset.id}`, "DELETE"); setsCache.clear(); location.hash = "#/"; }, "Player eliminado");
  }
});

showSkeleton();
load().catch((e) => { showLogin(); if (e.message !== "Inicia sesión") toast(e.message); });
