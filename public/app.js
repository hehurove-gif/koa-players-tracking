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
let filling = false;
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
  fillPending();
}
async function act(fn, ok) {
  try { await fn(); await load(); if (ok) toast(ok); } catch (e) { toast(e.message); }
}

const fmt = (n, d = 1) => n === null ? "n/a" : (n > 0 ? "+" : "") + n.toFixed(d);
const tone = (n) => n === null || n === 0 ? "text-zinc-400" : n > 0 ? "text-emerald-400" : "text-rose-400";
const counts = (r) => r.spr !== null && !r.excluded && (r.entrants ?? 0) >= minEntrants;
const avg = (xs) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
const charOptions = (selected, empty) => `<option value="">${esc(empty)}</option>` +
  Object.keys(data.rules.characters).sort((a, b) => a.localeCompare(b, "es"))
    .map((c) => `<option ${c === selected ? "selected" : ""}>${esc(c)}</option>`).join("");
const sizeFilter = () => `<label class="flex items-center gap-2 text-sm text-zinc-400">Mínimo de entrants
  <input id="min" type="number" min="0" class="w-20" value="${minEntrants}"></label>`;

function home() {
  const rows = data.players.map((p) => {
    const rs = data.results.filter((r) => r.player_id === p.id && counts(r));
    const s = avg(rs.map((r) => r.spr)), m = avg(rs.map((r) => r.merit));
    return `<a href="#/player/${p.id}" class="grid grid-cols-[1fr_auto_auto_auto] items-center gap-4 border-b border-zinc-800 py-3 hover:bg-zinc-900">
      <span class="flex min-w-0 items-center gap-3">${icon(p.main, "size-10")}<span class="min-w-0"><span class="block truncate font-medium">${esc(p.tag)}</span><span class="block text-xs text-zinc-500">${esc(p.main || "Sin main")}${isPending(p) ? " · historial pendiente" : ""}</span></span></span>
      <span class="w-14 text-right text-sm text-zinc-400">${rs.length}</span>
      <span class="w-14 text-right tabular-nums ${tone(s)}">${fmt(s)}</span>
      <span class="w-14 text-right tabular-nums ${tone(m)}">${fmt(m)}</span></a>`;
  }).join("");
  return `<form id="add" class="flex flex-col gap-2 sm:flex-row">
      <input id="url" class="flex-1" placeholder="https://www.start.gg/user/..." required>
      <button class="btn">Agregar player</button></form>
    <div class="mt-8 flex justify-end">${sizeFilter()}</div>
    ${data.players.length ? `<div class="mt-2 grid grid-cols-[1fr_auto_auto_auto] gap-4 border-b border-zinc-700 pb-2 text-xs text-zinc-500">
      <span>Player</span><span class="w-14 text-right">Torneos</span><span class="w-14 text-right">SPR</span><span class="w-14 text-right">Mérito</span></div>${rows}`
    : `<p class="py-16 text-center text-sm text-zinc-500">Todavía no hay players. Pega arriba el link de su perfil de start.gg.</p>`}`;
}

