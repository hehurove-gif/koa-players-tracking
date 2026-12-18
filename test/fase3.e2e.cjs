// Plan de pruebas de Fase 3: puntos, torneos KOA y contendientes. start.gg simulado, base temporal.
const http = require('http'), cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const repo = path.resolve(__dirname, '..');
const roster = require(repo + '/src/roster.json');
const ev = (id, startAt, seed, placement, name) => ({ id, name: 'Ultimate Singles', slug: 'tournament/' + id, startAt, numEntrants: 64,
  tournament: { name }, userEntrant: { initialSeedNum: seed, isDisqualified: false, standing: { placement, isFinal: true } } });
const normales = [ev(201, 1796000000, 40, 25, 'SMASH X KOA (simulado)'), ev(202, 1795000000, 40, 25, 'INTER KOA (simulado)'), ev(203, 1794000000, 40, 25, 'Copa ajena x KOA (simulado)')];
const crack = [ev(201, 1796000000, 1, 1, 'SMASH X KOA (simulado)'), ev(202, 1795000000, 1, 1, 'INTER KOA (simulado)'), ev(203, 1794000000, 1, 1, 'Copa ajena x KOA (simulado)')];
const conn = (ids) => ({ pageInfo: { totalPages: 1 }, nodes: ids.map(id => ({ events: [{ id }] })) });
// Ajuste por el ranking de sets (Fase 4): cada player juega 6 sets contra el mismo rival; el Retador los gana todos, los demás 3 de 6.
const setsFor = (uid) => Array.from({ length: 6 }, (_, i) => { const won = String(uid) === '555' ? true : i < 3;
  return { id: Number(uid) * 10 + i, winnerId: won ? 10 : 20, completedAt: 1796000100, displayScore: '3-1', event: { id: 201 + (i % 3) },
    slots: [{ entrant: { id: 10, participants: [{ gamerTag: 'yo', player: { id: 100000 + Number(uid) } }] } }, { entrant: { id: 20, participants: [{ gamerTag: 'Rival', player: { id: 7777 } }] } }] }; });
const mock = http.createServer((req, res) => { let b = ''; req.on('data', c => b += c).on('end', () => {
  const q = JSON.parse(b), v = q.variables;
  let data;
  if (q.query.includes('KoaEventos')) data = { tournaments: conn([201]), calendario: { tournaments: conn([202]) } };
  else if (q.query.includes('query PlayerId')) data = { user: { player: { id: 100000 + Number(v.id) } } };
  else if (q.query.includes('query S')) data = { user: { player: { id: 100000 + Number(v.id), sets: { pageInfo: { totalPages: 1 }, nodes: setsFor(v.id) } } } };
  else if (q.query.includes('query U')) data = { user: { id: v.slug === 'user/1a2b3c4d' ? 555 : parseInt(v.slug.slice(5), 16), player: { gamerTag: 'Retador' } } };
  else data = { user: { events: { pageInfo: { totalPages: 1 }, nodes: String(v.id) === '555' ? crack : normales } } };
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data }));
}); }).listen(9913);
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'koa-'));
const w = cp.spawn(repo + '/node_modules/.bin/wrangler', ['dev', '--port', '8797', '--persist-to', state,
  '--var', 'STAFF_PASSWORD:prueba123', '--var', 'STARTGG_TOKEN:fake', '--var', 'STARTGG_URL:http://127.0.0.1:9913'], { cwd: repo, stdio: 'ignore' });
