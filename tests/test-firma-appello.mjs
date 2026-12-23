// Test di "Firma ora" e "Appello" (azioni.js) su un DidUP finto che riproduce
// la struttura del vero: menu Ext treelist, Home con le schede delle classi,
// registro di classe con la tabella delle ore, pulsante Appello.
import { HEADER_VARIANTI } from './lib/header-varianti.mjs';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareMockExtension, workDir, killOnExit, DISCLAIMER_OK, CHROME as CHROME_BIN } from './lib/prepare.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const EXT = prepareMockExtension();
const SHOTS = workDir('shots');
const CHROME = CHROME_BIN;
const PORT = 9341;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MOCK = fs.readFileSync(path.join(ROOT, 'mock', 'didup-mock.html'), 'utf8');
// Schermata «Messaggi Bacheca» del DidUP vero, salvata e ridotta (senza i suoi script né dati reali)
const BACHECA_VERA = fs.readFileSync(path.join(ROOT, 'mock', 'bacheca.html'), 'utf8');
// Home, giornale di classe e planning settimanale del DidUP vero (4.55.0), ridotti e con dati inventati
const PAGINE_VERE = { '/voti/bacheca-vera': BACHECA_VERA,
  '/voti/home-vera': fs.readFileSync(path.join(ROOT, 'mock', 'home.html'), 'utf8'),
  '/voti/giornale-vero': fs.readFileSync(path.join(ROOT, 'mock', 'giornale_di_classe.html'), 'utf8'),
  '/voti/planning-vero': fs.readFileSync(path.join(ROOT, 'mock', 'planning_settimanale.html'), 'utf8') };
