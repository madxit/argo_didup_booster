// =====================================================================
// bacheca.js — pulsante «Apri file» nella schermata «Messaggi Bacheca» di
// DidUP (content script sulle pagine del registro, dalla 1.4.0).
//
// Per confermare la presa visione di un messaggio con allegati, DidUP vuole
// che prima sia stato aperto almeno un file del messaggio. Il pulsante, sopra
// l'intestazione «File» della tabella, fa solo questo: per ogni messaggio la
// cui presa visione non è ancora fatta (occhio rosso, classe
// icon-presa-visione; non icon-presa-visione-check) clicca l'icona nella
// colonna «File», apre il PRIMO file dell'elenco degli allegati (in una nuova
// scheda in secondo piano) e torna ai Messaggi Bacheca con «Indietro».
//
// LA PRESA VISIONE NON LA FA MAI L'ESTENSIONE: la colonna «PRESA VISIONE» non
// viene mai cliccata (ogni clic passa da clickSafe, che lo rifiuta) e il ponte
// non chiama mai la conferma di DidUP. La fa sempre l'utente, a mano.
//
// Come apre i file: DidUP li apre con window.open dopo la risposta del server;
// senza un clic dell'utente Chrome li bloccherebbe come popup. Per pochi
// secondi il ponte (page-bridge.js, «cattura») trattiene l'apertura e il
// service worker apre l'indirizzo in una nuova scheda (messaggio
// «open-file-tab»). DidUP intanto ha già segnato il file come aperto.
// =====================================================================

