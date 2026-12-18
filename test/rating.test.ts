import { describe, expect, it } from "vitest";
// @ts-expect-error módulo del navegador, sin tipos
import { rate, modifierFactor, LIGHT } from "../public/rating.js";

type S = { a: string; b: string; aWon: boolean; t: number };
const NOW = 1_800_000_000, DAY = 86400;
const sets = (a: string, b: string, aWins: number, bWins: number, t = NOW): S[] =>
  [...Array(aWins).fill(true), ...Array(bWins).fill(false)].map((aWon) => ({ a, b, aWon, t }));
const str = (m: Map<string, { strength: number }>, k: string) => m.get(k)!.strength;

describe("rating por sets", () => {
  it("sin sets no hay ratings", () => expect(rate([], NOW).size).toBe(0));
  it("quien gana tiene más fuerza", () => {
    const r = rate(sets("A", "B", 5, 1), NOW);
    expect(str(r, "A")).toBeGreaterThan(str(r, "B"));
  });
  it("récords iguales dan fuerzas iguales", () => {
    const r = rate(sets("A", "B", 3, 3), NOW);
    expect(str(r, "A")).toBeCloseTo(str(r, "B"), 6);
  });
  it("la media geométrica de las fuerzas es 1", () => {
    const r = rate([...sets("A", "B", 4, 1), ...sets("B", "C", 3, 2)], NOW);
    const logs = [...r.values()].map((v) => Math.log(v.strength));
    expect(logs.reduce((a, b) => a + b, 0) / logs.length).toBeCloseTo(0, 6);
  });
  it("cuenta sets y victorias de cada quien", () => {
    const r = rate(sets("A", "B", 4, 2), NOW);
    expect(r.get("A")).toMatchObject({ sets: 6, wins: 4 });
    expect(r.get("B")).toMatchObject({ sets: 6, wins: 2 });
  });
  it("ganarle a un rival fuerte vale más que ganarle a uno débil", () => {
    // F le gana a todos; D pierde con todos. X y Y ganan 1 set a F y D respectivamente.
    const base = [...sets("F", "Z1", 6, 0), ...sets("F", "Z2", 6, 0), ...sets("D", "Z1", 0, 6), ...sets("D", "Z2", 0, 6)];
    const r = rate([...base, ...sets("X", "F", 1, 0), ...sets("Y", "D", 1, 0), ...sets("X", "Z3", 1, 1), ...sets("Y", "Z3", 1, 1)], NOW);
    expect(str(r, "X")).toBeGreaterThan(str(r, "Y"));
  });
  it("transitividad: si A le gana a B y B a C, A queda sobre C", () => {
    const r = rate([...sets("A", "B", 5, 1), ...sets("B", "C", 5, 1)], NOW);
    expect(str(r, "A")).toBeGreaterThan(str(r, "B"));
    expect(str(r, "B")).toBeGreaterThan(str(r, "C"));
  });
  it("lo reciente pesa más que lo viejo", () => {
    const racha = (t: number) => [...sets("A", "B", 6, 0, t), ...sets("A", "B", 0, 6, NOW - 4 * 365 * DAY)];
    const nuevo = rate(racha(NOW), NOW), viejo = rate(racha(NOW - 4 * 365 * DAY), NOW);
    expect(str(nuevo, "A")).toBeGreaterThan(str(viejo, "A"));
  });
  it("enfrentar al mismo rival más de 5 veces pesa menos", () => {
    const sinTope = rate([...sets("A", "B", 12, 0), ...sets("B", "C", 1, 0), ...sets("C", "A", 1, 0)], NOW, { repeatCap: 1000 });
    const conTope = rate([...sets("A", "B", 12, 0), ...sets("B", "C", 1, 0), ...sets("C", "A", 1, 0)], NOW);
    const gap = (r: Map<string, { strength: number }>) => str(r, "A") / str(r, "B");
    expect(gap(conTope)).toBeLessThan(gap(sinTope));
  });
  it("con muy pocos sets no se dispara", () => {
    const r = rate(sets("A", "B", 1, 0), NOW);
    expect(Number.isFinite(str(r, "A"))).toBe(true);
    expect(str(r, "A") / str(r, "B")).toBeLessThan(10);
  });
  it("el caso Swain y Osha: 7-0 de cabeza a cabeza con rivales parecidos deja a Swain arriba", () => {
    const rivales = ["R1", "R2", "R3"];
    const swain = rivales.flatMap((r) => sets("Swain", r, 8, 2)), osha = rivales.flatMap((r) => sets("Osha", r, 8, 2));
    const r = rate([...swain, ...osha, ...sets("Swain", "Osha", 7, 0)], NOW);
    expect(str(r, "Swain")).toBeGreaterThan(str(r, "Osha"));
  });
  it("no depende del orden en que llegan los sets", () => {
    const all = [...sets("A", "B", 4, 2, NOW - 30 * DAY), ...sets("B", "C", 3, 3), ...sets("A", "C", 5, 1, NOW - 90 * DAY)];
    const a = rate(all, NOW), b = rate([...all].reverse(), NOW);
    for (const k of ["A", "B", "C"]) expect(str(a, k)).toBeCloseTo(str(b, k), 6);
  });
});