const APP_SCRIPTS = ['page-bridge.js', 'mock-chrome.js', 'settings.js', 'content-common.js', 'azioni.js', 'toolbar.js', 'bacheca.js'];

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/ext/')) {
    const file = path.join(EXT, decodeURIComponent(url.pathname.slice(5)));
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    return res.end(fs.readFileSync(file));
  }
  if (url.pathname === '/voti/app' || PAGINE_VERE[url.pathname]) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    const page = url.pathname === '/voti/app' ? MOCK : PAGINE_VERE[url.pathname];
    return res.end(page.replace('</body>', APP_SCRIPTS.map(f => `<script src="/ext/${f}"></script>`).join('') + '</body>'));
  }
  res.writeHead(404); res.end();
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}`;

const profile = fs.mkdtempSync(path.join(workDir('profiles'), 'p-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, '--window-size=1200,900', 'about:blank'], { stdio: 'ignore' });
killOnExit(chrome);
let failures = 0;
const check = (cond, label, extra = '') => { console.log(`${cond ? '  ✔' : '  ✘'} ${label}${!cond && extra ? '\n      → ' + extra : ''}`); if (!cond) failures++; };

try {
  let targets;
  for (let i = 0; i < 50; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); if (targets.length) break; } catch (e) {}
    await sleep(200);
  }
  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let msgId = 0;
  const pending = new Map();
  const consoleErrors = [];
  const loadWaiters = [];
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') consoleErrors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Page.loadEventFired') loadWaiters.splice(0).forEach(fn => fn());
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, m => m.error ? reject(new Error(method + ': ' + m.error.message)) : resolve(m.result));
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('Eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  let navCount = 0;
  async function navigate(url, wait = 600) {
    const loaded = new Promise(r => { loadWaiters.push(r); setTimeout(r, 5000); });
    await send('Page.navigate', { url });
    await loaded;
    await sleep(wait);
  }
  async function shot(name) {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(data, 'base64'));
  }
  await send('Page.enable');
  await send('Runtime.enable');
  // Impostazioni del finto chrome.storage: il registro finto è servito da questo server.
  // (guide della prima volta spente: hanno un test a parte più sotto)
  const STORE = { schemaVersion: 2, disclaimer: DISCLAIMER_OK, docenteCognome: 'ROSSI', docenteNome: 'MARIO', argoDashboardPattern: `${BASE}/voti/`, argoLoginUrl: `${BASE}/auth/sso/login`, basePortalUrl: `${BASE}/voti/`,
    guidaPulsanti: false, guidaArgomenti: false, guidaBacheca: false };
  await navigate(`${BASE}/voti/app?n=0`, 300);
  await evaluate(`localStorage.setItem('__mockStore', ${JSON.stringify(JSON.stringify(STORE))})`);

  // Ogni prova parte senza orari ricordati (sessionStorage resta tra una pagina e l'altra della stessa scheda);
  // runAgain preme di nuovo il pulsante nella stessa pagina, con gli orari letti la volta prima.
  async function run(cfg, action, now, answers = [], docente = undefined) {
    await navigate(`${BASE}/voti/app?n=${++navCount}#${encodeURIComponent(JSON.stringify(cfg))}`, 900);
    await evaluate(`sessionStorage.removeItem('argoBoosterOrari')`);
    return runAgain(action, now, answers, docente);
  }
  async function runAgain(action, now, answers = [], docente = undefined) {
    return evaluate(`window.__steps = []; window.__asked = []; const prima = JSON.parse(JSON.stringify(window.__didup));
      const answers = ${JSON.stringify(answers)};
      const ask = async (q, o) => { window.__asked.push({ q, yes: o.confirmLabel, no: o.cancelLabel }); return answers.length ? answers.shift() : true; };
      const r = await ArgoAzioni.esegui(${JSON.stringify(action)}, s => window.__steps.push(s), { now: new Date(${JSON.stringify('2026-11-05T' + now + ':00')}), ask, docente: ${JSON.stringify(docente || null)} });
      // nel log solo ciò che è successo in questa prova (i contatori della pagina vanno avanti)
      const log = {};
      for (const [k, v] of Object.entries(window.__didup)) log[k] = Array.isArray(v) ? v.slice(prima[k].length) : typeof v === 'number' ? v - prima[k] : v;
      return { r, log, steps: window.__steps.map(s => s.text), asked: window.__asked };`);
  }
  const nowReal = new Date();
  const nowRealMin = nowReal.getHours() * 60 + nowReal.getMinutes();
  const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const slotNow = `${hhmm(Math.max(0, nowRealMin - 10))} - ${hhmm(Math.min(1439, nowRealMin + 50))}`;
  const slotOther = nowRealMin > 300 ? `${hhmm(nowRealMin - 300)} - ${hhmm(nowRealMin - 240)}` : `${hhmm(nowRealMin + 120)} - ${hhmm(nowRealMin + 180)}`;
  const stepsText = res => res.steps.join(' | ');

  // ------------------------------------------------------------------
  console.log('\n[Scelta della lezione (funzione pura)]');
  const L = (classe, numOra, stato, ini, fin) => ({ classe, numOra, stato, inizio: ini, fine: fin });
  const lez = [L('3A', 1, 'firmata', 480, 540), L('3A', 2, 'da-firmare', 540, 600), L('4B', 3, 'da-firmare', 600, 660), L('5C', 5, 'da-firmare', 720, 780)];
  const pick = (mode, list, hh, mm) => evaluate(`const s = ArgoAzioni.scegliLezione(${JSON.stringify(mode)}, ${JSON.stringify(list)}, ${hh * 60 + mm});
    return { who: s.lezione ? s.lezione.classe + '#' + s.lezione.numOra : null, motivo: s.motivo, inCorso: s.inCorso ? s.inCorso.classe + '#' + s.inCorso.numOra : null, prossima: s.prossima ? s.prossima.classe + '#' + s.prossima.numOra : null };`);
  await navigate(`${BASE}/voti/app?n=${++navCount}`, 700);
  let p = await pick('firma', lez, 9, 30);
  check(p.who === '3A#2' && p.motivo === 'in-corso', 'firma 09:30 → lezione in corso (3A 2ª)', JSON.stringify(p));
  p = await pick('firma', lez, 11, 20);
  check(p.who === '5C#5' && p.motivo === 'prossima', 'firma 11:20 (intervallo) → la prossima più vicina (5C 5ª)', JSON.stringify(p));
  p = await pick('firma', lez, 8, 30);
  check(!p.who && p.motivo === 'in-corso-gia-firmata' && p.inCorso === '3A#1' && p.prossima === '3A#2', 'firma 08:30 con la lezione in corso già firmata → nessun clic, indica la prossima', JSON.stringify(p));
  p = await pick('firma', [L('3A', 2, 'firmata', 540, 600), L('4B', 3, 'da-firmare', 600, 660)], 14, 0);
  check(p.who === '4B#3' && p.motivo === 'passata', 'firma 14:00 → l\'ultima passata non firmata', JSON.stringify(p));
  p = await pick('firma', [L('3A', 3, 'da-firmare', null, null), L('3A', 1, 'da-firmare', null, null)], 10, 0);
  check(p.who === '3A#1' && p.motivo === 'senza-orari', 'firma senza orari → la prima ora da firmare', JSON.stringify(p));
  p = await pick('appello', lez, 10, 12);
  check(p.who === '4B#3' && p.motivo === 'in-corso', 'appello 10:12 → in corso (4B 3ª)', JSON.stringify(p));
  p = await pick('appello', lez, 11, 50);
  check(p.who === '5C#5' && p.motivo === 'prossima', 'appello 11:50 → inizia entro 15 minuti (5C 5ª)', JSON.stringify(p));
  p = await pick('appello', lez, 11, 20);
  check(p.who === '4B#3' && p.motivo === 'appena-finita', 'appello 11:20 → quella appena finita (4B 3ª)', JSON.stringify(p));
  p = await pick('appello', lez, 7, 30);
  check(p.who === '3A#1' && p.motivo === 'prossima', 'appello 07:30 → la prima della giornata', JSON.stringify(p));
  p = await evaluate(`return ArgoAzioni.parseRange('<div>Lezione</div><div>08:00 - 09:00</div>')`);
  check(p && p.inizio === 480 && p.fine === 540, 'orario letto da "08:00 - 09:00"');
  p = await evaluate(`return ArgoAzioni.parseRange('<div>17:30-18:20</div>')`);
  check(p && p.inizio === 1050 && p.fine === 1100, 'orario letto da "17:30-18:20" (come nel giornale di classe vero, senza spazi)', JSON.stringify(p));

  // Orari non ancora noti (la Home non li mostra): in quale giornale entrare prima?
  const I = (classe, numOra, stato) => ({ classe, numOra, stato, inizio: null, fine: null, noto: false });
  const N = (classe, numOra, stato, ini, fin) => ({ classe, numOra, stato, inizio: ini, fine: fin, noto: true });
  const plan = (mode, list, hh, mm, stime = {}) => evaluate(`const s = ArgoAzioni.pianifica(${JSON.stringify(mode)}, ${JSON.stringify(list)}, ${hh * 60 + mm},
      new Map(Object.entries(${JSON.stringify(stime)}).map(([n, t]) => [Number(n), { inizio: t[0], fine: t[1] }])));
    const w = l => l ? l.classe + '#' + l.numOra : null;
    return { visita: w(s.visita), lezione: w(s.lezione), motivo: s.motivo || null, inCorso: w(s.inCorso), parziale: !!s.parziale };`);
  p = await plan('firma', [I('3A', 1, 'da-firmare'), I('4B', 3, 'da-firmare'), I('5C', 5, 'da-firmare')], 10, 12);
  check(p.visita === '3A#1', 'nessun orario noto: apre il giornale della prima ora', JSON.stringify(p));
  p = await plan('firma', [N('3A', 1, 'da-firmare', 480, 540), I('4B', 3, 'da-firmare'), I('5C', 5, 'da-firmare')], 10, 12, { 3: [600, 660], 5: [720, 780] });
  check(p.visita === '4B#3', 'orari di 3A noti: apre prima la classe la cui ora, con gli orari di 3A, sarebbe in corso (4B 3ª)', JSON.stringify(p));
  p = await plan('firma', [N('3A', 1, 'da-firmare', 480, 540), I('4B', 3, 'da-firmare'), I('5C', 5, 'da-firmare')], 12, 20, { 3: [600, 660], 5: [720, 780] });
  check(p.visita === '5C#5', '…alle 12:20 invece la 5C', JSON.stringify(p));
  p = await plan('firma', [N('3A', 1, 'firmata', 480, 540), N('4B', 3, 'da-firmare', 600, 660), I('5C', 5, 'da-firmare')], 10, 12);
  check(p.lezione === '4B#3' && p.motivo === 'in-corso' && !p.visita, 'una lezione con l\'orario della sua classe è in corso: è quella, senza aprire altri giornali', JSON.stringify(p));
  p = await plan('firma', [N('4B', 3, 'firmata', 600, 660), I('5C', 5, 'da-firmare')], 10, 12);
  check(!p.lezione && p.motivo === 'in-corso-gia-firmata' && p.inCorso === '4B#3' && p.parziale, 'lezione in corso già firmata (Home): da controllare, senza aprire le altre classi', JSON.stringify(p));
  p = await plan('firma', [N('3A', 1, 'da-firmare', 480, 540), N('4B', 3, 'da-firmare', 900, 960), N('5C', 5, 'da-firmare', 720, 780)], 10, 12);
  check(p.lezione === '5C#5' && p.motivo === 'prossima' && !p.visita, 'orari di tutte le classi letti: sceglie come prima (la prossima, 5C alle 12:00)', JSON.stringify(p));
  p = await plan('firma', [N('3A', 1, 'da-firmare', 480, 540), N('4B', 3, 'da-firmare', 600, 660), N('5C', 5, 'da-firmare', null, null)], 10, 12);
  check(p.lezione === '4B#3' && p.motivo === 'in-corso', 'una classe senza orari nel giornale: la lezione in corso di un\'altra classe si trova lo stesso', JSON.stringify(p));
  p = await plan('firma', [N('3A', 1, 'da-firmare', 480, 540), N('4B', 3, 'da-firmare', 900, 960), N('5C', 5, 'da-firmare', null, null)], 10, 12);
  check(p.lezione === '3A#1' && p.motivo === 'senza-orari', '…se invece nessuna è in corso, in base al numero dell\'ora (e prima di firmare chiederà)', JSON.stringify(p));

  // Ore che il giornale non scrive (DidUP mostra l'orario solo per le ore configurate dalla scuola: spesso non dalla 7ª)
  const stima = (n, propri, altri = {}) => evaluate(`const m = o => new Map(Object.entries(o).map(([k, v]) => [Number(k), { inizio: v[0], fine: v[1] }]));
    const s = ArgoAzioni.stimaOrario(${n}, m(${JSON.stringify(propri)}), Object.entries(${JSON.stringify(altri)}).map(([c, o]) => [c, m(o)]));
    const f = x => String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
    return s ? f(s.inizio) + '-' + f(s.fine) + ' | ' + s.come : null;`);
  const SEI = { 1: [480, 530], 2: [530, 580], 3: [580, 630], 4: [630, 680], 5: [680, 730], 6: [730, 780] };   // 08:00–13:00, ore da 50 minuti
  p = await stima(7, SEI);
  check(p === '13:00-13:50 | dopo la 6ª ora, che finisce alle 13:00, con ore da 50 minuti', 'stima: 7ª ora senza orario → dopo la 6ª, con la stessa durata', p);
  p = await stima(8, SEI);
  check(p === '13:50-14:40 | dopo la 6ª ora, che finisce alle 13:00, con ore da 50 minuti', 'stima: 8ª ora → due ore dopo la 6ª', p);
  p = await stima(7, SEI, { '3A': { ...SEI, 7: [840, 900] } });
  check(p === '14:00-15:00 | come la 7ª ora di 3A, che ha gli stessi orari', 'stima: una classe con gli stessi orari ha la 7ª ora scritta → quella (es. dopo la pausa pranzo)', p);
  p = await stima(7, SEI, { '5C': { 1: [960, 1010], 7: [1260, 1310] } });
  check(p === '13:00-13:50 | dopo la 6ª ora, che finisce alle 13:00, con ore da 50 minuti', 'stima: non usa la 7ª ora di una classe con orari diversi (corso serale)', p);
  p = await stima(3, { 1: [480, 540], 2: [540, 600], 5: [720, 780] });
  check(p === '10:00-11:00 | fra la 2ª ora, che finisce alle 10:00, e la 5ª, che inizia alle 12:00', 'stima: ora mancante fra due ore note', p);
  p = await stima(1, { 2: [540, 600] });
  check(p === '08:00-09:00 | prima della 2ª ora, che inizia alle 09:00, con ore da 60 minuti', 'stima: ora prima della prima ora nota', p);
  p = await stima(7, {}, { '3A': { 7: [840, 900] } });
  check(p === '14:00-15:00 | come la 7ª ora di 3A', 'stima: giornale senza nessun orario → la stessa ora di un\'altra classe', p);
  p = await stima(7, {});
  check(p === null, 'stima: nessun orario da nessuna parte → nessuna stima (chiederà prima di firmare)', String(p));
  const S = (classe, numOra, stato, ini, fin) => ({ ...N(classe, numOra, stato, ini, fin), stimato: true });
  p = await plan('firma', [S('4B', 7, 'da-firmare', 780, 830), I('5C', 3, 'da-firmare')], 13, 10);
  check(p.visita === '5C#3', 'orario solo stimato «in corso»: prima legge il giornale delle classi ancora da aprire', JSON.stringify(p));
  p = await plan('firma', [S('4B', 7, 'da-firmare', 780, 830), N('5C', 3, 'da-firmare', 580, 630)], 13, 10);
  check(p.lezione === '4B#7' && p.motivo === 'in-corso', '…letti tutti i giornali, la lezione in corso secondo la stima è quella', JSON.stringify(p));
  p = await pick('firma', [S('4B', 7, 'da-firmare', 780, 840), N('5C', 7, 'da-firmare', 790, 840)], 13, 15);
  check(p.who === '5C#7' && p.motivo === 'in-corso', 'due lezioni «in corso»: vale quella con l\'orario scritto nel giornale, non quella stimata', JSON.stringify(p));

  // ------------------------------------------------------------------
  console.log('\n[Firma ora]');
  let res = await run({ start: 'registro:3A:1' }, 'firma', '10:12');
  check(res.log.homeClicks === 1, 'da un registro aperto: clic su «Home» nel menu', JSON.stringify(res.log));
  check(res.log.opened.at(-1) === '4B#3' && res.r.ok && res.log.signClicks.join() === '4B#3', 'alle 10:12 firma la lezione in corso: 4B 3ª ora', stepsText(res));
  check(/Firmata la 3ª ora · 4B · TPSIT \(10:00–11:00\)/.test(res.r.summary), 'riepilogo con classe, materia e orario', res.r.summary);
  check(res.steps.some(s => /Ora attuale 10:12 → lezione in corso: 3ª ora · 4B · TPSIT \(10:00–11:00\)/.test(s)), 'il popup spiega perché ha scelto quella lezione', stepsText(res));
  check(res.log.unsignAttempts === 0, 'nessun clic su ore già firmate');
  check(res.asked.length === 0, 'lezione in corso (fascia che contiene l\'ora attuale): firmata subito, senza domande', JSON.stringify(res.asked));
  await shot('20-azioni-firma-4B');

  res = await run({}, 'firma', '09:30');
  check(res.asked.length === 1 && /La 2ª ora \(09:00–10:00\) è in corso e la firmo/.test(res.asked[0].q) && /1ª ora \(08:00–09:00\)/.test(res.asked[0].q),
    'ore consecutive fuori orario (1ª): chiede il permesso indicando le fasce', JSON.stringify(res.asked));
  check(res.r.ok && res.log.signClicks.join() === '3A#1,3A#2' && /Firmate la 1ª e la 2ª ora · 3A/.test(res.r.summary),
    '«Firma anche quella»: firma in sequenza la 1ª e la 2ª ora', res.log.signClicks.join() + ' · ' + res.r.summary);
  res = await run({}, 'firma', '09:30', [false]);
  check(res.r.ok && res.log.signClicks.join() === '3A#2' && /Firmata la 2ª ora · 3A · INFORMATICA \(09:00–10:00\)/.test(res.r.summary) && res.asked[0].no === 'Solo la 2ª ora',
    '«Solo la 2ª ora»: firma solo quella in corso', res.log.signClicks.join() + ' · ' + res.r.summary);

  res = await run({ signed: ['4B#3'] }, 'firma', '10:40');
  check(res.r.ok && res.log.signClicks.length === 0 && /lezione in corso \(3ª ora · 4B · TPSIT \(10:00–11:00\)\) è già firmata/.test(res.r.summary) && /5ª ora · 5C/.test(res.r.summary),
    'lezione in corso già firmata: nessun clic, indica la prossima', res.r.summary);

  res = await run({ signed: ['3A#1', '3A#2', '4B#3'] }, 'firma', '11:20');
  check(res.asked.length === 1 && /La 5ª ora \(12:00–13:00\) · 5C · SISTEMI E RETI non è in corso: adesso sono le 11:20/.test(res.asked[0].q) && res.asked[0].yes === 'Firma lo stesso',
    'prossima lezione (fascia che non contiene l\'ora attuale): chiede «Vuoi firmarla lo stesso?»', JSON.stringify(res.asked));
  check(res.r.ok && res.log.signClicks.join() === '5C#5', '…risposta sì: firma la prossima lezione più vicina (5C 5ª)', stepsText(res));
  res = await run({ signed: ['3A#1', '3A#2', '4B#3'] }, 'firma', '11:20', [false]);
  check(res.r.ok && res.r.cancelled && res.log.signClicks.length === 0 && /Non ho firmato nulla/.test(res.r.summary), '…risposta no: non firma nulla e lo dice', res.r.summary);
  res = await run({ signed: ['3A#1', '3A#2', '4B#3'] }, 'firma', '14:00');
  check(res.asked.length === 1 && res.log.signClicks.join() === '5C#5', 'lezione già passata e non firmata: chiede prima di firmarla', JSON.stringify(res.asked));

  res = await run({ timesInDashboard: false }, 'firma', '10:12');
  check(res.r.ok && res.log.opened.join() === '3A#1,4B#3' && res.log.homeClicks === 2 && res.log.signClicks.join() === '4B#3',
    'orari non nella Home: li legge nel giornale di 3A, poi apre 4B (la 3ª ora è, a giudicare da 3A, quella in corso) e la firma', JSON.stringify(res.log.opened) + ' · ' + stepsText(res));
  check(res.steps.some(s => /Orari di 3A letti dal giornale di classe: 1ª 08:00–09:00, 2ª 09:00–10:00, 3ª 10:00–11:00/.test(s)) &&
    res.steps.some(s => /Orari di 4B letti dal giornale di classe/.test(s)), 'mostra gli orari letti nel giornale di ogni classe', stepsText(res));

  res = await run({ timesInDashboard: false, timesInRegistro: false }, 'firma', '10:12');
  check(res.asked.length === 1 && /orario non indicato/.test(res.asked[0].q) && /non so se è in corso/.test(res.asked[0].q),
    'nessun orario nella pagina: chiede il permesso perché non sa se l\'ora è in corso', JSON.stringify(res.asked));
  check(res.r.ok && res.log.signClicks.join() === '3A#1,3A#2' && res.steps.some(s => /orari non disponibili/.test(s)),
    '…e con il sì firma la prima ora da firmare', stepsText(res));

  res = await run({ signed: ['3A#1', '3A#2', '4B#3', '5C#5'] }, 'firma', '10:12');
  check(res.r.ok && res.log.signClicks.length === 0 && res.log.opened.join() === '4B#3' && /lezione in corso \(3ª ora · 4B · TPSIT \(10:00–11:00\)\) è già firmata da te \(ROSSI MARIO\)/.test(res.r.summary),
    'tutto già firmato: controlla nel registro che la firma dell\'ora in corso sia tua, non clicca nulla', res.r.summary + ' · ' + res.log.opened);
  res = await run({ signed: ['3A#1', '3A#2', '4B#3', '5C#5'] }, 'firma', '14:00');
  check(res.r.ok && res.log.signClicks.length === 0 && res.log.opened.length === 0 && /Tutte le tue lezioni di oggi risultano già firmate/.test(res.r.summary), 'tutto firmato e nessuna lezione in corso: lo dice senza aprire registri', res.r.summary);

  // ------------------------------------------------------------------
  // DidUP 4.55 (2026): la Home e il planning non hanno gli orari; ci sono solo nel giornale di classe,
  // e ogni classe può avere i suoi (corso serale, ingressi scaglionati).
  console.log('\n[Firma ora: orari dal giornale di ogni classe (la Home non li ha)]');
  const SERALE = { timesInDashboard: false, orari: { '4B': { 1: '14:00-15:00', 2: '15:00-16:00', 3: '16:00-17:00', 4: '17:00-18:00', 5: '18:00-19:00' } } };
  res = await run(SERALE, 'firma', '16:10');
  check(res.r.ok && res.log.signClicks.join() === '4B#3' && res.asked.length === 0 && res.log.unsignAttempts === 0 && /Firmata la 3ª ora · 4B · TPSIT \(16:00–17:00\)/.test(res.r.summary),
    '4B ha un orario suo (3ª ora 16:00–17:00): alle 16:10 firma la 4B senza domande', stepsText(res) + ' = ' + (res.r.summary || res.r.error));
  check(res.log.opened.join() === '3A#1,5C#5,4B#3', '…dopo aver letto gli orari nel giornale di 3A e di 5C (prima la classe più vicina all\'ora attuale)', JSON.stringify(res.log.opened));
  check(res.steps.some(s => /Orari di 4B letti dal giornale di classe: 1ª 14:00–15:00, 2ª 15:00–16:00, 3ª 16:00–17:00/.test(s)) &&
    res.steps.some(s => /Ora attuale 16:10 → lezione in corso: 3ª ora · 4B · TPSIT \(16:00–17:00\) \[orario dal giornale di 4B\]/.test(s)) &&
    res.steps.some(s => /Controllo dell'orario nel giornale di 4B: 3ª ora \(16:00–17:00\); adesso sono le 16:10 → in corso la 3ª ora/.test(s)),
    'i passi dicono quali orari ha letto e in quale giornale ha controllato l\'orario prima di firmare', stepsText(res));
  // Stessa scheda, di nuovo il pulsante: gli orari letti oggi bastano per entrare subito nella classe giusta
  res = await runAgain('firma', '16:20');
  check(res.r.ok && res.log.opened.join() === '4B#3' && res.log.signClicks.length === 0 && /già firmata da te/.test(res.r.summary) && res.steps.some(s => /Orari già letti oggi nel giornale di classe: 3A, 4B, 5C/.test(s)),
    'seconda volta nella stessa scheda: usa gli orari già letti oggi ed entra solo nella 4B', stepsText(res) + ' = ' + (res.r.summary || res.r.error));
  // Gli orari di un'altra classe ingannano: con quelli di 3A la 3ª ora sarebbe in corso, ma la 4B la fa alle 14:00
  res = await run({ timesInDashboard: false, orari: { '4B': { 3: '14:00-15:00' }, '5C': { 5: '10:00-11:00' } } }, 'firma', '10:12');
  check(res.r.ok && res.log.signClicks.join() === '5C#5' && res.asked.length === 0 && res.log.opened.join() === '3A#1,4B#3,5C#5',
    'classi con orari diversi: non firma la 4B (3ª ora alle 14:00 nel suo giornale) ma la 5C, che è in corso', JSON.stringify(res.log.opened) + ' · ' + stepsText(res));
  // Orario ricordato diverso da quello del giornale (cambiato in giornata): decide il giornale aperto
  await navigate(`${BASE}/voti/app?n=${++navCount}#${encodeURIComponent(JSON.stringify({ timesInDashboard: false, orari: { '4B': { 3: '18:00-19:00' } } }))}`, 900);
  await evaluate(`sessionStorage.setItem('argoBoosterOrari', JSON.stringify({ giorno: '2026-11-05', classi: { '4B': { 3: [960, 1020] } } }))`);
  res = await runAgain('firma', '16:10', [false]);
  check(res.r.ok && res.r.cancelled && res.log.signClicks.length === 0 && res.log.opened[0] === '4B#3' && res.log.opened.at(-1) === '4B#3' && res.log.opened.length === 4 &&
    res.steps.some(s => /Gli orari di 4B letti dal giornale di classe sono cambiati/.test(s)) && res.steps.some(s => /scelgo di nuovo la lezione/.test(s)) &&
    res.asked.length === 1 && /3ª ora \(18:00–19:00\) · 4B · TPSIT non è in corso/.test(res.asked[0].q),
    'orario ricordato 16:00 ma nel giornale ora è 18:00: rifà la scelta con gli orari nuovi; la 4B non è in corso → chiede, e con il no non firma', stepsText(res) + ' ' + JSON.stringify(res.asked));
  // Lo stesso con la lezione che la Home dà per firmata: non la chiama più «in corso»
  await navigate(`${BASE}/voti/app?n=${++navCount}#${encodeURIComponent(JSON.stringify({ timesInDashboard: false, signed: ['4B#3'], orari: { '4B': { 3: '18:00-19:00' } } }))}`, 900);
  await evaluate(`sessionStorage.setItem('argoBoosterOrari', JSON.stringify({ giorno: '2026-11-05', classi: { '4B': { 3: [960, 1020] } } }))`);
  res = await runAgain('firma', '16:10', [false]);
  check(res.steps.some(s => /scelgo di nuovo la lezione/.test(s)) && !/in corso \(3ª ora · 4B/.test(res.r.summary || '') && res.log.signClicks.length === 0 && res.log.unsignAttempts === 0,
    '…anche quando la Home dava per firmata l\'ora «in corso» secondo gli orari vecchi', stepsText(res) + ' = ' + (res.r.summary || res.r.error));
  // 7ª ora: nel giornale non c'è l'orario (DidUP lo scrive solo per le ore configurate dalla scuola)
  const SETTIMA = { timesInDashboard: false, numOre: 8, signed: ['3A#1'],
    classi: [{ classe: '3A', lezioni: [{ numOra: 1, materia: 'INFORMATICA' }, { numOra: 2, materia: 'INFORMATICA' }] }, { classe: '4B', lezioni: [{ numOra: 7, materia: 'TPSIT' }] }] };
  res = await run(SETTIMA, 'firma', '14:20');
  check(res.r.ok && res.log.signClicks.join() === '4B#7' && res.asked.length === 0 && /Firmata la 7ª ora · 4B · TPSIT \(14:00–15:00, orario stimato\)/.test(res.r.summary),
    'la 7ª ora non ha l\'orario nel giornale: lo stima (dopo la 5ª, ore da 60 minuti) e alle 14:20 la firma senza domande', stepsText(res) + ' = ' + (res.r.summary || res.r.error));
  check(res.steps.some(s => /Ora attuale 14:20 → lezione in corso: 7ª ora · 4B · TPSIT \(14:00–15:00, stimato\) \[orario stimato: il giornale di 4B non lo scrive; dopo la 5ª ora, che finisce alle 13:00, con ore da 60 minuti\]/.test(s)) &&
    res.steps.some(s => /Controllo dell'orario nel giornale di 4B: 7ª ora \(il giornale non scrive l'orario; stimato 14:00–15:00: dopo la 5ª ora/.test(s) && /→ in corso la 7ª ora \(secondo la stima\)/.test(s)),
    '…e i passi dicono che l\'orario è stimato e come', stepsText(res));
  check(!res.log.signClicks.includes('3A#2'), '…non firma invece la 2ª ora di 3A (la prima da firmare, ma passata)', res.log.signClicks.join());
  res = await run(SETTIMA, 'firma', '16:30', [false]);
  check(res.r.cancelled && res.log.signClicks.length === 0 && res.asked.length === 1 && /7ª ora \(il giornale non scrive l'orario; stimato 14:00–15:00/.test(res.asked[0].q) && /non è in corso: adesso sono le 16:30/.test(res.asked[0].q),
    'secondo la stima la 7ª ora è finita: chiede prima di firmarla (e con il no non firma)', JSON.stringify(res.asked));
  res = await run({ ...SETTIMA, orari: { '3A': { 6: '13:00-13:50', 7: '13:50-14:40' } } }, 'firma', '13:55');
  check(res.r.ok && res.log.signClicks.join() === '4B#7' && res.asked.length === 0 && /\(13:50–14:40, orario stimato\)/.test(res.r.summary) &&
    res.steps.some(s => /come la 7ª ora di 3A, che ha gli stessi orari/.test(s)),
    'se un\'altra classe con gli stessi orari ha la 7ª ora scritta (13:50–14:40), usa quella: alle 13:55 firma senza domande', stepsText(res) + ' = ' + (res.r.summary || res.r.error));
  res = await run({ timesInDashboard: false }, 'appello', '10:12');
  check(!res.r.ok && res.log.opened.join() === '3A#1,4B#3' && /disattivato per la 3ª ora di 4B/.test(res.r.error), 'Appello senza orari nella Home: legge gli orari nei giornali e sceglie la 4B (in corso)', JSON.stringify(res.log.opened) + ' ' + (res.r.error || ''));

  console.log('\n[Classe articolata / compresenza: più docenti nella stessa ora]');
  const ART = { articolata: { '4B': { 3: { docente: 'BIANCHI ANNA', materia: 'LABORATORIO', firmata: true } } } };
  res = await run(ART, 'firma', '10:12');
  check(res.r.ok && res.log.signClicks.join() === '4B#3' && res.log.otherClicks === 0 && res.log.unsignAttempts === 0 && /Firmata la 3ª ora · 4B/.test(res.r.summary),
    'ora firmata dal collega prima della tua riga: firma la TUA riga (non la considera già firmata)', stepsText(res));
  check(res.steps.some(s => /Nella 3ª ora di 4B ci sono 2 righe: BIANCHI ANNA \(firmata, di un altro docente\); ROSSI MARIO \(da firmare, tua\)/.test(s)),
    'i passi dicono di chi è ogni riga di quell\'ora', stepsText(res));
  check(res.steps.some(s => /Cliccata l'icona arancione «da firmare» della 3ª ora \(riga di ROSSI MARIO\)/.test(s)), 'il passo del clic indica la riga del docente', stepsText(res));

  res = await run({ ...ART, homeFirmataDaAltri: true }, 'firma', '10:12');
  check(res.r.ok && res.log.signClicks.join() === '4B#3' && res.steps.some(s => /La Home indica come già firmata la lezione in corso/.test(s)) &&
    res.steps.some(s => /La tua riga della 3ª ora non è firmata: la firmo/.test(s)),
    'la Home la mostra firmata per la firma del collega: lo verifica nel registro e firma la tua riga', stepsText(res));

  res = await run({ ...ART, signed: ['4B#3'], homeFirmataDaAltri: true }, 'firma', '10:12');
  check(res.r.ok && res.log.signClicks.length === 0 && /è già firmata da te \(ROSSI MARIO\)/.test(res.r.summary), '…se anche la tua riga è firmata: non clicca nulla', res.r.summary);

  res = await run({ ...ART, pk: false, docenteRiga: 'Rossi Mario' }, 'firma', '10:12');
  check(res.r.ok && res.log.signClicks.join() === '4B#3' && res.log.otherClicks === 0, 'senza i dati di DidUP sul docente: riconosce la riga da nome e cognome (maiuscole e ordine diversi)', stepsText(res));

  res = await run({ ...ART, pk: false, utente: '', docenteRiga: 'ROSSI MARIO' }, 'firma', '10:12');
  check(res.r.ok && res.log.signClicks.join() === '4B#3', 'senza nome e senza dati: riconosce la riga dall\'icona («da firmare» solo sulle tue, «altro docente» sui colleghi)', stepsText(res));

  // Difetto della 1.2.1: il nome veniva prima dell'icona, e un nome scritto in modo diverso da Argo bloccava la firma.
  res = await run({ ...ART, pk: false, utente: 'VERDI PAOLO' }, 'firma', '10:12');
  check(res.r.ok && res.log.signClicks.join() === '4B#3' && res.log.otherClicks === 0,
    'nome diverso da quello di Argo ma icona arancione «da firmare» (che DidUP mette solo sulle tue righe): firma lo stesso', stepsText(res) + ' ' + (res.r.error || ''));
  res = await run({ pk: false, utente: '' }, 'firma', '10:12', [], { cognome: 'Verdi', nome: 'Paolo' });
  check(res.r.ok && res.log.signClicks.join() === '4B#3',
    'cognome e nome delle impostazioni diversi da quelli della riga: l\'icona arancione basta, la firma non si blocca', stepsText(res) + ' ' + (res.r.error || ''));

  res = await run({ ...ART, righeAltrui: ['4B#3'] }, 'firma', '10:12');
  check(!res.r.ok && res.log.signClicks.length === 0 && res.log.otherClicks === 0 && /non trovo la tua riga per la 3ª ora/.test(res.r.error) &&
    /BIANCHI ANNA/.test(res.r.error) && /VERDI LUISA — DidUP: «3° ora prevista per un altro docente/.test(res.r.error) && /firmala a mano/.test(res.r.error),
    'ora assegnata a un collega nel registro: non clicca nulla, dice chi c\'è nelle righe e cosa indica DidUP', res.r.error);
  res = await run({ righeAltrui: ['4B#3'], pk: false, utente: '' }, 'firma', '10:12', [], { cognome: 'Rossi', nome: 'Mario' });
  check(!res.r.ok && res.log.signClicks.length === 0 && res.log.otherClicks === 0 && /nella colonna «Docente» non c'è Rossi Mario/.test(res.r.error),
    '…anche senza i dati di DidUP: mai un clic sull\'icona «+» di un collega; l\'errore cita cognome e nome delle impostazioni', res.r.error);

  // Nel giornale di classe il docente è scritto «Cognome Nome» (es. "Rossi Mario"): cognome e nome delle impostazioni devono trovarlo.
  // Qui DidUP non dice nulla (niente dati, icone senza testo): decide solo il nome nella colonna «Docente».
  const SOLO_NOME = { ...ART, pk: false, utente: '', senzaEtichette: true, docenteRiga: 'Rossi Mario' };
  for (const [cognome, nome, come] of [['Rossi', 'Mario', 'come nel giornale'], ['ROSSI', 'MARIO', 'tutto maiuscolo'], ['rossi', 'mario', 'tutto minuscolo'],
    [' Rossi ', 'Mario Giuseppe', 'con un secondo nome in più'], ['Mario', 'Rossi', 'cognome e nome scambiati nei due campi']]) {
    res = await run({ ...SOLO_NOME, signed: ['4B#3'] }, 'firma', '10:12', [], { cognome, nome });
    check(res.r.ok && res.log.signClicks.length === 0 && res.log.otherClicks === 0 && /è già firmata da te \(Rossi Mario\)/.test(res.r.summary) &&
      res.steps.some(s => /BIANCHI ANNA \(firmata, di un altro docente\); Rossi Mario \(firmata, tua\)/.test(s)),
      `giornale «Rossi Mario», impostazioni «${cognome.trim()}» + «${nome}» (${come}): riconosce la tua riga firmata tra quelle dei colleghi`, stepsText(res) + ' = ' + (res.r.summary || res.r.error));
  }
  res = await run({ ...SOLO_NOME, signed: ['4B#3'] }, 'firma', '10:12', [], { cognome: 'Rosso', nome: 'Mario' });
  check(!res.r.ok && res.log.signClicks.length === 0 && /non trovo la tua riga/.test(res.r.error), '…ma un cognome diverso («Rosso») non viene scambiato per il tuo', res.r.error);
  res = await run({ ...SOLO_NOME, signed: ['4B#3'], docenteRiga: 'Rossi Maria' }, 'firma', '10:12', [], { cognome: 'Rossi', nome: 'Mario' });
  check(!res.r.ok && res.log.signClicks.length === 0, '…né un collega con lo stesso cognome e un nome simile («Rossi Maria»)', res.r.error);
  res = await run({ ...SOLO_NOME }, 'firma', '10:12', [], { cognome: 'Rossi', nome: 'Mario' });
  check(res.r.ok && res.log.signClicks.join() === '4B#3' && res.log.otherClicks === 0 && res.steps.some(s => /riga di Rossi Mario/.test(s)),
    'giornale «Rossi Mario» da firmare: clicca la riga con il tuo cognome e nome, non quella del collega', stepsText(res));
  res = await run({ ...SOLO_NOME, docenteRiga: 'ROSSI MARIO (SUPPLENZA)', signed: ['4B#3'] }, 'firma', '10:12', [], { cognome: 'Rossi', nome: 'Mario' });
  check(res.r.ok && /già firmata da te/.test(res.r.summary), '«ROSSI MARIO (SUPPLENZA)» nella colonna «Docente»: riconosciuto lo stesso', res.r.summary || res.r.error);
  // con i dati di DidUP il nome che il ponte legge dal giornale («Cognome Nome») finisce nei passi
  res = await run({ ...ART, docenteRiga: 'Rossi Mario' }, 'firma', '10:12', [], { cognome: 'Rossi', nome: 'Mario' });
  check(res.r.ok && res.log.signClicks.join() === '4B#3' && res.steps.some(s => /Rossi Mario \(da firmare, tua\)/.test(s)), 'con i dati di DidUP: stessa riga, stesso nome nei passi', stepsText(res));

  p = await evaluate(`return [ArgoAzioni.sameName('ROSSI MARIO', 'Mario Rossi'), ArgoAzioni.sameName('ROSSI MARIO', 'ROSSI MARIO GIUSEPPE'), ArgoAzioni.sameName('ROSSI MARIO', 'ROSSI ANNA'), ArgoAzioni.sameName('ROSSI', 'ROSSI ANNA')]`);
  check(JSON.stringify(p) === '[true,true,false,false]', 'confronto dei nomi: stesso nome in ordine diverso sì, altro docente con lo stesso cognome no', JSON.stringify(p));
  // Cognome e nome separati (impostazioni) contro il «COGNOME NOME» di Argo
  p = await evaluate(`const m = (t, cognome, nome) => ArgoAzioni.sameDocente(t, { cognome, nome });
    return [m('ROSSI MARIO', 'Rossi', 'Mario'), m('ROSSI MARIO GIUSEPPE', 'rossi', 'mario'), m('ROSSI MARIO', 'Rossi', 'Mario Giuseppe'), m('MARIO ROSSI', 'Rossi', 'Mario'),
      m("D'ANGELO MARIA PIA", 'Dangelo', 'Maria'), m('DE LUCA ANNA', 'De LUCA', 'Anna'), m('DELUCA ANNA', 'De LUCA', 'Anna'), m('NICOLÒ ROSSI', 'Rossi', 'Nicolo'), m('ROSSI MARIO', 'Rossi', ''),
      m('ROSSI ANNA', 'Rossi', 'Mario'), m('ROSSINI MARIO', 'Rossi', 'Mario'), m('ROSSI MARIANNA', 'Rossi', 'Maria'), m('BIANCHI MARIO', 'Rossi', 'Mario'), m('ROSSI MARIO', '', ''), m('', 'Rossi', 'Mario')];`);
  check(JSON.stringify(p) === '[true,true,true,true,true,true,true,true,true,false,false,false,false,false,false]',
    'cognome e nome separati: «COGNOME NOME» come in Argo (anche «NOME COGNOME», secondi nomi, apostrofi, accenti e cognomi composti); omonimi di cognome e nomi simili no', JSON.stringify(p));
  p = await evaluate(`const riga = (o) => Object.assign({ numOra: 3, index: 0, docente: 'ROSSI MARIO', stato: 'firmata', altroDocente: false, etichetta: '' }, o);
    const mio = t => ArgoAzioni.sameDocente(t, { cognome: 'Rossi', nome: 'Mario' });
    return ArgoAzioni.assegnaRighe([riga({}), riga({ docente: 'BIANCHI ANNA' }), riga({ docente: 'BIANCHI ANNA', stato: 'da-firmare' }), riga({ altroDocente: true })], null, mio).map(r => r.mia + '/' + r.come);`);
  check(p.join() === 'true/nome,false/nome,true/icona,false/icona', 'di chi è la riga: prima ciò che indica DidUP (icona), cognome e nome solo quando DidUP non dice nulla', p.join());

  // ------------------------------------------------------------------
  console.log('\n[Firma ore di oggi: dal planning settimanale]');
  res = await run({}, 'firma-oggi', '10:12');
  check(res.r.ok && res.log.planningSignClicks.join() === '3A#1,3A#2,4B#3,5C#5' && res.asked.length === 1 && /3A 1ª, 2ª · 4B 3ª · 5C 5ª/.test(res.asked[0].q) &&
    res.asked[0].yes === 'Firma 4 ore' && /Firmate le 4 ore di oggi: 3A 1ª, 2ª · 4B 3ª · 5C 5ª/.test(res.r.summary),
    'firma le ore di oggi dal planning, una alla volta, dopo una sola conferma con l\'elenco', stepsText(res) + ' = ' + (res.r.summary || res.r.error));
  check(res.log.planningMenuClicks === 4 && res.log.registroGroupToggles === 1 && res.log.homeClicks === 1 && res.log.signClicks.length === 0,
    '…aprendo il planning dal menu (Registro → Planning Settimanale, gruppo aperto una volta) prima di ogni ora; nel giornale nessun altro clic', JSON.stringify(res.log));
  check(res.log.unsignAttempts === 0 && res.log.planningUnsign === 0 && res.log.planningAltriGiorni === 0 && res.log.planningLiberaClicks === 0 && res.log.otherClicks === 0,
    '…mai un\'icona già firmata, mai un altro giorno (ieri c\'è un\'ora non firmata), mai le ore libere', JSON.stringify(res.log));
  check(res.steps.some(s => /Planning settimanale, colonna di oggi «Gio 05\/11\/2026»: 3A 1ª, 3A 2ª, 4B 3ª, 5C 5ª/.test(s)) &&
    res.steps.some(s => /Cliccata nel planning l'icona arancione «da firmare» della 3ª ora · 4B · TPSIT/.test(s)) &&
    res.steps.some(s => /3ª ora firmata: nel giornale di 4B la tua riga risulta firmata \(ROSSI MARIO\)/.test(s)),
    'i passi dicono la colonna di oggi, ogni clic nel planning e il controllo nel giornale di classe', stepsText(res));
  check(/torno alla Home/.test(stepsText(res)) && await evaluate(`return !!document.querySelector('.dashboard-card') && [...document.querySelectorAll('.dashboard-card')].some(c => c.getBoundingClientRect().height > 0)`),
    '«Firma ore di oggi»: finito, torna alla Home di DidUP (1.4.0)', stepsText(res));
  await shot('22-firma-ore-di-oggi');
  res = await run({ registroMenuAperto: true, signed: ['3A#1', '4B#3'] }, 'firma-oggi', '10:12');
  check(res.r.ok && res.log.planningSignClicks.join() === '3A#2,5C#5' && res.asked[0].yes === 'Firma 2 ore' && res.log.unsignAttempts === 0 && res.log.registroGroupToggles === 0,
    'salta le ore già firmate (mai un clic su un\'icona verde); gruppo «Registro» già aperto: nessun clic sul gruppo', stepsText(res));
  res = await run({}, 'firma-oggi', '10:12', [false]);
  check(res.r.ok && res.r.cancelled && res.log.planningSignClicks.length === 0 && res.log.opened.length === 0, '«Non firmare» alla conferma: nessun clic nel planning', res.r.summary);
  res = await run({ signed: ['3A#1', '3A#2', '4B#3', '5C#5'] }, 'firma-oggi', '10:12');
  check(res.r.ok && res.asked.length === 0 && res.log.planningSignClicks.length === 0 && res.log.unsignAttempts === 0 && /già firmate/.test(res.r.summary), 'tutte già firmate: nessuna domanda e nessun clic', res.r.summary);
  res = await run({ classi: [{ classe: '3A', lezioni: [] }] }, 'firma-oggi', '10:12');
  check(res.r.ok && res.asked.length === 0 && /oggi \(Gio 05\/11\/2026\) non hai lezioni/.test(res.r.summary) && res.log.planningAltriGiorni === 0, 'nessuna lezione oggi nel planning: lo dice, non tocca gli altri giorni', res.r.summary);
  res = await run({ ...ART, righeAltrui: ['4B#3'] }, 'firma-oggi', '10:12');
  check(!res.r.ok && res.log.planningSignClicks.join() === '3A#1,3A#2,5C#5' && res.log.planningOpenOnly.join() === '4B#3' && res.log.signClicks.length === 0 && res.log.otherClicks === 0 &&
    /Firmate 3 ore su 4 \(3A 1ª, 2ª · 5C 5ª\)/.test(res.r.error) && /4B 3ª ora: non trovo la tua riga/.test(res.r.error) && /VERDI LUISA/.test(res.r.error),
    'un\'ora che nel giornale è di un collega: DidUP apre solo il giornale, l\'estensione non clicca nulla e alla fine dice quale resta da firmare a mano', res.r.error);
  res = await run({ ...ART }, 'firma-oggi', '10:12');
  check(res.r.ok && res.log.planningSignClicks.join() === '3A#1,3A#2,4B#3,5C#5' && res.log.otherClicks === 0 && res.log.signClicks.length === 0,
    'classe articolata: il planning firma la tua lezione, il giornale conferma la tua riga (non quella della collega)', stepsText(res));
  res = await run({ fuoriOrario: ['3A#2'] }, 'firma-oggi', '10:12');
  check(res.r.ok && res.log.planningSignClicks.join() === '3A#1,4B#3,5C#5' && res.log.planningOpenOnly.join() === '3A#2' && res.log.signClicks.join() === '3A#2' &&
    res.steps.some(s => /DidUP ha aperto il giornale di 3A senza firmare la 2ª ora/.test(s)) && res.log.unsignAttempts === 0,
    'lezione fuori orario (DidUP dal planning apre solo il giornale): la firma dal giornale, sulla tua riga', stepsText(res));
  res = await run({ planningMenuBroken: true }, 'firma-oggi', '10:12');
  check(res.r.ok && res.log.apiPlanning === 4 && res.log.planningSignClicks.length === 4 && res.steps.some(s => /aperto con il comando interno di DidUP/.test(s)),
    'clic sul menu senza effetto: planning aperto con il comando interno di DidUP, segnalato', stepsText(res));
  res = await run({ start: 'editing' }, 'firma-oggi', '10:12');
  check(!res.r.ok && res.log.planningMenuClicks === 0 && res.log.homeClicks === 0 && /Stai modificando una lezione/.test(res.r.error), '«Firma ore di oggi» con una lezione in modifica: nessun clic sul menu', res.r.error);

  res = await run({ start: 'editing' }, 'firma', '10:12');
  check(!res.r.ok && res.log.homeClicks === 0 && /Stai modificando una lezione/.test(res.r.error), 'lezione in modifica: non clicca «Home» e spiega perché', res.r.error);

  res = await run({ homeMenu: false }, 'firma', '10:12');
  check(res.r.ok && res.log.apiHome === 1 && res.steps.some(s => /Voce «Home» non trovata nel menu/.test(s)), 'voce «Home» assente: usa il comando interno di DidUP e lo segnala', stepsText(res));

  res = await run({ start: 'registro:3A:1', homeClickBroken: true }, 'firma', '10:12');
  check(res.r.ok && res.log.homeClicks === 1 && res.log.apiHome === 1 && res.log.signClicks.join() === '4B#3' &&
    res.steps.some(s => /La Home non si è aperta col clic: riaperta con il comando interno di DidUP/.test(s)),
    'se il clic su «Home» non ha effetto: secondo tentativo con il comando di DidUP, segnalato', stepsText(res));

  res = await run({ iconCls: 'icon-ora-nuova' }, 'firma', '10:12');
  check(!res.r.ok && res.log.signClicks.length === 0 && /non riconosco lo stato di firma/.test(res.r.error), 'icone di firma sconosciute: non clicca nulla e lo dice', res.r.error);

  res = await run({ classi: [{ classe: '3A', lezioni: [] }, { classe: '4B', lezioni: [] }] }, 'firma', '10:12');
  check(!res.r.ok && /Nella Home non ci sono lezioni per oggi: ho trovato 2 classi ma nessuna ora/.test(res.r.error), 'nessuna lezione oggi: errore esplicito', res.r.error);

  // ------------------------------------------------------------------
  console.log('\n[Appello]');
  res = await run({ start: 'registro:5C:5', signed: ['4B#3'] }, 'appello', '10:12');
  check(res.log.homeClicks === 1 && res.log.opened.at(-1) === '4B#3' && res.log.appelloOpened === 1 && res.r.ok,
    'da un altro registro: «Home» → 4B 3ª ora (in corso) → «Appello» aperto', stepsText(res));
  check(/Appello aperto · 3ª ora · 4B · TPSIT \(10:00–11:00\)/.test(res.r.summary), 'riepilogo con la lezione scelta', res.r.summary);
  await shot('21-azioni-appello-4B');

  res = await run({}, 'appello', '10:12');
  check(!res.r.ok && res.log.appelloOpened === 0 && /Il pulsante «Appello» è disattivato per la 3ª ora di 4B/.test(res.r.error) && /Firma prima/.test(res.r.error),
    'ora non firmata: «Appello» disattivato, errore esplicito con il motivo', res.r.error);

  res = await run({ classeDocente: true }, 'appello', '11:50');
  check(res.r.ok && res.log.opened.at(-1) === '5C#5' && res.log.appelloOpened === 1, 'alle 11:50 appello della lezione che sta per iniziare (5C)', stepsText(res));

  res = await run({ timesInDashboard: false, classeDocente: true }, 'appello', '10:12');
  check(res.r.ok && res.log.opened.join() === '3A#1,4B#3' && res.log.appelloOpened === 1, 'appello senza orari nella Home: orari dal registro, poi l\'ora giusta', JSON.stringify(res.log.opened));

  // ------------------------------------------------------------------
  console.log('\n[Aggiornamento con una pagina già aperta]');
  await navigate(`${BASE}/voti/app?n=${++navCount}`, 900);
  const oldBridge = await evaluate(`
    window.__oldBridgeHits = 0;   // ponte della versione precedente (canale senza versione)
    document.addEventListener('argo-assistant:request', () => window.__oldBridgeHits++);
    const r = await callPageBridge('session', {}, 2000);
    return { hits: window.__oldBridgeHits, state: r.state };`);
  check(oldBridge.hits === 0 && oldBridge.state === 'logged', 'il ponte vecchio rimasto nella pagina non riceve le nuove richieste (niente doppi inserimenti)', JSON.stringify(oldBridge));

  // ------------------------------------------------------------------
  console.log('\n[Pulsanti nella barra di DidUP]');
  // qui l'ora è quella vera del computer: il planning finto mostra la settimana di oggi
  const adesso = new Date(), oggiVero = `${adesso.getFullYear()}-${String(adesso.getMonth() + 1).padStart(2, '0')}-${String(adesso.getDate()).padStart(2, '0')}`;
  const oneLesson = slot => `${BASE}/voti/app?n=${++navCount}#${encodeURIComponent(JSON.stringify({ classi: [{ classe: '3A', lezioni: [{ numOra: 2, materia: 'INFORMATICA' }] }], times: { 2: slot }, oggi: oggiVero, planningAltri: [] }))}`;
  const tb = js => evaluate(`const host = document.querySelector('[data-argo-assistant="toolbar"]'); const root = host && host.shadowRoot;
    const run = document.querySelector('[data-argo-assistant="run"]'); const pr = run && run.shadowRoot; ${js}`);
  await navigate(oneLesson(slotNow), 1200);
  let t = await tb(`const r = host.getBoundingClientRect(); const help = document.querySelector('#btnNews').getBoundingClientRect();
    const hdr = document.querySelector('.header').getBoundingClientRect(); const b0 = root.querySelector('button.b');
    const box = id => root.querySelector('[data-action="' + id + '"]').getBoundingClientRect();
    return { n: root.querySelectorAll('button.b').length, where: host.dataset.where, theme: host.dataset.theme, left: r.left, right: r.right, helpLeft: help.left,
      ids: [...root.querySelectorAll('button.b')].map(b => b.dataset.action), bachecaDx: box('bacheca').left - box('appello').right,
      midY: r.top + r.height / 2, helpMid: help.top + help.height / 2, hdrMid: hdr.top + hdr.height / 2, size: b0.getBoundingClientRect().height,
      bg: getComputedStyle(b0).backgroundColor, border: getComputedStyle(b0).borderTopColor,
      labels: [...root.querySelectorAll('button.b')].map(b => b.getAttribute('aria-label')), tips: [...root.querySelectorAll('.tip')].map(x => x.textContent) };`);
  check(t.n === 3 && t.labels.join('|') === 'Firma ora (Argo DidUP Booster)|Appello (Argo DidUP Booster)|Apri file (Argo DidUP Booster)',
    'tre pulsanti rotondi «Firma ora», «Appello» e «Apri file» nella pagina', JSON.stringify(t));
  check(t.ids.join() === 'firma,appello,bacheca' && t.bachecaDx === 8, '«Apri file» (Messaggi Bacheca) è a destra di «Appello», accanto all\'aiuto', JSON.stringify(t));
  check(t.where === 'right' && t.right <= t.helpLeft - 10 && t.right > t.helpLeft - 20 && Math.abs(t.midY - t.helpMid) < 1.5 && Math.abs(t.helpMid - t.hdrMid) > 1 && t.size === 34,
    'predefinito: a destra, accanto all\'icona di aiuto e centrati su di lei (non sulla barra), stessa altezza (34 px)', JSON.stringify(t));
  check(t.theme === 'argo' && t.bg === 'rgb(255, 255, 255)' && t.border === 'rgb(255, 150, 37)' && /Firma ora: la tua lezione/.test(t.tips[0]),
    'stile predefinito «Simil Argo» (bianco con il bordo arancione, come l\'aiuto); la scritta compare passando sopra', JSON.stringify(t));
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(t.left + 17), y: Math.round(t.midY) });
  await sleep(250);
  let tt = await tb(`return getComputedStyle(root.querySelectorAll('.tip')[0]).opacity`);
  check(tt === '1', 'al passaggio del mouse la scritta è visibile', tt);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(t.right - 17), y: Math.round(t.midY) });
  await sleep(250);
  tt = await tb(`const tip = root.querySelector('[data-action="bacheca"] .tip'); const r = tip.getBoundingClientRect();
    return { op: getComputedStyle(tip).opacity, left: r.left, right: r.right, h: r.height, w: innerWidth, text: tip.firstChild.textContent };`);
  check(tt.op === '1' && tt.left >= 0 && tt.right <= tt.w && tt.h > 50 && tt.text === 'Apri file per messaggi per i quali non è ancora stata fatta la presa visione',
    'scritta di «Apri file» al passaggio del mouse: tutta dentro la finestra, su più righe', JSON.stringify(tt));
  await shot('26-pulsanti-barra');
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 500 });

  await evaluate(`await chrome.storage.local.set({ buttonsPosition: 'left', buttonsTheme: 'vivid' }); await new Promise(r => setTimeout(r, 300));`);
  t = await tb(`const r = host.getBoundingClientRect(); 
    return { where: host.dataset.where, theme: host.dataset.theme, left: r.left, textRight: document.querySelector('.logo_programma').getBoundingClientRect().right };`);
  check(t.where === 'left' && t.theme === 'vivid' && t.left >= t.textRight + 10 && t.left < t.textRight + 40, 'a sinistra (dopo il logo di didUP) e stile «Evidenziato» appena cambiati nelle impostazioni', JSON.stringify(t));
  await evaluate(`await chrome.storage.local.set({ buttonsPosition: 'center' }); await new Promise(r => setTimeout(r, 300));`);
  t = await tb(`const r = host.getBoundingClientRect(); return Math.abs((r.left + r.right) / 2 - innerWidth / 2);`);
  check(t < 2, 'al centro della barra', t);
  await evaluate(`await chrome.storage.local.set({ buttonsPosition: 'right', buttonsTheme: 'argo' }); await new Promise(r => setTimeout(r, 200));`);

  // Barra vecchia, attuale e modificata: sempre accanto all'aiuto e mai sopra un elemento di DidUP
  for (const v of HEADER_VARIANTI) for (const pos of ['right', 'center', 'left']) {
    await navigate(oneLesson(slotNow), 700);
    await evaluate(`await chrome.storage.local.set({ buttonsPosition: '${pos}' }); { ${v.js} } window.dispatchEvent(new Event('resize')); await new Promise(r => setTimeout(r, 300));`);
    t = await tb(`const r = host.getBoundingClientRect(); const help = ${v.help ? `document.querySelector('${v.help}').getBoundingClientRect()` : 'null'};
      const bar = document.getElementById('headerpnl-1'); const covered = [];
      for (const el of bar.querySelectorAll('*')) { if (el.children.length) continue; const q = el.getBoundingClientRect();
        if (q.width && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top) covered.push(el.className || el.tagName); }
      const b = bar.getBoundingClientRect();
      return { where: host.dataset.where, left: r.left, right: r.right, inBar: r.top >= b.top && r.bottom <= b.bottom, covered,
        dx: help && help.left - r.right, dy: help && Math.abs((r.top + r.bottom) / 2 - (help.top + help.bottom) / 2) };`);
    const spazioDiFianco = !/Aggiorna|in fondo/.test(v.nome);   // negli altri casi accanto all'aiuto non c'è posto
    check(t.where === pos && t.inBar && t.covered.length === 0 && (!v.help || (t.dx >= 10 && t.dy < 1.5)) && (!v.help || pos !== 'right' || !spazioDiFianco || t.dx < 20),
      `${v.nome}, posizione «${pos}»: nella barra, a sinistra dell'aiuto, senza coprire nulla`, JSON.stringify(t));
    if (pos === 'right' && !v.js) await shot('26b-barra-4.55.2');
  }
  await navigate(oneLesson(slotNow), 1200);
  await evaluate(`await chrome.storage.local.set({ buttonsPosition: 'right', buttonsTheme: 'argo' }); await new Promise(r => setTimeout(r, 200));`);

  // Funzioni tolte dalle impostazioni
  await evaluate(`await chrome.storage.local.set({ showAppello: false }); await new Promise(r => setTimeout(r, 800));`);
  t = await tb(`const help = document.querySelector('#btnNews').getBoundingClientRect();
    return { ids: [...root.querySelectorAll('button.b')].map(b => b.dataset.action), right: host.getBoundingClientRect().right, helpLeft: help.left };`);
  check(t.ids.join() === 'firma,bacheca' && t.right <= t.helpLeft - 10 && t.right > t.helpLeft - 20, 'Appello tolto nelle impostazioni: restano «Firma ora» e «Apri file», sempre accanto all\'aiuto', JSON.stringify(t));
  await evaluate(`await chrome.storage.local.set({ showFirma: false }); await new Promise(r => setTimeout(r, 800));`);
  t = await tb(`return [...root.querySelectorAll('button.b')].map(b => b.dataset.action).join()`);
  check(t === 'bacheca', 'tolto anche «Firma ora»: resta solo «Apri file»', t);
  await evaluate(`await chrome.storage.local.set({ showBacheca: false }); await new Promise(r => setTimeout(r, 800));`);
  t = await evaluate(`const h = document.querySelector('[data-argo-assistant="toolbar"]'); return { display: h ? h.style.display : 'assente', n: h ? h.shadowRoot.querySelectorAll('button.b').length : 0 };`);
  check(t.display === 'none' && t.n === 0, 'tolti tutti e tre: nessun pulsante nella barra', JSON.stringify(t));
  await evaluate(`await chrome.storage.local.set({ showFirma: true, showAppello: true, showBacheca: true }); await new Promise(r => setTimeout(r, 800));`);

  // Modalità «Firma ore di oggi» scelta nelle impostazioni: stesso pulsante, altra scritta e altra azione
  await evaluate(`await chrome.storage.local.set({ firmaMode: 'oggi' }); await new Promise(r => setTimeout(r, 900));`);
  t = await tb(`const b = root.querySelector('[data-action=firma]'); return { n: root.querySelectorAll('button.b').length, label: b.getAttribute('aria-label'), tip: b.querySelector('.tip').textContent };`);
  check(t.n === 3 && t.label === 'Firma ore di oggi (Argo DidUP Booster)' && /tutte le tue lezioni di oggi/.test(t.tip), 'modalità «Firma ore di oggi»: il pulsante cambia scritta appena cambiata l\'impostazione', JSON.stringify(t));
  await tb(`root.querySelector('[data-action=firma]').click();`);
  for (let i = 0; i < 40; i++) { await sleep(300); if (await tb(`return !!pr && (!pr.querySelector('.askbox').hidden || !pr.querySelector('.result').hidden)`)) break; }   // prima apre il planning
  t = await tb(`return { title: pr.querySelector('.title').textContent, q: pr.querySelector('.askbox').hidden ? null : pr.querySelector('.q').textContent, yes: pr.querySelector('.yes').textContent,
    res: pr.querySelector('.result').hidden ? null : pr.querySelector('.result').textContent };`);
  if (adesso.getDay() === 0) {
    // di domenica il planning non ha la colonna di oggi
    check(t.title === 'Firma ore di oggi' && !t.q && /Oggi è domenica/.test(t.res || ''), '…e avvia «Firma ore di oggi» (oggi è domenica: niente da firmare, lo dice)', JSON.stringify(t));
  } else {
    check(t.title === 'Firma ore di oggi' && /3A 2ª/.test(t.q || '') && t.yes === 'Firma', '…e avvia «Firma ore di oggi»: il pannello chiede conferma con l\'elenco delle ore', JSON.stringify(t));
    await tb(`pr.querySelector('.yes').click();`);
    for (let i = 0; i < 40; i++) { await sleep(300); if (await tb(`return !pr.querySelector('.result').hidden`)) break; }
    t = await tb(`return { res: pr.querySelector('.result').textContent, log: window.__didup.planningSignClicks.join() };`);
    check(/Firmata l'ora di oggi: 3A 2ª/.test(t.res) && t.log === '3A#2', '…e dopo il «sì» firma dal planning settimanale', JSON.stringify(t));
  }
  await tb(`pr.querySelector('.x').click();`);
  await evaluate(`await chrome.storage.local.set({ firmaMode: 'ora' }); await new Promise(r => setTimeout(r, 900));`);
  t = await tb(`return root.querySelector('[data-action=firma]').getAttribute('aria-label')`);
  check(t === 'Firma ora (Argo DidUP Booster)', 'tornando a «Firma ora» il pulsante torna quello di prima', t);

  // Senza cognome e nome del docente Firma e Appello restano disattivati
  await evaluate(`await chrome.storage.local.set({ docenteNome: '' }); await new Promise(r => setTimeout(r, 900));`);
  t = await tb(`return { ids: [...root.querySelectorAll('button.b')].map(b => b.dataset.action).join(), display: host.style.display };`);
  check(t.ids === 'bacheca' && t.display === '', 'manca il nome del docente nelle impostazioni: niente Firma/Appello nel registro, resta «Apri file» (non usa il nome)', JSON.stringify(t));
  await evaluate(`await chrome.storage.local.set({ docenteNome: 'MARIO' }); await new Promise(r => setTimeout(r, 900));`);
  t = await evaluate(`return document.querySelector('[data-argo-assistant="toolbar"]').shadowRoot.querySelectorAll('button.b').length`);
  check(t === 3, '…e Firma/Appello tornano appena viene inserito', t);
  await navigate(oneLesson(slotNow), 1200);   // pagina nuova: l'ora firmata qui sopra torna da firmare
  t = await tb(`return [...root.querySelectorAll('button.b')].map(b => b.dataset.action).join() + '|' + host.style.display;`);
  check(t === 'firma,appello,bacheca|', '…e rimessi', t);

  await tb(`root.querySelector('[data-action="firma"]').click();`);
  t = await tb(`for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 100)); if (pr && pr.querySelector('.result') && !pr.querySelector('.result').hidden) break; }
    const p2 = document.querySelector('[data-argo-assistant="run"]').shadowRoot;
    return { cls: p2.querySelector('.p').className, steps: [...p2.querySelectorAll('li')].map(l => l.textContent), result: p2.querySelector('.result').textContent, signed: window.__didup.signClicks.join() };`);
  check(t.signed === '3A#2' && t.cls.includes('done') && /Firmata la 2ª ora · 3A/.test(t.result) && t.steps.some(s => /Cliccato «Home»/.test(s)),
    'clic su «Firma ora»: pannello sotto i pulsanti con i passi e l\'esito', JSON.stringify(t));
  await shot('27-pannello-firma');
  // clic dell'utente dentro il pannello: resta aperto; fuori dal pannello: si chiude
  const mouseClick = async (x, y) => {
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    await sleep(200);
  };
  let pt = await tb(`const r = pr.querySelector('.p').getBoundingClientRect(); return { x: Math.round(r.left + 40), y: Math.round(r.top + 60) };`);
  await mouseClick(pt.x, pt.y);
  const panelShown = `pr.querySelector('.p').getBoundingClientRect().width > 0`;
  check(await tb(`return ${panelShown}`), 'clic dentro il pannello: resta aperto');
  await mouseClick(300, 600);
  check(await tb(`return !(${panelShown})`), 'clic fuori dal pannello: si chiude (non si vede più)');
  // la × chiude davvero il pannello (regressione 1.2.0: l'attributo hidden non bastava)
  await tb(`root.querySelector('[data-action="firma"]').click();`);
  await tb(`for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 100)); if (!pr.querySelector('.result').hidden) break; }`);
  pt = await tb(`const r = pr.querySelector('.x').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };`);
  await mouseClick(pt.x, pt.y);
  check(await tb(`return !(${panelShown})`), 'clic sulla ×: il pannello si chiude (non si vede più)');
  // il clic su un pulsante della barra non conta come «fuori»
  await tb(`root.querySelector('[data-action="firma"]').click();`);
  await sleep(300);
  await tb(`for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 100)); if (!pr.querySelector('.result').hidden) break; }`);
  pt = await tb(`const r = root.querySelector('[data-action="appello"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };`);
  await mouseClick(pt.x, pt.y);
  t = await tb(`for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 100)); if (!pr.querySelector('.result').hidden) break; }
    return { shown: ${panelShown}, title: pr.querySelector('.title').textContent };`);
  check(t.shown && t.title === 'Appello', 'con il pannello aperto, il clic su un altro pulsante della barra non lo chiude: parte quell\'azione', JSON.stringify(t));

  await navigate(oneLesson(slotOther), 1200);
  await tb(`root.querySelector('[data-action="firma"]').click();`);
  t = await tb(`let p2 = null;
    for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 100)); p2 = document.querySelector('[data-argo-assistant="run"]')?.shadowRoot; if (p2 && !p2.querySelector('.askbox').hidden) break; }
    const q = p2.querySelector('.q').textContent, yes = p2.querySelector('.yes').textContent, no = p2.querySelector('.no').textContent;
    const before = window.__didup.signClicks.length;
    return { q, yes, no, before, cls: p2.querySelector('.p').className };`);
  check(/Vuoi firmarla lo stesso\?/.test(t.q) && t.yes === 'Firma lo stesso' && t.no === 'Non firmare' && t.before === 0 && t.cls.includes('asking'),
    'ora fuori fascia: la domanda compare nel pannello e non firma prima della risposta', JSON.stringify(t));
  await shot('28-pannello-domanda');
  t = await tb(`pr.querySelector('.yes').click();
    for (let i = 0; i < 80 && !window.__didup.signClicks.length; i++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 900));
    return { signed: window.__didup.signClicks.join(), result: pr.querySelector('.result').textContent };`);
  check(t.signed === '3A#2' && /Firmata la 2ª ora/.test(t.result), '…«Firma lo stesso»: firma e mostra l\'esito', JSON.stringify(t));

  await navigate(oneLesson(slotOther), 1200);
  await tb(`root.querySelector('[data-action="firma"]').click();`);
  t = await tb(`let p2 = null;
    for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 100)); p2 = document.querySelector('[data-argo-assistant="run"]')?.shadowRoot; if (p2 && !p2.querySelector('.askbox').hidden) break; }
    p2.querySelector('.x').click();
    await new Promise(r => setTimeout(r, 800));
    return { signed: window.__didup.signClicks.length, result: p2.querySelector('.result').textContent };`);
  check(t.signed === 0 && /Non ho firmato nulla/.test(t.result), 'pannello chiuso durante la domanda: vale «no», non firma', JSON.stringify(t));

  await navigate(oneLesson(slotOther), 1200);
  await tb(`root.querySelector('[data-action="firma"]').click();`);
  await tb(`for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 100)); const p2 = document.querySelector('[data-argo-assistant="run"]')?.shadowRoot; if (p2 && !p2.querySelector('.askbox').hidden) break; }`);
  await mouseClick(300, 600);
  t = await tb(`await new Promise(r => setTimeout(r, 800)); return { signed: window.__didup.signClicks.length, shown: ${panelShown}, result: pr.querySelector('.result').textContent };`);
  check(t.signed === 0 && !t.shown && /Non ho firmato nulla/.test(t.result), 'clic fuori durante la domanda: pannello chiuso, vale «no»', JSON.stringify(t));

  await navigate(`${BASE}/voti/app?n=${++navCount}`, 1200);
  await tb(`root.querySelector('[data-action="appello"]').click();`);
  t = await tb(`for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 100)); if (pr && !pr.querySelector('.result').hidden) break; }
    const p2 = document.querySelector('[data-argo-assistant="run"]').shadowRoot;
    return { cls: p2.querySelector('.p').className, last: [...p2.querySelectorAll('li')].pop().className, text: [...p2.querySelectorAll('li')].pop().textContent };`);
  check(t.cls.includes('failed') && t.last === 'error' && /Appello/.test(t.text), 'errore in rosso nel pannello (Appello su un\'ora non firmata)', JSON.stringify(t));
  await shot('29-pannello-errore');

  t = await evaluate(`window.__listeners['runtime.onMessage'].forEach(fn => fn({ type: 'argo-session-expired', text: 'Ricarico il registro appena smetti di usarlo.' }, {}, () => {}));
    await new Promise(r => setTimeout(r, 100));
    const h = document.querySelector('[data-argo-assistant="toast"]');
    return { text: h ? h.shadowRoot.querySelector('.t').innerText : '', buttons: h ? [...h.shadowRoot.querySelectorAll('.actions button')].map(b => b.textContent) : [] };`);
  check(/Sessione di Argo scaduta/.test(t.text) && /Ricarico il registro/.test(t.text) && t.buttons.join() === 'Ricarica ora,Più tardi', 'sessione scaduta: avviso nella pagina con «Ricarica ora»', JSON.stringify(t));
  navCount++;
  const loaded = new Promise(r => { loadWaiters.push(r); setTimeout(r, 5000); });
  await evaluate(`[...document.querySelector('[data-argo-assistant="toast"]').shadowRoot.querySelectorAll('.actions button')].find(b => b.textContent === 'Ricarica ora').click(); window.__beforeReload = 1;`);
  await loaded;
  await sleep(500);
  check(await evaluate(`return window.__beforeReload === undefined && !!window.__didup`), '«Ricarica ora» ricarica la pagina del registro');

  // ------------------------------------------------------------------
  console.log('\n[Guida della prima volta]');
  await evaluate(`await chrome.storage.local.set({ guidaPulsanti: true });`);
  await navigate(`${BASE}/voti/app?n=${++navCount}`, 600);
  t = await evaluate(`for (let i = 0; i < 60 && !document.querySelector('[data-argo-assistant="guide"]'); i++) await new Promise(r => setTimeout(r, 100));
    const g = document.querySelector('[data-argo-assistant="guide"]'); if (!g) return null;
    const gr = g.shadowRoot; await new Promise(r => setTimeout(r, 400));
    const hole = gr.querySelector('.hole').getBoundingClientRect(), bar = document.querySelector('[data-argo-assistant="toolbar"]').getBoundingClientRect();
    return { title: gr.querySelector('h3').textContent, text: gr.querySelector('.text').textContent, count: gr.querySelector('.count').textContent,
      covers: hole.left <= bar.left && hole.right >= bar.right && hole.top <= bar.top && hole.bottom >= bar.bottom,
      shadow: getComputedStyle(gr.querySelector('.hole')).boxShadow, stored: (await chrome.storage.local.get('guidaPulsanti')).guidaPulsanti,
      storedB: (await chrome.storage.local.get('guidaBacheca')).guidaBacheca };`);
  check(t && /Argo DidUP Booster/.test(t.text) && t.count === '1 di 5' && t.covers && /rgba\(15, 23, 42, 0\.68\)/.test(t.shadow) && t.stored === false && t.storedB === false,
    'prima apertura del registro: guida con lo sfondo scuro sui pulsanti, dice che li ha aggiunti l\'estensione; poi non si ripresenta', JSON.stringify(t));
  await shot('30-guida-pulsanti');
  // i clic sulla pagina sono bloccati mentre la guida è aperta
  await mouseClick(600, 400);
  check(await evaluate(`return !!document.querySelector('[data-argo-assistant="guide"]')`), 'clic sulla pagina con la guida aperta: la guida resta (niente clic accidentali su DidUP)');
  t = await evaluate(`const gr = document.querySelector('[data-argo-assistant="guide"]').shadowRoot; const titles = [];
    for (let i = 0; i < 6 && document.querySelector('[data-argo-assistant="guide"]'); i++) { titles.push(gr.querySelector('h3').textContent); gr.querySelector('.next').click(); await new Promise(r => setTimeout(r, 100)); }
    return { titles, open: !!document.querySelector('[data-argo-assistant="guide"]') };`);
  check(t.titles.join('|') === 'Nuovi pulsanti nel registro|Firma ora|Appello|Apri file dei messaggi|Puoi cambiarli quando vuoi' && !t.open,
    'cinque passi (pulsanti, Firma ora, Appello, Apri file, impostazioni) e poi si chiude', JSON.stringify(t));
  await navigate(`${BASE}/voti/app?n=${++navCount}`, 3500);
  check(await evaluate(`return !document.querySelector('[data-argo-assistant="guide"]')`), 'alla riapertura del registro la guida non ricompare');
  // riattivata dalle impostazioni, con solo «Firma ora»: Esc la chiude
  await evaluate(`await chrome.storage.local.set({ guidaPulsanti: true, showAppello: false });`);
  t = await evaluate(`for (let i = 0; i < 60 && !document.querySelector('[data-argo-assistant="guide"]'); i++) await new Promise(r => setTimeout(r, 100));
    const g = document.querySelector('[data-argo-assistant="guide"]'); return g ? g.shadowRoot.querySelector('.count').textContent : null;`);
  check(t === '1 di 4', 'riattivata dalle impostazioni (senza Appello): ricompare subito, senza il passo di Appello', t);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(200);
  check(await evaluate(`return !document.querySelector('[data-argo-assistant="guide"]')`), 'Esc chiude la guida');
  await evaluate(`await chrome.storage.local.set({ showAppello: true });`);

  // ------------------------------------------------------------------
  console.log('\n[Messaggi Bacheca: «Apri file» nella barra, dal menu ai file (mai la presa visione)]');
  const TIP = 'Apri file per messaggi per i quali non è ancora stata fatta la presa visione';
  const openDidup = async (cfg = {}) => {
    await navigate(`${BASE}/voti/app?n=${++navCount}#${encodeURIComponent(JSON.stringify({ delay: 120, ...cfg }))}`, 1500);
    await evaluate(`window.__sendMessageReply = { ok: true }; window.__calls = [];`);
  };
  // clic vero sul pulsante «Apri file» della barra, risposta alla domanda (Apri i file / Annulla) e attesa dell'esito
  async function runBacheca(answer = true) {
    const pt = await tb(`const r = root.querySelector('[data-action="bacheca"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };`);
    await mouseClick(pt.x, pt.y);
    const asked = await evaluate(`for (let i = 0; i < 250; i++) { const pr = document.querySelector('[data-argo-assistant="run"]')?.shadowRoot;
        const box = pr && pr.querySelector('.askbox'); if (box && !box.hidden) return { q: pr.querySelector('.q').textContent, yes: pr.querySelector('.yes').textContent, no: pr.querySelector('.no').textContent };
        if (pr && !pr.querySelector('.result').hidden) return null; await new Promise(r => setTimeout(r, 100)); } return null;`);
    if (asked) await tb(`pr.querySelector(${JSON.stringify(answer ? '.yes' : '.no')}).click();`);
    const out = await evaluate(`for (let i = 0; i < 300; i++) { const pr = document.querySelector('[data-argo-assistant="run"]')?.shadowRoot;
        if (pr && !pr.querySelector('.result').hidden) return { result: pr.querySelector('.result').textContent, cls: pr.querySelector('.p').className,
          title: pr.querySelector('.title').textContent, steps: [...pr.querySelectorAll('li')].map(l => l.textContent) }; await new Promise(r => setTimeout(r, 100)); } return null;`);
    const log = await evaluate(`return window.__didup ? JSON.parse(JSON.stringify(window.__didup)) : null`);
    const calls = await evaluate(`return window.__calls.filter(c => c[0] === 'sendMessage' && c[1].type === 'open-file-tab').map(c => c[1].url)`);
    return { asked, out: out || { result: '', steps: [] }, log, opened: calls };
  }

  // Dalla Home, con il gruppo «Bacheca» del menu chiuso (come all'apertura del registro)
  await openDidup();
  let bp = await tb(`const b = root.querySelector('[data-action="bacheca"]'); const r = b.getBoundingClientRect(), ap = root.querySelector('[data-action="appello"]').getBoundingClientRect();
    const help = document.querySelector('#btnNews').getBoundingClientRect(); const hit = host.shadowRoot.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { visible: hit === b || b.contains(hit), dx: r.left - ap.right, dy: Math.abs((r.top + r.bottom) / 2 - (help.top + help.bottom) / 2),
      tip: b.querySelector('.tip').firstChild.textContent, label: b.getAttribute('aria-label'), oldHost: !!document.querySelector('[data-argo-assistant="bacheca"]') };`);
  check(bp.visible && bp.dx === 8 && bp.dy < 1.5 && !bp.oldHost, 'pulsante «Apri file» nella barra in alto, a destra di «Appello» (non più sopra la tabella)', JSON.stringify(bp));
  check(bp.tip === TIP && bp.label === 'Apri file (Argo DidUP Booster)', 'scritta al passaggio del mouse: «' + TIP + '»', bp.tip);
  let rb = await runBacheca(true);
  check(rb.out.title === 'Apri file dei messaggi', 'si apre il pannello dei passi sotto i pulsanti', rb.out.title);
  check(rb.log.bachecaGroupToggles === 1 && rb.log.bachecaMenuClicks === 1 && rb.log.apiBacheca === 0 && rb.log.homeMessaggiClicks === 0 && rb.log.gestioneBachecaClicks === 0 &&
    rb.out.steps.some(t => /apro il gruppo «Bacheca»/.test(t)) && rb.out.steps.some(t => /Cliccato «Messaggi da leggere» nel menu a sinistra/.test(t)),
    'prima apre i Messaggi Bacheca dal menu a sinistra: apre il gruppo «Bacheca» e clicca «Messaggi da leggere» (non il pulsante della Home né «Gestione Bacheca»)', JSON.stringify({ log: rb.log, steps: rb.out.steps.slice(0, 4) }));
  check(rb.asked && /2 messaggi/.test(rb.asked.q) && /Assemblea sindacale/.test(rb.asked.q) && /Uscita didattica/.test(rb.asked.q) && !/collegio/i.test(rb.asked.q) &&
    /NON la faccio io/.test(rb.asked.q) && rb.asked.yes === 'Apri i file', 'poi chiede conferma con l\'elenco dei soli messaggi con presa visione da fare e file', JSON.stringify(rb.asked));
  check(rb.log.bachecaFileClicks.join() === 'msg0,msg4' && rb.log.allegatoClicks.join() === 'msg0:circolare_101.pdf,msg4:circolare_99.pdf',
    'per ogni messaggio con l\'occhio rosso: clic sulla colonna «File» e sul PRIMO file (non su quelli già visti, senza file o senza presa visione)', JSON.stringify(rb.log));
  check(rb.log.presaVisioneClicks === 0, 'la presa visione NON viene mai cliccata dall\'estensione');
  check(rb.log.allegatiBack === 2 && rb.log.bachecaBack === 0, '«Indietro» dell\'elenco degli allegati dopo ogni file (mai quello che esce dalla bacheca)', JSON.stringify(rb.log));
  check(rb.opened.join() === 'https://files.example.test/circolare_101.pdf,https://files.example.test/circolare_99.pdf',
    'i file si aprono in nuove schede tramite il service worker (window.open di DidUP trattenuto: niente popup bloccati)', JSON.stringify(rb.opened));
  check(/conferma|presa visione/i.test(rb.out.result) && /non lo fa mai/.test(rb.out.result) && /done/.test(rb.out.cls), 'esito: ricorda che la presa visione la fa l\'utente', rb.out.result);
  check(await evaluate(`return window.open.toString().includes('[native code]') && !document.documentElement.dataset.argoBoosterBusy && !!document.querySelector('.lista:not(.x-hidden-display)')`),
    'alla fine: window.open di nuovo quello del browser, nessun lavoro in corso, si è nei Messaggi Bacheca');
  check(rb.out.steps.some(t => /senza file/i.test(t)), 'il pannello dice dei messaggi senza file (presa visione subito possibile)', rb.out.steps.join(' | '));
  await shot('40-bacheca-fatto');
  rb = await runBacheca(true);
  check(!rb.asked && rb.log.bachecaMenuClicks === 1 && rb.out.steps.some(t => /Sei già nei Messaggi Bacheca/.test(t)) && rb.log.bachecaFileClicks.length === 2 && /Nessun file da aprire/.test(rb.out.result),
    'seconda volta, già nei Messaggi Bacheca: nessun clic sul menu, e i file sono già stati aperti (DidUP li segna): niente da fare', JSON.stringify({ r: rb.out.result, steps: rb.out.steps }));

  await openDidup({ bachecaMenuAperto: true });
  rb = await runBacheca(false);
  check(rb.asked && rb.log.bachecaGroupToggles === 0 && rb.log.bachecaMenuClicks === 1 && rb.log.bachecaFileClicks.length === 0 && /Annullato/.test(rb.out.result),
    'gruppo «Bacheca» già aperto: un solo clic, su «Messaggi da leggere»; «Annulla»: nessun file aperto', JSON.stringify({ r: rb.out.result, log: rb.log }));

  await openDidup({ start: 'bacheca', bufferRows: 2, openSelf: true });
  const urlPrima = await evaluate(`return location.href`);
  rb = await runBacheca(true);
  check(rb.log.bachecaMenuClicks === 0 && rb.log.bachecaFileClicks.join() === 'msg0,msg4' && rb.opened.length === 2 && rb.log.presaVisioneClicks === 0 && await evaluate(`return location.href`) === urlPrima,
    'tabella disegnata a blocchi (righe lontane portate in vista) e DidUP che apre con «_self»: la pagina del registro non viene lasciata', JSON.stringify(rb.log.bachecaFileClicks));

  await openDidup({ bachecaMenuBroken: true });
  rb = await runBacheca(false);
  check(rb.log.bachecaMenuClicks === 1 && rb.log.apiBacheca === 1 && rb.asked && rb.out.steps.some(t => /comando interno di DidUP/.test(t)),
    'clic sul menu senza effetto: dopo qualche secondo i Messaggi Bacheca si aprono con il comando interno di DidUP (passo in giallo)', JSON.stringify({ log: rb.log, steps: rb.out.steps }));

  await openDidup({ start: 'editing' });
  rb = await runBacheca(true);
  check(!rb.asked && rb.log.bachecaMenuClicks === 0 && rb.log.bachecaGroupToggles === 0 && /failed/.test(rb.out.cls) && rb.out.steps.some(t => /Stai modificando una lezione/.test(t)),
    'modifica di una lezione aperta: non cambia schermata (il testo non salvato andrebbe perso) e lo dice', JSON.stringify({ steps: rb.out.steps, log: rb.log }));

  await openDidup({ start: 'bacheca' });
  await evaluate(`await chrome.storage.local.set({ showBacheca: false }); await new Promise(r => setTimeout(r, 1000));`);
  check(await tb(`return [...root.querySelectorAll('button.b')].map(b => b.dataset.action).join() === 'firma,appello'`), 'funzione tolta dalle impostazioni: il pulsante «Apri file» sparisce subito dalla barra');
  // guida del solo pulsante nuovo (per chi aveva già visto quella dei pulsanti)
  await evaluate(`await chrome.storage.local.set({ showBacheca: true, guidaBacheca: true });`);
  const gb = await evaluate(`for (let i = 0; i < 80 && !document.querySelector('[data-argo-assistant="guide"]'); i++) await new Promise(r => setTimeout(r, 100));
    const g = document.querySelector('[data-argo-assistant="guide"]'); if (!g) return null;
    await new Promise(r => setTimeout(r, 400));
    const hole = g.shadowRoot.querySelector('.hole').getBoundingClientRect();
    const b = document.querySelector('[data-argo-assistant="toolbar"]').shadowRoot.querySelector('[data-action="bacheca"]').getBoundingClientRect();
    return { title: g.shadowRoot.querySelector('h3').textContent, text: g.shadowRoot.querySelector('.text').textContent, count: g.shadowRoot.querySelector('.count').textContent,
      covers: hole.left <= b.left && hole.right >= b.right && hole.top <= b.top && hole.bottom >= b.bottom,
      stored: (await chrome.storage.local.get('guidaBacheca')).guidaBacheca, storedP: (await chrome.storage.local.get('guidaPulsanti')).guidaPulsanti };`);
  check(gb && !gb.count && gb.title === 'Nuovo pulsante: Apri file dei messaggi' && gb.covers && /Argo DidUP Booster/.test(gb.text) && /Messaggi da leggere/.test(gb.text) && /presa visione NON la fa l'estensione/.test(gb.text) && gb.stored === false && gb.storedP === false,
    'guida della prima volta del solo pulsante «Apri file» (dice che la presa visione resta tua), poi spenta', JSON.stringify(gb));
  await shot('41-bacheca-guida');
  await evaluate(`document.querySelector('[data-argo-assistant="guide"]')?.shadowRoot.querySelector('.next').click(); await chrome.storage.local.set({ guidaBacheca: false });`);

  // ------------------------------------------------------------------
  // Bacheca della classe («Messaggi bacheca da leggere in classe»): è la stessa schermata di DidUP, aperta dal
  // pulsante del giornale di classe (o della Home), con la colonna «LETTURA IN CLASSE» al posto di «PRESA VISIONE».
  console.log('\n[Bacheca della classe: «Apri file» apre i file lì (mai la lettura in classe)]');
  await openDidup({ start: 'bacheca-classe' });
  let rc = await runBacheca(true);
  check(rc.out.steps.some(t => /Sei nella bacheca della classe/.test(t)) && rc.log.bachecaMenuClicks === 0 && rc.log.bachecaGroupToggles === 0 &&
    rc.log.apiBacheca === 0 && rc.log.homeMessaggiClicks === 0 && rc.log.bachecaClasseBack === 0 && rc.log.bachecaBack === 0,
    'nella bacheca della classe resta lì: nessun clic sul menu «Bacheca», niente Messaggi Bacheca della scuola, nessun «Indietro» che esce', JSON.stringify({ log: rc.log, steps: rc.out.steps.slice(0, 3) }));
  check(rc.asked && /2 messaggi/.test(rc.asked.q) && /Variazione orario di domani/.test(rc.asked.q) && /Open day della scuola/.test(rc.asked.q) && !/Assemblea|senza allegati/.test(rc.asked.q) &&
    /lettura in classe NON la confermo io/.test(rc.asked.q), 'chiede conferma con i soli messaggi da leggere in classe non confermati e con file', JSON.stringify(rc.asked));
  check(rc.log.bachecaFileClicks.join() === 'cls0,cls3' && rc.log.allegatoClicks.join() === 'cls0:variazione.pdf,cls3:open_day.pdf' &&
    rc.opened.join() === 'https://files.example.test/variazione.pdf,https://files.example.test/open_day.pdf' && rc.log.allegatiBack === 2,
    'apre il primo file di ogni messaggio (nuove schede) e torna ogni volta all\'elenco', JSON.stringify(rc.log));
  check(rc.log.letturaClasseClicks === 0 && rc.log.presaVisioneClicks === 0, 'la lettura in classe NON viene mai confermata dall\'estensione');
  check(/LETTURA IN CLASSE/.test(rc.out.result) && /non lo fa mai/.test(rc.out.result) && /done/.test(rc.out.cls) &&
    await evaluate(`return !!document.querySelector('.lista:not(.x-hidden-display)') && window.__didup.bachecaClasseOpened === 1 && window.open.toString().includes('[native code]')`),
    'esito: la lettura la conferma l\'utente; alla fine si è ancora nella bacheca della classe', rc.out.result);
  await shot('43-bacheca-classe');
  await openDidup({ start: 'bacheca-classe', bachecaClasseDaHome: true });
  rc = await runBacheca(true);
  check(rc.log.bachecaFileClicks.join() === 'cls0,cls3' && rc.log.letturaClasseClicks === 0 && rc.log.bachecaMenuClicks === 0 &&
    /giornale di classe/.test(rc.out.result) && /Messaggi da leggere in classe/.test(rc.out.result),
    'aperta dalla Home (DidUP nasconde la colonna «LETTURA IN CLASSE»): apre gli stessi file e dice che la conferma si fa dal giornale di classe', rc.out.result);

  // ------------------------------------------------------------------
  // Home, giornale di classe e planning settimanale del DidUP VERO (4.55.0), salvati dal registro il
  // 4/12/2026, ridotti e con dati inventati (tests/mock/*.html): markup, classi e attributi com'erano,
  // senza gli script di DidUP. Qui si prova la lettura delle pagine (le azioni complete girano sul DidUP finto).
  console.log('\n[Pagine vere ridotte: Home, giornale di classe, planning settimanale]');
  await navigate(`${BASE}/voti/home-vera?n=${++navCount}`, 900);
  p = await evaluate(`const cards = [...document.querySelectorAll('.dashboard-card')].filter(c => /Classe /.test(c.textContent));
    const m = ArgoAzioni.findPlanningMenuItem();
    return { lez: ArgoAzioni.readDashboardLessons(cards).map(l => l.classe + '#' + l.numOra + ':' + l.stato + ':' + l.materia), cards: cards.length,
      home: (ArgoAzioni.findHomeMenuItem() || {}).textContent, voce: m && m.voce.dataset.recordid, gruppo: m && m.gruppo && m.gruppo.dataset.recordid };`);
  check(p.cards === 3 && p.lez.join() === '3A#1:firmata:INFORMATICA,3A#2:da-firmare:INFORMATICA,4B#4:da-firmare:TPSIT,3A#5:da-firmare:INFORMATICA',
    'Home vera: lezioni di oggi con classe, numero dell\'ora, stato della firma e materia (anche una classe senza lezioni oggi); nessun orario', JSON.stringify(p));
  check(p.home === 'Home' && p.voce === '7' && p.gruppo === '10', 'Home vera: nel menu riconosce «Home» e «Registro → Planning Settimanale» (data-recordid 10 → 7)', JSON.stringify(p));

  await navigate(`${BASE}/voti/giornale-vero?n=${++navCount}`, 900);
  p = await evaluate(`const righe = ArgoAzioni.assegnaRighe(ArgoAzioni.readRegistroRows(), null, null);
    const f = m => m == null ? '' : String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    return righe.map(r => [r.numOra, r.stato, r.tempo ? f(r.tempo.inizio) + '-' + f(r.tempo.fine) : '-', r.docente || '-', r.mia ? 'tua' : 'no'].join('/'));`);
  check(p.join(' | ') === ['1/altro/08:00-08:50/-/no', '2/firmata/08:50-09:40/Bianchi Anna/no', '2/firmata/08:50-09:40/Rossi Mario/tua', '2/altro/08:50-09:40/Verdi Luisa/no',
    '3/firmata/09:40-10:30/Bianchi Anna/no', '3/da-firmare/09:40-10:30/Rossi Mario/tua', '4/altro/10:30-11:20/Verdi Paolo/no', '5/altro/11:20-12:10/-/no', '6/altro/12:10-13:00/-/no',
    '7/altro/-/-/no', '8/altro/-/-/no'].join(' | '),
    'giornale vero: per ogni riga ora, stato, ORARIO («08:50-09:40», scritto sotto l\'icona), docente e se è tua; ignorata l\'icona della barra; 7ª e 8ª senza orario', p.join(' | '));

  await navigate(`${BASE}/voti/planning-vero?n=${++navCount}`, 900);
  p = await evaluate(`const pl = ArgoAzioni.leggiPlanning(new Date(2026, 11, 4, 9, 0));
    const m = ArgoAzioni.findPlanningMenuItem();
    const due = pl.ore.find(o => o.numOra === 2);
    const td = due.icon.closest('td');
    return { oggi: pl.oggi && pl.oggi.testo, giorni: pl.giorni.map(g => g.data).join(), ore: pl.ore.map(o => o.numOra + ':' + o.stato + ':' + o.lezioni.map(l => l.classe + ' ' + l.materia).join('+')),
      icona: due.icon.className, sfondo: td.style.backgroundColor, colonna: td.dataset.columnid === pl.oggi.id, vista: due.icon.getBoundingClientRect().width > 0,
      voce: m && m.voce.id, gruppo: m && m.gruppo && m.gruppo.id,
      ieri: ArgoAzioni.leggiPlanning(new Date(2026, 11, 3, 9, 0)).ore.filter(o => o.stato !== 'libera').map(o => o.numOra + ':' + o.stato).join(),
      domenica: ArgoAzioni.leggiPlanning(new Date(2026, 11, 6, 9, 0)).oggi };`);
  check(p.oggi === 'Ven 04/12/2026' && p.giorni === '2026-11-30,2026-12-01,2026-12-02,2026-12-03,2026-12-04,2026-12-05' &&
    p.ore.join() === '1:firmata:3A INFORMATICA,2:da-firmare:3A INFORMATICA,3:libera:,4:da-firmare:4B TPSIT,5:da-firmare:3A INFORMATICA+3B INFORMATICA,6:libera:,7:libera:,8:libera:',
    'planning vero: colonna di oggi dalla data dell\'intestazione e, per ogni ora, stato della firma, materia e classi (anche due classi nella stessa ora)', JSON.stringify(p));
  check(p.icona === 'icon icon-ora-da-firmare' && p.sfondo === 'rgb(187, 228, 226)' && p.colonna && p.vista,
    'planning vero: l\'icona da cliccare per la 2ª ora è quella arancione della colonna di oggi (sfondo evidenziato da DidUP)', JSON.stringify(p));
  check(p.ieri === '3:da-firmare' && p.domenica === null && p.voce === 'ext-treelistitem-3' && p.gruppo === 'ext-treelistitem-2',
    'planning vero: gli altri giorni stanno nelle loro colonne (ieri un\'ora non firmata); domenica nessuna colonna; voce del menu riconosciuta', JSON.stringify(p));

  // ------------------------------------------------------------------
  // La stessa funzione sulla pagina VERA salvata dal registro (tests/mock/bacheca.html): markup, id e
  // stili di Ext com'erano, senza gli script di DidUP. Nella 1.4.1 qui il pulsante non compariva:
  // ogni intestazione contiene anche il testo nascosto «Cell value has been edited».
  console.log('\n[Messaggi Bacheca: pagina vera ridotta (tests/mock/bacheca.html)]');
  await send('Emulation.setDeviceMetricsOverride', { width: 2413, height: 900, deviceScaleFactor: 1, mobile: false });   // larghezza della pagina salvata
  const FILE_COL = 'gridcolumn-6234', PV_COL = 'gridcolumn-6238';
  const openVera = async (daFare = []) => {
    await navigate(`${BASE}/voti/bacheca-vera?n=${++navCount}`, 1500);
    await evaluate(`window.__sendMessageReply = { ok: true }; window.__calls = [];
      // clic (veri o simulati) per colonna: la presa visione non deve riceverne nessuno
      window.__clic = { file: [], pv: [], indietro: 0 };
      for (const type of ['pointerdown', 'mousedown', 'mouseup', 'click']) document.addEventListener(type, e => {
        const td = e.target.closest && e.target.closest('td[data-columnid]');
        const row = td && td.closest('[data-recordindex]');
        if (td && td.dataset.columnid === ${JSON.stringify(PV_COL)}) window.__clic.pv.push(type + ':' + row.dataset.recordindex);
        if (td && td.dataset.columnid === ${JSON.stringify(FILE_COL)} && type === 'click') window.__clic.file.push(row.dataset.recordindex);
        if (e.target.closest && e.target.closest('#button-6215') && type === 'click') window.__clic.indietro++;
      }, true);
      // righe con la presa visione da fare: markup del renderer della colonna docentiPv di DidUP 4.55.0
      for (const i of ${JSON.stringify(daFare)}) {
        const td = document.querySelector('[data-recordindex="' + i + '"] td[data-columnid=${JSON.stringify(PV_COL)}]');
        td.setAttribute('data-qtip', 'Conferma presa visione');
        td.querySelector('.x-grid-cell-inner').innerHTML = "<a style='text-decoration: none !important;' href='javascript:void(0)'><span style='font-size:18px;color:#ea5c47' class='icon-presa-visione fontSize-25'></span></a>";
      }`);
  };
  const clic = () => evaluate(`return window.__clic`);
  await openVera();
  const head = await evaluate(`const h = document.getElementById(${JSON.stringify(FILE_COL)}); return { text: h.textContent.replace(/\\s+/g, ' ').trim() }`);
  check(/^File\s*Cell value has been edited$/.test(head.text), 'pagina vera: l\'intestazione «File» contiene anche il testo nascosto di Ext («Cell value has been edited»)', head.text);
  // la pagina salvata non ha la barra in alto di DidUP: i pulsanti stanno in basso a destra
  bp = await tb(`const r = root.querySelector('[data-action="bacheca"]').getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const m = ArgoBacheca.trovaVoceMenu();
    return { visible: hit === host && r.width > 0, where: host.dataset.where, ids: [...root.querySelectorAll('button.b')].map(b => b.dataset.action).join(),
      voce: m && m.voce.id, record: m && m.voce.dataset.recordid, gruppo: m && m.gruppo && m.gruppo.id, table: !!ArgoBacheca.findTable() };`);
  check(bp.visible && bp.where === 'floating' && bp.ids === 'firma,appello,bacheca' && bp.table, 'pagina vera: pulsanti visibili (in basso a destra, la pagina salvata non ha la barra in alto), tabella riconosciuta', JSON.stringify(bp));
  check(bp.voce === 'ext-treelistitem-23' && bp.record === '27' && bp.gruppo === 'ext-treelistitem-22',
    'pagina vera: nel menu a sinistra riconosce il gruppo «Bacheca» e la voce «Messaggi da leggere» (data-recordid 27)', JSON.stringify(bp));
  await shot('42-bacheca-pagina-vera');
  rb = await runBacheca(true);
  check(!rb.asked && /Nessun messaggio con la presa visione da fare/.test(rb.out.result) && rb.out.steps.some(t => /tabella visibile/.test(t)) && rb.out.steps.some(t => /Sei già nei Messaggi Bacheca/.test(t)),
    'pagina vera, presa visione già fatta ovunque (com\'era nella pagina salvata): niente da aprire, letto dalle righe disegnate', rb.out.result);
  let cl = await clic();
  check(!cl.file.length && !cl.pv.length && !cl.indietro, '…e nessun clic nella tabella', JSON.stringify(cl));

  await openVera([1, 2]);
  rb = await runBacheca(false);
  check(rb.asked && /2 messaggi/.test(rb.asked.q) && /Circolare 101/.test(rb.asked.q) && /Circolare 102/.test(rb.asked.q) && !/Circolare 103|Modulistica|classe 5A/.test(rb.asked.q),
    'pagina vera con due occhi rossi: la domanda elenca solo quei due messaggi (non quelli con l\'occhio verde, senza presa visione o senza file)', JSON.stringify(rb.asked));
  cl = await clic();
  check(/Annullato/.test(rb.out.result) && !cl.file.length && !cl.pv.length, '«Annulla»: nessun clic', JSON.stringify(cl));

  await openVera([2]);
  rb = await runBacheca(true);
  cl = await clic();
  // senza gli script di DidUP l'elenco degli allegati non si apre: conta che il clic sia quello giusto
  check(cl.file.join() === '2' && !cl.pv.length && !cl.indietro, 'pagina vera, «Apri i file»: un solo clic, sull\'icona della colonna «File» della riga giusta; nessuno sulla presa visione né su «Indietro»', JSON.stringify(cl));
  check(rb.out.steps.some(t => /DidUP non ha mostrato l'elenco degli allegati/.test(t)) && /Non completato/.test(rb.out.result) &&
    rb.out.steps.some(t => /File non aperti per: «Circolare 102 - Corso di aggiornamento sulla sicurezza» \(27\/11\/2026\)/.test(t)) &&
    await evaluate(`return window.open.toString().includes('[native code]') && !document.documentElement.dataset.argoBoosterBusy`),
    '…senza DidUP l\'elenco degli allegati non arriva: errore spiegato nel pannello, window.open rimesso', rb.out.steps.slice(-3).join(' | '));

  // Da un'altra schermata (qui: titolo cambiato): il clic va sulla voce vera «Messaggi da leggere» del menu
  await openVera();
  await evaluate(`document.querySelector('.main-header-section-clean').textContent = 'Home';
    window.__menu = { voce: 0, gruppo: 0 };
    document.addEventListener('click', e => {
      if (e.target.closest('#ext-treelistitem-23')) window.__menu.voce++;
      else if (e.target.closest('#ext-treelistitem-22 > .x-treelist-row')) window.__menu.gruppo++;
    }, true);`);
  rb = await runBacheca(true);
  const mv = await evaluate(`return window.__menu`);
  cl = await clic();
  check(mv.voce === 1 && mv.gruppo === 0 && !cl.file.length && !cl.pv.length && /failed/.test(rb.out.cls) && rb.out.steps.some(t => /Cliccato «Messaggi da leggere»/.test(t)) &&
    rb.out.steps.some(t => /non vedo la tabella dei Messaggi Bacheca/.test(t)),
    'pagina vera da un\'altra schermata: un clic sulla voce «Messaggi da leggere» del menu (gruppo già aperto); senza DidUP la tabella non arriva e lo dice', JSON.stringify({ mv, cl, steps: rb.out.steps }));

  // La stessa pagina vera come bacheca della classe: DidUP cambia solo il titolo e mostra «LETTURA IN CLASSE» (stesso
  // markup delle icone, qtip «Conferma lettura in classe») al posto di «PRESA VISIONE». Senza DidUP: dalle righe disegnate.
  const openVeraClasse = async daFare => {
    await openVera();
    await evaluate(`document.querySelector('.main-header-section-clean').textContent = 'Messaggi bacheca da leggere in classe';
      document.querySelector('#${PV_COL} .x-column-header-text-inner').innerHTML = 'LETTURA<br>IN CLASSE';
      for (const i of ${JSON.stringify(daFare)}) {
        const td = document.querySelector('[data-recordindex="' + i + '"] td[data-columnid=${JSON.stringify(PV_COL)}]');
        td.setAttribute('data-qtip', 'Conferma lettura in classe');
        td.querySelector('.x-grid-cell-inner').innerHTML = "<a style='text-decoration: none !important;' href='javascript:void(0)'><span style='font-size:18px;color:#ea5c47' class='icon-presa-visione'></span></a>";
      }`);
  };
  await openVeraClasse([1, 2]);
  rb = await runBacheca(false);
  cl = await clic();
  check(rb.asked && /2 messaggi/.test(rb.asked.q) && /Circolare 101/.test(rb.asked.q) && /Circolare 102/.test(rb.asked.q) && /lettura in classe NON la confermo io/.test(rb.asked.q) &&
    rb.out.steps.some(t => /Sei nella bacheca della classe/.test(t)) && rb.out.steps.some(t => /tabella visibile/.test(t)) && !cl.file.length && !cl.pv.length && !cl.indietro,
    'pagina vera come bacheca della classe: riconosciuta, elenca i due messaggi da leggere in classe; «Annulla»: nessun clic', JSON.stringify({ asked: rb.asked, cl }));
  await openVeraClasse([2]);
  rb = await runBacheca(true);
  cl = await clic();
  check(cl.file.join() === '2' && !cl.pv.length && !cl.indietro, 'pagina vera come bacheca della classe, «Apri i file»: un clic sulla colonna «File» della riga giusta, nessuno su «LETTURA IN CLASSE»', JSON.stringify(cl));
  await send('Emulation.clearDeviceMetricsOverride');

  console.log('\nErrori JS in console:', consoleErrors.length ? consoleErrors : 'nessuno');
  if (consoleErrors.length) failures++;
  console.log(failures ? `\n✘ ${failures} verifiche fallite` : '\n✔ Tutte le verifiche superate');
  ws.close();
} catch (e) {
  console.log('ERRORE NEL TEST:', e.stack || e.message);
  failures++;
} finally {
  chrome.kill('SIGKILL');
  server.close();
  await sleep(300);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
}
process.exit(failures ? 1 : 0);