(() => {
  const ATTR = 'data-argo-assistant';
  const instanceId = Math.random().toString(36).slice(2);
  document.documentElement.dataset.argoBoosterBacheca = instanceId;
  document.querySelectorAll(`[${ATTR}="bacheca"], [${ATTR}="bacheca-run"]`).forEach(el => el.remove());
  const isCurrent = () => document.documentElement.dataset.argoBoosterBacheca === instanceId && extensionAlive();

  // Più piccolo dei pulsanti della barra (34 px): in DidUP tra la riga «Ordina messaggi per» e la
  // tabella ci sono solo 20 px (margin della griglia), così copre al massimo il bordo basso di quella riga.
  const SIZE = 26;
  const GAP = 2;               // distanza dall'intestazione «File»
  const GUIDE_STABLE_TICKS = 3;
  const TICK_MS = 700;

  let settings = null;
  let accepted = false;
  let button = null;           // { host, root, b }
  let running = false;
  let guideTicks = 0;
  let guideShown = false;
  let lastRect = null;         // ultima posizione del pulsante (il pannello resta lì mentre è aperto l'elenco degli allegati)

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const norm = el => (el ? (el.textContent || '').replace(/\s+/g, '').toUpperCase() : '');

  function shown(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return false;
    const st = getComputedStyle(el);
    return st.visibility !== 'hidden' && st.display !== 'none';
  }

  async function waitFor(check, timeoutMs = 10000, interval = 150) {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const v = await check();
      if (v) return v;
      if (Date.now() > end) return null;
      await sleep(interval);
    }
  }

  // ------------------------------------------------------------------
  // Riconoscere la schermata «Messaggi Bacheca»
  // ------------------------------------------------------------------

  // Titolo della schermata (.main-header-section-clean «Messaggi Bacheca»).
  function bachecaTitle() {
    return [...document.querySelectorAll('.main-header-section-clean')]
      .find(el => /^\s*Messaggi\s+Bacheca\s*$/i.test(el.textContent || '') && shown(el)) || null;
  }

  // Tabella dei messaggi: intestazioni «File» e «PRESA VISIONE» visibili nella
  // stessa riga di intestazioni. Restituisce gli elementi e gli id delle colonne
  // (le celle hanno data-columnid = id dell'intestazione).
  function findTable() {
    if (!bachecaTitle()) return null;
    const headers = [...document.querySelectorAll('.x-column-header')].filter(shown);
    for (const fileHeader of headers.filter(h => norm(h) === 'FILE')) {
      const ct = fileHeader.closest('.x-grid-header-ct') || fileHeader.parentElement;
      const pvHeader = headers.find(h => h !== fileHeader && ct.contains(h) && norm(h) === 'PRESAVISIONE');
      if (!pvHeader) continue;
      const grid = fileHeader.closest('.x-grid') || fileHeader.closest('.x-panel');
      if (!grid) continue;
      return { grid, fileHeader, pvHeader, fileId: fileHeader.id, pvId: pvHeader.id };
    }
    return null;
  }

  function rowOf(t, index) {
    return t.grid.querySelector(`[data-recordindex="${index}"]`);
  }

  function cellOf(row, columnId) {
    return row ? row.querySelector(`td[data-columnid="${CSS.escape(columnId)}"]`) : null;
  }

  // Stato della presa visione dalla riga disegnata (se il ponte non risponde).
  function rowState(t, row) {
    const pv = cellOf(row, t.pvId);
    const file = cellOf(row, t.fileId);
    return {
      pv: Boolean(pv && pv.querySelector('[class*="icon-presa-visione"]')),
      pvFatta: Boolean(pv && pv.querySelector('.icon-presa-visione-check')),
      fileLink: file ? file.querySelector('a.file-icon, a') : null
    };
  }

  // ------------------------------------------------------------------
  // Clic: solo sugli elementi previsti, MAI sulla presa visione
  // ------------------------------------------------------------------

  function isPresaVisione(el, t) {
    if (!el) return true;
    if (el.matches('[class*="presa-visione"]') || el.querySelector('[class*="presa-visione"]')) return true;
    if (t && t.pvId && el.closest(`td[data-columnid="${CSS.escape(t.pvId)}"]`)) return true;
    const qtip = (el.closest('td') || el).getAttribute('data-qtip') || '';
    return /conferma\s+presa\s+visione/i.test(qtip);
  }

  // `expected(el)` dice se è proprio l'elemento da cliccare (colonna giusta).
  function clickSafe(el, t, expected) {
    if (!el || !el.isConnected || isPresaVisione(el, t) || !expected(el)) {
      throw new Error('per sicurezza non clicco: l\'elemento non è quello atteso (la presa visione non la tocco mai)');
    }
    const r = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, composed: true, view: window, button: 0,
      clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new PointerEvent('pointerdown', { ...opts, pointerId: 1, isPrimary: true }));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', { ...opts, pointerId: 1, isPrimary: true }));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.dispatchEvent(new MouseEvent('click', opts));
  }

  async function bridge(action, payload, timeout = 8000) {
    try {
      return await callPageBridge(action, payload, timeout);
    } catch (e) {
      return { ok: false, reason: 'bridge' };
    }
  }

  // ------------------------------------------------------------------
  // Pulsante sopra l'intestazione «File»
  // ------------------------------------------------------------------

  function applyTheme() {
    if (!button) return;
    button.root.querySelector('.theme').textContent = `:host { ${buttonThemeCss(settings.buttonsTheme)} }`;
  }

  function createButton() {
    if (button) button.host.remove();
    const host = document.createElement('div');
    host.setAttribute(ATTR, 'bacheca');
    // Sopra la tabella ma sotto le finestre e le maschere di DidUP (z-index da 19000 in su).
    host.style.cssText = 'position:fixed;left:0;top:0;z-index:10000;display:none;';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { all: initial; }
        ${boosterButtonsCss()}
        .b { width: ${SIZE}px; height: ${SIZE}px; }
        .b svg { width: 15px; height: 15px; }
        .b::after { width: 7px; height: 7px; }
        .tip { white-space: normal; width: 250px; text-align: center; }
      </style>
      <style class="theme"></style>
      ${boosterButtonHtml(BACHECA_ACTION)}`;
    const b = root.querySelector('.b');
    for (const type of ['mousedown', 'pointerdown', 'mouseup', 'keydown']) b.addEventListener(type, e => e.stopPropagation());
    b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); run(); });
    document.body.appendChild(host);
    button = { host, root, b };
    applyTheme();
  }

  function hideButton() {
    if (button) button.host.style.display = 'none';
  }

  // Centrato sull'intestazione «File», subito sopra la tabella.
  function place(t) {
    const r = t.fileHeader.getBoundingClientRect();
    const g = t.grid.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    if (cx < g.left || cx > g.right || r.bottom < 0 || r.top > window.innerHeight) { hideButton(); return false; }
    const h = button.host.style;
    h.display = '';
    h.left = `${Math.round(cx - SIZE / 2)}px`;
    h.top = `${Math.round(Math.max(0, r.top - GAP - SIZE))}px`;
    lastRect = button.host.getBoundingClientRect();
    return true;
  }

  // ------------------------------------------------------------------
  // Pannello dei passi
  // ------------------------------------------------------------------

  const panel = createStepsPanel({
    attr: 'bacheca-run',
    anchor: () => button && button.host.style.display !== 'none' ? { rect: button.host.getBoundingClientRect() } : (lastRect ? { rect: lastRect } : null),
    isInside: path => Boolean(button && path.includes(button.host))
  });

  // ------------------------------------------------------------------
  // Il lavoro: per ogni messaggio con la presa visione da fare, il primo file
  // ------------------------------------------------------------------

  // Elenco degli allegati aperto? (dal ponte, oppure dal titolo nella pagina)
  async function allegatiView() {
    const a = await bridge('bachecaAllegati');
    if (a.ok) return a.visible ? a : null;
    const title = [...document.querySelectorAll('.title-3')].find(el => /Lista Allegati del Messaggio/i.test(el.textContent || '') && shown(el));
    return title ? { visible: true, dom: title } : null;
  }

  // Primo link dell'elenco degli allegati.
  function firstAttachment(a) {
    const grid = a.gridId ? document.getElementById(a.gridId) : null;
    if (grid && a.file && a.file.id) {
      const row = grid.querySelector('[data-recordindex="0"]');
      const cell = cellOf(row, a.file.id);
      return cell ? cell.querySelector('a') : null;
    }
    if (a.dom) {
      let box = a.dom;
      while (box && !box.querySelector('.x-grid [data-recordindex="0"] a')) box = box.parentElement;
      return box ? box.querySelector('.x-grid [data-recordindex="0"] td a') : null;
    }
    return null;
  }

  // «Indietro» dell'elenco degli allegati (non quello dei Messaggi Bacheca, che esce dalla bacheca).
  function backButton(a) {
    if (a.backId) {
      const el = document.getElementById(a.backId);
      if (el && shown(el)) return el;
    }
    let box = a.viewId ? document.getElementById(a.viewId) : a.dom;
    while (box && !(box.querySelector('.x-grid') && [...box.querySelectorAll('.x-btn')].some(b => /indietro/i.test(b.textContent || '')))) box = box.parentElement;
    return box ? [...box.querySelectorAll('.x-btn')].find(b => /indietro/i.test(b.textContent || '') && shown(b)) || null : null;
  }

  async function backToList(step) {
    const a = await allegatiView();
    if (!a) return Boolean(findTable());
    const back = backButton(a);
    if (!back) throw new Error('non trovo il pulsante «Indietro» dell\'elenco degli allegati');
    const viewEl = a.viewId ? document.getElementById(a.viewId) : null;
    clickSafe(back, null, el => !viewEl || viewEl.contains(el));
    step('Clic su «Indietro»: torno ai Messaggi Bacheca.');
    return Boolean(await waitFor(() => findTable(), 8000));
  }

  async function openUrl(url) {
    try {
      const r = await chrome.runtime.sendMessage({ type: 'open-file-tab', url });
      return Boolean(r && r.ok);
    } catch (e) {
      return false;
    }
  }

  // Apre il primo file del messaggio `m` (riga `m.index` della tabella).
  async function apriPrimoFile(m, step) {
    let t = findTable();
    if (!t) throw new Error('la tabella dei Messaggi Bacheca non è più visibile');
    await bridge('bachecaMostra', { index: m.index });
    const row = await waitFor(() => { t = findTable(); return t && rowOf(t, m.index); }, 5000);
    if (!row) throw new Error('non trovo la riga del messaggio nella tabella');
    const st = rowState(t, row);
    if (st.pvFatta) return { skipped: 'presa visione già fatta' };
    if (!st.fileLink) return { skipped: 'nessun file nella colonna «File»' };

    await bridge('cattura', { on: true, ms: 25000 });
    let urls = [];
    let nome = '';
    try {
      clickSafe(st.fileLink, t, el => el.closest(`td[data-columnid="${CSS.escape(t.fileId)}"]`) && rowOf(t, m.index).contains(el));
      step(`Clic sull'icona della colonna «File».`);
      // DidUP apre l'elenco degli allegati (o, con un solo file, a volte il file direttamente)
      const first = await waitFor(async () => {
        const c = await bridge('cattura', { on: true, ms: 25000 });
        urls.push(...(c.urls || []));
        if (urls.length) return { direct: true };
        const a = await allegatiView();
        if (!a) return null;
        const link = firstAttachment(a);
        return link ? { a, link } : null;
      }, 12000, 250);
      if (!first) throw new Error('DidUP non ha mostrato l\'elenco degli allegati');
      if (!first.direct) {
        nome = (first.link.textContent || '').trim();
        const grid = first.a.gridId ? document.getElementById(first.a.gridId) : null;
        clickSafe(first.link, null, el => !grid || grid.contains(el));
        step(`Elenco degli allegati: clic sul primo file${nome ? ` «${nome}»` : ''}.`);
        await waitFor(async () => {
          const c = await bridge('cattura', { on: true, ms: 25000 });
          urls.push(...(c.urls || []));
          return urls.length > 0;
        }, 15000, 250);
      }
    } finally {
      const c = await bridge('cattura', { on: false });
      urls.push(...(c.urls || []));
    }
    let aperto = false;
    const url = (urls.find(u => /^https?:/i.test(u.url)) || {}).url;
    if (url) aperto = await openUrl(url);
    if (aperto) step('File aperto in una nuova scheda (in secondo piano).');
    else if (url) step('Non sono riuscito ad aprire la nuova scheda del file.', 'warn');
    else step('DidUP non ha aperto il file (nessuna risposta dal server).', 'warn');
    if (!await backToList(step)) throw new Error('non riesco a tornare alla tabella dei Messaggi Bacheca');
    return { aperto, nome };
  }

  async function lavora(step, ask) {
    step('Cerco i messaggi con la presa visione ancora da fare (occhio rosso nella colonna «PRESA VISIONE»).');
    const t = findTable();
    if (!t) return { ok: false, error: 'Non trovo la tabella dei Messaggi Bacheca con le colonne «File» e «PRESA VISIONE».' };
    let messaggi;
    const info = await bridge('bachecaInfo');
    if (info.ok) {
      messaggi = info.messaggi.filter(m => m.pv && !m.pvFatta);
    } else {
      // ripiego: solo le righe disegnate nella pagina
      step('Leggo i messaggi dalla tabella visibile.', 'warn');
      messaggi = [...t.grid.querySelectorAll('[data-recordindex]')].map(row => {
        const st = rowState(t, row);
        const testo = (row.textContent || '').replace(/\s+/g, ' ').trim();
        return { index: Number(row.dataset.recordindex), pv: st.pv, pvFatta: st.pvFatta, numAllegati: st.fileLink ? 1 : 0,
          aperto: false, oggetto: testo.slice(0, 90), data: '' };
      }).filter(m => m.pv && !m.pvFatta);
    }
    const label = m => `«${m.oggetto || 'messaggio senza testo'}»${m.data ? ` (${m.data})` : ''}`;
    const senzaFile = messaggi.filter(m => !m.numAllegati);
    const giaAperti = messaggi.filter(m => m.numAllegati && m.aperto);
    const daAprire = messaggi.filter(m => m.numAllegati && !m.aperto);
    if (!messaggi.length) {
      return { ok: true, summary: 'Nessun messaggio con la presa visione da fare: non c\'è nessun file da aprire.' };
    }
    step(`Presa visione da fare: ${messaggi.length} messaggi` +
      (senzaFile.length ? `, ${senzaFile.length} senza file (la presa visione si può fare subito)` : '') +
      (giaAperti.length ? `, ${giaAperti.length} con il file già aperto` : '') + '.');
    if (!daAprire.length) {
      return { ok: true, summary: 'Nessun file da aprire: puoi fare tu la presa visione dei messaggi con l\'occhio rosso.' };
    }
    const elenco = daAprire.slice(0, 8).map(label).join('\n') + (daAprire.length > 8 ? `\n… e altri ${daAprire.length - 8}` : '');
    const ok = await ask(`Apro il primo file di ${daAprire.length === 1 ? 'questo messaggio' : `questi ${daAprire.length} messaggi`}?\n${elenco}\n` +
      'I file si aprono in nuove schede, in secondo piano. La presa visione NON la faccio io: la confermi tu.',
      { confirmLabel: 'Apri i file', cancelLabel: 'Annulla' });
    if (!ok) {
      step('Annullato: non ho aperto nessun file.', 'warn');
      return { ok: true, cancelled: true, summary: 'Annullato.' };
    }
    let aperti = 0;
    const problemi = [];
    for (const m of daAprire) {
      step(`Messaggio ${label(m)}:`);
      try {
        const r = await apriPrimoFile(m, step);
        if (r.skipped) step(`Saltato: ${r.skipped}.`, 'warn');
        else if (r.aperto) aperti++;
        else problemi.push(label(m));
      } catch (err) {
        problemi.push(label(m));
        step(`Errore: ${err.message}.`, 'warn');
        if (!findTable() && !await backToList(step).catch(() => false)) {
          step('Non riesco a tornare ai Messaggi Bacheca: mi fermo.', 'error');
          return { ok: false, error: 'Interrotto' };
        }
      }
    }
    const fine = 'Ora fai tu la presa visione: clicca l\'occhio rosso di ogni messaggio (l\'estensione non lo fa mai).';
    if (problemi.length) {
      step(`File non aperti per: ${problemi.join(' · ')}. Aprili a mano dalla colonna «File».`, 'error');
      return { ok: false, error: 'Alcuni file non sono stati aperti' };
    }
    return { ok: true, summary: `Aperto il primo file di ${aperti} ${aperti === 1 ? 'messaggio' : 'messaggi'}. ${fine}` };
  }

  async function run() {
    if (running) { panel.show(); return; }
    running = true;
    document.documentElement.dataset.argoBoosterBusy = 'bacheca';   // il mantenimento della sessione non ricarica la pagina
    if (button) { button.b.disabled = true; button.b.classList.add('busy'); }
    panel.open('Apri file dei messaggi');
    let result;
    try {
      result = await lavora((text, kind) => panel.addStep({ text, kind }), (q, o) => panel.ask(q, o));
    } catch (err) {
      result = { ok: false, error: String((err && err.message) || err) };
      panel.addStep({ text: 'Errore imprevisto: ' + result.error, kind: 'error' });
    } finally {
      running = false;
      delete document.documentElement.dataset.argoBoosterBusy;
      if (button) { button.b.disabled = false; button.b.classList.remove('busy'); }
      bridge('cattura', { on: false });
    }
    panel.done(result);
  }

  // ------------------------------------------------------------------
  // Guida della prima volta (si spegne da sola; si riattiva dalle impostazioni)
  // ------------------------------------------------------------------

  function guideReady() {
    if (guideShown || !settings.guidaBacheca || !button || button.host.style.display === 'none') return false;
    if (document.visibilityState !== 'visible' || assistantGuide.isOpen() || running) return false;
    return ![...document.querySelectorAll('.x-mask, .x-window, .x-message-box')].some(shown);
  }

  function showGuide() {
    guideShown = true;
    saveSettings({ guidaBacheca: false }).catch(() => {});
    assistantGuide.show([{
      target: () => button && button.root.querySelector('.b'), round: true,
      title: 'Apri i file dei messaggi',
      text: 'Questo pulsante non è di Argo: l\'ha aggiunto l\'estensione «Argo DidUP Booster».\n' +
        'Per i messaggi con la presa visione ancora da fare (occhio rosso) apre il primo file di ciascuno, in una nuova scheda, ' +
        'e torna ogni volta a questo elenco: DidUP chiede di aprire un file prima della presa visione.\n' +
        'La presa visione NON la fa l\'estensione: la confermi sempre tu, cliccando l\'occhio rosso.',
      action: { label: 'Apri impostazioni', onClick: openExtensionOptions }
    }]);
  }

  // ------------------------------------------------------------------
  // Avvio
  // ------------------------------------------------------------------

  function tick() {
    if (!isCurrent()) {
      clearInterval(timer);
      if (button) button.host.remove();
      panel.remove();
      return;
    }
    if (!settings || !accepted || !settings.showBacheca || !isArgoDashboardUrl(location.href, settings)) {
      hideButton();
      if (!running) panel.close();
      return;
    }
    const t = findTable();
    if (!t) {
      // durante il lavoro (elenco degli allegati aperto) il pulsante resta dov'era, nascosto
      hideButton();
      guideTicks = 0;
      return;
    }
    if (!button || !button.host.isConnected) createButton();
    place(t);
    panel.position();
    guideTicks = guideReady() ? guideTicks + 1 : 0;
    if (guideTicks >= GUIDE_STABLE_TICKS) showGuide();
  }

  let timer = null;
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'local' || !isCurrent()) return;
    if (changes.disclaimer) accepted = disclaimerOk(changes.disclaimer.newValue);
    if (['buttonsTheme', 'showBacheca', 'guidaBacheca', 'argoDashboardPattern', 'argoLoginUrl'].some(k => k in changes)) {
      settings = await loadSettings();
      if (changes.guidaBacheca && changes.guidaBacheca.newValue === true) guideShown = false;
      applyTheme();
    }
    if (settings) tick();
  });

  Promise.all([loadSettings(), isDisclaimerAccepted()]).then(([s, ok]) => {
    settings = s;
    accepted = ok;
    if (!isArgoPortalUrl(location.href) && !isArgoDashboardUrl(location.href, s)) return;
    tick();
    timer = setInterval(tick, TICK_MS);
    window.addEventListener('resize', () => { if (settings) tick(); });
  }).catch(err => console.warn('[Argo DidUP Booster] Bacheca:', err));
})();
