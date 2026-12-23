import defaults from "./default-rules.json";
import type { Rules, Ruleset } from "./scoring";
import { fetchEventMeta, fetchKoaEventIds, fetchSets, type FetchedResult, type FetchedSet, type Fetcher } from "./startgg";
import roster from "./roster.json";

export async function ensureSchema(db: D1Database) {
  await createSchema(db);
  // Columna agregada después: las bases que ya existían se actualizan aquí.
  const { results } = await db.prepare(`SELECT name FROM pragma_table_info('players')`).all<{ name: string }>();
  // Sets: si fue online y si hubo DQ. Los sets ya guardados se vuelven a bajar una vez para llenar esos datos.
  const cols = (await db.prepare(`SELECT name FROM pragma_table_info('sets')`).all<{ name: string }>()).results;
  for (const [name, type] of [["online", "INTEGER"], ["dq", "INTEGER"], ["my_score", "REAL"], ["opp_score", "REAL"], ["info", "TEXT"]]) {
    if (cols.some((c) => c.name === name)) continue;
    await db.prepare(`ALTER TABLE sets ADD COLUMN ${name} ${type}`).run()
      .catch((e: Error) => { if (!/duplicate column/i.test(e.message)) throw e; });
  }
  const mark = await db.prepare(`INSERT OR IGNORE INTO meta VALUES ('sets_online_dq_v2', 1)`).run();
  if (mark.meta.changes) await db.prepare(`UPDATE sets_sync SET next_page = 1`).run();
  for (const [name, type] of [["contender", "INTEGER NOT NULL DEFAULT 0"], ["sg_player_id", "TEXT"], ["main_auto", "INTEGER NOT NULL DEFAULT 0"]]) {
    if (results.some((c) => c.name === name)) continue;
    await db.prepare(`ALTER TABLE players ADD COLUMN ${name} ${type}`).run()
      .catch((e: Error) => { if (!/duplicate column/i.test(e.message)) throw e; });
  }
}

