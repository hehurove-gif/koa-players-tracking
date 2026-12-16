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
      `query E($id: ID!, $page: Int!, $game: [[ID]]) {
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
      { id: userId, page, game: [[ULTIMATE]] }, f,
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
