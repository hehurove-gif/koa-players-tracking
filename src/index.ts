import { Hono, type Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { attendance } from "./attendance";
import { ensureSchema, getRulesets, saveResults, syncEventMeta, syncKoaEvents, syncSets } from "./db";
import { merit, mexicoDate, multiplier, points, rulesFor, spr, type Rules } from "./scoring";
import { fetchMain, fetchPlayerId, fetchResults, findUser, parseUserSlug, ULTIMATE, SINGLES, type Fetcher } from "./startgg";

type Env = { DB: D1Database; ASSETS: Fetcher_; BASE_PATH?: string; STARTGG_OWNER_ID?: string; STAFF_PASSWORD?: string; STARTGG_TOKEN?: string; STARTGG_URL?: string };
type Fetcher_ = { fetch: (request: Request) => Promise<Response> };
/** Ruta con la que se publica dentro de la web de KOA eSports. En workers.dev y en local también funciona en la raíz. */
const BASE = "/esports/tracker";
const fetcher = (env: Env): Fetcher => (url, init) => fetch(env.STARTGG_URL || url, init);
const FULL_PAGES = 30;
const SESSION_DAYS = 30;

const app = new Hono<{ Bindings: Env }>();

const isPending = (p: PlayerRow) => p.startgg_user_id.startsWith("pending:");

/** Sincroniza un player. Si viene del roster y aún no tiene ID, lo resuelve y baja todo su historial. */
async function syncPlayer(env: Env & { STARTGG_TOKEN: string }, p: PlayerRow, pages: number) {
  const f = fetcher(env);
  const userId = isPending(p) ? (await findUser(env.STARTGG_TOKEN, p.slug, f)).id : p.startgg_user_id;
  const rows = await fetchResults(env.STARTGG_TOKEN, userId, isPending(p) ? FULL_PAGES : pages, f);
  await saveResults(env.DB, p.id, rows);
  // El ID se guarda al final: si algo falló antes, sigue pendiente y se reintenta completo.
  if (isPending(p)) await env.DB.prepare(`UPDATE players SET startgg_user_id = ? WHERE id = ?`).bind(userId, p.id).run();
  await syncMain(env, p.id, userId);
}

/** Pone el main detectado en start.gg. Nunca pisa uno que puso el staff (main_auto = 0). Si falla, no detiene la sincronización. */
async function syncMain(env: Env & { STARTGG_TOKEN: string }, id: number, userId: string) {
  try {
    const p = await env.DB.prepare(`SELECT main, main_auto FROM players WHERE id = ?`).bind(id).first<{ main: string | null; main_auto: number }>();
    if (!p || (p.main && !p.main_auto)) return;
    const rules = rulesFor(await getRulesets(env.DB), mexicoDate(Date.now() / 1000));
    const main = await fetchMain(env.STARTGG_TOKEN, userId, Object.keys(rules.characters), fetcher(env));
    if (main) await env.DB.prepare(`UPDATE players SET main = ?1, main_auto = 1 WHERE id = ?2 AND (main IS NULL OR main_auto = 1)`).bind(main, id).run();
  } catch (e) { console.error(`main de ${id}: ${(e as Error).message}`); }
}

async function sign(secret: string, value: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(value));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
// Al copiar y pegar se cuelan espacios, saltos de línea o caracteres invisibles (p. ej. U+200B) que no se ven en el campo.
const clean = (s: string) => s.replace(/\p{Cf}/gu, "").trim();
const fail = (c: Context, status: 400 | 401 | 404 | 409 | 502 | 503, error: string) => c.json({ error }, status);

app.post("/api/login", async (c) => {
  const secret = c.env.STAFF_PASSWORD;
  if (!secret) return fail(c, 503, "Falta configurar el secret STAFF_PASSWORD");
  const { password } = await c.req.json<{ password?: string }>().catch(() => ({ password: "" }));
  if (!same(await sign(secret, clean(String(password ?? ""))), await sign(secret, clean(secret)))) return fail(c, 401, "Contraseña incorrecta");
  const exp = String(Date.now() + SESSION_DAYS * 864e5);
  setCookie(c, "session", `${exp}.${await sign(secret, "session:" + exp)}`, {
    httpOnly: true, secure: new URL(c.req.url).protocol === "https:", sameSite: "Strict", path: c.env.BASE_PATH || "/", maxAge: SESSION_DAYS * 86400,
  });
  return c.json({ ok: true });
});
app.post("/api/logout", (c) => { deleteCookie(c, "session", { path: c.env.BASE_PATH || "/" }); return c.json({ ok: true }); });

app.use("/api/*", async (c, next) => {
  const secret = c.env.STAFF_PASSWORD;
  if (!secret) return fail(c, 503, "Falta configurar el secret STAFF_PASSWORD");
  const [exp, mac] = (getCookie(c, "session") ?? "").split(".");
  if (!exp || !mac || !(Number(exp) > Date.now()) || !same(mac, await sign(secret, "session:" + exp))) return fail(c, 401, "Inicia sesión");
  await ensureSchema(c.env.DB);
  await next();
});

app.route("/api/attendance", attendance);

type PlayerRow = { id: number; startgg_user_id: string; slug: string; tag: string; supermajor_url: string | null; main: string | null; main_auto: number; last_synced_at: number; contender: number; sg_player_id: string | null };
async function refreshKoa(env: Env) {
  if (!env.STARTGG_TOKEN || !env.STARTGG_OWNER_ID) return;
  // Si start.gg falla, el resto de la app sigue; se reintenta en la siguiente visita o corrida.
  await syncKoaEvents(env.DB, env.STARTGG_TOKEN, env.STARTGG_OWNER_ID, fetcher(env))
    .catch((e: Error) => console.error(`torneos KOA: ${e.message}`));
}

type ResultRow = { koa: number; player_id: number; event_id: string; tournament: string; event_name: string; event_slug: string; start_at: number; entrants: number | null; seed: number | null; placement: number; disqualified: number; character: string | null; excluded: number };

app.get("/api/data", async (c) => {
  const db = c.env.DB;
  await refreshKoa(c.env);
  const [players, results, rulesets] = await Promise.all([
    db.prepare(`SELECT * FROM players ORDER BY tag COLLATE NOCASE`).all<PlayerRow>(),
    db.prepare(`SELECT *, EXISTS (SELECT 1 FROM koa_events k WHERE k.event_id = results.event_id) AS koa FROM results ORDER BY start_at DESC`).all<ResultRow>(),
    getRulesets(db),
  ]);
  const mains = new Map(players.results.map((p) => [p.id, p.main]));
  return c.json({
    players: players.results,
    results: results.results.map((r) => {
      const character = r.character ?? mains.get(r.player_id) ?? null;
      const s = r.disqualified || !r.seed || r.seed < 1 ? null : spr(r.seed, r.placement);
      const rules = rulesFor(rulesets, mexicoDate(r.start_at));
      const mult = multiplier(rules, character);
      const m = s === null ? null : merit(s, mult);
      return {
        ...r, date: mexicoDate(r.start_at), used_character: character, spr: s, multiplier: mult, merit: m,
        points: m === null ? null : points(r.placement, r.entrants, m, rules.weights?.position),
      };
    }),
    rules: rulesFor(rulesets, mexicoDate(Date.now() / 1000)),
  });
});

// Todos los sets de los players (una sola vez cada uno aunque los dos estén en el tracker), para el rating por sets.
// `players` dice con qué ID de start.gg aparece cada player como rival en los sets de los demás.
app.get("/api/sets", async (c) => {
  const db = c.env.DB, token = c.env.STARTGG_TOKEN;
  const players = (await db.prepare(`SELECT id, startgg_user_id, sg_player_id FROM players`).all<Pick<PlayerRow, "id" | "startgg_user_id" | "sg_player_id">>()).results;
  if (token) {
    for (const p of players) {
      if (p.sg_player_id || p.startgg_user_id.startsWith("pending:")) continue;
      const id = await fetchPlayerId(token, p.startgg_user_id, fetcher(c.env)).catch(() => null);
      if (!id) continue;
      p.sg_player_id = id;
      await db.prepare(`UPDATE players SET sg_player_id = ? WHERE id = ?`).bind(id, p.id).run();
    }
  }
  // Los datos de torneos que faltan se llenan aquí mismo (hasta 150 por visita), sin esperar al cron.
  if (token) {
    for (let i = 0; i < 3; i++) {
      try { if (!(await syncEventMeta(db, token, fetcher(c.env)))) break; }
      catch (e) { console.error(`event_meta: ${(e as Error).message}`); break; }
    }
  }
  // Sets de torneos que están en los resultados del player, más los de torneos de Ultimate singles que start.gg
  // no incluye en sus resultados (se conocen por event_meta). Esos traen su fecha y entrants en `events`.
  const rows = await db.prepare(`SELECT s.set_id, s.player_id, s.opponent_id, s.won, s.event_id,
      r.event_id IS NULL AS extra, m.start_at AS m_start, m.entrants AS m_entrants,
      EXISTS (SELECT 1 FROM koa_events k WHERE k.event_id = s.event_id) AS m_koa
    FROM sets s
    LEFT JOIN results r ON r.player_id = s.player_id AND r.event_id = s.event_id
    LEFT JOIN event_meta m ON m.event_id = s.event_id AND m.videogame_id = ?1 AND m.event_type = ?2 AND m.start_at IS NOT NULL
    WHERE (r.event_id IS NOT NULL OR m.event_id IS NOT NULL) AND COALESCE(s.online, 0) = 0 AND COALESCE(s.dq, 0) = 0 AND COALESCE(r.disqualified, 0) = 0
      AND s.set_id NOT IN (SELECT set_id FROM sets_excluded)`).bind(ULTIMATE, SINGLES)
    .all<{ set_id: string; player_id: number; opponent_id: string; won: number; event_id: string; extra: number; m_start: number | null; m_entrants: number | null; m_koa: number }>();
  const seen = new Set<string>();
  const sets: [string, number, string, number, string][] = [];
  const events: Record<string, [number, number | null, number]> = {};
  for (const r of rows.results) {
    if (r.extra && r.m_start !== null) events[r.event_id] = [r.m_start, r.m_entrants, r.m_koa];
    if (seen.has(r.set_id)) continue;
    seen.add(r.set_id);
    sets.push([r.set_id, r.player_id, r.opponent_id, r.won, r.event_id]);
  }
  return c.json({ players: Object.fromEntries(players.map((p) => [p.id, p.sg_player_id])), sets, events });
});

app.post("/api/players", async (c) => {
  const token = c.env.STARTGG_TOKEN;
  if (!token) return fail(c, 503, "Falta configurar el secret STARTGG_TOKEN");
  const { url, contender } = await c.req.json<{ url?: string; contender?: boolean }>();
  const slug = parseUserSlug(String(url ?? ""));
  if (!slug) return fail(c, 400, "Pega el link del perfil, por ejemplo https://www.start.gg/user/1a2b3c4d");
  try {
    const user = await findUser(token, slug, fetcher(c.env));
    if (await c.env.DB.prepare(`SELECT 1 FROM players WHERE startgg_user_id = ?`).bind(user.id).first()) return fail(c, 409, `${user.tag} ya está en la lista`);
    // Primero se baja el historial: si start.gg falla, no queda un player a medias.
    const rows = await fetchResults(token, user.id, FULL_PAGES, fetcher(c.env));
    const ins = await c.env.DB.prepare(`INSERT INTO players (startgg_user_id, slug, tag, contender) VALUES (?,?,?,?) RETURNING id`).bind(user.id, slug, user.tag, contender === true ? 1 : 0).first<{ id: number }>();
    await saveResults(c.env.DB, ins!.id, rows);
    await syncMain({ ...c.env, STARTGG_TOKEN: token }, ins!.id, user.id);
    // Enseguida baja la primera tanda de sets (primero el historial contra el roster). Si falla, no se pierde el player:
    // la pantalla sigue pidiendo tandas y el cron termina el resto.
    let done = false;
    try {
      done = await syncSets(c.env.DB, token, ins!.id, user.id, fetcher(c.env));
      await syncEventMeta(c.env.DB, token, fetcher(c.env));
    } catch (e) { console.error(`sets al agregar ${user.tag}: ${(e as Error).message}`); }
    return c.json({ id: ins!.id, done });
  } catch (e) { return fail(c, 502, (e as Error).message); }
});

app.post("/api/players/:id/sync", async (c) => {
  const token = c.env.STARTGG_TOKEN;
  if (!token) return fail(c, 503, "Falta configurar el secret STARTGG_TOKEN");
  const p = await c.env.DB.prepare(`SELECT * FROM players WHERE id = ?`).bind(c.req.param("id")).first<PlayerRow>();
  if (!p) return fail(c, 404, "Ese player no existe");
  try {
    await syncPlayer({ ...c.env, STARTGG_TOKEN: token }, p, FULL_PAGES);
    return c.json({ ok: true });
  } catch (e) { return fail(c, 502, (e as Error).message); }
});

// Head to head: solo sets de torneos que ya están en el tracker (singles de Ultimate terminados).
app.get("/api/players/:id/sets", async (c) => {
  const id = c.req.param("id");
  const [state, sets] = await Promise.all([
    c.env.DB.prepare(`SELECT next_page FROM sets_sync WHERE player_id = ?`).bind(id).first<{ next_page: number | null }>(),
    // Igual que el ranking: también cuentan los torneos de Ultimate singles que start.gg no trae en los resultados del player.
    // Los sets excluidos a mano también se entregan (con excluded = 1) para poder volver a incluirlos desde el perfil.
    c.env.DB.prepare(`SELECT s.set_id, s.opponent_id, s.opponent_tag, s.won, s.score, COALESCE(r.start_at, m.start_at) AS start_at, COALESCE(r.entrants, m.entrants) AS entrants,
        s.set_id IN (SELECT set_id FROM sets_excluded) AS excluded
      FROM sets s
      LEFT JOIN results r ON r.player_id = s.player_id AND r.event_id = s.event_id
      LEFT JOIN event_meta m ON m.event_id = s.event_id AND m.videogame_id = ?2 AND m.event_type = ?3 AND m.start_at IS NOT NULL
      WHERE s.player_id = ?1 AND (r.event_id IS NOT NULL OR m.event_id IS NOT NULL) AND COALESCE(s.online, 0) = 0 AND COALESCE(s.dq, 0) = 0 AND COALESCE(r.disqualified, 0) = 0
      ORDER BY start_at DESC`).bind(id, ULTIMATE, SINGLES)
      .all<{ set_id: string; opponent_id: string; opponent_tag: string; won: number; score: string; start_at: number; entrants: number | null; excluded: number }>(),
  ]);
  return c.json({
    done: state !== null && state.next_page === null,
    sets: sets.results.map((s) => ({ ...s, date: mexicoDate(s.start_at) })),
  });
});

app.post("/api/players/:id/sets", async (c) => {
  const token = c.env.STARTGG_TOKEN;
  if (!token) return fail(c, 503, "Falta configurar el secret STARTGG_TOKEN");
  const p = await c.env.DB.prepare(`SELECT * FROM players WHERE id = ?`).bind(c.req.param("id")).first<PlayerRow>();
  if (!p) return fail(c, 404, "Ese player no existe");
  if (isPending(p)) return fail(c, 409, "Primero tiene que terminar de bajar su historial de torneos");
  try {
    const done = await syncSets(c.env.DB, token, p.id, p.startgg_user_id, fetcher(c.env));
    await syncEventMeta(c.env.DB, token, fetcher(c.env)).catch((e) => console.error(`event_meta: ${(e as Error).message}`));
    return c.json({ done });
  } catch (e) { return fail(c, 502, (e as Error).message); }
});

app.patch("/api/players/:id", async (c) => {
  const b = await c.req.json<{ main?: string | null; supermajor_url?: string | null }>();
  const link = b.supermajor_url?.trim() || null;
  if (link && !/^https:\/\/(www\.)?supermajor\.gg\//i.test(link)) return fail(c, 400, "El link debe ser de supermajor.gg");
  const res = await c.env.DB.prepare(`UPDATE players SET main_auto = CASE WHEN main IS ?1 THEN main_auto ELSE 0 END, main = ?1, supermajor_url = ?2 WHERE id = ?3`).bind(b.main || null, link, c.req.param("id")).run();
  return res.meta.changes ? c.json({ ok: true }) : fail(c, 404, "Ese player no existe");
});

// Cambios entre roster y contendientes. Con `out`, mete a uno y saca al otro en la misma transacción.
app.post("/api/players/:id/roster", async (c) => {
  const b = await c.req.json<{ contender?: boolean; out?: number | null }>();
  if (typeof b.contender !== "boolean") return fail(c, 400, "Falta indicar si va al roster o a contendientes");
  const db = c.env.DB, id = Number(c.req.param("id"));
  if (!(await db.prepare(`SELECT 1 FROM players WHERE id = ?`).bind(id).first())) return fail(c, 404, "Ese player no existe");
  const set = db.prepare(`UPDATE players SET contender = ?1 WHERE id = ?2`);
  const batch = [set.bind(b.contender ? 1 : 0, id)];
  if (b.out != null) {
    if (b.contender || b.out === id || !(await db.prepare(`SELECT 1 FROM players WHERE id = ? AND contender = 0`).bind(b.out).first())) return fail(c, 400, "El player que sale tiene que estar en el roster");
    batch.push(set.bind(1, b.out));
  }
  await db.batch(batch);
  return c.json({ ok: true });
});

app.delete("/api/players/:id", async (c) => {
  const id = c.req.param("id");
  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM results WHERE player_id = ?`).bind(id),
    c.env.DB.prepare(`DELETE FROM sets WHERE player_id = ?`).bind(id),
    c.env.DB.prepare(`DELETE FROM sets_sync WHERE player_id = ?`).bind(id),
    c.env.DB.prepare(`DELETE FROM players WHERE id = ?`).bind(id),
  ]);
  return c.json({ ok: true });
});

// Excluir (o volver a incluir) un set a mano. Cuenta en todos los rankings y head to head. Sirve para DQ que start.gg no marca.
app.post("/api/sets/:setId/exclude", async (c) => {
  const setId = c.req.param("setId");
  if (!/^\d+$/.test(setId)) return c.json({ error: "set inválido" }, 400);
  const body = await c.req.json<{ reason?: string }>().catch(() => ({} as { reason?: string }));
  await c.env.DB.prepare(`INSERT OR REPLACE INTO sets_excluded VALUES (?, ?)`).bind(setId, (body.reason ?? "").slice(0, 200)).run();
  return c.json({ ok: true });
});
app.delete("/api/sets/:setId/exclude", async (c) => {
  const setId = c.req.param("setId");
  if (!/^\d+$/.test(setId)) return c.json({ error: "set inválido" }, 400);
  await c.env.DB.prepare(`DELETE FROM sets_excluded WHERE set_id = ?`).bind(setId).run();
  return c.json({ ok: true });
});
app.patch("/api/results/:player/:event", async (c) => {
  const b = await c.req.json<{ character?: string | null; excluded?: boolean }>();
  const res = await c.env.DB.prepare(`UPDATE results SET character = ?, excluded = ? WHERE player_id = ? AND event_id = ?`)
    .bind(b.character || null, b.excluded ? 1 : 0, c.req.param("player"), c.req.param("event")).run();
  return res.meta.changes ? c.json({ ok: true }) : fail(c, 404, "Ese resultado no existe");
});

function validRules(r: Rules): boolean {
  const m = r?.multipliers;
  if (!m || !r.characters) return false;
  if (r.weights !== undefined && !(typeof r.weights?.position === "number" && r.weights.position >= 0 && r.weights.position <= 1)) return false;
  for (const k of ["tier", "difficulty", "honesty"] as const)
    if (!m[k] || !Object.values(m[k]).every((v) => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 10)) return false;
  return Object.values(r.characters).every((c) => c.tier in m.tier && c.difficulty in m.difficulty && c.honesty in m.honesty);
}

app.put("/api/rules", async (c) => {
  const b = await c.req.json<{ rules: Rules; mode: "from_today" | "all" }>();
  if (!validRules(b.rules) || !["from_today", "all"].includes(b.mode)) return fail(c, 400, "Hay un valor inválido en las reglas");
  const db = c.env.DB, data = JSON.stringify(b.rules);
  if (b.mode === "all") {
    await db.batch([db.prepare(`DELETE FROM rulesets`), db.prepare(`INSERT INTO rulesets VALUES ('0000-01-01', ?)`).bind(data)]);
  } else {
    await db.prepare(`INSERT INTO rulesets VALUES (?1, ?2) ON CONFLICT (effective_from) DO UPDATE SET data = ?2`).bind(mexicoDate(Date.now() / 1000), data).run();
  }
  return c.json({ ok: true });
});

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    let base = "";
    if (url.pathname === BASE || url.pathname.startsWith(BASE + "/")) {
      // Sin la diagonal final, las rutas relativas de la página se resolverían contra /esports/.
      if (url.pathname === BASE) { url.pathname = BASE + "/"; return Response.redirect(url.href, 308); }
      base = BASE;
      url.pathname = url.pathname.slice(BASE.length);
    }
    const inner = new Request(url, request);
    if (url.pathname.startsWith("/api/")) return app.fetch(inner, { ...env, BASE_PATH: base }, ctx);
    const res = await env.ASSETS.fetch(inner);
    const location = res.headers.get("Location");
    if (base && location?.startsWith("/") && !location.startsWith("//")) {
      const headers = new Headers(res.headers);
      headers.set("Location", base + location);
      return new Response(res.body, { status: res.status, headers });
    }
    return res;
  },
  // Cada hora refresca los 3 players que llevan más tiempo sin actualizarse.
  async scheduled(_event: ScheduledController, env: Env) {
    if (!env.STARTGG_TOKEN) return;
    await ensureSchema(env.DB);
    await refreshKoa(env);
    const { results } = await env.DB.prepare(`SELECT * FROM players ORDER BY last_synced_at LIMIT 3`).all<PlayerRow>();
    // Un historial completo puede ser pesado: si toca uno pendiente, esa corrida es solo para él.
    const batch = results[0] && isPending(results[0]) ? results.slice(0, 1) : results.filter((p) => !isPending(p));
    for (const p of batch) {
      try {
        await syncPlayer({ ...env, STARTGG_TOKEN: env.STARTGG_TOKEN }, p, 3);
      } catch (e) {
        console.error(`sync ${p.tag}: ${(e as Error).message}`);
        await env.DB.prepare(`UPDATE players SET last_synced_at = unixepoch() WHERE id = ?`).bind(p.id).run();
      }
    }
    // Y una tanda de sets (head to head): primero quien no tenga, luego quien lleve más tiempo.
    const s = await env.DB.prepare(`SELECT p.* FROM players p LEFT JOIN sets_sync s ON s.player_id = p.id
      WHERE p.startgg_user_id NOT LIKE 'pending:%'
      ORDER BY (s.player_id IS NOT NULL AND s.next_page IS NULL), COALESCE(s.synced_at, 0) LIMIT 1`).first<PlayerRow>();
    if (s) {
      try { await syncSets(env.DB, env.STARTGG_TOKEN, s.id, s.startgg_user_id, fetcher(env)); }
      catch (e) {
        console.error(`sets ${s.tag}: ${(e as Error).message}`);
        await env.DB.prepare(`UPDATE sets_sync SET synced_at = unixepoch() WHERE player_id = ?`).bind(s.id).run();
      }
    }
    // Y los datos de torneos que tienen sets pero no están en los resultados (para que esos sets cuenten).
    try { await syncEventMeta(env.DB, env.STARTGG_TOKEN, fetcher(env)); }
    catch (e) { console.error(`event_meta: ${(e as Error).message}`); }
  },
};