const U = 'http://127.0.0.1:8797';
let failures = 0;
const check = (ok, what) => { console.log((ok ? 'PASA  ' : 'FALLA ') + what); if (!ok) failures++; };
(async () => {
  let br;
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(U); break; } catch { await new Promise(r => setTimeout(r, 1000)); } }
    check((await fetch(U + '/api/players/1/roster', { method: 'POST' })).status === 401, 'los cambios de roster piden sesión');
    br = await chromium.launch();
    const p = await br.newPage({ viewport: { width: 1100, height: 1500 } });
    p.on('dialog', d => d.accept());
    const api = () => p.evaluate(() => fetch('/api/data').then(r => r.ok ? r.json() : { players: [], results: [] }));
    const rows = (box) => p.locator(`#${box} [data-row]`).evaluateAll(es => es.map(e => e.dataset.row));
    const settle = () => p.waitForTimeout(1500);
    await p.goto(U);
    await p.fill('#password', 'prueba123'); await p.click('#login-form button');
    let d;
    for (let i = 0; i < 90; i++) {
      d = await api();
      if (d.players.length && d.players.every(x => !x.startgg_user_id.startsWith('pending:'))) break;
      await p.waitForTimeout(1000);
    }
    check(d.players.every(x => x.contender === 0), 'el roster precargado queda como roster');
    const koa = (id) => d.results.find(r => r.event_id === String(id)).koa;
    check(koa(201) === 1, 'es KOA un torneo creado por la cuenta de KOA');
    check(koa(202) === 1, 'es KOA un torneo del calendario de la cuenta (INTER KOA)');
    check(koa(203) === 0, 'no es KOA solo por traer "KOA" en el nombre');
    for (const x of d.players) await p.evaluate(id => fetch('/api/players/' + id + '/sets', { method: 'POST' }), x.id);
    await p.reload(); await settle();
    check((await p.locator('#ranking thead th').allInnerTexts()).includes('Puntos estándar'), 'el ranking es el estándar por sets (Puntos estándar)');
    check((await rows('ranked')).length === roster.length, 'el roster sale en el ranking');
    await p.selectOption('#add-as', '1');
    await p.fill('#url', 'https://www.start.gg/user/1a2b3c4d'); await p.click('#add button');
    await p.waitForSelector('#swap-out');
    d = await api();
    const c = d.players.find(x => x.tag === 'Retador');
    check(c.contender === 1, 'se agrega como contendiente');
    const win = d.results.find(r => r.player_id === c.id);
    check(Math.abs(win.points - 8.5) < 0.01, 'ganar de seed 1 sin personaje da 8.5 puntos');
    check(win.spr === 0, 'y su SPR sigue siendo 0');
    check((await p.locator('#points').innerText()) === '8.5', 'el perfil muestra los puntos promedio');
    await p.goto(U + '/#/'); await settle();
    check((await rows('contenders')).join() === 'Retador', 'aparece en la sección de contendientes');
    check(!(await rows('ranked')).includes('Retador'), 'y no se mezcla en el ranking del roster');
    let txt = await p.locator('#contenders').innerText();
    check(txt.includes(`le va mejor que ${roster.length} de ${roster.length} del roster`), 'dice a cuántos del roster les va mejor');
    check(txt.includes('2 KOA'), 'dice cuántos torneos KOA lleva');
    if (process.env.SHOTS) { await p.waitForTimeout(5000); await p.screenshot({ path: process.env.SHOTS + '/fase3.png' }); }
    await p.check('#koa-only');
    check((await p.locator('#contenders [data-row] [data-cell=torneos]').innerText()) === '2', '"Solo torneos KOA" deja fuera los demás');
    await p.uncheck('#koa-only');
    const out = d.players.find(x => x.tag === 'Gokuhan');
    await p.goto(U + '/#/player/' + c.id); await settle();
    await p.selectOption('#swap-out', String(out.id));
    await p.click('[data-promote]');
    await p.waitForSelector('[data-demote]');
    d = await api();
    check(d.players.find(x => x.id === c.id).contender === 0 && d.players.find(x => x.id === out.id).contender === 1, 'el cambio mete a uno y saca al otro');
    await p.goto(U + '/#/'); await settle();
    check((await rows('ranked'))[0] === 'Retador', 'el que entró sale en el ranking, de primero');
    check((await rows('contenders')).join() === 'Gokuhan', 'el que salió queda en contendientes');
    check(d.results.some(r => r.player_id === out.id), 'y conserva su historial');
    const bad = await p.evaluate(([a, b]) => fetch(`/api/players/${a}/roster`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ contender: false, out: b }) }).then(r => r.status), [out.id, out.id]);
    check(bad === 400, 'no se acepta un cambio inválido');
    await p.goto(U + '/#/player/' + c.id); await settle();
    await p.click('[data-demote]');
    await p.waitForSelector('#swap-out');
    check((await api()).players.find(x => x.id === c.id).contender === 1, 'un player del roster se puede pasar a contendientes');
    await p.goto(U + '/#/reglas'); await settle();
    check(await p.locator('#weight').inputValue() === '70', 'el peso de la posición empieza en 70%');
    await p.fill('#weight', '100'); await p.click('button[value=all]'); await settle();
    d = await api();
    check(d.results.find(r => r.player_id === c.id).points === 10, 'cambiar el peso a 100% recalcula los puntos');
    await p.setViewportSize({ width: 390, height: 844 });
    for (const h of ['#/', '#/player/' + c.id, '#/reglas']) {
      await p.goto(U + '/' + h); await p.waitForTimeout(700);
      check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `en celular no hay scroll horizontal (${h})`);
    }
  } catch (e) { console.log('ERROR', e.message); failures++; }
  console.log('fallas:', failures);
  process.exitCode = failures ? 1 : 0;
  await br?.close(); w.kill(); mock.close();
})();
