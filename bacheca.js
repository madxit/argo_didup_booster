// =====================================================================
// bacheca.js — «Apri file dei messaggi» (content script sulle pagine del
// registro). Dalla 1.4.3 il pulsante sta nella barra in alto, a destra di
// Appello (toolbar.js, azione «bacheca»); questo file è il motore che il
// pulsante avvia: ArgoBacheca.esegui(onStep, { ask }).
//
//   1. apre «Messaggi Bacheca» dal menu a sinistra: Bacheca → Messaggi da
//      leggere (se il gruppo è chiuso prima lo apre; ripiego: il comando
//      interno di DidUP, page-bridge «goBacheca»). Se la schermata è già
//      aperta non cambia nulla;
//   2. aspetta che DidUP carichi l'elenco (maschera di caricamento);
//   3. per ogni messaggio la cui presa visione non è ancora fatta (occhio
//      rosso, classe icon-presa-visione; non icon-presa-visione-check), dopo
//      una conferma, clicca l'icona della colonna «File», apre il PRIMO file
//      dell'elenco degli allegati (in una nuova scheda in secondo piano) e
//      torna ai Messaggi Bacheca con «Indietro».
//
// Bacheca della classe (1.4.6): se è aperta la schermata «Messaggi bacheca da
// leggere in classe» (dal giornale di classe o dalla Home: è la stessa
// schermata di DidUP, con la colonna «LETTURA IN CLASSE» al posto di «PRESA
// VISIONE»), si lavora lì, senza passare dal menu: si aprono i file dei
// messaggi con la lettura in classe ancora da confermare.
//
// LA PRESA VISIONE E LA LETTURA IN CLASSE NON LE CONFERMA MAI L'ESTENSIONE: le
// colonne «PRESA VISIONE» e «LETTURA IN CLASSE» non vengono mai cliccate (ogni
// clic passa da clickSafe, che lo rifiuta) e il ponte non chiama mai le
// conferme di DidUP. Le fa sempre l'utente, a mano.
//
// Come apre i file: DidUP li apre con window.open dopo la risposta del server;
// senza un clic dell'utente Chrome li bloccherebbe come popup. Per pochi
// secondi il ponte (page-bridge.js, «cattura») trattiene l'apertura e il
// service worker apre l'indirizzo in una nuova scheda (messaggio
// «open-file-tab»). DidUP intanto ha già segnato il file come aperto.
// =====================================================================

