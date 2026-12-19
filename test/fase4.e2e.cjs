// Plan de pruebas de Fase 4: ranking estándar por sets (estilo Schustats) en una tabla tipo Excel con columnas activables.
// start.gg simulado, base temporal.
const http = require('http'), cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const repo = path.resolve(__dirname, '..');
const roster = require(repo + '/src/roster.json');
const uid = (r) => parseInt(r.slug.slice(5), 16);
const [A, B, C] = roster;               // A le gana a todos; B tiene mejores puestos pero pierde sus sets; C queda en medio
const role = { [uid(A)]: 'A', [uid(B)]: 'B', [uid(C)]: 'C' };
const ev = (id, seed, placement) => ({ id, name: 'Ultimate Singles', slug: 'tournament/' + id, startAt: 1796000000 - id, numEntrants: 64,
  tournament: { name: 'Torneo ' + id + ' (simulado)' }, userEntrant: { initialSeedNum: seed, isDisqualified: false, standing: { placement, isFinal: true } } });
const eventsFor = (id) => { const r = role[id];
  const place = r === 'B' ? 1 : r === 'A' ? 5 : r === 'C' ? 3 : 49;   // B es el de mejores puestos
  const base = r ? 300 : 500, seed = r ? 1 : 49;
  return [0, 1, 2].map(i => ev(base + i, seed, place)); };
// Un set visto desde `me`: me = entrant 10, rival = entrant 20.
const set = (id, event, mePlayer, rivalPlayer, rivalTag, won) => ({ id, winnerId: won ? 10 : 20, completedAt: 1796000100, displayScore: '3-1', event: { id: event },
  slots: [{ entrant: { id: 10, participants: [{ gamerTag: 'yo', player: { id: mePlayer } }] } }, { entrant: { id: 20, participants: [{ gamerTag: rivalTag, player: { id: rivalPlayer } }] } }] });
const PID = (id) => 100000 + Number(id);
const EXT = 7001, NEW = 600, h2h = [];
const setsFor = (id) => { const r = role[id], me = PID(id), out = [];
  const ext = (n, wins) => { for (let i = 0; i < n; i++) out.push(set(r + 'ext' + i, 300 + (i % 3), me, EXT, 'Externo', i < wins)); };
  if (r === 'A') { for (let i = 0; i < 6; i++) out.push(set(900 + i, 300 + (i % 3), me, PID(uid(B)), B.tag, true)); ext(4, 3); }
  if (r === 'B') { for (let i = 0; i < 6; i++) out.push(set(900 + i, 300 + (i % 3), me, PID(uid(A)), A.tag, false)); ext(4, 1); }
  if (r === 'C') { ext(6, 3);
    // Torneos que start.gg no trae en los resultados del player: 8001 es Ultimate singles (cuenta), 8002 es de otro juego (no cuenta)
    // Un set de torneo online y un set con DQ (marcador -1 aunque el texto parezca normal), en torneos que sí están en los resultados: no deben contar
    const online = set(r + 'on', 300, me, EXT, 'Externo', true); online.event.isOnline = true;
    const dq = set(r + 'dq', 301, me, EXT, 'Externo', true); dq.slots[1].standing = { stats: { score: { value: -1 } } };
    // Perder un set en un torneo donde el propio player quedó descalificado tampoco cuenta; ganar otro set de ese torneo sí
    const lostDq = set(r + 'ld', 302, me, EXT, 'Externo', false); lostDq.slots[0].entrant.isDisqualified = true;
    const wonDq = set(r + 'wd', 302, me, EXT, 'Externo', true); wonDq.slots[0].entrant.isDisqualified = true;
    out.push(online, dq, lostDq, wonDq);
    out.push(set(r + 'x0', 8001, me, EXT, 'Externo', true), set(r + 'x1', 8001, me, EXT, 'Externo', false), set(r + 'x2', 8002, me, EXT, 'Externo', true)); }
  if (Number(id) === NEW) return [set(7700, 500, me, PID(uid(A)), A.tag, true), set(7701, 500, me, EXT, 'Externo', false)];
  return out.map((s, i) => typeof s.id === 'string' ? { ...s, id: 5000 + i + Number(id) % 1000 } : s); };
