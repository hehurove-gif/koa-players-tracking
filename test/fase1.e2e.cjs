const http = require('http'), cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const repo = path.resolve(__dirname, '..');
let events = [
  { id: 101, name: 'Ultimate Singles', slug: 'tournament/a/event/singles', startAt: 1796000000, numEntrants: 128, tournament: {name:'Torneo A (simulado)'}, userEntrant: { initialSeedNum: 17, isDisqualified: false, standing: {placement: 7, isFinal: true} } },
  { id: 102, name: 'Ultimate Singles', slug: 'tournament/b/event/singles', startAt: 1795000000, numEntrants: 24, tournament: {name:'Local B (simulado)'}, userEntrant: { initialSeedNum: 1, isDisqualified: false, standing: {placement: 5, isFinal: true} } },
  { id: 103, name: 'Ultimate Singles', slug: 'tournament/c/event/singles', startAt: 1794000000, numEntrants: 60, tournament: {name:'Torneo C (simulado)'}, userEntrant: { initialSeedNum: 9, isDisqualified: true, standing: {placement: 49, isFinal: true} } },
];
const mock = http.createServer((req, res) => { let b=''; req.on('data', c => b+=c).on('end', () => {
  const q = JSON.parse(b);
  const slug = q.variables.slug;
  const data = q.query.includes('query U') ? { user: { id: slug === 'user/1a2b3c4d' ? 555 : parseInt(slug.slice(5), 16), player: { gamerTag: 'PlayerSimulado' } } }
    : { user: { events: { pageInfo: { totalPages: 1 }, nodes: events } } };
  res.writeHead(200, {'content-type':'application/json'}); res.end(JSON.stringify({data}));
});}).listen(9911);
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'koa-'));
const w = cp.spawn(repo + '/node_modules/.bin/wrangler', ['dev','--port','8799','--test-scheduled','--persist-to',state,
  '--var','STAFF_PASSWORD:prueba123','--var','STARTGG_TOKEN:fake','--var','STARTGG_URL:http://127.0.0.1:9911'], { cwd: repo, stdio: ['ignore','pipe','pipe'] });
