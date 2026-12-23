import { Hono } from "hono";
import { personKey } from "../public/loyalty.js";

type Env = { DB: D1Database };
const MAX_ATTENDEES = 1000;
const text = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Asistencia a torneos (export CSV de start.gg). Las rutas van detrás de la sesión, igual que el resto de /api. */
export const attendance = new Hono<{ Bindings: Env }>();

attendance.get("/", async (c) => {
  const [events, rows] = await Promise.all([
    c.env.DB.prepare(`SELECT id, name, date FROM att_events ORDER BY date DESC, id DESC`).all(),
    c.env.DB.prepare(`SELECT event_id, person, tag, referrer, attended FROM attendance`).all(),
  ]);
  return c.json({ events: events.results, rows: rows.results });
});

// Importar un torneo. Volver a subir el mismo nombre y fecha lo reemplaza, sin duplicar.
attendance.post("/", async (c) => {
  const b = await c.req.json<{ name?: string; date?: string; attendees?: { tag?: string; referrer?: string }[] }>().catch(() => ({} as Record<string, never>));
  const name = text(b.name, 120), date = String(b.date ?? "");
  if (!name) return c.json({ error: "Falta el nombre del torneo" }, 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date + "T00:00:00Z").toJSON()?.slice(0, 10) !== date) return c.json({ error: "Falta la fecha del torneo" }, 400);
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