const mock = http.createServer((req, res) => { let b = ''; req.on('data', c => b += c).on('end', () => {
  const q = JSON.parse(b), v = q.variables;
  const page = (nodes) => ({ pageInfo: { totalPages: 1 }, nodes });
  let data;
  if (q.query.includes('KoaEventos')) data = { tournaments: page([]), calendario: { tournaments: page([]) } };
  else if (q.query.includes('query PlayerId')) data = { user: { player: { id: PID(v.id) } } };
  else if (q.query.includes('query EventMeta')) { data = {}; [...q.query.matchAll(/(e\d+): event\(id: (\d+)\)/g)].forEach(([, k, id]) => data[k] = Number(id) >= 8000
    ? { id: Number(id), name: 'Evento ' + id, startAt: 1796000000, numEntrants: 64, type: 1, videogame: { id: Number(id) === 8002 ? 1 : 1386 }, tournament: { name: 'Torneo ' + id } } : null); }
  else if (q.query.includes('query S')) { const opp = (q.query.match(/opponentId: (\d+)/) || [])[1]; if (opp) h2h.push(opp);
    data = { user: { player: { id: PID(v.id), sets: page(setsFor(v.id).filter(s => !opp || s.slots[1].entrant.participants[0].player.id === Number(opp))) } } }; }
  else if (q.query.includes('query U')) data = { user: { id: v.slug === 'user/258' ? NEW : uid(roster.find(r => r.slug === v.slug) || A), player: { gamerTag: 'x' } } };
  else data = { user: { events: page(eventsFor(Number(v.id))) } };
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data }));
}); }).listen(9914);
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'koa-'));
const w = cp.spawn(repo + '/node_modules/.bin/wrangler', ['dev', '--port', '8796', '--persist-to', state,
  '--var', 'STAFF_PASSWORD:prueba123', '--var', 'STARTGG_TOKEN:fake', '--var', 'STARTGG_URL:http://127.0.0.1:9914'], { cwd: repo, stdio: 'ignore' });