let log=''; w.stdout.on('data', d => log+=d); w.stderr.on('data', d => log+=d);
const U = 'http://127.0.0.1:8799';
let failures = 0;
const check = (ok, what) => { console.log((ok ? 'PASA  ' : 'FALLA ') + what); if (!ok) failures++; };
(async () => {
  for (let i=0;i<40;i++){ try { await fetch(U); break; } catch { await new Promise(r=>setTimeout(r,1000)); } }
  const br = await chromium.launch();
  const p = await br.newPage({ viewport: {width: 1100, height: 800} });
  p.on('dialog', d => d.accept());
  const has = async (t) => { try { await p.waitForFunction(t => document.body.innerText.includes(t), t, {timeout: 8000}); return true; } catch { return false; } };
  try {
    check((await fetch(U + '/api/data')).status === 401, 'sin sesión el API responde 401');
    check((await fetch(U + '/api/data', {headers:{cookie:'session=9999999999999.falsa'}})).status === 401, 'una cookie falsificada no entra');
    await p.goto(U);
    check(await has('Contraseña del staff'), 'se muestra el login');
    await p.fill('#password', 'mala'); await p.click('#login-form button');
    check(await has('Contraseña incorrecta'), 'contraseña mala se rechaza');
    await p.fill('#password', 'prueba123'); await p.click('#login-form button');
    const roster = require(repo + '/src/roster.json');
    check(await has(roster[0].tag), 'contraseña buena entra y ya está el roster de KOA');
    let seeded;
    for (let i = 0; i < 40; i++) {
      seeded = (await p.evaluate(() => fetch('/api/data').then(r => r.json()))).players;
      if (seeded.every(x => !x.startgg_user_id.startsWith('pending:'))) break;
      await p.waitForTimeout(1000);
    }
    check(seeded.length === roster.length, `están los ${roster.length} players precargados`);
    check(roster.every(r => seeded.some(x => x.slug === r.slug && x.main === r.main && x.supermajor_url === r.supermajor)), 'con su main y su SuperMajor');
    check(seeded.every(x => !x.startgg_user_id.startsWith('pending:')), 'su historial se baja solo al entrar');
    await p.reload();
    check(await has('Ranking de rendimiento') || await has('RANKING DE RENDIMIENTO'), 'la portada es el ranking');
    check(await p.locator('#ranked [data-row]').count() === 0, 'con 2 torneos nadie entra al ranking con mínimo de 3');
    const set = async (sel, v) => { await p.fill(sel, v); await p.locator(sel).dispatchEvent('change'); };
    await set('#min-t', '1');
    check(await p.locator('#ranked [data-row]').count() === roster.length, 'con mínimo de 1 entran todos');
    let dd = await p.evaluate(() => fetch('/api/data').then(r => r.json()));
    const countIn = async (f, t) => { const tag = await p.locator('#ranked [data-row]').first().getAttribute('data-row'); const id = dd.players.find(x => x.tag === tag).id; return String(dd.results.filter(r => r.player_id === id && r.spr !== null && r.date >= f && r.date <= t).length); };
    check(await p.locator('#ranked [data-row] [data-cell=standard]').first().innerText() === '—', 'sin sets el rating sale como "—", no inventa números');
    await set('#from', '2026-11-25'); await set('#to', '2026-12-02');
    let cells = await p.locator('#ranked [data-row] [data-cell=torneos]').first().innerText();
    check(cells === '1' && cells === await countIn('2026-11-25', '2026-12-02'), 'de X a Y fecha solo cuentan los torneos de ese rango');
    await set('#from', '2026-11-10'); await set('#to', '2026-11-20');
    cells = await p.locator('#ranked [data-row] [data-cell=torneos]').first().innerText();
    check(cells === '1' && cells === await countIn('2026-11-10', '2026-11-20'), 'otro rango cuenta otros torneos');
    await set('#from', '2020-01-01'); await set('#to', '2020-02-01');
    check(await p.locator('#ranked [data-row]').count() === 0, 'un rango sin torneos deja el ranking vacío');
    await p.locator('#unranked [data-row]').first().click();
    check(await has('No hay torneos en estas fechas'), 'el perfil respeta el mismo rango');
    await p.click('[data-preset=""]');
    check(await p.locator('#from').inputValue() === '' && await has('Torneo A (simulado)'), '"Todo" quita el filtro');
    await p.goto(U + '/#/');
    check(await p.locator('#ranked [data-row]').count() === roster.length, 'al volver a la portada siguen todos en el ranking');
    await p.setViewportSize({ width: 390, height: 844 });
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'el ranking cabe en celular');
    if (process.env.SHOTS) {
      await p.setViewportSize({ width: 1100, height: 900 });
      await p.waitForTimeout(5000);
      await p.screenshot({ path: process.env.SHOTS + '/ranking.png' });
    }
    await p.setViewportSize({ width: 1100, height: 800 });
    await p.evaluate(async (ids) => { for (const id of ids) await fetch('/api/players/' + id, { method: 'DELETE' }); }, seeded.map(x => x.id));
    await p.reload();
    check(await has('Todavía no hay players'), 'un player quitado no vuelve a aparecer');
    await p.selectOption('#add-main', 'Greninja');
    await p.fill('#url', 'https://www.start.gg/user/1a2b3c4d'); await p.click('#add button');
    check(await has('PlayerSimulado'), 'agregar por link crea el player');
    check(await has('Torneo A (simulado)'), 'se baja su historial');
    check(await p.locator('#edit select[name=main]').inputValue() === 'Greninja' && await p.locator('img[title="Greninja"]').count() > 0, 'el main importado muestra automáticamente su stock icon');
    check(await has('SPR +3') && await has('SPR -4'), 'SPR: seed 17 a 7° = +3, seed 1 a 5° = -4');
    check(await has('DQ, no cuenta'), 'el DQ se marca y no cuenta');
    await p.selectOption('#edit select[name=main]', 'Sheik'); await p.click('#edit button');
    check(await has('Mérito +4.3') && await has('Mérito -2.8'), 'con main Sheik: +4.3 y -2.8');
    check(await p.locator('img[title="Sheik"]').count() > 0, 'al cambiar el main se actualiza el stock icon');
    await p.selectOption('[data-event="101"] [data-char]', 'Steve');
    check(await has('Mérito +2.2'), 'personaje por torneo le gana al main');
    await p.check('[data-event="102"] [data-excluded]');
    check(await has('+3'), 'marcar seed no confiable');
    await p.waitForTimeout(600);
    check((await p.locator('dl dd').allInnerTexts()).join('|') === '1|+3.0|+2.2', 'los promedios excluyen DQ y seed no confiable');
    await p.click('#sync');
    check(await has('Actualizado'), 'actualizar a mano');
    check(await p.locator('[data-event="101"] [data-char]').inputValue() === 'Steve' && await p.locator('[data-event="102"] [data-excluded]').isChecked(), 'actualizar no pisa lo que editó el staff');
    await p.uncheck('[data-event="102"] [data-excluded]'); await p.waitForTimeout(900);
    await p.fill('#min', '64'); await p.locator('#min').dispatchEvent('change');
    check((await p.locator('dl dd').first().innerText()) === '1', 'filtro por mínimo de entrants');
    await p.fill('#min', '0'); await p.locator('#min').dispatchEvent('change');
    await p.goto(U + '/#/reglas');
    check(await has('Guardar de hoy en adelante'), 'abre la pantalla de reglas');
    const row = '[data-character="Steve"] [data-field="tier"]';
    await p.selectOption(row, 'E'); await p.click('button[value=from_today]');
    check(await has('Reglas guardadas'), 'guardar de hoy en adelante');
    let d = await p.evaluate(() => fetch('/api/data').then(r => r.json()));
    check(d.rules.characters.Steve.tier === 'E', 'la versión de hoy tiene el cambio');
    check(Math.abs(d.results.find(r => r.event_id === '101').multiplier - 0.82*0.9) < 1e-9, 'un torneo anterior conserva su mérito');
    await p.selectOption(row, 'E'); await p.click('button[value=all]'); await p.waitForTimeout(1500);
    d = await p.evaluate(() => fetch('/api/data').then(r => r.json()));
    check(Math.abs(d.results.find(r => r.event_id === '101').multiplier - 1.32*0.9) < 1e-9, 'recalcular todo sí cambia el pasado');
    events.push({ id: 104, name: 'Ultimate Singles', slug: 'tournament/d/event/singles', startAt: 1796500000, numEntrants: 90, tournament: {name:'Torneo D (simulado)'}, userEntrant: { initialSeedNum: 5, isDisqualified: false, standing: {placement: 3, isFinal: true} } });
    await fetch(U + '/__scheduled?cron=17+*+*+*+*'); await p.waitForTimeout(2500);
    d = await p.evaluate(() => fetch('/api/data').then(r => r.json()));
    check(d.results.some(r => r.event_id === '104'), 'el cron trae un torneo nuevo solo');
    await p.goto(U + '/#/player/1'); await p.reload();
    check(await has('Torneo D (simulado)'), 'el torneo nuevo se ve en el perfil');
    await p.waitForTimeout(4800);
    await p.setViewportSize({ width: 390, height: 844 });
    for (const h of ['#/', '#/player/1', '#/reglas']) {
      await p.goto(U + '/' + h); await p.waitForTimeout(500);
      check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `en celular no hay scroll horizontal (${h})`);
    }
    await p.goto(U + '/#/player/1'); await p.waitForTimeout(500);
    await p.click('#remove');
    check(await has('Todavía no hay players'), 'quitar un player');
    await p.click('#logout');
    check(await has('Contraseña del staff'), 'cerrar sesión');
    const B = U + '/esports/tracker';
    const r = await fetch(B, { redirect: 'manual' });
    check(r.status === 308 && new URL(r.headers.get('location')).pathname === '/esports/tracker/', '/esports/tracker redirige a la versión con diagonal');
    check((await fetch(B + '/api/data')).status === 401, 'bajo /esports/tracker el API también pide sesión');
    const bad = [];
    p.on('response', res => { if (res.status() === 404) bad.push(res.url()); });
    await p.goto(B + '/');
    check(await has('Contraseña del staff'), 'el login carga bajo /esports/tracker/');
    await p.fill('#password', 'prueba123'); await p.click('#login-form button');
    check(await has('Agregar player') || await p.locator('#add').isVisible(), 'se puede entrar bajo /esports/tracker/');
    const ck = (await p.context().cookies(B + '/')).find(c => c.name === 'session');
    check(ck && ck.path === '/esports/tracker', 'la cookie de sesión no se manda al resto de la web');
    check(await p.locator('#back').isVisible(), 'hay link de regreso a la web de eSports');
    await p.fill('#url', 'https://www.start.gg/user/1a2b3c4d'); await p.click('#add button');
    check(await has('PlayerSimulado'), 'se agrega un player bajo /esports/tracker/');
    await p.selectOption('#edit select[name=main]', 'Greninja'); await p.click('#edit button');
    await p.waitForTimeout(1500);
    check(await p.locator('img[title="Greninja"]').first().evaluate(i => i.complete && i.naturalWidth === 96), 'se ve el icono del personaje');
    const icons = require('fs').readdirSync(repo + '/public/assets/chars').filter(x => x.endsWith('.png'));
    check(icons.length === 89, 'están los 89 stock icons');
    check(bad.length === 0, 'ningún archivo da 404' + (bad.length ? ': ' + bad.join(', ') : ''));
    if (process.env.SHOTS) {
      await p.waitForTimeout(5000);
      await p.setViewportSize({ width: 1100, height: 640 });
      await p.screenshot({ path: process.env.SHOTS + '/perfil.png' });
    }
  } catch (e) { console.log('ERROR', e.message, log.slice(-1500)); failures++; }
  console.log('fallas:', failures); process.exitCode = failures ? 1 : 0;
  await br.close(); w.kill(); mock.close();
})();
