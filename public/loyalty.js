// Asistencia a torneos: lectura del export de asistentes de start.gg. Funciones puras, sin DOM (se prueban con vitest).

/** Con qué se reconoce a la misma persona entre torneos: su gamertag sin acentos, mayúsculas ni espacios de más. */
export const personKey = (tag) => String(tag ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const PATTERNS = {
  tag: [/^gamer ?tag$/i, /^short gamer ?tag$/i, /gamer ?tag/i, /^tag$/i],
  referrer: [/referid/i, /referr/i, /invit/i, /qui[eé]n te/i],
};
/** Adivina qué columna es cuál; el staff puede cambiarlo antes de guardar. "" = no encontrada. */
export function detectColumns(headers) {
  const find = (list) => list.map((re) => headers.find((h) => re.test(h.trim()))).find(Boolean) ?? "";
  return { tag: find(PATTERNS.tag), referrer: find(PATTERNS.referrer) };
}

/** De las filas del CSV solo salen el tag y la respuesta de referido: correos, nombres y pagos nunca se envían. */
export function toAttendees(rows, cols) {
  const out = new Map();
  for (const row of rows) {
    const tag = String(row[cols.tag] ?? "").replace(/\s+/g, " ").trim();
    const key = personKey(tag);
    if (!key) continue;
    const referrer = String((cols.referrer && row[cols.referrer]) || "").trim();
    if (!out.has(key) || referrer) out.set(key, { tag, referrer });
  }
  return [...out.values()];
}

// ---- Fidelidad
// Valores provisionales: el staff los cambia desde la sección Asistencia.
export const DEFAULTS = { attend: 10, back: 5, vote: 5, invite: 3 };
// Respuestas que no son una persona.
const NOBODY = /^(ningun[oa]?\b|redes|nadie\b|no\b|n\/a$|-+$)/;

/**
 * Puntos de fidelidad y de comunidad.
 * Asistente: `attend` por torneo; desde la segunda vez que viene, además `back`.
 * Referido: `vote` cada vez que alguien lo elige en la inscripción; quien fue elegido la PRIMERA vez que la persona vino
 * (su invitador) recibe además `invite` cada vez que esa persona vuelve. Elegirse a uno mismo no cuenta.
 * El historial completo decide quién es nuevo; `from` y `to` solo deciden qué se suma.
 */
export function loyalty(events, rows, aliases, cfg = DEFAULTS, { from = "", to = "" } = {}) {
  const alias = new Map(aliases.map((a) => [a.alias, a.person]));
  const who = (key) => alias.get(key) ?? key;
  const ordered = [...events].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  const byEvent = new Map(ordered.map((e) => [e.id, new Map()]));
  for (const r of rows) {
    if (!r.attended) continue;
    const list = byEvent.get(r.event_id), key = who(r.person);
    // Dos nombres unidos en el mismo torneo cuentan una sola vez.
    if (list && (!list.has(key) || r.referrer)) list.set(key, r);
  }
  const people = new Map(), community = new Map(), inviter = new Map(), seen = new Set();
  let total = 0;
  const friend = (key, name) => {
    if (!community.has(key)) community.set(key, { person: key, tag: name, votes: 0, invited: new Set(), returns: 0, points: 0 });
    return community.get(key);
  };
  for (const e of ordered) {
    const counts = (!from || e.date >= from) && (!to || e.date <= to);
    if (counts) total++;
    for (const [key, r] of byEvent.get(e.id)) {
      const first = !seen.has(key);
      seen.add(key);
      const refKey = who(personKey(r.referrer));
      const chosen = refKey && !NOBODY.test(refKey) && refKey !== key ? refKey : "";
      if (first && chosen) inviter.set(key, { key: chosen, name: r.referrer });
      if (!counts) continue;
      let p = people.get(key);
      if (!p) people.set(key, p = { person: key, tag: r.tag, last: "", n: 0, points: 0, events: new Set() });
      p.n++; p.events.add(e.id); p.last = e.date; p.tag = r.tag;
      p.points += cfg.attend + (first ? 0 : cfg.back);
      if (chosen) {
        const c = friend(chosen, r.referrer);
        c.votes++; c.points += cfg.vote;
        if (first) c.invited.add(key);
      }
      const inv = first ? null : inviter.get(key);
      if (inv) {
        const c = friend(inv.key, inv.name);
        c.returns++; c.points += cfg.invite; c.invited.add(key);
      }
    }
  }
  const inPeriod = ordered.filter((e) => (!from || e.date >= from) && (!to || e.date <= to)).reverse();
  for (const p of people.values()) {
    p.streak = 0;
    while (p.streak < inPeriod.length && p.events.has(inPeriod[p.streak].id)) p.streak++;
  }
  // Si la persona elegida también asiste, se muestra con su gamertag más reciente.
  for (const c of community.values()) c.tag = people.get(c.person)?.tag ?? c.tag;
  const rank = (a, b) => b.points - a.points || (b.n ?? b.votes) - (a.n ?? a.votes) || a.tag.localeCompare(b.tag, "es");
  return { total, people: [...people.values()].sort(rank), community: [...community.values()].map((c) => ({ ...c, invited: c.invited.size })).sort(rank) };
}