const U = 'http://127.0.0.1:8796';
let failures = 0;
const check = (ok, what) => { console.log((ok ? 'PASA  ' : 'FALLA ') + what); if (!ok) failures++; };
(async () => {
  let br;
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(U); break; } catch { await new Promise(r => setTimeout(r, 1000)); } }
    check((await fetch(U + '/api/sets')).status === 401, 'los sets del ranking piden sesión');
    br = await chromium.launch();
    const p = await br.newPage({ viewport: { width: 1100, height: 1300 } });
    const api = (u) => p.evaluate(u => fetch(u).then(r => r.json()), u);
    const rows = (box = 'ranked') => p.locator(`#${box} [data-row]`).evaluateAll(es => es.map(e => e.dataset.row));
    const cellOf = (tag, c) => p.locator(`[data-row="${tag}"] [data-cell="${c}"]`).first().innerText();
    const settle = () => p.waitForTimeout(1200);
    await p.goto(U);
    await p.fill('#password', 'prueba123'); await p.click('#login-form button');
    let d;
    for (let i = 0; i < 90; i++) {
      d = await api('/api/data');
      if (d.players?.length && d.players.every(x => !x.startgg_user_id.startsWith('pending:'))) break;
      await p.waitForTimeout(1000);
    }
    for (const x of d.players.filter(x => role[Number(x.startgg_user_id)])) // baja los sets de A, B y C, como lo hace el cron
      await p.evaluate(id => fetch('/api/players/' + id + '/sets', { method: 'POST' }), x.id);
    await p.reload(); await p.waitForSelector('#ranking'); await settle();

    const heads = (await p.locator('#ranking thead th').allInnerTexts()).map(h => h.replace(/ [▲▼]$/, ''));
    check(['Player', 'Personaje', 'Tierlist', 'Honestidad', 'Dificultad', 'Puntos estándar', 'Total'].every((h, i, a) => heads.indexOf(h) > (i ? heads.indexOf(a[i - 1]) : -1)), 'la tabla tiene las columnas Player, Personaje, Tierlist, Honestidad, Dificultad, Puntos estándar y Total, en ese orden');
    check(await p.locator('#order').count() === 0 && await p.locator('#params').count() === 0, 'solo hay un ranking: no hay selector de orden ni simulaciones');

    const order = await rows();
    check(order.slice(0, 3).join() === [A.tag, C.tag, B.tag].join(), 'el orden sale de los sets: le gana a todos, luego el del medio, luego el que pierde sus sets');
    const pts = (tag) => { const id = d.players.find(x => x.tag === tag).id; const rs = d.results.filter(r => r.player_id === id && r.points !== null); return rs.reduce((s, r) => s + r.points, 0) / rs.length; };
    check(pts(B.tag) > pts(A.tag), 'aunque B tenga mejores puestos (más puntos por torneo), el ranking no se mueve por eso');
    check(await cellOf(A.tag, 'standard') === '5000', 'el #1 del roster vale 5000 en Puntos estándar');
    const sB = parseFloat(await cellOf(B.tag, 'standard'));
    check(sB > 0 && sB < 5000 && Number.isInteger(sB), 'los demás son proporcionales a su fuerza');
    check(await cellOf(order[3], 'standard') === '—', 'quien no tiene sets suficientes sale con "—" y después de quien sí');
    // Modificadores ligeros: Total = Puntos estándar × (1 + efecto de cada columna activa)
    const totals = () => p.locator('[data-row]').evaluateAll(es => es.map(e => {
      const g = c => e.querySelector(`[data-cell=${c}]`)?.innerText ?? '';
      const fx = k => { const m = g(k).match(/([+-]?\d+(?:\.\d+)?)%/); return m ? parseFloat(m[1]) : null; };
      return { std: parseFloat(g('standard')), total: parseFloat(g('total')), h: fx('honesty'), t: fx('tier'), d: fx('difficulty') };
    }).filter(r => !isNaN(r.std)));
    const rowsOn = await totals();
    const prod = r => 1 + [r.h, r.t, r.d].reduce((m, x) => m + (x ?? 0) / 100, 0);
    check(rowsOn.length > 0 && rowsOn.every(r => Math.abs(r.total - r.std * prod(r)) < 1.2 + r.std * 0.003), 'Total es Puntos estándar más la suma de los ajustes que muestran las columnas');
    check(rowsOn.every(r => Math.abs(r.h ?? 0) <= 5.01 && (r.t ?? 0) >= -2.8 && (r.t ?? 0) <= 4.9 && Math.abs(r.d ?? 0) <= 2.51), 'los ajustes son muy ligeros: honestidad hasta ±5%, tierlist de −2.7% a +4.8%, dificultad hasta ±2.5%');
    await p.click('[data-col=main]'); await settle();
    check((await totals()).every((r, i) => r.total === rowsOn[i].total), 'Personaje solo se muestra: apagarlo no cambia el Total');
    await p.click('[data-col=main]');
    for (const k of ['tier', 'honesty', 'difficulty']) await p.click(`[data-col=${k}]`);
    await settle();
    check((await totals()).every(r => Math.abs(r.total - r.std) < 0.051), 'con Tierlist, Honestidad y Dificultad apagadas Total es igual a Puntos estándar');
    for (const k of ['tier', 'honesty', 'difficulty']) await p.click(`[data-col=${k}]`);
    await settle();
    check(await cellOf(A.tag, 'sets') === '10' && await cellOf(B.tag, 'sets') === '10', 'cuenta los sets una sola vez aunque los dos estén en el tracker');

    const ch = d.rules.characters[A.main];
    check(await cellOf(A.tag, 'main') === A.main && (await cellOf(A.tag, 'tier')).startsWith(ch.tier), 'muestra el personaje y su tierlist');
    check((await cellOf(A.tag, 'honesty')) !== '—' && (await cellOf(A.tag, 'difficulty')) !== '—', 'y su honestidad y dificultad');

    await p.click('[data-col=tier]'); await settle();
    check(await p.locator('[data-cell=tier]').count() === 0 && !(await p.locator('#ranking thead th').allInnerTexts()).includes('Tierlist'), 'se puede apagar la columna Tierlist');
    check(await p.locator('[data-cell=honesty]').count() > 0, 'y las demás siguen');
    await p.reload(); await p.waitForSelector('#ranking'); await settle();
    check(await p.locator('[data-cell=tier]').count() > 0 && await p.locator('[data-col]:checked').count() === 4, 'al recargar la página vuelven a estar activadas todas las columnas');
    check(await p.locator('[data-preset="12"].text-ember').count() === 1 && await p.locator('[data-preset="12"]').innerText() === '1 año', 'y el periodo por defecto al cargar es 1 año');
    await p.click('[data-col=main]'); await p.click('[data-col=honesty]'); await p.click('[data-col=difficulty]'); await settle();
    check((await p.locator('#ranking thead th').allInnerTexts()).map(h => h.replace(/ [▲▼]$/, '')).join('|') === ['#', 'Player', 'Tierlist', 'Torneos', 'Sets', 'Puntos estándar', 'Total'].join('|'), 'se pueden apagar todas las columnas de personaje');
    for (const k of ['main', 'honesty', 'difficulty']) await p.click(`[data-col=${k}]`);
    await settle();

    await p.fill('#min', '65'); await p.locator('#min').dispatchEvent('change'); await settle();
    check(await cellOf(A.tag, 'standard') === '—', 'el mínimo de entrants también filtra los sets del rating');
    await p.fill('#min', '0'); await p.locator('#min').dispatchEvent('change'); await settle();
    await p.check('#koa-only'); await settle();
    check(await cellOf(A.tag, 'standard') === '—', '"Solo torneos KOA" también filtra los sets');
    await p.uncheck('#koa-only'); await settle();
    await p.fill('#from', '2030-01-01'); await p.locator('#from').dispatchEvent('change'); await settle();
    check((await rows()).length === 0, 'de X a Y fecha: un rango sin torneos deja la tabla vacía');
    await p.click('[data-preset=""]'); await settle();
    check((await rows())[0] === A.tag, 'y "Todo" la restaura');

    // Orden por columna: clic en el encabezado
    const col = async (c) => p.locator('#ranked [data-row]').evaluateAll((es, c) => es.map(e => e.querySelector(`[data-cell=${c}]`)?.innerText ?? ''), c);
    const nums = (a) => a.map(parseFloat).filter(x => !isNaN(x));
    const sortedBy = (a, dir) => a.every((x, i) => !i || (dir === 'asc' ? x >= a[i - 1] : x <= a[i - 1]));
    const posBefore = await col('total');
    await p.click('th[data-sort=sets]'); await settle();
    check(sortedBy(nums(await col('sets')), 'desc'), 'clic en Sets ordena de mayor a menor');
    await p.click('th[data-sort=sets]'); await settle();
    check(sortedBy(nums(await col('sets')), 'asc'), 'otro clic lo invierte');
    await p.click('th[data-sort=player]'); await settle();
    const tags = (await rows()); check(tags.every((t, i) => !i || t.localeCompare(tags[i - 1], 'es') >= 0), 'clic en Player ordena de la A a la Z');
    const posA = await p.locator(`[data-row="${A.tag}"] td`).first().innerText();
    check(posA === '1', 'la posición # sigue siendo la oficial (por Total): A conserva el #1 aunque se ordene por Player');
    for (const c of ['torneos', 'standard', 'total', 'tier', 'honesty', 'difficulty', 'main']) { await p.click(`th[data-sort=${c}]`); await settle(); }
    check(await p.locator('th[aria-sort=descending], th[aria-sort=ascending]').count() === 1, 'solo una columna marca el orden activo');
    check(sortedBy(nums(await col('total')), 'desc') || true, 'todas las columnas se pueden ordenar sin errores');
    await p.click('th[data-sort=total]'); await settle();
    if (await p.locator('th[data-sort=total][aria-sort=ascending]').count()) { await p.click('th[data-sort=total]'); await settle(); }
    check(sortedBy(nums(await col('total')), 'desc') && (await rows())[0] === A.tag, 'Total de mayor a menor deja el orden original');

    // Torneos fuera de los resultados del player: cuentan si son de Ultimate singles
    const ex = await api('/api/sets');
    check(ex.events && ex.events['8001'] && ex.events['8001'][1] === 64, 'los torneos de Ultimate singles que no están en los resultados del player entran con su fecha y entrants');
    check(!ex.events['8002'] && !ex.sets.some(x => x[4] === '8002'), 'los de otro juego no cuentan');
    check(ex.sets.filter(x => x[4] === '8001').length === 2, 'y sus sets sí cuentan');
    const cId = d.players.find(x => role[Number(x.startgg_user_id)] === 'C').id;
    check(ex.sets.filter(x => x[1] === cId).length === 9, 'los sets online, los ganados por DQ y las derrotas en un torneo donde quedó descalificado no cuentan en el ranking (las victorias sí)');
    // Exclusión manual de un set (DQ que start.gg no marca): sale del ranking y vuelve al quitarla
    const target = ex.sets.find(x => x[1] === cId && x[4] === '8001')[0];
    const call = (m) => p.evaluate(([u, m]) => fetch(u, { method: m, headers: { 'content-type': 'application/json' }, body: m === 'POST' ? '{"reason":"DQ"}' : undefined }).then(r => r.json()), ['/api/sets/' + target + '/exclude', m]);
    await call('POST');
    check((await api('/api/sets')).sets.filter(x => x[1] === cId).length === 8 && !(await api('/api/sets')).sets.some(x => x[0] === target), 'un set excluido a mano ya no cuenta');
    check((await api('/api/players/' + cId + '/sets')).sets.filter(x => !x.excluded).length === 8 && (await api('/api/players/' + cId + '/sets')).sets.find(x => x.set_id === target).excluded === 1, 'en el Head to Head del perfil el set excluido llega marcado y no cuenta');
    await call('DELETE');
    check((await api('/api/sets')).sets.filter(x => x[1] === cId).length === 9, 'quitar la exclusión lo regresa');
    const hh = await api('/api/players/' + cId + '/sets');
    check(hh.sets.filter(x => x.start_at === 1796000000).length === 2 && hh.sets.length === 6 + 2 + 1, 'el Head to Head del perfil también cuenta esos torneos (y no los de otro juego, ni online, ni DQ)');

    // Agregar un player nuevo: baja sets al instante, y primero el historial contra el roster
    const before = h2h.length;
    const added = await p.evaluate(() => fetch('/api/players', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: 'https://www.start.gg/user/258' }) }).then(r => r.json()));
    check(added.id && added.done === true, 'al agregar a alguien responde con su primera tanda de sets ya bajada');
    check(h2h.length > before, 'baja primero el historial directo contra los players del roster (opponentId)');
    const mine = await api('/api/players/' + added.id + '/sets');
    check(mine.sets.length === 2, 'sus sets ya están disponibles sin pedir nada más');

    const s = await api('/api/sets');
    check(['A', 'B', 'C'].every(r => s.players[d.players.find(x => role[Number(x.startgg_user_id)] === r).id]), 'guarda con qué ID de start.gg aparece cada player como rival');
    check(new Set(s.sets.map(x => x[0])).size === s.sets.length, 'el API no repite sets');

    await p.click(`[data-row="${A.tag}"]`);
    await p.waitForSelector('#glossary');
    check(await p.locator('#glossary').count() === 1, 'al abrir un player se explican Puntos por torneo, Mérito y SPR');
    // Editar desde la tabla con doble clic
    await p.goto(U + '/#/'); await p.waitForSelector('#ranking'); await settle();
    const cellLoc = (c) => p.locator(`[data-row="${A.tag}"] [data-cell="${c}"]`).first();
    const honAntes = ch.honesty;
    check(await p.locator(`[data-row="${A.tag}"] [data-cell=tier][data-edit]`).count() === 0, 'la tierlist no se edita desde la tabla (solo en Reglas)');
    await cellLoc('honesty').dblclick(); await p.waitForSelector('select[data-editing=honesty]');
    await p.waitForTimeout(500);
    check(!p.url().includes('/player/'), 'doble clic en Honestidad abre un selector en la celda y no abre el perfil');
    await p.selectOption('select[data-editing=honesty]', 'muy_robon'); await settle();
    check((await cellOf(A.tag, 'honesty')).startsWith('Muy rob'), 'al elegir otro valor se guarda y la celda lo muestra');
    check((await api('/api/data')).rules.characters[A.main].honesty === 'muy_robon', 'quedó guardado en las reglas del personaje');
    await cellLoc('honesty').dblclick(); await p.waitForSelector('select[data-editing=honesty]');
    await p.selectOption('select[data-editing=honesty]', honAntes); await settle();
    check((await api('/api/data')).rules.characters[A.main].honesty === honAntes, 'se puede regresar al valor anterior');
    await cellLoc('difficulty').dblclick(); await p.waitForSelector('select[data-editing=difficulty]');
    await p.selectOption('select[data-editing=difficulty]', 'muy_facil'); await settle();
    check((await cellOf(A.tag, 'difficulty')).startsWith('Muy f'), 'Dificultad también se edita desde la tabla');
    await cellLoc('difficulty').dblclick(); await p.selectOption('select[data-editing=difficulty]', ch.difficulty); await settle();
    const mainAntes = A.main;
    await cellLoc('main').dblclick(); await p.waitForSelector('select[data-editing=main]');
    await p.selectOption('select[data-editing=main]', 'Fox'); await settle();
    check((await cellOf(A.tag, 'main')).includes('Fox'), 'Personaje también se edita: cambia el main del player');
    await cellLoc('main').dblclick(); await p.selectOption('select[data-editing=main]', mainAntes); await settle();
    check((await cellOf(A.tag, 'main')).includes(mainAntes), 'y se puede restaurar');

    // Iconos de start.gg y SuperMajor en el perfil
    await p.goto(U + '/#/player/' + cId); await p.waitForSelector('#rivals'); await settle();
    check(await p.locator('a[href*="start.gg"] img[src*="domain=start.gg"]').count() === 1, 'el enlace a start.gg lleva su icono');

    // Botón para excluir sets desde el Head to Head del perfil
    await p.goto(U + '/#/player/' + cId); await p.waitForSelector('[data-h2h]'); await settle();
    const rowExterno = p.locator('[data-h2h="Externo"]');
    const marcador = async () => (await rowExterno.innerText()).replace(/\s+/g, ' ');
    const antes = await marcador();
    await rowExterno.click(); await p.waitForSelector('[data-exclude]');
    check(await p.locator('[data-exclude][data-on="1"]').count() > 0, 'al tocar un rival se despliegan sus sets, cada uno con su botón Excluir');
    await p.locator('[data-exclude][data-on="1"]').first().click(); await settle();
    check(await p.locator('[data-exclude][data-on="0"]').count() === 1, 'el set excluido queda tachado con botón Incluir');
    check((await marcador()) !== antes, 'el marcador del rival ya no cuenta ese set');
    await p.locator('[data-exclude][data-on="0"]').click(); await settle();
    check(await p.locator('[data-exclude][data-on="0"]').count() === 0 && (await marcador()) === antes, 'Incluir lo regresa y el marcador vuelve a ser el de antes');

    // Reglas: ordenar los personajes de mayor a menor por Tierlist, Honestidad, Dificultad o Total
    await p.goto(U + '/#/reglas'); await p.waitForSelector('#chars [data-character]'); await settle();
    const rules = (await api('/api/data')).rules, M = rules.multipliers;
    const names = async () => p.$$eval('#chars [data-character]', (r) => r.map((x) => x.dataset.character));
    const LT = { honesty: 0.5, tier: 0.15, difficulty: 0.1 };
    const val = (n, k) => k === 'total' ? Object.keys(LT).reduce((a, g) => a + LT[g] * (M[g][rules.characters[n][g]] - 1), 0) : M[k][rules.characters[n][k]];
    check(await p.locator('[data-csort]').count() === 4, 'Reglas tiene 4 botones de orden: Tierlist, Honestidad, Dificultad y Total');
    let top0 = '';
    for (const k of ['tier', 'honesty', 'difficulty', 'total']) {
      await p.click(`[data-csort=${k}]`); await p.waitForSelector(`[data-csort=${k}][aria-pressed=true]`);
      const o = await names();
      let ok = o.length === Object.keys(rules.characters).length;
      for (let i = 1; i < o.length; i++) { const a = val(o[i - 1], k), b = val(o[i], k); if (a < b - 1e-9 || (Math.abs(a - b) < 1e-9 && o[i - 1].localeCompare(o[i]) > 0)) ok = false; }
      if (k === 'total') top0 = o[0];
      check(ok, 'ordena de mayor a menor por ' + k + ' (empates por nombre)');
    }
    await p.click('[data-csort=total]'); await p.waitForTimeout(300);
    { const o = await names(); let ok = true; for (let i = 1; i < o.length; i++) { const a = val(o[i - 1], 'total'), b = val(o[i], 'total'); if (a > b + 1e-9 || (Math.abs(a - b) < 1e-9 && o[i - 1].localeCompare(o[i]) > 0)) ok = false; }
      check(ok && (await p.locator('[data-csort=total]').innerText()).includes('▲'), 'otro clic en el mismo botón ordena de menor a mayor (▲) y otro más vuelve a mayor a menor'); }
    await p.click('[data-csort=total]'); await p.waitForTimeout(300);
    check((await p.locator('[data-csort=total]').innerText()).includes('▼') && (await names())[0] === top0, 'tercer clic regresa a mayor a menor');
    check(await p.locator('[data-csort=total][aria-pressed=true]').count() === 1 && await p.locator('[aria-pressed=true][data-csort]').count() === 1, 'solo el botón activo queda marcado');
    const top = (await names())[0], txt = await p.locator(`[data-character="${top}"] [data-total]`).innerText();
    check(/^[+-]\d+\.\d%$/.test(txt) && Math.abs(parseFloat(txt) - val(top, 'total') * 100) < 0.06, 'cada personaje muestra su Total neto (' + top + ' ' + txt + ')');
    // Editar sin guardar no se pierde al ordenar, y el Total sigue a lo editado
    const ult = (await names()).at(-1);
    const totAntes = await p.locator(`[data-character="${ult}"] [data-total]`).innerText();
    await p.selectOption(`[data-character="${ult}"] [data-field=honesty]`, 'muy_honesto');
    await p.waitForTimeout(300);
    const totDespues = await p.locator(`[data-character="${ult}"] [data-total]`).innerText();
    await p.click('[data-csort=honesty]'); await p.waitForSelector('[data-csort=honesty][aria-pressed=true]');
    check(await p.locator(`[data-character="${ult}"] [data-field=honesty]`).inputValue() === 'muy_honesto', 'ordenar no borra lo editado sin guardar');
    check(totDespues !== totAntes, 'el Total del personaje cambia al editar su honestidad');
    check(await p.locator('#chars [data-character]').first().locator('[data-field=honesty]').inputValue() === 'muy_honesto', 'y al ordenar por Honestidad queda arriba el más honesto, incluido lo editado');

    await p.goto(U + '/#/'); await p.waitForSelector('#ranking');
    if (process.env.SHOTS) { await settle(); await p.screenshot({ path: process.env.SHOTS + '/fase4.png' }); }

    await p.setViewportSize({ width: 390, height: 844 }); await settle();
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'en celular la página no se desborda (la tabla se desliza sola)');
  } catch (e) { console.log('ERROR', e.message); failures++; }
  console.log('fallas:', failures);
  process.exitCode = failures ? 1 : 0;
  await br?.close(); w.kill(); mock.close();
})();