var ArgoBacheca = (() => {
  // Le versioni 1.4.0–1.4.2 avevano qui un pulsante proprio sopra «File» e un
  // pannello: nelle schede già aperte si tolgono (la loro istanza si ferma
  // quando l'attributo non è più il suo).
  document.documentElement.dataset.argoBoosterBacheca = 'barra';
  document.querySelectorAll('[data-argo-assistant="bacheca"], [data-argo-assistant="bacheca-run"]').forEach(el => el.remove());

  const WAIT_VIEW_MS = 8000;       // menu → schermata (DidUP aspetta 500 ms dopo il clic, poi chiede i dati al server)
  const WAIT_LIST_MS = 15000;      // caricamento dell'elenco dei messaggi

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const norm = el => (el ? (el.textContent || '').replace(/\s+/g, '').toUpperCase() : '');
  const txt = el => ((el && el.textContent) || '').replace(/\s+/g, ' ').trim();

  class BachecaError extends Error {}
  const fail = msg => { throw new BachecaError(msg); };

  // Testo visibile di un'intestazione di colonna. Nel DidUP vero ogni intestazione contiene
  // anche un testo nascosto per i lettori di schermo («Cell value has been edited», classe
  // x-hidden-offsets, accanto a .x-column-header-text): con textContent dell'intestazione
  // intera «File» diventava «FILECELLVALUEHASBEENEDITED» e la tabella non veniva riconosciuta
  // (difetto della 1.4.1 sul registro vero).
  function headerText(h) {
    const inner = h.querySelector('.x-column-header-text-inner') || h.querySelector('.x-column-header-text');
    if (inner) return norm(inner);
    const copy = h.cloneNode(true);
    copy.querySelectorAll('.x-hidden-offsets, .x-hidden-clip, .x-hidden-display, [aria-hidden="true"]').forEach(e => e.remove());
    return norm(copy);
  }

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
      let v = null;
      try { v = await check(); } catch (e) { v = null; }
      if (v) return v;
      if (Date.now() > end) return null;
      await sleep(interval);
    }
  }

  // DidUP sta caricando (maschera di Ext sulla schermata o attesa generale dell'app)?
  const loading = () => [...document.querySelectorAll('.x-mask, #waitmsg')].some(shown);

  // ------------------------------------------------------------------
  // Riconoscere la schermata «Messaggi Bacheca» (della scuola o della classe)
  // ------------------------------------------------------------------

  // DidUP usa la stessa schermata (ListaMessaggiBachecaNuovaView) per due bacheche:
  //   scuola: «Messaggi Bacheca» (menu Bacheca → Messaggi da leggere), colonna «PRESA VISIONE»;
  //   classe: «Messaggi bacheca da leggere in classe» (pulsante del giornale di classe o della
  //           Home), colonna «LETTURA IN CLASSE», che DidUP nasconde se la si apre dalla Home.
  const BACHECHE = [
    { tipo: 'scuola', titolo: /^\s*Messaggi\s+Bacheca\s*$/i, conferma: 'PRESAVISIONE', serveColonna: true },
    { tipo: 'classe', titolo: /^\s*Messaggi\s+bacheca\s+da\s+leggere\s+in\s+classe\s*$/i, conferma: 'LETTURAINCLASSE', serveColonna: false }
  ];
  // Colonne mai cliccate: in DidUP il clic conferma la presa visione o la lettura in classe.
  const VIETATE = ['PRESAVISIONE', 'LETTURAINCLASSE'];

  // Titolo della schermata (.main-header-section-clean).
  function bachecaTitle(b) {
    return [...document.querySelectorAll('.main-header-section-clean')]
      .find(el => b.titolo.test(el.textContent || '') && shown(el)) || null;
  }

  // Tabella dei messaggi: intestazione «File» e (bacheca della scuola) «PRESA VISIONE», oppure
  // (della classe) «LETTURA IN CLASSE» se visibile, nella stessa riga di intestazioni.
  // Restituisce il tipo, gli elementi e gli id delle colonne (le celle hanno data-columnid =
  // id dell'intestazione); pvId è la colonna della conferma (presa visione o lettura in classe).
  function findTable() {
    const headers = [...document.querySelectorAll('.x-column-header')].filter(shown);
    for (const b of BACHECHE) {
      if (!bachecaTitle(b)) continue;
      for (const fileHeader of headers.filter(h => headerText(h) === 'FILE')) {
        const ct = fileHeader.closest('.x-grid-header-ct') || fileHeader.parentElement;
        const inCt = h => h !== fileHeader && ct.contains(h);
        const pvHeader = headers.find(h => inCt(h) && headerText(h) === b.conferma) || null;
        if (!pvHeader && b.serveColonna) continue;
        const grid = fileHeader.closest('.x-grid') || fileHeader.closest('.x-panel');
        if (!grid) continue;
        const other = text => headers.find(h => ct.contains(h) && headerText(h) === text);   // per il ripiego senza ponte
        return { tipo: b.tipo, grid, fileHeader, pvHeader, fileId: fileHeader.id, pvId: pvHeader ? pvHeader.id : '',
          vietate: headers.filter(h => inCt(h) && VIETATE.includes(headerText(h))).map(h => h.id),
          msgId: (other('MESSAGGIO') || {}).id || '', dataId: (other('DATA') || {}).id || '' };
      }
    }
    return null;
  }
  const nomeElenco = t => t && t.tipo === 'classe' ? 'Messaggi bacheca da leggere in classe' : 'Messaggi Bacheca';

  function rowOf(t, index) {
    return t.grid.querySelector(`[data-recordindex="${index}"]`);
  }

  function cellOf(row, columnId) {
    return row ? row.querySelector(`td[data-columnid="${CSS.escape(columnId)}"]`) : null;
  }

  // Stato della presa visione (o della lettura in classe) dalla riga disegnata (se il ponte non risponde).
  function rowState(t, row) {
    const pv = t.pvId ? cellOf(row, t.pvId) : null;
    const file = cellOf(row, t.fileId);
    return {
      pv: Boolean(pv && pv.querySelector('[class*="icon-presa-visione"]')),
      pvFatta: Boolean(pv && pv.querySelector('.icon-presa-visione-check')),
      fileLink: file ? file.querySelector('a.file-icon, a') : null
    };
  }

  // ------------------------------------------------------------------
  // Clic: solo sugli elementi previsti, MAI sulla presa visione né sulla lettura in classe
  // ------------------------------------------------------------------

  // (le icone della lettura in classe sono le stesse della presa visione: icon-presa-visione)
  function isPresaVisione(el, t) {
    if (!el) return true;
    if (el.matches('[class*="presa-visione"]') || el.querySelector('[class*="presa-visione"]')) return true;
    const vietate = t ? [t.pvId, ...(t.vietate || [])].filter(Boolean) : [];
    if (vietate.some(id => el.closest(`td[data-columnid="${CSS.escape(id)}"]`))) return true;
    const qtip = (el.closest('td') || el).getAttribute('data-qtip') || '';
    return /conferma\s+(presa\s+visione|lettura\s+in\s+classe)/i.test(qtip);
  }

  // `expected(el)` dice se è proprio l'elemento da cliccare (colonna giusta, voce di menu giusta).
  function clickSafe(el, t, expected) {
    if (!el || !el.isConnected || isPresaVisione(el, t) || !expected(el)) {
      throw new Error('per sicurezza non clicco: l\'elemento non è quello atteso (la presa visione e la lettura in classe non le tocco mai)');
    }
    const r = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, composed: true, view: window, button: 0,
      clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    el.dispatchEvent(new PointerEvent('pointerdown', { ...opts, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', { ...opts, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.dispatchEvent(new MouseEvent('click', opts));
  }

  async function bridge(action, payload, timeout = 8000) {
    if (typeof callPageBridge !== 'function') return { ok: false, reason: 'no-bridge' };
    try {
      return await callPageBridge(action, payload, timeout);
    } catch (e) {
      return { ok: false, reason: 'bridge' };
    }
  }

  // ------------------------------------------------------------------
  // Menu a sinistra: Bacheca → Messaggi da leggere
  // ------------------------------------------------------------------

  // Riga propria di una voce del menu (Ext.list.Tree: li > .x-treelist-row > … > .x-treelist-item-text).
  const ownRow = li => [...li.children].find(c => c.classList && c.classList.contains('x-treelist-row')) || null;
  const itemText = li => { const row = ownRow(li); return row ? txt(row.querySelector('.x-treelist-item-text')).toLowerCase() : ''; };

  // { gruppo: li «Bacheca» (o null), voce: li «Messaggi da leggere» } oppure null.
  // (Nella Home c'è anche un pulsante «Messaggi da leggere: N», per i messaggi da leggere in
  // classe: non è una voce del menu e non viene considerato.)
  function trovaVoceMenu() {
    const items = [...document.querySelectorAll('.x-treelist .x-treelist-item, .x-treelist-item')];
    const voci = items.filter(li => itemText(li) === 'messaggi da leggere');
    if (!voci.length) return null;
    const conGruppo = voci.map(voce => {
      const gruppo = voce.parentElement && voce.parentElement.closest('.x-treelist-item');
      return { gruppo: gruppo && itemText(gruppo) === 'bacheca' ? gruppo : null, voce };
    });
    return conGruppo.find(v => v.gruppo && shown(ownRow(v.voce))) || conGruppo.find(v => v.gruppo) || conGruppo[0];
  }

  // Schermata di modifica di una lezione aperta (testo non ancora salvato?): come per «Home»
  // in azioni.js, non si cambia schermata per non far perdere il testo.
  function editingLesson() {
    return [...document.querySelectorAll('.x-fieldset-header-text, legend')].some(h => {
      const t = txt(h).toLowerCase();
      return t.includes('registro di classe') && t.includes('docenti ed alunni') && shown(h);
    });
  }

  async function vaiAiMessaggi(step) {
    const qui = findTable();
    if (qui) {
      // Bacheca della classe: i file si aprono lì, senza andare nei Messaggi Bacheca della scuola.
      step(qui.tipo === 'classe' ? 'Sei nella bacheca della classe («Messaggi bacheca da leggere in classe»): apro i file qui, ' +
        'senza andare nei Messaggi Bacheca della scuola.' : 'Sei già nei Messaggi Bacheca: resto in questa schermata.');
      return;
    }
    if (editingLesson()) {
      fail('Stai modificando una lezione: salva o chiudi la modifica e riprova. ' +
        '(Non clicco il menu per non farti perdere il testo.)');
    }
    const m = trovaVoceMenu();
    let aperta = null;
    if (m) {
      if (!shown(ownRow(m.voce)) && m.gruppo) {
        // gruppo «Bacheca» chiuso: un clic sulla sua riga lo apre (come fa l'utente)
        const row = ownRow(m.gruppo);
        const target = row.querySelector('.x-treelist-item-expander') && shown(row.querySelector('.x-treelist-item-expander'))
          ? row.querySelector('.x-treelist-item-expander') : (row.querySelector('.x-treelist-item-text') || row);
        clickSafe(target, null, el => row.contains(el));
        step('Menu a sinistra: apro il gruppo «Bacheca».');
        await waitFor(() => shown(ownRow(m.voce)), 3000);
      }
      const row = ownRow(m.voce);
      if (shown(row)) {
        const target = row.querySelector('.x-treelist-item-text') || row;
        clickSafe(target, null, el => row.contains(el));
        step('Cliccato «Messaggi da leggere» nel menu a sinistra (Bacheca).');
        aperta = await waitFor(() => findTable(), WAIT_VIEW_MS, 250);
      }
    }
    if (!aperta) {
      const r = await bridge('goBacheca');
      if (r.ok) {
        step(m ? 'I Messaggi Bacheca non si sono aperti con il clic sul menu: aperti con il comando interno di DidUP.'
          : 'Voce «Messaggi da leggere» non trovata nel menu: Messaggi Bacheca aperti con il comando interno di DidUP.', 'warn');
        aperta = await waitFor(() => findTable(), WAIT_VIEW_MS, 250);
      } else if (!m) {
        fail('Non trovo la voce «Messaggi da leggere» nel menu a sinistra (gruppo «Bacheca»). ' +
          'Apri tu i Messaggi Bacheca e premi di nuovo il pulsante.');
      }
    }
    if (!aperta) {
      fail('Ho cliccato «Messaggi da leggere», ma non vedo la tabella dei Messaggi Bacheca (colonne «File» e «PRESA VISIONE»). ' +
        'Aprila tu dal menu (Bacheca → Messaggi da leggere) e premi di nuovo il pulsante.');
    }
  }

  // DidUP mostra la schermata e poi carica i messaggi dal server (con la maschera): si aspetta
  // che la maschera sparisca e che il numero dei messaggi resti uguale per due controlli.
  async function attendiElenco(step) {
    let last = -1;
    let same = 0;
    const ok = await waitFor(async () => {
      const t = findTable();
      if (!t || loading()) { same = 0; return null; }
      const info = await bridge('bachecaInfo', {}, 3000);
      const n = info.ok ? info.messaggi.length : t.grid.querySelectorAll('[data-recordindex]').length;
      same = n === last ? same + 1 : 0;
      last = n;
      return same >= 1 ? { n, t } : null;
    }, WAIT_LIST_MS, 300);
    if (!ok) fail(`Dopo ${WAIT_LIST_MS / 1000} secondi DidUP sta ancora caricando i messaggi della bacheca: riprova tra poco.`);
    step(`${nomeElenco(ok.t)}: ${ok.n === 1 ? '1 messaggio' : `${ok.n} messaggi`} nell'elenco.`);
  }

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

  // «Indietro» dell'elenco degli allegati (non quello dell'elenco dei messaggi, che esce dalla bacheca).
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
    step('Clic su «Indietro» dell\'elenco degli allegati: torno all\'elenco dei messaggi.');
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
    if (!t) throw new Error('la tabella dei messaggi non è più visibile');
    await bridge('bachecaMostra', { index: m.index });
    const row = await waitFor(() => { t = findTable(); return t && rowOf(t, m.index); }, 5000);
    if (!row) throw new Error('non trovo la riga del messaggio nella tabella');
    const st = rowState(t, row);
    if (st.pvFatta) return { skipped: t.tipo === 'classe' ? 'lettura in classe già confermata' : 'presa visione già fatta' };
    if (!st.fileLink) return { skipped: 'nessun file nella colonna «File»' };

    await bridge('cattura', { on: true, ms: 25000 });
    let urls = [];
    let nome = '';
    try {
      clickSafe(st.fileLink, t, el => el.closest(`td[data-columnid="${CSS.escape(t.fileId)}"]`) && rowOf(t, m.index).contains(el));
      step('Clic sull\'icona della colonna «File».');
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
    if (!await backToList(step)) throw new Error('non riesco a tornare alla tabella dei messaggi');
    return { aperto, nome };
  }

  async function lavora(step, ask) {
    const t = findTable();
    if (!t) fail('Non trovo la tabella dei messaggi della bacheca (colonna «File»).');
    const classe = t.tipo === 'classe';
    step(classe ? 'Cerco i messaggi da leggere in classe non ancora confermati (occhio rosso nella colonna «LETTURA IN CLASSE»).'
      : 'Cerco i messaggi con la presa visione ancora da fare (occhio rosso nella colonna «PRESA VISIONE»).');
    // bacheca della scuola: presa visione richiesta e non fatta; della classe: lettura in classe da confermare
    const daFare = m => classe ? m.lc && !m.lcFatta : m.pv && !m.pvFatta;
    let messaggi;
    const info = await bridge('bachecaInfo');
    if (info.ok) {
      messaggi = info.messaggi.filter(daFare);
    } else {
      // ripiego: solo le righe disegnate nella pagina
      if (!t.pvId) {
        fail('Non riesco a leggere i dati dei messaggi e la colonna «LETTURA IN CLASSE» non è visibile (DidUP la mostra ' +
          'se apri la bacheca dal giornale di classe, pulsante «Messaggi da leggere in classe»): non so quali messaggi sono da leggere.');
      }
      step('Leggo i messaggi dalla tabella visibile.', 'warn');
      const cellText = (row, id) => { const c = id && cellOf(row, id); return c ? txt(c) : ''; };
      messaggi = [...t.grid.querySelectorAll('[data-recordindex]')].map(row => {
        const st = rowState(t, row);
        const testo = cellText(row, t.msgId) || [...row.querySelectorAll('td')].map(txt).filter(Boolean).join(' · ');
        return { index: Number(row.dataset.recordindex), pv: st.pv, pvFatta: st.pvFatta, lc: st.pv, lcFatta: st.pvFatta,
          numAllegati: st.fileLink ? 1 : 0, aperto: false, oggetto: testo.slice(0, 90), data: cellText(row, t.dataId) };
      }).filter(daFare);
    }
    const label = m => `«${m.oggetto || 'messaggio senza testo'}»${m.data ? ` (${m.data})` : ''}`;
    const senzaFile = messaggi.filter(m => !m.numAllegati);
    const giaAperti = messaggi.filter(m => m.numAllegati && m.aperto);
    const daAprire = messaggi.filter(m => m.numAllegati && !m.aperto);
    if (!messaggi.length) {
      return { ok: true, summary: classe ? 'Nessun messaggio da leggere in classe: non c\'è nessun file da aprire.'
        : 'Nessun messaggio con la presa visione da fare: non c\'è nessun file da aprire.' };
    }
    step(`${classe ? 'Da leggere in classe' : 'Presa visione da fare'}: ${messaggi.length} messaggi` +
      (senzaFile.length ? `, ${senzaFile.length} senza file${classe ? '' : ' (la presa visione si può fare subito)'}` : '') +
      (giaAperti.length ? `, ${giaAperti.length} con il file già aperto` : '') + '.');
    if (!daAprire.length) {
      return { ok: true, summary: classe ? 'Nessun file da aprire: i messaggi da leggere in classe sono senza file o con il file già aperto.'
        : 'Nessun file da aprire: puoi fare tu la presa visione dei messaggi con l\'occhio rosso.' };
    }
    const elenco = daAprire.slice(0, 8).map(label).join('\n') + (daAprire.length > 8 ? `\n… e altri ${daAprire.length - 8}` : '');
    const ok = await ask(`Apro il primo file di ${daAprire.length === 1 ? 'questo messaggio' : `questi ${daAprire.length} messaggi`}?\n${elenco}\n` +
      'I file si aprono in nuove schede, in secondo piano. ' +
      (classe ? 'La lettura in classe NON la confermo io: la confermi tu.' : 'La presa visione NON la faccio io: la confermi tu.'),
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
          fail(`Non riesco a tornare all'elenco dei ${nomeElenco(t)}: mi fermo.`);
        }
      }
    }
    const fine = classe
      ? 'Dopo averli letti in classe, conferma tu la lettura: clicca l\'occhio rosso nella colonna «LETTURA IN CLASSE» (l\'estensione non lo fa mai).' +
        (t.pvId ? '' : ' Aperta dalla Home, DidUP non mostra quella colonna: la trovi aprendo la bacheca dal giornale di classe (pulsante «Messaggi da leggere in classe»).')
      : 'Ora fai tu la presa visione: clicca l\'occhio rosso di ogni messaggio (l\'estensione non lo fa mai).';
    if (problemi.length) {
      fail(`File non aperti per: ${problemi.join(' · ')}. Aprili a mano dalla colonna «File».`);
    }
    return { ok: true, summary: `Aperto il primo file di ${aperti} ${aperti === 1 ? 'messaggio' : 'messaggi'}. ${fine}` };
  }

  // Avviato dal pulsante «Apri file» della barra (toolbar.js). I passi arrivano a onStep
  // ({ text, kind: ok|warn|ask|error }) e vanno nel pannello sotto i pulsanti; `ask` è la
  // domanda nel pannello. Restituisce { ok, cancelled?, summary | error, steps }.
  async function esegui(onStep = () => {}, { ask = async () => false } = {}) {
    const steps = [];
    const step = (text, kind = 'ok') => {
      steps.push({ text, kind });
      try { onStep({ text, kind }); } catch (e) { /* pannello chiuso */ }
    };
    try {
      await vaiAiMessaggi(step);
      await attendiElenco(step);
      return { ...(await lavora(step, ask)), steps };
    } catch (err) {
      const msg = err instanceof BachecaError ? err.message : `Errore imprevisto: ${(err && err.message) || err}`;
      step(msg, 'error');
      return { ok: false, error: msg, steps };
    } finally {
      await bridge('cattura', { on: false });
    }
  }

  return { esegui, trovaVoceMenu, findTable, headerText };
})();
