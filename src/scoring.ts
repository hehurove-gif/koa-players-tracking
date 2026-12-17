export type Rules = {
  multipliers: {
    tier: Record<string, number>;
    difficulty: Record<string, number>;
    honesty: Record<string, number>;
  };
  /** Peso de la posición en los puntos (0 a 1). El resto es el mérito. */
  weights?: { position: number };
  characters: Record<string, { tier: string; difficulty: string; honesty: string; flash: string }>;
};

export type Ruleset = { effective_from: string; data: Rules };

/** Índice de ronda en doble eliminación: 1, 2, 3, 4, 5-6, 7-8, 9-12, 13-16, 17-24... */
export function roundIndex(n: number): number {
  if (!Number.isInteger(n) || n < 1) throw new RangeError(`lugar inválido: ${n}`);
  const starts = [1, 2, 3, 4];
  for (let p = 4; p < n; p *= 2) starts.push(p + 1, p + p / 2 + 1);
  return starts.filter((s) => s <= n).length - 1;
}

export const spr = (seed: number, placement: number) => roundIndex(seed) - roundIndex(placement);

/** Sin personaje o sin clasificar = 1.00 */
export function multiplier(rules: Rules, character: string | null): number {
  const c = character ? rules.characters[character] : undefined;
  if (!c) return 1;
  const m = rules.multipliers;
  return (m.tier[c.tier] ?? 1) * (m.difficulty[c.difficulty] ?? 1) * (m.honesty[c.honesty] ?? 1);
}

export const merit = (sprValue: number, mult: number) =>
  sprValue >= 0 ? sprValue * mult : sprValue / mult;

export const PARAMS = ["position", "seed", "tier", "difficulty", "honesty"] as const;
export type Param = (typeof PARAMS)[number];

/** Copia de las reglas con parámetros apagados, para simular el ranking. No modifica lo guardado. */
export function withParams(rules: Rules, off: ReadonlySet<Param>, positionWeight?: number): Rules {
  const out = structuredClone(rules);
  for (const g of ["tier", "difficulty", "honesty"] as const)
    if (off.has(g)) for (const k of Object.keys(out.multipliers[g])) out.multipliers[g][k] = 1;
  if (positionWeight !== undefined) out.weights = { position: positionWeight };
  if (off.has("seed")) out.weights = { position: 1 };
  else if (off.has("position")) out.weights = { position: 0 };
  return out;
}

/** La versión vigente en la fecha del torneo (YYYY-MM-DD). */
export function rulesFor(rulesets: Ruleset[], date: string): Rules {
  const sorted = [...rulesets].sort((a, b) => a.effective_from.localeCompare(b.effective_from));
  let chosen = sorted[0];
  for (const r of sorted) if (r.effective_from <= date) chosen = r;
  return chosen.data;
}

export const mexicoDate = (epochSeconds: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date(epochSeconds * 1000));

export const DEFAULT_POSITION_WEIGHT = 0.7;

/** Qué tan lejos llegó, de 0 (salió a la primera) a 10 (ganó), contado por rondas. */
export function positionScore(placement: number, entrants: number | null): number {
  const last = roundIndex(Math.max(entrants ?? 0, placement, 2));
  return (10 * (last - roundIndex(placement))) / last;
}

/** Puntos de un torneo, de 0 a 10. Cumplir el seed con un personaje neutral vale 5 en la parte de mérito. */
export function points(placement: number, entrants: number | null, meritValue: number, positionWeight = DEFAULT_POSITION_WEIGHT): number {
  const meritScore = Math.min(10, Math.max(0, 5 + meritValue));
  return positionWeight * positionScore(placement, entrants) + (1 - positionWeight) * meritScore;
}
