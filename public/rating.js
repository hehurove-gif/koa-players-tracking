// Rating por sets, aproximación al método público de Schustats: Bradley-Terry sobre cada set
// (quién ganó y contra quién), con ajuste por antigüedad y rendimientos decrecientes.
// No es una copia exacta: la metodología completa de Schustats no es pública.

export const DEFAULTS = {
  halfLifeDays: 365, // un set de hace un año pesa la mitad
  repeatCap: 5,      // si dos se enfrentan más de 5 veces en el periodo, cada set entre ellos pesa menos
  prior: 0.5,        // medio set virtual (mitad ganado) contra un rival promedio: evita ratings infinitos con pocos sets
  iterations: 500,
};

/**
 * sets: [{ a, b, aWon, t }] con a y b como llaves de texto y t en segundos (época).
 * asOf: segundos (época) respecto a los que se mide la antigüedad.
 * Regresa Map(llave -> { strength, sets, wins }). La fuerza está normalizada: la media geométrica es 1.
 */
export function rate(sets, asOf, options = {}) {
  const { halfLifeDays, repeatCap, prior, iterations } = { ...DEFAULTS, ...options };
  const out = new Map();
  if (!sets.length) return out;

  const index = new Map(), keys = [];
  const id = (k) => { let i = index.get(k); if (i === undefined) { i = keys.length; index.set(k, i); keys.push(k); } return i; };
  const n = sets.length;
  const A = new Int32Array(n), B = new Int32Array(n), W = new Float64Array(n);
  const won = new Uint8Array(n);

  // Rendimientos decrecientes: si dos jugadores se enfrentan más de repeatCap veces, cada set entre ellos pesa menos.
  // Depende solo de cuántos sets hubo, no del orden, para no favorecer a quien ganó primero.
  const pairOf = (s) => (s.a < s.b ? s.a + "|" + s.b : s.b + "|" + s.a);
  const times = new Map();
  for (const s of sets) times.set(pairOf(s), (times.get(pairOf(s)) ?? 0) + 1);
  sets.forEach((s, i) => {
    A[i] = id(s.a); B[i] = id(s.b); won[i] = s.aWon ? 1 : 0;
    const age = Math.max(0, (asOf - s.t) / 86400);
    const repeats = times.get(pairOf(s));
    W[i] = Math.pow(0.5, age / halfLifeDays) * (repeats <= repeatCap ? 1 : Math.sqrt(repeatCap / repeats));
  });

  const m = keys.length;
  const wins = new Float64Array(m).fill(prior / 2), count = new Int32Array(m), real = new Int32Array(m);
  for (let i = 0; i < n; i++) {
    wins[A[i]] += W[i] * won[i]; wins[B[i]] += W[i] * (1 - won[i]);
    count[A[i]]++; count[B[i]]++; real[A[i]] += won[i]; real[B[i]] += 1 - won[i];
  }

  let s = new Float64Array(m).fill(1);
  const den = new Float64Array(m), next = new Float64Array(m);
  for (let it = 0; it < iterations; it++) {
    for (let k = 0; k < m; k++) den[k] = prior / (s[k] + 1);
    for (let i = 0; i < n; i++) { const d = W[i] / (s[A[i]] + s[B[i]]); den[A[i]] += d; den[B[i]] += d; }
    let logSum = 0;
    for (let k = 0; k < m; k++) { next[k] = wins[k] / den[k]; logSum += Math.log(next[k]); }
    const g = Math.exp(logSum / m);
    let change = 0;
    for (let k = 0; k < m; k++) { next[k] /= g; change = Math.max(change, Math.abs(Math.log(next[k] / s[k]))); }
    s = Float64Array.from(next);
    if (change < 1e-7) break;
  }
  keys.forEach((k, i) => out.set(k, { strength: s[i], sets: count[i], wins: real[i] }));
  return out;
}

// Modificadores muy ligeros sobre el rating. Los resultados mandan; esto solo desempata y matiza.
// Orden de importancia: honestidad > tierlist del personaje > dificultad del personaje.
// El factor de las reglas (p. ej. 1.25) se atenúa: 1 + peso × (factor − 1).
export const LIGHT = { honesty: 0.5, tier: 0.15, difficulty: 0.1 };

/**
 * character: { tier, difficulty, honesty } de las reglas (puede ser undefined).
 * multipliers: rules.multipliers. active: Set o arreglo con "honesty" | "tier" | "difficulty".
 * Regresa el factor final por el que se multiplica el rating (1 = sin efecto).
 * Los porcentajes de cada modificador se SUMAN (−2.5% y +2.5% dan 0), no se multiplican entre sí.
 */
export function modifierFactor(character, multipliers, active) {
  if (!character) return 1;
  const on = new Set(active);
  let f = 1;
  for (const k of Object.keys(LIGHT)) {
    const m = multipliers?.[k]?.[character[k]];
    if (on.has(k) && typeof m === "number") f += LIGHT[k] * (m - 1);
  }
  return f;
}
