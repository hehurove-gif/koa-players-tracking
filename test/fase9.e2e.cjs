// Fase 9: puntos de fidelidad, temporada, referidos y unir nombres. Datos inventados en una base temporal.
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const repo = path.resolve(__dirname, '..');
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'koa-'));
const w = cp.spawn(repo + '/node_modules/.bin/wrangler', ['dev', '--port', '8795', '--persist-to', state, '--var', 'STAFF_PASSWORD:prueba123'], { cwd: repo, stdio: 'ignore' });
const U = 'http://127.0.0.1:8795';
let failures = 0;
const check = (ok, what) => { console.log((ok ? 'PASA  ' : 'FALLA ') + what); if (!ok) failures++; };
(async () => {
  let br;
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(U); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
    br = await chromium.launch();
    const p = await br.newPage({ viewport: { width: 1100, height: 900 } });
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(U); await p.fill('#password', 'prueba123'); await p.click('#login-form .btn');
    await p.waitForSelector('#app', { state: 'visible' });
    const post = (name, date, attendees) => p.request.post(U + '/api/attendance', { data: { name, date, attendees: attendees.map(([tag, referrer = '']) => ({ tag, referrer })) } });
    await post('T1', '2026-10-01', [['Ana', 'SunE'], ['Noisycoon']]);
    await post('T2', '2026-11-05', [['Ana', 'manlar'], ['SunE', 'SunE']]);
    await post('T3', '2026-11-12', [['Ana', 'SunE'], ['Beto', 'Noisy']]);
    await p.click('a[href="#/asistencia"]');
    await p.waitForSelector('#att-table [data-person]');
    const cell = (sel, c) => p.textContent(`${sel} [data-cell="${c}"]`);
    const ana = '[data-person="Ana"]', sune = '[data-friend="SunE"]';
    const waitCell = (sel, c, v) => p.waitForFunction(([s, v]) => document.querySelector(s)?.textContent === v, [`${sel} [data-cell="${c}"]`, v]);
    check(await cell(ana, 'points') === '40' && await cell('[data-person="Beto"]', 'points') === '10', 'quien vuelve suma más; quien llega también suma');
    check((await p.locator('#att-table [data-person]').first().getAttribute('data-person')) === 'Ana', 'la tabla se ordena por puntos');
    check(await cell(sune, 'points') === '16' && await cell(sune, 'votes') === '2' && await cell(sune, 'returns') === '2', 'referidos: votos y regresos del invitado; el autovoto no cuenta');

    await p.selectOption('#att-period', '2026-11');
    check(await p.textContent('#att-total') === '2' && await cell(ana, 'points') === '30', 'evaluación mensual: solo suma ese mes, sin volverlo nuevo');

    await p.click('[data-att-panel="config"] summary');
    await p.fill('#att-config [name="attend"]', '20');
    await p.fill('#att-config [name="from"]', '2026-11-10'); await p.fill('#att-config [name="to"]', '2027-01-31');
    await p.click('#att-config .btn');
    await waitCell(ana, 'points', '25');
    check(await p.inputValue('#att-period') === 'season' && await p.textContent('#att-total') === '1', 'al guardar se ve la temporada con los nuevos valores');
    await p.reload(); await p.waitForSelector('#att-table [data-person]');
    check(await cell(ana, 'points') === '25' && await p.inputValue('#att-period') === 'season', 'puntos y temporada se conservan al recargar');
    await p.selectOption('#att-period', 'all');
    check(await cell(ana, 'points') === '70', '"Todo" suma el historial completo');

    await p.click('[data-att-panel="alias"] summary');
    await p.selectOption('#att-alias [name="alias"]', 'noisy'); await p.selectOption('#att-alias [name="person"]', 'noisycoon');
    await p.click('#att-alias .btn2');
    await p.waitForSelector('[data-friend="Noisycoon"]');
    check(true, 'unir nombres junta el apodo del cuestionario con su gamertag');
    await p.click('[data-att-split="noisy"]');
    await p.waitForSelector('[data-friend="Noisy"]');
    check(true, 'y se puede separar');

    const cfg = { attend: 10, back: 5, vote: 5, invite: 3, from: '', to: '' };
    const put = async (d) => (await p.request.put(U + '/api/attendance/config', { data: { ...cfg, ...d } })).status();
    check(await put({ attend: -1 }) === 400 && await put({ vote: 1.5 }) === 400 && await put({ from: '2026-12-02', to: '2026-12-01' }) === 400, 'el API rechaza valores y temporadas inválidas');
    check((await p.request.post(U + '/api/attendance/alias', { data: { alias: 'Ana', person: 'ana' } })).status() === 400, 'no se une un nombre consigo mismo');

    await p.setViewportSize({ width: 360, height: 700 });
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no se desborda en celular');
    await p.setViewportSize({ width: 1100, height: 900 });
    await p.screenshot({ path: path.join(os.tmpdir(), 'fidelidad.png'), fullPage: true });
    check(errors.length === 0, 'sin errores de JavaScript ' + errors.join(' | '));
  } catch (e) { check(false, e.message); }
  await br?.close(); w.kill(); console.log('fallas: ' + failures); process.exit(failures ? 1 : 0);
})();
