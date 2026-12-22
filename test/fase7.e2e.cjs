// Fase 7: indicador en el botón de entrar y esqueletos de carga. Se retrasa el API para ver los estados intermedios.
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const repo = path.resolve(__dirname, '..');
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'koa-'));
const w = cp.spawn(repo + '/node_modules/.bin/wrangler', ['dev', '--port', '8793', '--persist-to', state, '--var', 'STAFF_PASSWORD:prueba123'], { cwd: repo, stdio: 'ignore' });
const U = 'http://127.0.0.1:8793';
let failures = 0;
const check = (ok, what) => { console.log((ok ? 'PASA  ' : 'FALLA ') + what); if (!ok) failures++; };
(async () => {
  let br;
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(U); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
    br = await chromium.launch();
    const p = await br.newPage({ viewport: { width: 1100, height: 900 } });
    const slow = async (url) => { let go; const gate = new Promise((r) => go = r); await p.route(url, async (route) => { await gate; await route.continue(); }); return async () => { go(); await p.unrouteAll({ behavior: 'wait' }); }; };
    await p.goto(U);
    await p.waitForSelector('#login', { state: 'visible' });
    const btn = p.locator('#login-form .btn');

    await p.fill('#password', 'mala'); await btn.click();
    await p.waitForSelector('#toast:not(.hidden)');
    check(await btn.isEnabled() && await btn.getAttribute('aria-busy') === null, 'con contraseña mala el botón vuelve a la normalidad');

    let release = await slow('**/api/login');
    await p.fill('#password', 'prueba123'); await btn.click();
    check(await btn.getAttribute('aria-busy') === 'true' && await btn.isDisabled(), 'mientras entra, el botón se marca como cargando');
    check(await btn.evaluate((b) => getComputedStyle(b, '::before').animationName) === 'spin', 'y muestra un indicador girando');
    await release();
    await p.waitForSelector('#ranking [data-row] >> nth=0');

    await p.click('#logout'); await p.waitForSelector('#login', { state: 'visible' });
    release = await slow('**/api/data');
    await p.fill('#password', 'prueba123'); await btn.click();
    await p.waitForSelector('#view .skeleton', { state: 'visible' });
    check(true, 'tras la contraseña aparece el esqueleto mientras llegan los datos');
    await release(); await p.waitForSelector('#ranking [data-row] >> nth=0');

    release = await slow('**/api/sets');
    await p.reload();
    await p.waitForSelector('#min-t');
    check(await p.locator('#table-area .skeleton').isVisible(), 'sin los sets la tabla es un esqueleto');
    check(await p.locator('#ranking, [data-row], [data-cell]').count() === 0, 'y no se ve ningún dato a medias');
    await p.screenshot({ path: path.join(os.tmpdir(), 'skeleton.png') });
    await p.setViewportSize({ width: 360, height: 700 });
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'el esqueleto no se desborda en celular');
    await release();
    await p.waitForSelector('#ranking [data-row] >> nth=0');
    check(await p.locator('.skeleton').count() === 0, 'al llegar todo, el esqueleto desaparece');

    await p.route('**/api/sets', (r) => r.fulfill({ status: 500, body: '{}' }));
    await p.reload();
    await p.waitForSelector('#ranking [data-row] >> nth=0');
    check((await p.locator('#view').innerText()).includes('No se pudieron leer los sets'), 'si fallan los sets no se queda cargando: tabla y aviso');
  } catch (e) { check(false, e.message); }
  await br?.close(); w.kill(); console.log('fallas: ' + failures); process.exit(failures ? 1 : 0);
})();
