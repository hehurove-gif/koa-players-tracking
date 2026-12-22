// Fase 6: main automático con los personajes reportados en start.gg, y editable. start.gg simulado, base temporal.
const http = require('http'), cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const repo = path.resolve(__dirname, '..');
const ME = 42, chars = [{ id: 1, name: 'Fox' }, { id: 2, name: 'Pyra & Mythra' }, { id: 3, name: 'Dark Pit' }, { id: 4, name: 'Random Character' }];
// games: personaje que usé yo en cada partida (el rival siempre usa Fox, que no debe contar).
const set = (games) => ({ slots: [{ entrant: { id: 10, participants: [{ player: { id: ME } }] } }, { entrant: { id: 20, participants: [{ player: { id: 900 } }] } }],
  games: games.map((c) => ({ selections: [{ selectionValue: c, entrant: { id: 10 } }, { selectionValue: 1, entrant: { id: 20 } }] })) });
let reported = [2, 2, 2, 1, 4, 4, 4, 4], failMain = false;
const events = [{ id: 101, name: 'Ultimate Singles', slug: 'tournament/a', startAt: 1796000000, numEntrants: 32, tournament: { name: 'A' },
  userEntrant: { initialSeedNum: 5, isDisqualified: false, standing: { placement: 3, isFinal: true } } }];
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => b += c).on('end', () => {
  const q = JSON.parse(b), slug = q.variables.slug;
  if (q.query.includes('query MainSets') && failMain) { res.writeHead(500); return res.end(); }
  const data = q.query.includes('query MainSets') ? { user: { player: { id: ME, sets: { nodes: [set(reported)] } } } }
    : q.query.includes('query Characters') ? { videogame: { characters: chars } }
    : q.query.includes('query S(') ? { user: { player: { id: ME, sets: { pageInfo: { totalPages: 1 }, nodes: [] } } } }
    : q.query.includes('query U') ? { user: { id: parseInt(slug.slice(5), 16), player: { gamerTag: 'Nuevo' + slug.slice(-1) } } }
    : { user: { events: { pageInfo: { totalPages: 1 }, nodes: events } } };
  res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data }));
}); }).listen(9916);
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'koa-'));
const w = cp.spawn(repo + '/node_modules/.bin/wrangler', ['dev', '--port', '8794', '--persist-to', state,
  '--var', 'STAFF_PASSWORD:prueba123', '--var', 'STARTGG_TOKEN:fake', '--var', 'STARTGG_URL:http://127.0.0.1:9916'], { cwd: repo, stdio: 'ignore' });
const U = 'http://127.0.0.1:8794';
let failures = 0;
const check = (ok, what) => { console.log((ok ? 'PASA  ' : 'FALLA ') + what); if (!ok) failures++; };
(async () => {
  let br;
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(U); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
    br = await chromium.launch();
    const p = await br.newPage({ viewport: { width: 1100, height: 900 } });
    await p.goto(U);
    await p.fill('#password', 'prueba123'); await p.click('#login-form .btn');
    await p.waitForSelector('#add', { timeout: 15000 });
    const api = (url, method = 'GET', body) => p.evaluate(([u, m, b]) => fetch('/api' + u, { method: m, body: b && JSON.stringify(b) }).then((r) => r.json()), [url, method, body]);
    const player = async (id) => (await api('/data')).players.find((x) => x.id === id);
    const add = async (hex) => (await api('/players', 'POST', { url: 'https://www.start.gg/user/' + hex })).id;
    const roster = (await api('/data')).players;

    const id = await add('aaaaaa1');
    let x = await player(id);
    check(x.main === 'Aegis (Pyra / Mythra)' && x.main_auto === 1, 'al agregar, toma el personaje más usado (sin contar al rival ni Random)');
    check(roster.every((r) => r.main_auto === 0), 'los mains precargados no son automáticos');
    await p.goto(U + '/#/player/' + id);
    await p.waitForSelector('#edit');
    check((await p.locator('#edit').innerText()).includes('detectado en start.gg'), 'el perfil avisa que es automático');
    await p.click('#edit button');
    await p.waitForTimeout(800);
    check((await player(id)).main_auto === 1, 'guardar sin cambiar el main lo deja automático');

    reported = [3, 3]; await api(`/players/${id}/sync`, 'POST');
    check((await player(id)).main === 'Pit', 'Actualizar sigue al personaje nuevo (Dark Pit cuenta como Pit)');

    await p.reload(); await p.waitForSelector('#edit');
    await p.selectOption('#edit select[name=main]', 'Sheik'); await p.click('#edit button');
    await p.waitForTimeout(800);
    await api(`/players/${id}/sync`, 'POST');
    x = await player(id);
    check(x.main === 'Sheik' && x.main_auto === 0, 'lo que corrige el staff no se sobrescribe');

    await api(`/players/${id}`, 'PATCH', { main: null }); await api(`/players/${id}/sync`, 'POST');
    x = await player(id);
    check(x.main === 'Pit' && x.main_auto === 1, 'elegir "Automático" vuelve a detectarlo');

    reported = []; await api(`/players/${id}/sync`, 'POST');
    check((await player(id)).main === 'Pit', 'sin reportes nuevos no borra el main');
    check((await player(await add('aaaaaa2'))).main === null, 'sin personajes reportados queda sin main');
    reported = [1]; check((await player(await add('aaaaaa3'))).main === null, 'con una sola partida no adivina');
    failMain = true; check((await player(await add('aaaaaa4')))?.tag === 'Nuevo4', 'si falla la consulta de personajes, el player se agrega igual');
  } catch (e) { check(false, e.message); }
  await br?.close(); w.kill(); mock.close(); console.log('fallas: ' + failures); process.exit(failures ? 1 : 0);
})();
