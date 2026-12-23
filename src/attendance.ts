import { Hono } from "hono";
import { DEFAULTS, personKey } from "../public/loyalty.js";

type Env = { DB: D1Database };
const MAX_ATTENDEES = 1000;
const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const validDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(d + "T00:00:00Z").toJSON()?.slice(0, 10) === d;

/** Asistencia a torneos (export CSV de start.gg). Las rutas van detrás de la sesión, igual que el resto de /api. */
export const attendance = new Hono<{ Bindings: Env }>();

attendance.get("/", async (c) => {
  const [events, rows, aliases, meta] = await Promise.all([
    c.env.DB.prepare(`SELECT id, name, date FROM att_events ORDER BY date DESC, id DESC`).all(),
    c.env.DB.prepare(`SELECT event_id, person, tag, referrer, attended FROM attendance`).all(),
    c.env.DB.prepare(`SELECT alias, person FROM att_alias ORDER BY alias`).all(),
    c.env.DB.prepare(`SELECT key, value FROM meta WHERE key LIKE 'loyalty_%'`).all<{ key: string; value: number }>(),
  ]);
  const saved = new Map(meta.results.map((m) => [m.key.slice("loyalty_".length), m.value]));
  // Las fechas de la temporada se guardan como AAAAMMDD; 0 = sin fecha.
  const date = (n = 0) => n ? String(n).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3") : "";
  return c.json({
    events: events.results, rows: rows.results, aliases: aliases.results,
    config: Object.fromEntries(Object.entries(DEFAULTS).map(([k, v]) => [k, saved.get(k) ?? v])),
    season: { from: date(saved.get("from")), to: date(saved.get("to")) },
  });
});

// Importar un torneo. Volver a subir el mismo nombre y fecha lo reemplaza, sin duplicar.
attendance.post("/", async (c) => {
  const b = await c.req.json<{ name?: string; date?: string; attendees?: { tag?: string; referrer?: string }[] }>().catch(() => ({} as Record<string, never>));
  const name = text(b.name, 120), date = String(b.date ?? "");
  if (!name) return c.json({ error: "Falta el nombre del torneo" }, 400);
  if (!validDate(date)) return c.json({ error: "Falta la fecha del torneo" }, 400);
  if (!Array.isArray(b.attendees) || b.attendees.length > MAX_ATTENDEES) return c.json({ error: `El archivo debe traer entre 1 y ${MAX_ATTENDEES} personas` }, 400);
  const people = new Map<string, { tag: string; referrer: string }>();
  for (const a of b.attendees) {
    const tag = text(a?.tag, 60), key = personKey(tag);
    if (key) people.set(key, { tag, referrer: text(a?.referrer, 60) });
  }
  if (!people.size) return c.json({ error: "No se encontró ningún gamertag en el archivo" }, 400);
  const db = c.env.DB;
  const ev = await db.prepare(`INSERT INTO att_events (name, date) VALUES (?1, ?2) ON CONFLICT (name, date) DO UPDATE SET name = ?1 RETURNING id`).bind(name, date).first<{ id: number }>();
  const stmt = db.prepare(`INSERT INTO attendance (event_id, person, tag, referrer) VALUES (?1,?2,?3,?4)`);
  await db.batch([
    db.prepare(`DELETE FROM attendance WHERE event_id = ?`).bind(ev!.id),
    ...[...people].map(([key, p]) => stmt.bind(ev!.id, key, p.tag, p.referrer)),
  ]);
  return c.json({ id: ev!.id, count: people.size });
});

// El export no dice quién llegó: el staff desmarca a quien se inscribió y no asistió.
attendance.patch("/:event", async (c) => {
  const b = await c.req.json<{ person?: string; attended?: boolean }>();
  if (typeof b.attended !== "boolean") return c.json({ error: "Falta indicar si asistió" }, 400);
  const res = await c.env.DB.prepare(`UPDATE attendance SET attended = ?1 WHERE event_id = ?2 AND person = ?3`)
    .bind(b.attended ? 1 : 0, c.req.param("event"), String(b.person ?? "")).run();
  return res.meta.changes ? c.json({ ok: true }) : c.json({ error: "No existe esa inscripción" }, 404);
});

attendance.delete("/:event", async (c) => {
  const id = c.req.param("event");
  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM attendance WHERE event_id = ?`).bind(id),
    c.env.DB.prepare(`DELETE FROM att_events WHERE id = ?`).bind(id),
  ]);
  return c.json({ ok: true });
});


// Valores de los puntos y fechas de la temporada.
attendance.put("/config", async (c) => {
  const b = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>));
  const values: [string, number][] = [];
  for (const k of Object.keys(DEFAULTS)) {
    const v = b[k];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 1000) return c.json({ error: "Los puntos van de 0 a 1000, sin decimales" }, 400);
    values.push([k, v]);
  }
  const from = String(b.from ?? ""), to = String(b.to ?? "");
  if ((from && !validDate(from)) || (to && !validDate(to)) || (from && to && from > to)) return c.json({ error: "Revisa las fechas de la temporada" }, 400);
  values.push(["from", Number(from.replaceAll("-", ""))], ["to", Number(to.replaceAll("-", ""))]);
  const stmt = c.env.DB.prepare(`INSERT OR REPLACE INTO meta VALUES (?1, ?2)`);
  await c.env.DB.batch(values.map(([k, v]) => stmt.bind("loyalty_" + k, v)));
  return c.json({ ok: true });
});

// Unir dos nombres de la misma persona (cambió de gamertag, o el cuestionario usa un apodo). Se puede deshacer.
attendance.post("/alias", async (c) => {
  const b = await c.req.json<{ alias?: string; person?: string }>().catch(() => ({} as Record<string, never>));
  const alias = personKey(b.alias), person = personKey(b.person);
  if (!alias || !person || alias === person) return c.json({ error: "Elige dos nombres distintos" }, 400);
  const db = c.env.DB;
  // Sin cadenas: si el destino ya apuntaba a otro, se usa ese; y lo que apuntaba a este alias se mueve con él.
  const target = (await db.prepare(`SELECT person FROM att_alias WHERE alias = ?`).bind(person).first<{ person: string }>())?.person ?? person;
  if (target === alias) return c.json({ error: "Esos nombres ya están unidos al revés" }, 409);
  await db.batch([
    db.prepare(`UPDATE att_alias SET person = ?1 WHERE person = ?2`).bind(target, alias),
    db.prepare(`INSERT OR REPLACE INTO att_alias VALUES (?1, ?2)`).bind(alias, target),
  ]);
  return c.json({ ok: true });
});
attendance.delete("/alias/:alias", async (c) => {
  await c.env.DB.prepare(`DELETE FROM att_alias WHERE alias = ?`).bind(c.req.param("alias")).run();
  return c.json({ ok: true });
});
