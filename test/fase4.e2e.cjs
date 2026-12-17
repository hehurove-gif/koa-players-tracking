// Plan de pruebas de Fase 4: parámetros activables del ranking. start.gg simulado, base temporal.
const http = require('http'), cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const repo = path.resolve(__dirname, '..');
const roster = require(repo + '/src/roster.json');
const ev = (id, seed, placement) => ({ id, name: 'Ultimate Singles', slug: 'tournament/' + id, startAt: 1796000000 - id, numEntrants: 64,
  tournament: { name: 'Torneo ' + id + ' (simulado)' }, userEntrant: { initialSeedNum: seed, isDisqualified: false, standing: { placement, isFinal: true } } });
const tres = (base, seed, placement) => [0, 1, 2].map(i => ev(base + i, seed, placement));
// El primero del roster gana siendo seed 1; el segundo queda 5° siendo seed 33; el resto sale temprano cumpliendo su seed.
const byId = { [parseInt(roster[0].slug.slice(5), 16)]: tres(300, 1, 1), [parseInt(roster[1].slug.slice(5), 16)]: tres(400, 33, 5) };
const mock = http.createServer((req, res) => { let b = ''; req.on('data', c => b += c).on('end', () => {
  const q = JSON.parse(b), v = q.variables;
  const empty = { pageInfo: { totalPages: 1 }, nodes: [] };
  let data;
  if (q.query.includes('KoaEventos')) data = { tournaments: empty, calendario: { tournaments: empty } };
  else if (q.query.includes('query S')) data = { user: { player: { id: 1, sets: empty } } };
  else if (q.query.includes('query U')) data = { user: { id: parseInt(v.slug.slice(5), 16), player: { gamerTag: 'x' } } };
  else data = { user: { events: { pageInfo: { totalPages: 1 }, nodes: byId[v.id] || tres(500, 49, 49) } } };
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
    check((await fetch(U + '/api/data?off=seed')).status === 401, 'la simulación pide sesión');
    br = await chromium.launch();
    const p = await br.newPage({ viewport: { width: 1100, height: 1300 } });
    const api = (q = '') => p.evaluate(q => fetch('/api/data' + q).then(async r => ({ status: r.status, ...(await r.json()) })), q);
    const rows = () => p.locator('#ranked [data-row]').evaluateAll(es => es.map(e => e.dataset.row));
    const settle = () => p.waitForTimeout(1500);
    const toggle = async (k) => { await p.click(`[data-param=${k}]`); await settle(); };
    await p.goto(U);
    await p.fill('#password', 'prueba123'); await p.click('#login-form button');
    let d;
    for (let i = 0; i < 90; i++) {
      d = await api();
      if (d.players?.length && d.players.every(x => !x.startgg_user_id.startsWith('pending:'))) break;
      await p.waitForTimeout(1000);
    }
    await p.reload(); await settle();
    const [A, B] = [roster[0].tag, roster[1].tag];
    const official = await rows();
    check(official[0] === A && official[1] === B, 'ranking oficial: primero el que gana, luego el que rompe su seed');
    check(await p.locator('[data-delta]').count() === 0, 'sin simulación no se muestran cambios de lugar');
    await p.click('#params summary');
    check(await p.locator('#glossary').count() === 1, 'hay una explicación de Puntos, Mérito y SPR');
    await p.click('#glossary summary');
    check((await p.locator('#glossary').innerText()).includes('Seed Performance Rating'), 'la explicación define el SPR');
    check(await p.locator('[data-param]:checked').count() === 5, 'los 5 parámetros empiezan activados');

    await toggle('position');
    check((await rows())[0] === B, 'sin posición sube a #1 el que más supera su seed');
    check(await p.locator(`#ranked [data-row="${B}"] [data-delta]`).getAttribute('data-delta') === '1', 'se indica que subió 1 lugar');
    check(await p.locator(`#ranked [data-row="${A}"] [data-delta]`).innerText().then(t => t.startsWith('▼')), 'y que el otro bajó');
    check(await p.locator('[data-param=seed]').isDisabled(), 'no se pueden apagar posición y seed a la vez');
    await toggle('position');
    check((await rows()).join() === official.join(), 'al reactivar posición regresa el orden oficial');

    await toggle('seed');
    let s = await api('?off=seed');
    const win = s.results.find(r => r.event_id === '300');
    check(win.points === 10, 'sin seed los puntos son solo posición');
    check(await p.locator('[data-param=tier]').isDisabled(), 'sin seed, los multiplicadores de personaje se bloquean');
    await toggle('seed');

    const mult = async (off) => (await api('?off=' + off)).results.find(r => r.event_id === '300').multiplier;
    const full = d.results.find(r => r.event_id === '300').multiplier;
    const parts = [await mult('difficulty,honesty'), await mult('tier,honesty'), await mult('tier,difficulty')];
    check(Math.abs(parts[0] * parts[1] * parts[2] - full) < 1e-9, 'tierlist, dificultad y honestidad se apagan por separado');
    check(await mult('tier,difficulty,honesty') === 1, 'con los tres apagados el multiplicador es 1');

    await toggle('honesty');
    const box = (await p.locator('#params').innerText()).toLowerCase();
    check(box.includes('apagado') && box.includes('activo'), 'cada parámetro dice si está activo o apagado');
    await toggle('honesty');
    await p.locator('#sim-weight').fill('0'); await settle();
    check((await rows())[0] === B, 'el control de peso reordena el ranking');
    check((await p.locator('#params summary').innerText()).includes('simulación'), 'se avisa que es una simulación');
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/fase4.png' });
    await p.click('#sim-reset'); await settle();
    check((await rows()).join() === official.join() && await p.locator('[data-delta]').count() === 0, '"Volver al ranking oficial" lo deja como estaba');

    const after = await api();
    check(JSON.stringify(after.rules) === JSON.stringify(d.rules) && JSON.stringify(after.results) === JSON.stringify(d.results), 'simular no guardó nada');
    check((await api('?off=nada')).status === 400, 'rechaza un parámetro que no existe');
    check((await api('?off=seed,position')).status === 400, 'el API rechaza apagar posición y seed');
    check((await api('?weight=7')).status === 400, 'rechaza un peso fuera de rango');

    await p.setViewportSize({ width: 390, height: 844 });
    await toggle('tier');
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'en celular no hay scroll horizontal con el panel abierto');
  } catch (e) { console.log('ERROR', e.message); failures++; }
  console.log('fallas:', failures);
  process.exitCode = failures ? 1 : 0;
  await br?.close(); w.kill(); mock.close();
})();