async function createSchema(db: D1Database) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY, startgg_user_id TEXT UNIQUE NOT NULL, slug TEXT NOT NULL, tag TEXT NOT NULL,
      supermajor_url TEXT, main TEXT, last_synced_at INTEGER NOT NULL DEFAULT 0)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS results (
      player_id INTEGER NOT NULL, event_id TEXT NOT NULL, tournament TEXT NOT NULL, event_name TEXT NOT NULL,
      event_slug TEXT NOT NULL, start_at INTEGER NOT NULL, entrants INTEGER, seed INTEGER, placement INTEGER NOT NULL,
      disqualified INTEGER NOT NULL, character TEXT, excluded INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (player_id, event_id))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sets (
      player_id INTEGER NOT NULL, set_id TEXT NOT NULL, event_id TEXT NOT NULL, opponent_id TEXT NOT NULL,
      opponent_tag TEXT NOT NULL, won INTEGER NOT NULL, score TEXT NOT NULL,
      PRIMARY KEY (player_id, set_id))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS sets_sync (
      player_id INTEGER PRIMARY KEY, next_page INTEGER, synced_at INTEGER NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS koa_events (event_id TEXT PRIMARY KEY)`),
    // Sets que el staff excluye a mano (por ejemplo un DQ que start.gg no marca en su API). Sobrevive a las re-descargas.
    db.prepare(`CREATE TABLE IF NOT EXISTS sets_excluded (set_id TEXT PRIMARY KEY, reason TEXT)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS event_meta (event_id TEXT PRIMARY KEY, name TEXT, tournament TEXT, videogame_id INTEGER, event_type INTEGER, entrants INTEGER, start_at INTEGER)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL)`),
    // Asistencia a torneos (export de start.gg). Solo se guarda el gamertag y la respuesta de referido.
    db.prepare(`CREATE TABLE IF NOT EXISTS att_events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, date TEXT NOT NULL, UNIQUE (name, date))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS attendance (event_id INTEGER NOT NULL, person TEXT NOT NULL, tag TEXT NOT NULL,
      referrer TEXT NOT NULL DEFAULT '', attended INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (event_id, person))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS att_alias (alias TEXT PRIMARY KEY, person TEXT NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS rulesets (effective_from TEXT PRIMARY KEY, data TEXT NOT NULL)`),
    db.prepare(`INSERT INTO rulesets SELECT '0000-01-01', ?1 WHERE NOT EXISTS (SELECT 1 FROM rulesets)`)
      .bind(JSON.stringify(defaults)),
    // Roster de KOA. roster_seeded recuerda a quién ya se agregó, para no revivir a quien el staff quite.
    // Entran como "pending:" hasta que la primera sincronización resuelve su ID de start.gg.
    db.prepare(`CREATE TABLE IF NOT EXISTS roster_seeded (slug TEXT PRIMARY KEY)`),
    ...roster.flatMap((p) => [
      db.prepare(`INSERT INTO players (startgg_user_id, slug, tag, main, supermajor_url)
        SELECT 'pending:' || ?1, ?1, ?2, ?3, ?4
        WHERE NOT EXISTS (SELECT 1 FROM roster_seeded WHERE slug = ?1) AND NOT EXISTS (SELECT 1 FROM players WHERE slug = ?1)`)
        .bind(p.slug, p.tag, p.main, p.supermajor),
      db.prepare(`INSERT OR IGNORE INTO roster_seeded VALUES (?1)`).bind(p.slug),
    ]),
  ]);
}

export async function getRulesets(db: D1Database): Promise<Ruleset[]> {
  const { results } = await db.prepare(`SELECT effective_from, data FROM rulesets`).all<{ effective_from: string; data: string }>();
  return results.map((r) => ({ effective_from: r.effective_from, data: JSON.parse(r.data) as Rules }));
}

/** Guarda lo de start.gg sin pisar lo que editó el staff (character, excluded). */
export async function saveResults(db: D1Database, playerId: number, rows: FetchedResult[]) {
  const stmt = db.prepare(`INSERT INTO results
    (player_id, event_id, tournament, event_name, event_slug, start_at, entrants, seed, placement, disqualified)
    VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)
    ON CONFLICT (player_id, event_id) DO UPDATE SET tournament=?3, event_name=?4, event_slug=?5,
      start_at=?6, entrants=?7, seed=?8, placement=?9, disqualified=?10`);
  const batch = rows.map((r) => stmt.bind(playerId, r.eventId, r.tournament, r.eventName, r.eventSlug,
    r.startAt, r.entrants, r.seed, r.placement, r.disqualified ? 1 : 0));
  batch.push(db.prepare(`UPDATE players SET last_synced_at = unixepoch() WHERE id = ?1`).bind(playerId));
  await db.batch(batch);
}

const SET_PAGES = 10;

/**
 * Baja una tanda de sets. Mientras el historial no esté completo continúa donde se quedó
 * (next_page); ya completo (next_page NULL) solo revisa las páginas más recientes.
 */
export async function syncSets(db: D1Database, token: string, playerId: number, userId: string, f: Fetcher) {
  const state = await db.prepare(`SELECT next_page FROM sets_sync WHERE player_id = ?`).bind(playerId).first<{ next_page: number | null }>();
  const complete = state !== null && state.next_page === null;
  // Primera vez: antes que nada, el historial directo contra cada player del roster (lo que más pesa en el ranking).
  const rivals: FetchedSet[] = [];
  if (state === null) {
    const { results } = await db.prepare(`SELECT sg_player_id FROM players WHERE sg_player_id IS NOT NULL AND id != ?`).bind(playerId).all<{ sg_player_id: string }>();
    for (const r of results) {
      try { rivals.push(...(await fetchSets(token, userId, 1, 1, f, r.sg_player_id)).sets); }
      catch (e) { console.error(`h2h ${playerId} vs ${r.sg_player_id}: ${(e as Error).message}`); }
    }
  }
  const fetched = await fetchSets(token, userId, state?.next_page ?? 1, complete ? 2 : SET_PAGES, f);
  const { nextPage, playerId: sgPlayerId } = fetched;
  const sets = [...rivals, ...fetched.sets];
  const next = complete ? null : nextPage;
  const stmt = db.prepare(`INSERT OR REPLACE INTO sets (player_id, set_id, event_id, opponent_id, opponent_tag, won, score, online, dq, my_score, opp_score, info) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)`);
  await db.batch([
    ...(sgPlayerId ? [db.prepare(`UPDATE players SET sg_player_id = ?1 WHERE id = ?2`).bind(sgPlayerId, playerId)] : []),
    ...sets.map((s) => stmt.bind(playerId, s.setId, s.eventId, s.opponentId, s.opponentTag, s.won ? 1 : 0, s.score, s.online ? 1 : 0, s.dq ? 1 : 0, s.myScore, s.oppScore, JSON.stringify(s.info))),
    db.prepare(`INSERT INTO sets_sync VALUES (?1, ?2, unixepoch())
      ON CONFLICT (player_id) DO UPDATE SET next_page = ?2, synced_at = unixepoch()`).bind(playerId, next),
  ]);
  return next === null;
}

/**
 * Guarda los datos de los torneos que tienen sets pero no están en los resultados de ese player.
 * Sin esto esos sets no cuentan en el rating. Los que start.gg no devuelve se guardan vacíos para no reintentarlos siempre.
 */
export async function syncEventMeta(db: D1Database, token: string, f: Fetcher, limit = 50) {
  const { results } = await db.prepare(`SELECT DISTINCT s.event_id FROM sets s
    LEFT JOIN results r ON r.player_id = s.player_id AND r.event_id = s.event_id
    LEFT JOIN event_meta m ON m.event_id = s.event_id
    WHERE r.event_id IS NULL AND m.event_id IS NULL LIMIT ?`).bind(limit).all<{ event_id: string }>();
  if (!results.length) return 0;
  const metas = await fetchEventMeta(token, results.map((r) => r.event_id), f);
  const stmt = db.prepare(`INSERT OR REPLACE INTO event_meta VALUES (?1,?2,?3,?4,?5,?6,?7)`);
  await db.batch(metas.map((m) => stmt.bind(m.eventId, m.name, m.tournament, m.videogameId, m.eventType, m.entrants, m.startAt)));
  return metas.length;
}

/** Actualiza qué eventos son de KOA, como mucho cada 6 horas. */
export async function syncKoaEvents(db: D1Database, token: string, ownerId: string, f: Fetcher) {
  const last = await db.prepare(`SELECT value FROM meta WHERE key = 'koa_synced_at'`).first<{ value: number }>();
  if (last && Date.now() / 1000 - last.value < 6 * 3600) return;
  const ids = await fetchKoaEventIds(token, ownerId, f);
  const stmt = db.prepare(`INSERT OR IGNORE INTO koa_events VALUES (?)`);
  await db.batch([
    ...ids.map((id) => stmt.bind(id)),
    db.prepare(`INSERT OR REPLACE INTO meta VALUES ('koa_synced_at', unixepoch())`),
  ]);
}
