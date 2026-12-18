import { describe, expect, it } from "vitest";
import defaults from "../src/default-rules.json";
import { merit, mexicoDate, multiplier, points, positionScore, roundIndex, rulesFor, spr, type Rules } from "../src/scoring";
import { fetchResults, parseUserSlug } from "../src/startgg";

const rules = defaults as Rules;
const score = (s: number, who: string | null) => Number(merit(s, multiplier(rules, who)).toFixed(1));

describe("SPR", () => {
  it.each([[1,0],[2,1],[3,2],[4,3],[5,4],[6,4],[7,5],[8,5],[9,6],[12,6],[13,7],[16,7],[17,8],[24,8],[25,9],[32,9],[33,10],[48,10],[49,11],[64,11],[65,12],[97,13],[129,14]])(
    "lugar %i es ronda %i", (n, i) => expect(roundIndex(n)).toBe(i));
  it.each([[1,1,0],[1,5,-4],[17,7,3]])("seed %i, lugar %i => %i", (s, p, out) => expect(spr(s, p)).toBe(out));
});

describe("mérito: los ejemplos acordados", () => {
  it.each([["Sheik",4.3,-2.8],["Ice Climbers",3.4,-3.6],["Lucina",3.1,-3.9],["Steve",2.2,-5.4],["Mr. Game & Watch",1.9,-6.4]])(
    "%s", (who, up, down) => { expect(score(3, who)).toBe(up); expect(score(-4, who)).toBe(down); });
  it("sin personaje es neutral", () => { expect(score(3, null)).toBe(3); expect(score(-4, "???")).toBe(-4); });
  it("SPR 0 da mérito 0", () => expect(score(0, "Steve")).toBe(0));
});

describe("listas precargadas", () => {
  const all = Object.values(rules.characters);
  const n = (k: "difficulty" | "honesty", v: string) => all.filter((c) => c[k] === v).length;
  it("82 personajes", () => expect(all).toHaveLength(82));
  it("dificultad", () => expect(["muy_dificil","dificil","normal","facil","muy_facil"].map((v) => n("difficulty", v))).toEqual([19,15,17,13,18]));
  it("honestidad", () => expect(["muy_honesto","honesto","normal","robon","muy_robon"].map((v) => n("honesty", v))).toEqual([13,14,29,11,15]));
});

describe("versiones de reglas", () => {
  const b = structuredClone(rules);
  const sets = [{ effective_from: "0000-01-01", data: rules }, { effective_from: "2026-12-16", data: b }];
  it("un torneo viejo usa la versión vieja", () => expect(rulesFor(sets, "2026-12-15")).toBe(rules));
  it("desde la fecha usa la nueva", () => expect(rulesFor(sets, "2026-12-16")).toBe(b));
  it("la fecha es la de CDMX", () => expect(mexicoDate(Date.parse("2026-12-16T03:00:00Z") / 1000)).toBe("2026-12-15"));
});

describe("start.gg", () => {
  it.each(["https://www.start.gg/user/1a2b3c4d","start.gg/user/1a2b3c4d/results","user/1a2b3c4d","1a2b3c4d"])("acepta %s", (u) => expect(parseUserSlug(u)).toBe("user/1a2b3c4d"));
  it.each(["https://supermajor.gg/x","https://evil.com/user/1a2b3c4d","hola",""])("rechaza %s", (u) => expect(parseUserSlug(u)).toBeNull());
  const node = (id: number, final: boolean) => ({ id, name: "Singles", slug: "e/" + id, startAt: 1790000000, numEntrants: 64, tournament: { name: "T" },
    userEntrant: { initialSeedNum: 3, isDisqualified: false, standing: { placement: 2, isFinal: final } } });
  it("pagina y descarta torneos sin terminar", async () => {
    let calls = 0;
    const rows = await fetchResults("t", "1", 10, async () => {
      calls++;
      return Response.json({ data: { user: { events: { pageInfo: { totalPages: 2 }, nodes: calls === 1 ? [node(1, true), node(2, false), null] : [node(3, true)] } } } });
    });
    expect(calls).toBe(2);
    expect(rows.map((r) => r.eventId)).toEqual(["1", "3"]);
  });
  // Regresión: el API real espera [ID], aunque su documentación publicada diga [[ID]].
  it("manda videogameId como [ID]", async () => {
    let body = { query: "", variables: {} as { game?: unknown } };
    await fetchResults("t", "1", 1, async (_url, init) => {
      body = JSON.parse(String(init.body));
      return Response.json({ data: { user: { events: { pageInfo: { totalPages: 1 }, nodes: [] } } } });
    });
    expect(body.query).toContain("$game: [ID])");
    expect(body.variables.game).toEqual([1386]);
  });
  it.each([[401, /token/], [429, /esperar/], [500, /500/]])("error %i", async (status, msg) =>
    await expect(fetchResults("t", "1", 1, async () => new Response("", { status }))).rejects.toThrow(msg));
});

describe("puntos", () => {
  it("ganar es 10 de posición y salir a la primera es 0", () => {
    expect(positionScore(1, 64)).toBe(10);
    expect(positionScore(49, 64)).toBe(0);
  });
  it("ganar cumpliendo el seed da 8.5", () => expect(points(1, 64, 0)).toBeCloseTo(8.5));
  it("respeta el peso configurado", () => {
    expect(points(1, 64, 0, 1)).toBe(10);
    expect(points(1, 64, 2, 0)).toBe(7);
  });
  it("el mérito se acota entre 0 y 10", () => {
    expect(points(1, 64, 20, 0)).toBe(10);
    expect(points(1, 64, -20, 0)).toBe(0);
  });
  it("sin entrants o con datos raros no truena", () => {
    expect(points(1, null, 0)).toBeCloseTo(8.5);
    expect(Number.isFinite(points(9, 4, 0))).toBe(true);
  });
});
