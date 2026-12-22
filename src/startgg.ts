const ENDPOINT = "https://api.start.gg/gql/alpha";
const ULTIMATE = 1386;
const SINGLES = 1;

export type Fetcher = (input: string, init: RequestInit) => Promise<Response>;

export function parseUserSlug(input: string): string | null {
  const s = input.trim();
  const m = s.match(/^(?:https?:\/\/)?(?:www\.)?start\.gg\/user\/([A-Za-z0-9]+)(?:[/?#].*)?$/i)
    ?? s.match(/^(?:user\/)?([a-f0-9]{6,})$/i);
  return m ? `user/${m[1]}` : null;
}

async function gql<T>(token: string, query: string, variables: object, f: Fetcher): Promise<T> {
  const res = await f(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }),
  });
  if (res.status === 401) throw new Error("start.gg rechazó el token");
  if (res.status === 429) throw new Error("start.gg pidió esperar (límite de peticiones). Intenta en un minuto");
  if (!res.ok) throw new Error(`start.gg respondió ${res.status}`);
  const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (body.errors?.length || !body.data) throw new Error(`start.gg: ${body.errors?.[0]?.message ?? "respuesta sin datos"}`);
  return body.data;
}

export async function findUser(token: string, slug: string, f: Fetcher) {
  const data = await gql<{ user: { id: number; player: { gamerTag: string } | null } | null }>(
    token,
    `query U($slug: String) { user(slug: $slug) { id player { gamerTag } } }`,
    { slug }, f,
  );
  if (!data.user) throw new Error("Ese perfil no existe en start.gg");
  return { id: String(data.user.id), tag: data.user.player?.gamerTag ?? slug };
}

export type FetchedResult = {
  eventId: string; tournament: string; eventName: string; eventSlug: string;
  startAt: number; entrants: number | null; seed: number | null; placement: number; disqualified: boolean;
};

type Node = {
  id: number; name: string; slug: string; startAt: number | null; numEntrants: number | null;
  tournament: { name: string } | null;
  userEntrant: {
    initialSeedNum: number | null; isDisqualified: boolean | null;
    standing: { placement: number | null; isFinal: boolean | null } | null;
  } | null;
};

type EventsData = {
  user: { events: { pageInfo: { totalPages: number }; nodes: (Node | null)[] | null } | null } | null;
};

export async function fetchResults(token: string, userId: string, maxPages: number, f: Fetcher): Promise<FetchedResult[]> {
  const out: FetchedResult[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const data = await gql<EventsData>(
      token,
      `query E($id: ID!, $page: Int!, $game: [ID]) {
        user(id: $id) {
          events(query: { page: $page, perPage: 25, filter: { videogameId: $game, eventType: ${SINGLES} } }) {
            pageInfo { totalPages }
            nodes {
              id name slug startAt numEntrants
              tournament { name }
              userEntrant(userId: $id) { initialSeedNum isDisqualified standing { placement isFinal } }
            }
          }
        }
      }`,
      { id: userId, page, game: [ULTIMATE] }, f,
    );
    const events = data.user?.events;
    if (!events) break;
    for (const n of events.nodes ?? []) {
      const e = n?.userEntrant;
      // Solo resultados definitivos: un torneo en curso no se evalúa.
      if (!n || !e?.standing?.isFinal || !e.standing.placement || !n.startAt) continue;
      out.push({
        eventId: String(n.id), tournament: n.tournament?.name ?? "", eventName: n.name, eventSlug: n.slug,
        startAt: n.startAt, entrants: n.numEntrants, seed: e.initialSeedNum,
        placement: e.standing.placement, disqualified: !!e.isDisqualified,
      });
    }
    if (page >= events.pageInfo.totalPages) break;
  }
  return out;
}

/** ID de jugador (distinto al de usuario) con el que start.gg identifica a los rivales en los sets. */
export async function fetchPlayerId(token: string, userId: string, f: Fetcher): Promise<string | null> {
  const data = await gql<{ user: { player: { id: number } | null } | null }>(
    token, `query PlayerId($id: ID!) { user(id: $id) { player { id } } }`, { id: userId }, f);
  const id = data.user?.player?.id;
  return id == null ? null : String(id);
}

export type FetchedSet = {
  setId: string; eventId: string; opponentId: string; opponentTag: string; won: boolean; score: string;
  online: boolean; dq: boolean; myScore: number | null; oppScore: number | null;
  // Datos crudos para entender qué distingue a un set con DQ de uno normal (start.gg no tiene un campo de DQ en el set).
  info: { state: number | null; games: number | null; gamesType: number | null; totalGames: number | null; bestOf: number | null; meDq: boolean | null };
};

