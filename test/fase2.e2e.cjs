// Plan de pruebas de Fase 2: evolución, head to head y rivales. start.gg simulado, base temporal.
const http = require('http'), cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const repo = path.resolve(__dirname, '..');
const ev = (id, startAt, seed, placement, name) => ({ id, name: 'Ultimate Singles', slug: 'tournament/' + id, startAt, numEntrants: 128,
  tournament: { name }, userEntrant: { initialSeedNum: seed, isDisqualified: false, standing: { placement, isFinal: true } } });
const events = [ev(101, 1796000000, 17, 7, 'Torneo A (simulado)'), ev(102, 1795000000, 1, 5, 'Torneo B (simulado)')];
const ME = 42;
let nextId = 1;
const set = (event, rivalId, tag, won, extra = {}) => { const id = nextId++; return {
  id, winnerId: won ? 10 : 20, completedAt: 1796000100, displayScore: '3-1', event: { id: event },
  slots: [{ entrant: { id: 10, participants: [{ gamerTag: 'Yo', player: { id: ME } }] } },
          { entrant: { id: 20, participants: [{ gamerTag: tag, player: { id: rivalId } }] } }], ...extra }; };
const doubles = set(101, 904, 'RivalDobles', false);
doubles.slots[1].entrant.participants.push({ gamerTag: 'Otro', player: { id: 905 } });
const PAGES = 12;
const pages = { 1: [
  set(101, 900, 'RivalDuro', false), set(101, 900, 'RivalDuro', false), set(101, 900, 'RivalDuro', false),
  set(102, 901, 'RivalFacil', true), set(102, 901, 'RivalFacil', true),
  set(101, 902, 'RivalDQ', true, { displayScore: 'DQ' }),
  set(101, 903, 'RivalSinTerminar', true, { completedAt: null }),
  set(999, 906, 'RivalDeOtroJuego', false), doubles,
], [PAGES]: [set(102, 907, 'RivalViejo', true)] };
let failSets = true; const asked = [];
const mock = http.createServer((req, res) => { let b = ''; req.on('data', c => b += c).on('end', () => {
  const q = JSON.parse(b);
  if (q.query.includes('query S')) {
    if (failSets) { res.writeHead(500); return res.end(); }
    asked.push(q.variables.page);
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ data: { user: { player: { id: ME, sets: { pageInfo: { totalPages: PAGES }, nodes: pages[q.variables.page] || [] } } } } }));
  }
  const slug = q.variables.slug;
  const data = q.query.includes('query U') ? { user: { id: slug === 'user/1a2b3c4d' ? 555 : parseInt(slug.slice(5), 16), player: { gamerTag: 'PlayerSimulado' } } }
    : { user: { events: { pageInfo: { totalPages: 1 }, nodes: events } } };
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data }));
}); }).listen(9912);
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'koa-'));
const w = cp.spawn(repo + '/node_modules/.bin/wrangler', ['dev', '--port', '8798', '--test-scheduled', '--persist-to', state,
  '--var', 'STAFF_PASSWORD:prueba123', '--var', 'STARTGG_TOKEN:fake', '--var', 'STARTGG_URL:http://127.0.0.1:9912'], { cwd: repo, stdio: 'ignore' });
