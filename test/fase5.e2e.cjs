// Fase 5: login con contraseña pegada y ojito para verla.
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const repo = path.resolve(__dirname, '..');
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'koa-'));
const w = cp.spawn(repo + '/node_modules/.bin/wrangler', ['dev', '--port', '8799', '--persist-to', state, '--var', 'STAFF_PASSWORD:prueba123'], { cwd: repo, stdio: 'ignore' });
const U = 'http://127.0.0.1:8799';
let failures = 0;
const check = (ok, what) => { console.log((ok ? 'PASA  ' : 'FALLA ') + what); if (!ok) failures++; };
const login = (password) => fetch(U + '/api/login', { method: 'POST', body: JSON.stringify({ password }) }).then((r) => r.status);
(async () => {
  for (let i = 0; i < 40; i++) { try { await fetch(U); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const br = await chromium.launch();
  try {
    const ctx = await br.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
    const p = await ctx.newPage();
    await p.goto(U);
    await p.waitForSelector('#password');
    for (const [dirty, what] of [[' prueba123 ', 'espacios'], ['prueba123\n', 'salto de línea'], ['prueba123\u00a0', 'espacio duro'], ['\u200bprueba\u200b123\ufeff', 'caracteres invisibles']])
      check(await login(dirty) === 200, `entra con ${what}`);
    for (const bad of ['prueba 123', 'Prueba123', 'prueba1234', '   ', ''])
      check(await login(bad) === 401, `se rechaza ${JSON.stringify(bad)}`);
    const type = () => p.getAttribute('#password', 'type');
    check(await type() === 'password', 'la contraseña empieza oculta');
    await p.click('#eye');
    check(await type() === 'text' && await p.getAttribute('#eye', 'aria-label') === 'Ocultar contraseña', 'el ojito la muestra');
    await p.click('#eye svg:visible');
    check(await type() === 'password', 'otro clic la oculta');
    await p.evaluate(() => navigator.clipboard.writeText('  prueba123\u200b '));
    await p.focus('#password'); await p.keyboard.press('Control+V');
    await p.click('#eye');
    await p.press('#password', 'Enter');
    await p.waitForSelector('#app', { state: 'visible', timeout: 8000 });
    check(true, 'pegada con Ctrl+V y enviada con Enter, entra');
    await p.click('#logout');
    await p.waitForSelector('#login', { state: 'visible' });
    check(await type() === 'password' && await p.inputValue('#password') === '', 'al salir, el campo vuelve vacío y oculto');
    await p.setViewportSize({ width: 360, height: 700 });
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sin scroll horizontal en celular');
    await p.fill('#password', 'prueba123'); await p.click('#eye');
    await p.screenshot({ path: path.join(os.tmpdir(), 'login.png') });
  } catch (e) { check(false, e.message); }
  await br.close(); w.kill(); process.exit(failures ? 1 : 0);
})();