type SetNode = {
  id: number | string; winnerId: number | null; completedAt: number | null; displayScore: string | null;
  state?: number | null; setGamesType?: number | null; totalGames?: number | null; bestOf?: number | null; games?: ({ id: number } | null)[] | null;
  event: { id: number; isOnline: boolean | null } | null;
  slots: ({ standing?: { stats?: { score?: { value: number | null } | null } | null } | null; entrant: { id: number; isDisqualified?: boolean | null; participants: ({ gamerTag: string | null; player: { id: number } | null } | null)[] | null } | null } | null)[] | null;
};
type SetsData = {
  user: { player: { id: number; sets: { pageInfo: { totalPages: number }; nodes: (SetNode | null)[] | null } | null } | null } | null;
};

/** Sets 1v1 terminados del player, desde startPage y por un máximo de maxPages. nextPage es null cuando ya no hay más. */
export async function fetchSets(token: string, userId: string, startPage: number, maxPages: number, f: Fetcher, opponentId?: string) {
  // Con opponentId start.gg devuelve solo el historial directo contra ese rival, del más reciente al más antiguo.
  const vs = opponentId && /^\d+$/.test(opponentId) ? `, opponentId: ${opponentId}` : "";
  const sets: FetchedSet[] = [];
  let playerId: string | null = null;
  for (let page = startPage; page < startPage + maxPages; page++) {
    const data = await gql<SetsData>(
      token,
      `query S($id: ID!, $page: Int!) {
        user(id: $id) {
          player {
            id
            sets(page: $page, perPage: 25${vs}) {
              pageInfo { totalPages }
              nodes {
                id winnerId completedAt displayScore state setGamesType totalGames bestOf games { id }
                event { id isOnline }
                slots { standing { stats { score { value } } } entrant { id isDisqualified participants { gamerTag player { id } } } }
              }
            }
          }
        }
      }`,
      { id: userId, page }, f,
    );
    const player = data.user?.player;
    if (!player?.sets) throw new Error("start.gg no devolvió los sets de este player");
    for (const n of player.sets.nodes ?? []) {
      if (!n?.event || !n.completedAt || n.winnerId == null) continue;
      const entrants = (n.slots ?? []).map((s) => s?.entrant);
      if (entrants.length !== 2 || entrants.some((e) => e?.participants?.length !== 1)) continue;
      const mine = entrants.findIndex((e) => e!.participants![0]?.player?.id === player.id);
      if (mine < 0) continue;
      const me = entrants[mine]!, opp = entrants[1 - mine]!, rival = opp.participants![0];
      if (!rival?.player || rival.player.id === player.id) continue;
      if (n.winnerId !== me.id && n.winnerId !== opp.id) continue;
      // DQ: start.gg marca el marcador del descalificado con un valor negativo, o el set dice "DQ". No es un set jugado.
      const scores = (n.slots ?? []).map((s) => s?.standing?.stats?.score?.value ?? null);
      // También cuenta como DQ perder un set en un torneo donde el propio player quedó descalificado
      // (start.gg lo saca de su historial aunque el marcador parezca normal).
      const lostWhileDq = me.isDisqualified === true && n.winnerId !== me.id;
      const dq = /dq/i.test(n.displayScore ?? "") || scores.some((v) => v !== null && v < 0) || lostWhileDq;
      sets.push({
        info: { state: n.state ?? null, games: n.games ? n.games.length : null, gamesType: n.setGamesType ?? null, totalGames: n.totalGames ?? null, bestOf: n.bestOf ?? null, meDq: me.isDisqualified ?? null },
        online: n.event.isOnline === true, dq, myScore: scores[mine] ?? null, oppScore: scores[1 - mine] ?? null,
        setId: String(n.id), eventId: String(n.event.id), opponentId: String(rival.player.id),
        opponentTag: rival.gamerTag ?? "Sin tag", won: n.winnerId === me.id, score: n.displayScore ?? "",
      });
    }
    playerId = String(player.id);
    if (page >= player.sets.pageInfo.totalPages) return { sets, nextPage: null, playerId };
  }
  return { sets, nextPage: startPage + maxPages, playerId };
}

// Nombres de start.gg que no coinciden con los de las reglas. Los personajes "eco" cuentan como su original.
const ALIAS: Record<string, string> = {
  pyramythra: "aegispyramythra", aegis: "aegispyramythra", rosalina: "rosalinaluma",
  simon: "richter", simonbelmont: "richter", darkpit: "pit", darksamus: "samus", daisy: "peach",
};
const key = (name: string) => name.normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "");

type MainData = { user: { player?: { id: number; sets: { nodes: ({
  slots: ({ entrant: { id: number; participants: ({ player: { id: number } | null } | null)[] | null } | null } | null)[] | null;
  games: ({ selections: ({ selectionValue: number | null; entrant: { id: number } | null } | null)[] | null } | null)[] | null;
} | null)[] | null } | null } | null } | null };

/**
 * Personaje que más jugó el player en sus sets 1v1 recientes, según lo que reportó cada torneo por partida.
 * `names` son los personajes de las reglas. Devuelve null si hay menos de 2 partidas con personaje reportado.
 * Va aparte de fetchSets para no pasar el límite de complejidad de start.gg ni romper el ranking si falla.
 */
