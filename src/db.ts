import defaults from "./default-rules.json";
import type { Rules, Ruleset } from "./scoring";
import type { FetchedResult } from "./startgg";

export async function ensureSchema(db: D1Database) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY, startgg_user_id TEXT UNIQUE NOT NULL, slug TEXT NOT NULL, tag TEXT NOT NULL,
      supermajor_url TEXT, main TEXT, last_synced_at INTEGER NOT NULL DEFAULT 0)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS results (
      player_id INTEGER NOT NULL, event_id TEXT NOT NULL, tournament TEXT NOT NULL, event_name TEXT NOT NULL,
      event_slug TEXT NOT NULL, start_at INTEGER NOT NULL, entrants INTEGER, seed INTEGER, placement INTEGER NOT NULL,
      disqualified INTEGER NOT NULL, character TEXT, excluded INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (player_id, event_id))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS rulesets (effective_from TEXT PRIMARY KEY, data TEXT NOT NULL)`),
    db.prepare(`INSERT INTO rulesets SELECT '0000-01-01', ?1 WHERE NOT EXISTS (SELECT 1 FROM rulesets)`)
      .bind(JSON.stringify(defaults)),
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