const U = 'http://127.0.0.1:8798';
let failures = 0;
const check = (ok, what) => { console.log((ok ? 'PASA  ' : 'FALLA ') + what); if (!ok) failures++; };
(async () => {
  let br;
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(U); break; } catch { await new Promise(r => setTimeout(r, 1000)); } }
    check((await fetch(U + '/api/players/1/sets')).status === 401, 'los sets también piden sesión');
    br = await chromium.launch();
    const p = await br.newPage({ viewport: { width: 1100, height: 1150 } });
    p.on('dialog', d => d.accept());
    const has = async (t) => { try { await p.waitForFunction(t => document.body.innerText.toLowerCase().includes(t.toLowerCase()), t, { timeout: 12000 }); return true; } catch { return false; } };
    const set_ = async (sel, v) => { await p.fill(sel, v); await p.locator(sel).dispatchEvent('change'); };
    const tags = (kind) => p.locator(`[data-${kind}]`).evaluateAll((es, k) => es.map(e => e.dataset[k]).sort().join(), kind);
    await p.goto(U);
    await p.fill('#password', 'prueba123'); await p.click('#login-form button');
    let players = [];
    for (let i = 0; i < 60; i++) {
      players = (await p.evaluate(() => fetch('/api/data').then(r => r.ok ? r.json() : { players: [] }))).players;
      if (players.length && players.every(x => !x.startgg_user_id.startsWith('pending:'))) break;
      await p.waitForTimeout(1000);
    }
    await p.evaluate(async (ids) => { for (const id of ids) await fetch('/api/players/' + id, { method: 'DELETE' }); }, players.map(x => x.id));
    await p.reload();
    await p.fill('#url', 'https://www.start.gg/user/1a2b3c4d'); await p.click('#add button');
    check(await has('start.gg respondió 500'), 'si fallan los sets se avisa en el perfil');
    check(await p.locator('[data-event]').count() === 2, 'y el resto del perfil sigue funcionando');
    failSets = false;
    await p.click('[data-retry]');
    check(await has('RivalViejo'), 'reintentar baja el historial completo, hasta la última página');
    check(asked.includes(1) && asked.includes(10) && asked.includes(11) && asked.includes(PAGES), 'se baja en tandas (páginas 1-10 y luego 11-12)');
    check(await tags('h2h') === 'RivalDuro,RivalFacil,RivalViejo', 'fuera DQ, sets sin terminar, dobles y eventos que no están en el tracker');
    check((await p.locator('[data-h2h="RivalDuro"]').innerText()).includes('0 - 3'), 'récord contra RivalDuro: 0 - 3');
    check((await p.locator('[data-h2h="RivalFacil"]').innerText()).includes('2 - 0'), 'récord contra RivalFacil: 2 - 0');
    check(await tags('hard') === 'RivalDuro', 'solo RivalDuro aparece en "se le atoran"');
    check(await p.locator('#evolution').isVisible(), 'la gráfica aparece con 2 torneos');
    check(await p.evaluate(() => JSON.stringify(Chart.getChart(document.querySelector('#evolution')).data.datasets[0].data)) === '[-4,3]', 'la gráfica va en orden cronológico: -4 y luego +3');
    await p.fill('#rival-search', 'facil');
    check(await tags('h2h') === 'RivalFacil', 'buscador de rivales');
    await p.fill('#rival-search', '');
    if (process.env.SHOTS) { await p.waitForTimeout(5000); await p.screenshot({ path: process.env.SHOTS + '/fase2.png' }); }
    await set_('#from', '2026-11-25');
    check(await tags('h2h') === 'RivalDuro', 'el head to head respeta el rango de fechas');
    check(!(await p.locator('#evolution').isVisible()), 'con 1 torneo en el rango no se dibuja gráfica');
    await p.click('[data-preset=""]');
    pages[1].push(set(101, 908, 'RivalNuevo', true));
    await fetch(U + '/__scheduled?cron=17+*+*+*+*'); await p.waitForTimeout(3500);
    await p.reload();
    check(await has('RivalNuevo'), 'el cron trae sets nuevos solo');
    check(await tags('h2h') === 'RivalDuro,RivalFacil,RivalNuevo,RivalViejo', 'sin duplicar ni perder los anteriores');
    pages[1].push(set(101, 909, 'RivalDeHoy', false));
    await p.click('#sync');
    check(await has('RivalDeHoy'), '"Actualizar" también trae sets nuevos');
    await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(500);
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'en celular no hay scroll horizontal en el perfil');
    const id = await p.evaluate(() => Number(location.hash.match(/\d+/)[0]));
    await p.click('#remove');
    await has('Todavía no hay players');
    check(await p.evaluate((id) => fetch(`/api/players/${id}/sets`).then(r => r.json()).then(j => !j.done && !j.sets.length), id), 'quitar un player borra sus sets');
  } catch (e) { console.log('ERROR', e.message); failures++; }
  console.log('fallas:', failures);
  process.exitCode = failures ? 1 : 0;
  await br?.close(); w.kill(); mock.close();
})();
