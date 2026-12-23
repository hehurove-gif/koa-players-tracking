// Fase 8: importar el CSV de asistentes de start.gg y ver la asistencia. Datos inventados en una base temporal.
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const repo = path.resolve(__dirname, '..');
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'koa-'));
const w = cp.spawn(repo + '/node_modules/.bin/wrangler', ['dev', '--port', '8794', '--persist-to', state, '--var', 'STAFF_PASSWORD:prueba123'], { cwd: repo, stdio: 'ignore' });
const U = 'http://127.0.0.1:8794';
let failures = 0;
const check = (ok, what) => { console.log((ok ? 'PASA  ' : 'FALLA ') + what); if (!ok) failures++; };
const csv = (name, body) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(body) });
const HEAD = 'Id,GamerTag,Email,"¿Vienes referido de alguien?"\n';
(async () => {
  let br;
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(U); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
    br = await chromium.launch();
    const p = await br.newPage({ viewport: { width: 1100, height: 900 } });
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    p.on('dialog', (d) => d.accept());
    check((await p.request.get(U + '/api/attendance')).status() === 401, 'sin sesión no se lee la asistencia');
    await p.goto(U); await p.fill('#password', 'prueba123'); await p.click('#login-form .btn');
    await p.click('a[href="#/asistencia"]');
    await p.waitForSelector('text=Todavía no hay torneos');
    check(true, 'la sección Asistencia abre vacía');

    const upload = async (file, date) => {
      await p.setInputFiles('#att-file', file);
      await p.waitForSelector('#att-date', { state: 'visible' });
      await p.fill('#att-date', date);
    };
    let sent = '';
    p.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/attendance')) sent = r.postData(); });
    await upload(csv('KOA 1.csv', HEAD + '1,Ana,ana@correo.mx,SunE\n2,"Beto, el grande",b@correo.mx,\n3,Carla,c@correo.mx,Ninguno/redes sociales\n'), '2026-11-01');
    check(await p.inputValue('#att-col-tag') === 'GamerTag' && await p.inputValue('#att-col-ref') === '¿Vienes referido de alguien?', 'detecta las columnas de gamertag y referido');
    check((await p.textContent('#att-summary')).startsWith('3 personas, 2 con respuesta'), 'la vista previa cuenta personas y respuestas');
    await p.click('#att-import .btn');
    await p.waitForSelector('#att-table [data-person]');
    check(sent.includes('SunE') && !sent.includes('correo.mx'), 'los correos del archivo no se envían');
    check(await p.textContent('#att-people') === '3', 'quedan 3 personas');

    await upload(csv('KOA 2.csv', HEAD + '1,ANA ,ana@correo.mx,SunE\n4,<img src=x>,d@correo.mx,\n'), '2026-11-08');
    await p.click('#att-import .btn');
    await p.waitForFunction(() => document.querySelector('#att-total')?.textContent === '2');
    const cell = (tag, c) => p.textContent(`#att-table [data-person="${tag}"] [data-cell="${c}"]`);
    check(await cell('ANA', 'n') === '2 de 2' && await cell('ANA', 'streak') === '2', 'reconoce a quien vuelve aunque cambie mayúsculas');
    check(await cell('Carla', 'streak') === '0' && await cell('Carla', 'n') === '1 de 2', 'quien faltó al último no lleva racha');
    check(await p.textContent('#att-back') === '1' && await p.textContent('#att-people') === '4', 'cuenta personas y quién ha vuelto');
    check(await p.locator('#att-table img').count() === 0, 'un tag con HTML se muestra como texto');

    await upload(csv('KOA 2.csv', HEAD + '1,Ana,a@x,SunE\n4,<img src=x>,d@x,\n'), '2026-11-08');
    await p.click('#att-import .btn');
    await p.waitForSelector('#toast:not(.hidden)');
    await p.waitForTimeout(300);
    check(await p.textContent('#att-total') === '2' && await p.textContent('#att-people') === '4', 'volver a subir un torneo lo reemplaza, sin duplicar');

    await p.locator('[data-att-open]').first().click();
    await p.locator('[data-att-went="ana"]').uncheck();
    await p.waitForFunction(() => document.querySelector('[data-person="Ana"] [data-cell="n"]')?.textContent === '1 de 2');
    check(true, 'desmarcar a quien no llegó le quita ese torneo');
    await p.reload(); await p.waitForSelector('#att-table [data-person]');
    check(await cell('Ana', 'n') === '1 de 2', 'y se conserva al recargar');

    await p.fill('#att-search', 'carl');
    check(await p.locator('#att-table [data-person]').count() === 1 && await p.evaluate(() => document.activeElement.id) === 'att-search', 'el buscador filtra sin perder el foco');
    await p.fill('#att-search', '');

    await p.setInputFiles('#att-file', { name: 'x.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK') });
    check((await p.textContent('#toast')).includes('guárdalo como CSV') && await p.locator('#att-date').isHidden().catch(() => true), 'un .xlsx se rechaza con explicación');
    await p.setInputFiles('#att-file', { name: 'l.csv', mimeType: 'text/csv', buffer: Buffer.from('GamerTag\nNu\xf1ez\n', 'latin1') });
    await p.waitForSelector('#att-date', { state: 'visible' });
    check((await p.textContent('#att-summary')).includes('Nuñez'), 'lee un CSV regrabado por Excel (no UTF-8)');
    const bad = await p.request.post(U + '/api/attendance', { data: { name: 'x', date: '2026-02-30', attendees: [{ tag: 'a' }] } });
    check(bad.status() === 400, 'el API rechaza una fecha inválida');

    await p.setViewportSize({ width: 360, height: 700 });
    await p.screenshot({ path: path.join(os.tmpdir(), 'att-360.png'), fullPage: true });
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no se desborda en celular');

    await p.locator('[data-att-delete]').first().click();
    await p.waitForFunction(() => document.querySelector('#att-total')?.textContent === '1');
    check(await p.textContent('#att-people') === '3', 'borrar un torneo quita su asistencia');
    check(errors.length === 0, 'sin errores de JavaScript ' + errors.join(' | '));
  } catch (e) { check(false, e.message); }
  await br?.close(); w.kill(); console.log('fallas: ' + failures); process.exit(failures ? 1 : 0);
})();