export async function fetchMain(token: string, userId: string, names: string[], f: Fetcher): Promise<string | null> {
  const used = new Map<number, number>(); // en orden de más reciente a más antiguo: así gana el reciente en un empate
  for (let page = 1; page <= 3; page++) {
    const data = await gql<MainData>(token, `query MainSets($id: ID!, $page: Int!) {
      user(id: $id) { player { id sets(page: $page, perPage: 12) { nodes {
        slots { entrant { id participants { player { id } } } }
        games { selections { selectionValue entrant { id } } }
      } } } }
    }`, { id: userId, page }, f);
    const player = data.user?.player;
    const nodes = player?.sets?.nodes ?? [];
    for (const n of nodes) {
      const mine = n?.slots?.find((s) => s?.entrant?.participants?.length === 1 && s.entrant.participants[0]?.player?.id === player!.id)?.entrant?.id;
      if (mine == null) continue;
      for (const g of n!.games ?? []) for (const s of g?.selections ?? [])
        if (s?.entrant?.id === mine && s.selectionValue != null) used.set(s.selectionValue, (used.get(s.selectionValue) ?? 0) + 1);
    }
    if (nodes.length < 12) break;
  }
  if (!used.size) return null;
  const data = await gql<{ videogame: { characters: { id: number; name: string }[] | null } | null }>(
    token, `query Characters { videogame(id: ${ULTIMATE}) { characters { id name } } }`, {}, f);
  const known = new Map(names.map((n) => [key(n), n]));
  const byId = new Map((data.videogame?.characters ?? []).map((c) => [c.id, known.get(ALIAS[key(c.name)] ?? key(c.name))]));
  const totals = new Map<string, number>();
  for (const [id, games] of used) { const name = byId.get(id); if (name) totals.set(name, (totals.get(name) ?? 0) + games); }
  const [best] = [...totals].sort((a, b) => b[1] - a[1]);
  return best && best[1] >= 2 ? best[0] : null;
}

type TournamentPage = { pageInfo: { totalPages: number }; nodes: ({ events: ({ id: number } | null)[] | null } | null)[] | null } | null;

/**
 * IDs de los eventos de torneos de KOA: los creados por su cuenta más los de su calendario
 * de start.gg (ahí están, por ejemplo, los INTER KOA SMASH). Misma regla que la web de eSports.
 */
export async function fetchKoaEventIds(token: string, ownerId: string, f: Fetcher): Promise<string[]> {
  const ids = new Set<string>();
  for (let page = 1; page <= 6; page++) {
    const data = await gql<{ tournaments: TournamentPage; calendario: { tournaments: TournamentPage } | null }>(
      token,
      `query KoaEventos($ownerId: ID!, $page: Int!) {
        tournaments(query: { page: $page, perPage: 50, filter: { ownerId: $ownerId, published: true } }) {
          pageInfo { totalPages }
          nodes { events { id } }
        }
        calendario: user(id: $ownerId) {
          tournaments(query: { page: $page, perPage: 50 }) {
            pageInfo { totalPages }
            nodes { events { id } }
          }
        }
      }`,
      { ownerId, page }, f,
    );
    let pages = 0;
    for (const block of [data.tournaments, data.calendario?.tournaments ?? null]) {
      if (!block) continue;
      pages = Math.max(pages, block.pageInfo.totalPages);
      for (const t of block.nodes ?? []) for (const e of t?.events ?? []) if (e) ids.add(String(e.id));
    }
    if (page >= pages) break;
  }
  return [...ids];
}

export type EventMeta = { eventId: string; name: string; tournament: string; videogameId: number | null; eventType: number | null; entrants: number | null; startAt: number | null };

/**
 * Datos de torneos que aparecen en los sets pero no en los resultados del player (por ejemplo, torneos sin posiciones finales).
 * Con eso se sabe si son de Ultimate singles y cuándo fueron. Una sola consulta con alias para varios eventos.
 */
export async function fetchEventMeta(token: string, eventIds: string[], f: Fetcher): Promise<EventMeta[]> {
  const ids = eventIds.filter((id) => /^\d+$/.test(id));
  if (!ids.length) return [];
  const body = ids.map((id, i) => `e${i}: event(id: ${id}) { id name startAt numEntrants type videogame { id } tournament { name } }`).join("\n");
  const data = await gql<Record<string, { id: number; name: string | null; startAt: number | null; numEntrants: number | null; type: number | null; videogame: { id: number } | null; tournament: { name: string } | null } | null>>(
    token, `query EventMeta { ${body} }`, {}, f);
  return ids.map((id, i) => {
    const e = data[`e${i}`];
    return { eventId: id, name: e?.name ?? "", tournament: e?.tournament?.name ?? "", videogameId: e?.videogame?.id ?? null, eventType: e?.type ?? null, entrants: e?.numEntrants ?? null, startAt: e?.startAt ?? null };
  });
}
export { ULTIMATE, SINGLES };
