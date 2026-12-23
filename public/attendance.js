// Sección "Asistencia": importar el export de asistentes de start.gg y ver quién vuelve. Usa los helpers de app.js.
let att = null, attLib = null, attFile = null, attOpen = null, attQuery = "";

const attCell = "border border-zinc-800 px-3 py-2";
const attTable = (id, head, body) => `<div class="mt-3 overflow-x-auto rounded-md border border-zinc-700"><table id="${id}" class="w-full min-w-[520px] border-collapse text-sm">
  <thead class="bg-zinc-800 text-xs text-zinc-300"><tr>${head.map(([t, cls = "text-left"]) => `<th class="${attCell} ${cls}">${t}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;

function attendancePage() {
  return `<h1 class="mb-2 text-3xl font-semibold">Asistencia</h1>
    <p class="max-w-prose text-sm text-zinc-400">Quién va a los torneos y quién vuelve. Sube el CSV de asistentes de start.gg (en el admin del torneo: Attendees, Export). El archivo se lee en tu navegador: solo se guardan el gamertag y la respuesta de referido.</p>
    <form id="att-import" class="mt-6 grid gap-3 rounded-md border border-zinc-800 p-4 sm:grid-cols-[1fr_10rem]">
      <label class="grid gap-1 text-xs text-zinc-500 sm:col-span-2">Archivo CSV<input id="att-file" type="file" accept=".csv,text/csv" class="min-w-0"></label>
      <div id="att-preview" class="hidden gap-3 sm:col-span-2 sm:grid-cols-[1fr_10rem]"></div>
    </form>
    <div id="att-data">${att ? attData() : `<p class="mt-8 text-sm text-zinc-500" role="status">Cargando asistencia...</p>`}</div>`;
}