describe("modificadores ligeros", () => {
  const mult = {
    tier: { "S+": 0.82, "B+": 1, E: 1.32 },
    difficulty: { muy_facil: 0.85, muy_dificil: 1.25 },
    honesty: { muy_robon: 0.9, muy_honesto: 1.1, normal: 1 },
  };
  it("sin personaje o sin modificadores activos no cambia nada", () => {
    expect(modifierFactor(undefined, mult, ["honesty"])).toBe(1);
    expect(modifierFactor({ tier: "E", difficulty: "muy_dificil", honesty: "muy_robon" }, mult, [])).toBe(1);
  });
  it("atenúa el factor de las reglas", () => {
    expect(modifierFactor({ tier: "B+", difficulty: "normal", honesty: "muy_honesto" }, mult, ["honesty"])).toBeCloseTo(1.05);
    expect(modifierFactor({ tier: "S+", difficulty: "normal", honesty: "normal" }, mult, ["tier"])).toBeCloseTo(1 + 0.15 * -0.18);
  });
  it("honestidad pesa más que tierlist y esta más que dificultad (mismo extremo de las reglas)", () => {
    const h = Math.abs(modifierFactor({ honesty: "muy_robon" }, mult, ["honesty"]) - 1);
    const t = Math.abs(modifierFactor({ tier: "E" }, mult, ["tier"]) - 1);
    const d = Math.abs(modifierFactor({ difficulty: "muy_facil" }, mult, ["difficulty"]) - 1);
    expect(h).toBeGreaterThan(d); expect(t).toBeGreaterThan(d); expect(LIGHT.honesty).toBeGreaterThan(LIGHT.tier); expect(LIGHT.tier).toBeGreaterThan(LIGHT.difficulty);
  });
  it("suma los porcentajes de los modificadores activos (no los multiplica)", () => {
    const f = modifierFactor({ tier: "E", difficulty: "muy_dificil", honesty: "muy_honesto" }, mult, ["tier", "honesty", "difficulty"]);
    expect(f).toBeCloseTo(1 + 0.05 + 0.15 * 0.32 + 0.025, 6);
  });
  it("caso Osha: robón (−2.5%) y muy difícil (+2.5%) se cancelan exactamente", () => {
    const m = { tier: { "B+": 1 }, difficulty: { muy_dificil: 1.25 }, honesty: { robon: 0.95 } };
    expect(modifierFactor({ tier: "B+", difficulty: "muy_dificil", honesty: "robon" }, m, ["tier", "honesty", "difficulty"])).toBeCloseTo(1, 12);
  });
});