function player(id) {
  const p = data.players.find((x) => x.id === id);
  if (!p) return `<p class="text-sm text-zinc-400">Ese player no existe.</p>`;
  const all = data.results.filter((r) => r.player_id === id), rs = all.filter(counts);
  const s = avg(rs.map((r) => r.spr)), m = avg(rs.map((r) => r.merit));
  const c = data.rules.characters[p.main];
  return `<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
      ${icon(p.main, "size-16")}
      <h1 class="text-3xl font-semibold">${esc(p.tag)}</h1>
      <a class="text-sm text-zinc-400 underline" target="_blank" rel="noopener" href="https://www.start.gg/${esc(p.slug)}">start.gg</a>
      ${p.supermajor_url ? `<a class="text-sm text-zinc-400 underline" target="_blank" rel="noopener" href="${esc(p.supermajor_url)}">SuperMajor</a>` : ""}
      <button class="btn2 ml-auto" id="sync" data-id="${id}">Actualizar</button>
    </div>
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
    <div class="mt-10 flex flex-wrap items-center justify-between gap-2"><h2 class="font-medium">Torneos</h2>${sizeFilter()}</div>
    ${all.length ? all.map((r) => `<div class="border-b border-zinc-800 py-4 ${counts(r) ? "" : "opacity-50"}" data-event="${esc(r.event_id)}">
      <div class="flex items-start gap-3 sm:gap-4">
        ${icon(r.used_character, "size-12")}
        <div class="min-w-0 flex-1">
          <a class="font-medium hover:underline" target="_blank" rel="noopener" href="https://www.start.gg/${esc(r.event_slug)}">${esc(r.tournament)}</a>
          <p class="text-xs text-zinc-500">${esc(r.date)} · ${esc(r.event_name)} · ${r.entrants ?? "?"} entrants</p>
          <p class="mt-1 text-sm text-zinc-300">Seed ${r.seed ?? "?"}, quedó ${r.placement}°${r.disqualified ? " (DQ, no cuenta)" : ""}${!r.seed ? " (sin seed, no cuenta)" : ""}</p>
        </div>
        <div class="text-right tabular-nums"><p class="${tone(r.spr)}">SPR ${fmt(r.spr, 0)}</p><p class="text-sm ${tone(r.merit)}">Mérito ${fmt(r.merit)}</p><p class="text-xs text-zinc-500">×${r.multiplier.toFixed(2)}</p></div>
      </div>
      <div class="mt-2 flex flex-wrap items-center gap-3">
        <select data-char aria-label="Personaje en este torneo">${charOptions(r.character, p.main ? `Main (${p.main})` : "Sin personaje")}</select>
        <label class="flex items-center gap-2 text-xs text-zinc-400"><input data-excluded type="checkbox" ${r.excluded ? "checked" : ""}> Seed no confiable</label>
      </div></div>`).join("")
    : `<p class="py-10 text-center text-sm text-zinc-500">start.gg no tiene torneos terminados de singles de Ultimate para este perfil.</p>`}
    <button class="mt-12 text-xs text-zinc-500 hover:text-rose-400" id="remove" data-id="${id}">Quitar a ${esc(p.tag)} del tracker</button>`;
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
    await act(async () => { const r = await api("/players", "POST", { url: $("#url").value }); location.hash = `#/player/${r.id}`; }, "Player agregado");
  } else if (f.id === "edit") {
    await act(() => api(`/players/${f.dataset.id}`, "PATCH", { main: f.main.value, supermajor_url: f.supermajor_url.value }), "Guardado");
  } else if (f.id === "rules") {
    const mode = btn?.value === "all" ? "all" : "from_today";
    if (mode === "from_today" || confirm("Esto recalcula el mérito de todos los torneos pasados y borra las versiones anteriores de las reglas. ¿Seguimos?")) {
      const next = structuredClone(data.rules);
      f.querySelectorAll("[data-mult]").forEach((i) => next.multipliers[i.dataset.mult][i.dataset.key] = Number(i.value));
      f.querySelectorAll("[data-character]").forEach((row) => row.querySelectorAll("[data-field]").forEach((s) => next.characters[row.dataset.character][s.dataset.field] = s.value));
      await act(() => api("/rules", "PUT", { rules: next, mode }), "Reglas guardadas");
    }
  }
  if (btn) btn.disabled = false;
});

document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "min") { minEntrants = Math.max(0, Number(t.value) || 0); render(); }
  const row = t.closest?.("[data-event]");
  if (row && (t.matches("[data-char]") || t.matches("[data-excluded]"))) {
    const id = location.hash.match(/\d+/)[0];
    act(() => api(`/results/${id}/${row.dataset.event}`, "PATCH", { character: row.querySelector("[data-char]").value, excluded: row.querySelector("[data-excluded]").checked }));
  }
});
document.addEventListener("input", (e) => {
  if (e.target.id !== "search") return;
  const q = e.target.value.trim().toLowerCase();
  document.querySelectorAll("[data-character]").forEach((r) => r.classList.toggle("hidden", !r.dataset.character.toLowerCase().includes(q)));
});
document.addEventListener("click", async (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.id === "logout") { await api("/logout", "POST"); data = null; showLogin(); }
  if (t.id === "sync") { t.disabled = true; await act(() => api(`/players/${t.dataset.id}/sync`, "POST"), "Actualizado"); t.disabled = false; }
  if (t.id === "remove" && confirm("Se borran sus torneos y lo que haya editado el staff. ¿Seguimos?")) {
    await act(async () => { await api(`/players/${t.dataset.id}`, "DELETE"); location.hash = "#/"; }, "Player eliminado");
  }
});

load().catch((e) => { showLogin(); if (e.message !== "Inicia sesión") toast(e.message); });