async function loadAttendance() {
  try {
    [att, attLib] = await Promise.all([api("/attendance"), import("./loyalty.js")]);
    paintAttendance();
  } catch (e) {
    const box = $("#att-data");
    if (box) box.innerHTML = `<p class="mt-8 text-sm text-rose-400">No se pudo leer la asistencia: ${esc(e.message)}</p>`;
  }
}
function paintAttendance() {
  const box = $("#att-data");
  if (!box) return;
  const focused = document.activeElement?.id === "att-search";
  box.innerHTML = attData();
  if (focused) { const i = $("#att-search"); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}

/** Una fila por persona: a cuántos torneos fue, cuántos seguidos lleva y cuándo fue la última vez. */
function attPeople() {
  const order = att.events.map((e) => e.id); // del más reciente al más antiguo
  const date = new Map(att.events.map((e) => [e.id, e.date]));
  const people = new Map();
  for (const r of att.rows) {
    if (!r.attended) continue;
    let p = people.get(r.person);
    if (!p) people.set(r.person, p = { person: r.person, tag: r.tag, last: "", events: new Set() });
    p.events.add(r.event_id);
    if (date.get(r.event_id) >= p.last) { p.last = date.get(r.event_id); p.tag = r.tag; }
  }
  return [...people.values()].map((p) => {
    let streak = 0;
    while (streak < order.length && p.events.has(order[streak])) streak++;
    return { ...p, n: p.events.size, streak };
  }).sort((a, b) => b.n - a.n || b.last.localeCompare(a.last) || a.tag.localeCompare(b.tag, "es"));
}

function attData() {
  if (!att.events.length) return `<p class="py-12 text-center text-sm text-zinc-500">Todavía no hay torneos. Sube el primer CSV; conviene empezar por los más antiguos.</p>`;
  const people = attPeople(), total = att.events.length;
  const shown = people.filter((p) => p.tag.toLowerCase().includes(attQuery.toLowerCase()));
  const stat = (label, v, id) => `<div><dt class="text-xs text-zinc-500">${label}</dt><dd id="${id}" class="text-2xl tabular-nums">${v}</dd></div>`;
  const rows = shown.map((p) => `<tr data-person="${esc(p.tag)}">
      <td class="${attCell} font-medium">${esc(p.tag)}</td>
      <td class="${attCell} text-right tabular-nums" data-cell="n">${p.n} de ${total}</td>
      <td class="${attCell} text-right tabular-nums" data-cell="streak">${p.streak}</td>
      <td class="${attCell} text-right tabular-nums" data-cell="last">${esc(p.last)}</td></tr>`).join("");
  const events = att.events.map((e) => {
    const list = att.rows.filter((r) => r.event_id === e.id).sort((a, b) => a.tag.localeCompare(b.tag, "es"));
    const went = list.filter((r) => r.attended).length;
    return `<div class="border-b border-zinc-800 py-3" data-att-event="${e.id}">
      <div class="flex flex-wrap items-center gap-3 text-sm"><span class="min-w-0 flex-1"><span class="font-medium">${esc(e.name)}</span> <span class="text-zinc-500">${esc(e.date)} · ${went} de ${list.length} asistieron</span></span>
        <button type="button" class="btn2" data-att-open="${e.id}" aria-expanded="${attOpen === e.id}">${attOpen === e.id ? "Ocultar" : "Ver inscritos"}</button>
        <button type="button" class="btn2" data-att-delete="${e.id}">Borrar</button></div>
      ${attOpen === e.id ? `<div class="mt-3 grid gap-1 sm:grid-cols-3">${list.map((r) => `<label class="flex items-center gap-2 text-sm ${r.attended ? "text-zinc-300" : "text-zinc-500 line-through"}">
        <input type="checkbox" data-att-went="${esc(r.person)}" ${r.attended ? "checked" : ""}> <span class="min-w-0 truncate">${esc(r.tag)}</span></label>`).join("")}</div>` : ""}</div>`;
  }).join("");
  return `<dl class="mt-8 grid grid-cols-3 gap-4 border-y border-zinc-800 py-4">
      ${stat("Torneos", total, "att-total")}${stat("Personas", people.length, "att-people")}${stat("Han vuelto", people.filter((p) => p.n > 1).length, "att-back")}</dl>
    <div class="mt-8 flex flex-wrap items-center justify-between gap-2"><h2 class="font-medium">Personas</h2>
      <input id="att-search" class="w-full sm:w-56" placeholder="Buscar persona" value="${esc(attQuery)}"></div>
    ${attTable("att-table", [["Gamertag"], ["Torneos", "text-right"], ["Seguidos", "text-right"], ["Última vez", "text-right"]], rows || `<tr><td colspan="4" class="${attCell} text-center text-zinc-500">Nadie con ese nombre.</td></tr>`)}
    <h2 class="mt-10 font-medium">Torneos importados</h2>${events}`;
}

// ---- Importar
async function readCsv(file) {
  const buf = await file.arrayBuffer();
  // Si Excel lo volvió a guardar, puede no venir en UTF-8.
  let content;
  try { content = new TextDecoder("utf-8", { fatal: true }).decode(buf); }
  catch { content = new TextDecoder("windows-1252").decode(buf); }
  return Papa.parse(content.replace(/^\uFEFF/, ""), { header: true, skipEmptyLines: "greedy" });
}
async function pickFile(input) {
  const box = $("#att-preview"), file = input.files[0];
  attFile = null;
  box.classList.add("hidden");
  box.classList.remove("grid");
  if (!file) return;
  if (!/\.csv$/i.test(file.name)) return toast("Sube el .csv de start.gg. Si lo abriste en Excel, guárdalo como CSV");
  attLib ??= await import("./loyalty.js");
  const parsed = await readCsv(file), headers = parsed.meta.fields ?? [];
  if (!parsed.data.length || !headers.length) return toast("El archivo viene vacío");
  attFile = { rows: parsed.data, headers };
  const cols = attLib.detectColumns(headers);
  const select = (id, value, empty) => `<select id="${id}" class="min-w-0"><option value="">${empty}</option>${headers.map((h) => `<option value="${esc(h)}" ${h === value ? "selected" : ""}>${esc(h)}</option>`).join("")}</select>`;
  box.innerHTML = `<label class="grid gap-1 text-xs text-zinc-500">Nombre del torneo<input id="att-name" maxlength="120" required value="${esc(file.name.replace(/\.csv$/i, ""))}"></label>
    <label class="grid gap-1 text-xs text-zinc-500">Fecha<input id="att-date" type="date" required class="min-w-0"></label>
    <label class="grid gap-1 text-xs text-zinc-500">Columna del gamertag${select("att-col-tag", cols.tag, "Elige una")}</label>
    <label class="grid gap-1 text-xs text-zinc-500">Columna de referido${select("att-col-ref", cols.referrer, "No hay")}</label>
    <p id="att-summary" class="text-sm text-zinc-300 sm:col-span-2" role="status"></p>
    <button class="btn justify-self-start">Importar torneo</button>`;
  box.classList.remove("hidden");
  box.classList.add("grid");
  summarize();
}
const attChosen = () => attLib.toAttendees(attFile.rows, { tag: $("#att-col-tag").value, referrer: $("#att-col-ref").value });
function summarize() {
  const list = attChosen();
  $("#att-summary").textContent = list.length
    ? `${list.length} personas, ${list.filter((a) => a.referrer).length} con respuesta de referido. Ejemplo: ${list.slice(0, 3).map((a) => a.tag).join(", ")}`
    : "Elige la columna del gamertag.";
}
async function importAttendance() {
  if (!attFile) return toast("Elige primero el archivo CSV");
  try {
    const r = await api("/attendance", "POST", { name: $("#att-name").value, date: $("#att-date").value, attendees: attChosen() });
    attFile = null;
    render();
    await loadAttendance();
    toast(`Torneo importado: ${r.count} personas`);
  } catch (e) { toast(e.message); }
}
async function attAct(fn, ok) {
  try { await fn(); await loadAttendance(); if (ok) toast(ok); } catch (e) { toast(e.message); }
}

document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "att-file") pickFile(t).catch((err) => toast(`No se pudo leer: ${err.message}`));
  if (t.id === "att-col-tag" || t.id === "att-col-ref") summarize();
  if (t.dataset?.attWent !== undefined) {
    const id = t.closest("[data-att-event]").dataset.attEvent;
    attAct(() => api(`/attendance/${id}`, "PATCH", { person: t.dataset.attWent, attended: t.checked }));
  }
});
document.addEventListener("input", (e) => { if (e.target.id === "att-search") { attQuery = e.target.value; paintAttendance(); } });
document.addEventListener("click", (e) => {
  const open = e.target.closest("[data-att-open]");
  if (open) { const id = Number(open.dataset.attOpen); attOpen = attOpen === id ? null : id; paintAttendance(); return; }
  const del = e.target.closest("[data-att-delete]");
  if (del && confirm("Se borra este torneo y su asistencia. ¿Seguimos?")) attAct(() => api(`/attendance/${del.dataset.attDelete}`, "DELETE"), "Torneo borrado");
});
