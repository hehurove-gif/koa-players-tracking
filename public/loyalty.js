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
