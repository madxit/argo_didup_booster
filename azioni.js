// =====================================================================
// azioni.js — "Firma ora" e "Appello" (content script sulle pagine del
// registro DidUP). Li avviano i pulsanti nella barra in alto (toolbar.js),
// che mostrano passo per passo cosa è stato cliccato e cosa (non) è stato trovato.
//
// «Firma ora» e «Appello»:
//   1. clic su "Home" nel menu a sinistra (da qualsiasi schermata)
//   2. lettura delle lezioni di oggi dalla Home ("Le mie classi")
//   3. orari: la Home e il planning di DidUP non li mostrano (dal 2026);
//      ci sono solo nel giornale di classe, nella colonna FIRMA
//      («08:00-08:50»), e ogni classe può avere orari suoi (corsi serali,
//      ingressi scaglionati). Si entra quindi nel giornale delle classi di
//      oggi, una alla volta, finché non si trova la lezione in corso: prima
//      le classi che, a giudicare dagli orari già letti, hanno la lezione
//      più vicina all'ora attuale. Gli orari letti valgono per la giornata
//      e restano nella scheda (sessionStorage, solo gli orari), così la
//      volta dopo si entra subito nella classe giusta. Se il giornale non
//      scrive l'orario di un'ora (DidUP lo mostra solo per le ore che la
//      scuola ha configurato: spesso non dalla 7ª in su), lo si stima: come
//      la stessa ora di una classe con gli stessi orari, oppure dalle ore
//      vicine della classe (dopo la 6ª, con la stessa durata). I passi
//      dicono sempre che è una stima e come è stata fatta.
//   4. scelta della lezione in base all'ora attuale:
//        Firma   → in corso, altrimenti la prossima più vicina, altrimenti
//                  l'ultima passata non firmata
//        Appello → in corso, altrimenti quella che inizia entro 15 minuti,
//                  altrimenti quella appena finita, altrimenti la prossima
//   5. Firma: nel registro di classe si cerca la TUA riga di quell'ora (in
//      una classe articolata o in compresenza ci sono anche le righe dei
//      colleghi). Una riga è tua se lo dice DidUP: i dati del registro
//      oppure l'icona, che DidUP disegna arancione «da firmare» solo sulle
//      righe del docente collegato. Cognome e nome (colonna «Docente»)
//      servono solo quando DidUP non dice nulla. Clic solo sulle icone arancioni "da
//      firmare" (mai su quelle già firmate: in DidUP il clic toglierebbe la
//      firma). Se la Home dice che l'ora in corso è già firmata, si controlla
//      nel registro che la firma sia tua. Prima del clic si controlla
//      l'orario dell'ora nel giornale di quella classe: se non contiene
//      l'ora attuale (o non è indicato né stimabile), prima chiede il
//      permesso nel pannello dei passi.
//      Appello: clic sul pulsante "Appello" del registro di classe
//   6. «Firma ore di oggi» (azione 'firma-oggi', scelta nelle impostazioni
//      al posto di «Firma ora»): menu «Registro → Planning Settimanale»,
//      colonna di oggi; dopo una sola conferma con l'elenco, clic
//      sull'icona arancione «da firmare» di ogni ora di oggi (DidUP firma
//      ed entra nel giornale di classe, dove si controlla che la TUA riga
//      risulti firmata), poi di nuovo il planning per l'ora successiva.
//      Mai le icone già firmate (il clic toglierebbe la firma), mai gli
//      altri giorni. Alla fine torna alla Home.
// =====================================================================

var ArgoAzioni = (() => {
  const WAIT_VIEW_MS = 15000;
  const WAIT_FIRMA_MS = 12000;
  const ASK_TIMEOUT_MS = 2 * 60 * 1000;
  const APPELLO_SOON_MIN = 15;
  const RANGE_RE = /(\d{1,2})[:.](\d{2})(?::\d{2})?\s*[-–—]\s*(\d{1,2})[:.](\d{2})/;
  const ORARI_KEY = 'argoBoosterOrari';     // sessionStorage: orari delle ore letti oggi, per classe

  // ------------------------------------------------------------------
  // Utilità
  // ------------------------------------------------------------------

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const txt = el => ((el && el.textContent) || '').replace(/\s+/g, ' ').trim();
  const ord = n => `${n}ª`;
  const pad = n => String(n).padStart(2, '0');
  const fmtMin = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  const normClasse = s => String(s || '').replace(/^classe\s*/i, '').replace(/\s+/g, '').toUpperCase();
  const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fmtData = d => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;

  function parseRange(text) {
    const m = RANGE_RE.exec(String(text || ''));
    if (!m) return null;
    const inizio = +m[1] * 60 + +m[2];
    const fine = +m[3] * 60 + +m[4];
    if (+m[1] > 23 || +m[3] > 23 || +m[2] > 59 || +m[4] > 59 || fine <= inizio) return null;
    return { inizio, fine };
  }

  function minutesOf(hhmm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
    return m ? +m[1] * 60 + +m[2] : null;
  }

  function isShown(el) {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    if (rect.right < -1000 || rect.bottom < -1000) return false;      // nascosto "fuori schermo" da Ext
    return getComputedStyle(el).visibility !== 'hidden';
  }

  // Clic "da utente": Ext JS ascolta sia gli eventi pointer/mouse sia il click.
  function clickLikeUser(el) {
    const rect = el.getBoundingClientRect();
    const base = { bubbles: true, cancelable: true, composed: true, view: window, button: 0,
      clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
    const pointer = { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    if (typeof PointerEvent === 'function') el.dispatchEvent(new PointerEvent('pointerdown', pointer));
    el.dispatchEvent(new MouseEvent('mousedown', base));
    if (typeof PointerEvent === 'function') el.dispatchEvent(new PointerEvent('pointerup', pointer));
    el.dispatchEvent(new MouseEvent('mouseup', base));
    el.dispatchEvent(new MouseEvent('click', base));
  }

  async function waitFor(check, timeoutMs, intervalMs = 150) {
    const until = Date.now() + timeoutMs;
    for (;;) {
      let value = null;
      try { value = check(); } catch (e) { value = null; }
      if (value) return value;
      if (Date.now() >= until) return null;
      await sleep(intervalMs);
    }
  }

  const loadingMaskShown = () => [...document.querySelectorAll('.x-mask')].some(isShown);

  // Finestra di messaggio di DidUP (Ext.Msg / ArgoMsg) eventualmente aperta.
  function messageBoxText() {
    const box = [...document.querySelectorAll('.x-message-box, .x-window')].find(w =>
      isShown(w) && (w.classList.contains('x-message-box') || /x-message-box|messagebox/i.test(w.id || '')));
    return box ? txt(box.querySelector('.x-window-text, .x-form-display-field, .x-window-body') || box).slice(0, 200) : '';
  }

  // Domanda nella pagina (ripiego se chi avvia non passa la sua funzione ask): avviso con due pulsanti.
  function askInPage(question, { title = 'Firma ora', confirmLabel = 'Sì', cancelLabel = 'No' } = {}) {
    return new Promise(resolve => {
      if (typeof assistantToast === 'undefined') { resolve(false); return; }
      let done = false;
      const finish = value => { if (done) return; done = true; clearTimeout(timer); resolve(value); };
      const timer = setTimeout(() => { assistantToast.hide(); finish(false); }, ASK_TIMEOUT_MS);
      assistantToast.show(title, question, {
        actions: [{ label: confirmLabel, onClick: () => finish(true) }, { label: cancelLabel, ghost: true, onClick: () => finish(false) }],
        onDismiss: () => finish(false)
      });
    });
  }

  class AzioneError extends Error {}
  const fail = msg => { throw new AzioneError(msg); };

  function bridge(action, payload = {}, timeoutMs = 4000) {
    if (typeof callPageBridge !== 'function') return Promise.resolve({ ok: false, reason: 'no-bridge' });
    return callPageBridge(action, payload, timeoutMs).catch(() => ({ ok: false, reason: 'no-bridge' }));
  }

  // ------------------------------------------------------------------
  // Menu "Home"
  // ------------------------------------------------------------------

  function findHomeMenuItem() {
    const items = [...document.querySelectorAll('.x-treelist-item')].filter(li => {
      const row = li.querySelector('.x-treelist-row');
      if (!row || row.closest('.x-treelist-item') !== li) return false;
      const text = row.querySelector('.x-treelist-item-text');
      const icon = row.querySelector('.x-treelist-item-icon');
      return (text && /^home$/i.test(txt(text))) || (icon && icon.classList.contains('menuicon-menu-home')) ||
        /^dashboard-main-view$/i.test(li.getAttribute('data-recordid') || '');
    });
    const li = items.find(isShown) || items[0];
    if (!li) return null;
    const row = li.querySelector('.x-treelist-row');
    return row.querySelector('.x-treelist-item-text') || row;
  }

  // Schermata di modifica di una lezione aperta (testo non ancora salvato?)
  function editingLesson() {
    return [...document.querySelectorAll('.x-fieldset-header-text, legend')].some(h => {
      const t = txt(h).toLowerCase();
      return t.includes('registro di classe') && t.includes('docenti ed alunni') && isShown(h);
    });
  }

  // ------------------------------------------------------------------
  // Menu "Registro → Planning Settimanale"
  // ------------------------------------------------------------------

  // Riga propria di una voce del menu (Ext.list.Tree: li > .x-treelist-row > … > .x-treelist-item-text).
  const ownRow = li => [...li.children].find(c => c.classList && c.classList.contains('x-treelist-row')) || null;
  const itemText = li => { const row = ownRow(li); return row ? txt(row.querySelector('.x-treelist-item-text')).toLowerCase() : ''; };

  // { gruppo: li «Registro» (o null), voce: li «Planning Settimanale» } oppure null. Solo
  // dalle scritte delle voci: gli id «ext-element-N» di Ext cambiano a ogni caricamento.
  function findPlanningMenuItem() {
    const voci = [...document.querySelectorAll('.x-treelist-item')].filter(li => itemText(li) === 'planning settimanale');
    const conGruppo = voci.map(voce => {
      const gruppo = voce.parentElement && voce.parentElement.closest('.x-treelist-item');
      return { gruppo: gruppo && itemText(gruppo) === 'registro' ? gruppo : null, voce };
    });
    return conGruppo.find(v => v.gruppo && isShown(ownRow(v.voce))) || conGruppo.find(v => v.gruppo) || conGruppo[0] || null;
  }

  // ------------------------------------------------------------------
  // Planning settimanale («Le mie lezioni»)
  // ------------------------------------------------------------------

  // Titolo di un'intestazione di colonna (Ext vi aggiunge un testo nascosto, «Cell value has been edited»).
  const headerTitle = h => txt(h.querySelector('.x-column-header-text-inner') || h.querySelector('.x-column-header-text') || h);
  const DAY_RE = /(\d{1,2})\/(\d{1,2})\/(\d{4})/;

  // Tabella del planning: una colonna «Ora» e una colonna per giorno («Ven 04/12/2026»).
  function findPlanning() {
    const headers = [...document.querySelectorAll('.x-column-header')].filter(isShown);
    for (const ora of headers.filter(h => /^ora$/i.test(headerTitle(h)))) {
      const ct = ora.closest('.x-grid-header-ct') || ora.parentElement;
      const grid = ora.closest('.x-grid') || ora.closest('.x-panel');
      if (!grid) continue;
      const giorni = headers.filter(h => ct.contains(h) && DAY_RE.test(headerTitle(h))).map(h => {
        const m = DAY_RE.exec(headerTitle(h));
        return { id: h.id, testo: headerTitle(h), data: `${m[3]}-${pad(+m[2])}-${pad(+m[1])}` };
      });
      if (giorni.length) return { grid, oraId: ora.id, giorni };
    }
    return null;
  }

  // Una cella del planning, come la disegna DidUP (ordinaLezioni): un'icona di firma per tutta
  // la cella («icon-ora-da-firmare» se almeno una lezione non è firmata), poi materia
  // (span.materia-classe con data-pkmateria) e classi (span.materia-classe).
  function statoCella(cella) {
    const icon = cella.querySelector('.icon-ora-da-firmare') || cella.querySelector('.icon-ora-firmata');
    const lezioni = [];
    let materia = '';
    for (const s of cella.querySelectorAll('.materia-classe')) {
      if (s.hasAttribute('data-pkmateria')) materia = txt(s);
      else lezioni.push({ materia, classe: txt(s) });
    }
    const stato = !icon ? (lezioni.length ? 'altro' : 'libera')
      : icon.classList.contains('icon-ora-da-firmare') ? 'da-firmare' : 'firmata';
    return { stato, icon, lezioni, cella };
  }

  // Le ore di oggi nel planning: { giorni, oggi: colonna di oggi o null, ore: [{ numOra, stato, icon, lezioni, cella }] }.
  function leggiPlanning(now = new Date()) {
    const p = findPlanning();
    if (!p) return null;
    const oggi = p.giorni.find(g => g.data === dateKey(now)) || null;
    const ore = [];
    if (oggi) {
      for (const row of p.grid.querySelectorAll('.x-grid-item[data-recordindex]')) {
        const cella = row.querySelector(`td[data-columnid="${CSS.escape(oggi.id)}"]`);
        if (!cella) continue;
        // numero dell'ora: icona «icon-N» della colonna «Ora» (in DidUP: riga N-1)
        const oraCell = row.querySelector(`td[data-columnid="${CSS.escape(p.oraId)}"]`);
        const n = oraCell && [...oraCell.querySelectorAll('.icon')].map(i => [...i.classList].map(c => /^icon-(\d+)$/.exec(c)).find(Boolean)).find(Boolean);
        ore.push({ numOra: n ? Number(n[1]) : Number(row.getAttribute('data-recordindex')) + 1, ...statoCella(cella) });
      }
    }
    return { grid: p.grid, giorni: p.giorni, oggi, ore };
  }

  const classiDi = o => [...new Set(o.lezioni.map(l => l.classe).filter(Boolean))].join(' e ') || 'classe non indicata';
  const descriviCella = o => `${ord(o.numOra)} ora · ${classiDi(o)}` +
    ([...new Set(o.lezioni.map(l => l.materia).filter(Boolean))].map(m => ` · ${m}`).join(''));

  // ------------------------------------------------------------------
  // Orari letti dal giornale di classe (validi per la giornata, nella scheda)
  // ------------------------------------------------------------------

  // { classe normalizzata: { numOra: [inizio, fine] (minuti) } } letti oggi.
  function memoriaOrari(giorno) {
    try {
      const m = JSON.parse(sessionStorage.getItem(ORARI_KEY) || 'null');
      return m && m.giorno === giorno && m.classi && typeof m.classi === 'object' ? m.classi : {};
    } catch (e) {
      return {};
    }
  }

  function ricordaOrari(giorno, classe, mappa) {
    try {
      const classi = memoriaOrari(giorno);
      classi[normClasse(classe)] = Object.fromEntries([...mappa].map(([n, t]) => [n, [t.inizio, t.fine]]));
      sessionStorage.setItem(ORARI_KEY, JSON.stringify({ giorno, classi }));
    } catch (e) { /* sessionStorage non disponibile: si rileggeranno la prossima volta */ }
  }

  // ------------------------------------------------------------------
  // Home: lezioni di oggi
  // ------------------------------------------------------------------

  function classCards() {
    return [...document.querySelectorAll('.dashboard-card')].filter(card =>
      isShown(card) && [...card.querySelectorAll('span')].some(s => /^classe\s/i.test(txt(s))));
  }

  function cardClassName(card) {
    const title = [...card.querySelectorAll('span.fontWeight-bold, span.argo-blue-color, span')]
      .map(txt).find(t => /^classe\s/i.test(t));
    return title ? title.replace(/^classe\s*/i, '').trim() : '';
  }

  function readDashboardLessons(cards) {
    const lezioni = [];
    cards.forEach(card => {
      const classe = cardClassName(card);
      const groups = new Map();
      for (const el of card.querySelectorAll('span[id^="ora_"]')) {
        if (!/^ora_\d+_\d+$/.test(el.id)) continue;
        if (!groups.has(el.id)) groups.set(el.id, []);
        groups.get(el.id).push(el);
      }
      for (const [id, els] of groups) {
        const [, numOra, idx] = id.split('_').map(Number);
        const icon = els.find(e => e.classList.contains('icon'));
        const titled = els.find(e => /vai al registro di classe ora/i.test(e.getAttribute('title') || ''));
        const tm = titled && /ora\s+\d+\s*[-–]\s*(.+)$/i.exec(titled.getAttribute('title'));
        const materia = (tm && tm[1].trim()) || txt(els.find(e => txt(e))) || '';
        const stato = !icon ? 'sconosciuto'
          : icon.classList.contains('icon-ora-da-firmare') ? 'da-firmare'
            : icon.classList.contains('icon-ora-firmata') ? 'firmata' : 'altro';
        lezioni.push({ classe, numOra, idx, id, materia, stato, inizio: null, fine: null, origineOrario: '', noto: false });
      }
    });
    return lezioni.sort((a, b) => a.numOra - b.numOra || a.classe.localeCompare(b.classe));
  }

  function findLessonElement(lezione) {
    const card = classCards().find(c => normClasse(cardClassName(c)) === normClasse(lezione.classe));
    if (!card) return null;
    const els = [...card.querySelectorAll('span[id^="ora_"]')].filter(e => e.id === lezione.id);
    return els.find(e => txt(e) && isShown(e)) || els.find(e => /vai al registro/i.test(e.title || '')) || els[0] || null;
  }

  const describe = l => `${ord(l.numOra)} ora · ${l.classe}${l.materia ? ' · ' + l.materia : ''}` +
    (l.inizio != null ? ` (${fmtMin(l.inizio)}–${fmtMin(l.fine)}${l.stimato ? ', stimato' : ''})` : '');

  // ------------------------------------------------------------------
  // Registro di classe
  // ------------------------------------------------------------------

  // Icone di firma nelle righe della tabella delle ore del registro di classe
  // (non quella nell'intestazione del registro, né quelle della Home).
  const rowOf = icon => icon.closest('.x-grid-item, .x-grid-row');

  function gridIcons() {
    return [...document.querySelectorAll('.icon[data-iconora]')].filter(i => rowOf(i) && isShown(i));
  }

  // Cella "Docente" della riga: colonna con l'intestazione «Docente»
  // (Ext dà alle celle la classe x-grid-cell-<id della colonna>), altrimenti
  // la colonna subito dopo quella della firma.
  function docenteCell(row) {
    const grid = row.closest('.x-grid, .x-panel');
    const header = grid && [...grid.querySelectorAll('.x-column-header')]
      .find(h => /^docente$/i.test(txt(h.querySelector('.x-column-header-text') || h)));
    if (header && header.id) {
      const c = row.querySelector('.x-grid-cell-' + CSS.escape(header.id));
      if (c) return c;
    }
    const cells = [...row.querySelectorAll('td')];
    const i = cells.findIndex(c => c.querySelector('.icon[data-iconora]'));
    return i >= 0 ? cells[i + 1] || null : null;
  }

  // Solo il nome del docente: DidUP aggiunge « (SUPPLENZA)» e, sotto, il docente sostituito.
  function docenteText(cell) {
    if (!cell) return '';
    const copy = (cell.querySelector('.x-grid-cell-inner') || cell).cloneNode(true);
    copy.querySelectorAll('div').forEach(d => d.remove());
    return txt(copy).replace(/\(supplenza\)/i, '').trim();
  }

  function readRegistroRows() {
    return gridIcons().map(icon => {
      const cell = icon.closest('td, .x-grid-cell') || icon.parentElement;
      const row = rowOf(icon);
      const stato = icon.classList.contains('icon-ora-da-firmare') ? 'da-firmare'
        : icon.classList.contains('icon-ora-firmata') ? 'firmata' : 'altro';
      const idxEl = row.closest('[data-recordindex]');
      const etichetta = `${icon.getAttribute('aria-label') || ''} ${icon.getAttribute('data-qtip') || ''}`;
      return {
        numOra: Number(icon.getAttribute('data-iconora')), stato, tempo: parseRange(txt(cell)), icon, row,
        index: idxEl ? Number(idxEl.getAttribute('data-recordindex')) : null,
        docente: docenteText(docenteCell(row)),
        // testo dell'icona scritto da DidUP: "firmata da un altro docente", "Clicca per firmare"…
        altroDocente: /altro docente/i.test(etichetta),
        etichetta,
        mia: null
      };
    }).filter(r => r.numOra > 0);
  }

  // Confronto tra due nomi scritti per intero, quando non si sa dove finisce il cognome:
  // "ROSSI MARIO" = "Mario Rossi" = "ROSSI MARIO GIUSEPPE" (stesse parole, in qualsiasi ordine).
  function nameTokens(nome) {
    return foldText(nome).replace(/[^a-z' ]+/g, ' ').split(/[\s']+/).filter(t => t.length > 1);
  }
  function sameName(a, b) {
    const ta = nameTokens(a), tb = nameTokens(b);
    if (!ta.length || !tb.length) return false;
    const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
    if (short.length < 2 && long.length > 1) return false;
    return short.every(t => long.includes(t));
  }

  // Cognome e nome delle impostazioni contro il docente di una riga. Argo
  // scrive «COGNOME NOME» ("ROSSI MARIO", "DE LUCA ANNA MARIA"): il cognome
  // deve stare all'inizio (o, per sicurezza, alla fine: «NOME COGNOME») e nel
  // resto deve esserci almeno uno dei nomi. Non contano maiuscole, accenti,
  // apostrofi e spazi dentro il cognome ("D'ANGELO" = "D ANGELO" = "DANGELO").
  const nameWords = t => foldText(t).replace(/['’`´]/g, '').replace(/[^a-z]+/g, ' ').trim().split(' ').filter(Boolean);

  function sameDocente(testo, mio) {
    const w = nameWords(testo);
    const c = nameWords(mio && mio.cognome).join('');
    const n = nameWords(mio && mio.nome);
    if (!w.length || (!c && !n.length)) return false;
    if (!c) return sameName(testo, mio.nome);          // tutto scritto nel campo del nome
    const resti = [];
    for (let k = 1; k <= w.length; k++) {
      if (w.slice(0, k).join('') === c) resti.push(w.slice(k));
      if (w.slice(-k).join('') === c) resti.push(w.slice(0, -k));
    }
    if (!resti.length) return false;
    if (!n.length) return true;                        // indicato solo il cognome
    return resti.some(r => r.length === 0 || r.some(t => n.includes(t)));
  }

  // Di chi è ogni riga? In una classe articolata o in compresenza la stessa
  // ora ha più righe, una per docente. In ordine di affidabilità:
  //   1. DidUP: la riga ha l'anagrafica del docente collegato (dati del registro);
  //   2. l'icona, che DidUP disegna con la stessa regola: arancione «da
  //      firmare» e «Clicca per eliminare la firma» solo sulle righe del
  //      docente collegato, «… un altro docente» su quelle dei colleghi;
  //   3. solo se DidUP non dice nulla: cognome e nome nella colonna «Docente»
  //      (`eMio` = funzione che riconosce il tuo nome, o null se non lo si sa).
  // Il nome non può mai escludere una riga che DidUP indica come tua: fino
  // alla 1.2.1 veniva prima dell'icona, e un nome scritto in modo diverso da
  // Argo nelle impostazioni bastava a non far trovare la riga da firmare.
  function assegnaRighe(righe, dati, eMio) {
    for (const r of righe) {
      const d = dati && dati.ok && Array.isArray(dati.righe) && r.index != null ? dati.righe[r.index] : null;
      const datiOk = d && d.numOra === r.numOra;
      if (datiOk && d.docente) r.docente = d.docente;
      const perPk = datiOk && typeof d.mia === 'boolean' ? d.mia : null;
      const perIcona = r.stato === 'da-firmare' ? true : r.altroDocente ? false
        : /eliminare la firma/i.test(r.etichetta) ? true : null;
      const perNome = eMio && r.docente ? Boolean(eMio(r.docente)) : null;
      r.mia = perPk ?? perIcona ?? perNome ?? false;
      r.come = perPk != null ? 'DidUP' : perIcona != null ? 'icona' : perNome != null ? 'nome' : 'nessuno';
    }
    return righe;
  }

  function appelloButton() {
    return [...document.querySelectorAll('.menu-registro-appello')].find(isShown) || null;
  }

  const isDisabled = el => el.classList.contains('x-btn-disabled') || el.classList.contains('x-item-disabled') ||
    el.getAttribute('aria-disabled') === 'true' || el.disabled === true;

  // ------------------------------------------------------------------
  // Scelta della lezione (funzione pura, testabile)
  // ------------------------------------------------------------------

  function scegliLezione(mode, lezioni, now) {
    const pool = mode === 'firma'
      ? lezioni.filter(l => l.stato === 'da-firmare')
      : lezioni.filter(l => l.stato !== 'altro');
    if (pool.length === 0) {
      if (mode !== 'firma' || !lezioni.length) return { lezione: null, motivo: 'nessuna' };
      if (!lezioni.every(l => l.stato === 'firmata')) return { lezione: null, motivo: 'icone-sconosciute' };
      const firmataInCorso = lezioni.find(l => l.inizio != null && l.fine != null && l.inizio <= now && now < l.fine);
      return { lezione: null, motivo: 'tutte-firmate', inCorso: firmataInCorso || null, prossima: null };
    }
    const conOrario = l => l.inizio != null && l.fine != null;
    if (!pool.every(conOrario)) {
      // Nessun orario disponibile: si usa il numero dell'ora.
      const asc = [...pool].sort((a, b) => a.numOra - b.numOra);
      if (mode === 'firma') return { lezione: asc[0], motivo: 'senza-orari' };
      const firmate = asc.filter(l => l.stato === 'firmata');
      return { lezione: firmate.length ? firmate[firmate.length - 1] : asc[0], motivo: 'senza-orari' };
    }
    // (un orario scritto nel giornale vale più di uno stimato)
    const adesso = l => l.inizio <= now && now < l.fine;
    const inCorso = pool.find(l => !l.stimato && adesso(l)) || pool.find(adesso);
    if (inCorso) return { lezione: inCorso, motivo: 'in-corso' };
    const prossime = pool.filter(l => l.inizio > now).sort((a, b) => a.inizio - b.inizio);
    const passate = pool.filter(l => l.fine <= now).sort((a, b) => b.fine - a.fine);

    if (mode === 'firma') {
      const firmataInCorso = lezioni.find(l => l.stato === 'firmata' && conOrario(l) && l.inizio <= now && now < l.fine);
      if (firmataInCorso) {
        return { lezione: null, motivo: 'in-corso-gia-firmata', inCorso: firmataInCorso, prossima: prossime[0] || null };
      }
      if (prossime.length) return { lezione: prossime[0], motivo: 'prossima' };
      return { lezione: passate[0], motivo: 'passata' };
    }
    if (prossime.length && prossime[0].inizio - now <= APPELLO_SOON_MIN) return { lezione: prossime[0], motivo: 'prossima' };
    if (passate.length) return { lezione: passate[0], motivo: 'appena-finita' };
    return { lezione: prossime[0], motivo: 'prossima' };
  }

  // Che cosa fare quando gli orari di alcune classi non sono ancora noti (la Home non li ha:
  // si leggono nel giornale di ogni classe). Funzione pura, testabile.
  //   • una lezione con l'orario noto è in corso → è quella (non serve guardare le altre classi);
  //   • altrimenti, se ci sono classi con l'orario da leggere → { visita: lezione } da aprire,
  //     prima quella che, secondo gli orari già letti in altre classi (`stime`: numOra →
  //     { inizio, fine }), è più vicina all'ora attuale;
  //   • altrimenti (tutti gli orari letti) → scegliLezione.
  // `l.noto`: orari della classe già letti (anche se per quell'ora non c'è un orario).
  function pianifica(mode, lezioni, now, stime = new Map()) {
    const utili = mode === 'firma'
      ? lezioni.filter(l => l.stato === 'da-firmare' || l.stato === 'firmata')
      : lezioni.filter(l => l.stato !== 'altro');
    const conOrario = l => l.inizio != null && l.fine != null;
    const ignoti = utili.filter(l => !l.noto && !conOrario(l));
    if (!ignoti.length && utili.every(conOrario)) return scegliLezione(mode, lezioni, now);
    // Orari incompleti (classi ancora da aprire, o un giornale senza orari): la lezione in
    // corso, se c'è tra quelle con l'orario scritto nel giornale, si riconosce lo stesso.
    // Un orario solo stimato non basta: prima si leggono i giornali delle altre classi.
    const inCorso = utili.filter(l => conOrario(l) && !l.stimato && l.inizio <= now && now < l.fine);
    if (inCorso.length) {
      const l = inCorso.find(x => x.stato === 'da-firmare') || inCorso[0];
      if (mode === 'firma' && l.stato === 'firmata') {
        return { lezione: null, motivo: 'in-corso-gia-firmata', inCorso: l, prossima: null, parziale: true };
      }
      return { lezione: l, motivo: 'in-corso' };
    }
    if (!ignoti.length) return scegliLezione(mode, lezioni, now);     // in base al numero dell'ora (e poi si chiede)
    const distanza = l => {
      const s = stime.get(l.numOra);
      if (!s) return 100000 + l.numOra;                      // nessuna stima: in ordine di ora
      if (s.inizio <= now && now < s.fine) return 0;
      return 1 + Math.min(Math.abs(s.inizio - now), Math.abs(s.fine - now));
    };
    const ordine = [...ignoti].sort((a, b) => distanza(a) - distanza(b) ||
      Number(b.stato === 'da-firmare') - Number(a.stato === 'da-firmare') || a.numOra - b.numOra);
    return { visita: ordine[0], stima: stime.get(ordine[0].numOra) || null };
  }

  // Orario stimato dell'ora `n` di una classe il cui giornale non lo scrive (DidUP lo mostra solo
  // per le ore che la scuola ha configurato: spesso non dalla 7ª in su). Funzione pura, testabile.
  //   propri: Map(numOra → { inizio, fine }) letti nel giornale della classe;
  //   altri:  [[classe, Map]] delle altre classi lette oggi.
  // In ordine: la stessa ora di una classe con gli stessi orari (ore in comune tutte uguali); poi
  // dagli orari della classe (fra due ore note, dopo l'ultima o prima della prima, con la durata
  // delle ore vicine); se la classe non ha nessun orario, la stessa ora di un'altra classe.
  // → { inizio, fine, come } oppure null.
  function stimaOrario(n, propri = new Map(), altri = []) {
    if (propri.has(n)) return null;
    const stessiOrari = m => {
      let comuni = 0;
      for (const [k, t] of propri) {
        if (!m.has(k)) continue;
        comuni++;
        if (m.get(k).inizio !== t.inizio || m.get(k).fine !== t.fine) return false;
      }
      return comuni > 0;
    };
    for (const [classe, m] of altri) {
      if (m.has(n) && stessiOrari(m)) return { ...m.get(n), come: `come la ${ord(n)} ora di ${classe}, che ha gli stessi orari` };
    }
    const valido = (inizio, fine) => inizio >= 0 && fine <= 24 * 60 && fine > inizio;
    const note = [...propri.keys()].sort((a, b) => a - b);
    const prima = note.filter(k => k < n).pop();
    const dopo = note.find(k => k > n);
    if (prima != null && dopo != null) {
      const a = propri.get(prima), b = propri.get(dopo);
      const durata = Math.floor((b.inizio - a.fine) / (dopo - prima - 1));
      const inizio = a.fine + (n - prima - 1) * durata;
      if (durata > 0 && valido(inizio, inizio + durata)) {
        return { inizio, fine: inizio + durata, come: `fra la ${ord(prima)} ora, che finisce alle ${fmtMin(a.fine)}, e la ${ord(dopo)}, che inizia alle ${fmtMin(b.inizio)}` };
      }
    } else if (prima != null) {
      const a = propri.get(prima), durata = a.fine - a.inizio;
      const inizio = a.fine + (n - prima - 1) * durata;
      if (valido(inizio, inizio + durata)) {
        return { inizio, fine: inizio + durata, come: `dopo la ${ord(prima)} ora, che finisce alle ${fmtMin(a.fine)}, con ore da ${durata} minuti` };
      }
    } else if (dopo != null) {
      const b = propri.get(dopo), durata = b.fine - b.inizio;
      const fine = b.inizio - (dopo - n - 1) * durata;
      if (valido(fine - durata, fine)) {
        return { inizio: fine - durata, fine, come: `prima della ${ord(dopo)} ora, che inizia alle ${fmtMin(b.inizio)}, con ore da ${durata} minuti` };
      }
    }
    if (!propri.size) {
      for (const [classe, m] of altri) if (m.has(n)) return { ...m.get(n), come: `come la ${ord(n)} ora di ${classe}` };
    }
    return null;
  }

  const MOTIVI = {
    'in-corso': 'lezione in corso',
    'prossima': 'nessuna lezione in corso: la prossima più vicina',
    'passata': 'nessuna lezione in corso o in arrivo: l\'ultima non ancora firmata',
    'appena-finita': 'nessuna lezione in corso: quella appena finita',
    'senza-orari': 'orari non disponibili nella pagina: scelta in base al numero dell\'ora'
  };

  // ------------------------------------------------------------------
  // Esecuzione
  // ------------------------------------------------------------------

  // docente: { cognome, nome } delle impostazioni (se manca si leggono da lì).
  async function esegui(action, onStep = () => {}, { now = new Date(), ask = askInPage, docente = null } = {}) {
    const nome = action === 'appello' ? 'Appello' : action === 'firma-oggi' ? 'Firma ore di oggi' : 'Firma ora';
    const steps = [];
    const step = (text, kind = 'ok') => {
      steps.push({ text, kind });
      try { onStep({ text, kind }); } catch (e) { /* pannello chiuso */ }
    };
    const nowMin = now.getHours() * 60 + now.getMinutes();

    // Il tuo nome: quello di DidUP (letto con le righe del registro) e cognome e nome delle impostazioni.
    let mio = docente;
    if (!mio) {
      try {
        const s = typeof loadSettings === 'function' ? await loadSettings() : {};
        mio = { cognome: s.docenteCognome, nome: s.docenteNome };
      } catch (e) { mio = {}; }
    }
    mio = { cognome: cleanText(mio.cognome), nome: cleanText(mio.nome) };
    let nomeDidup = '';

    // Orari delle ore di ogni classe, letti dal giornale di classe: quelli già letti oggi in
    // questa scheda (memoria) e quelli letti adesso.
    const giorno = dateKey(now);
    const orari = new Map();      // classe normalizzata → Map(numOra → { inizio, fine })
    const fonte = new Map();      // classe normalizzata → 'memoria' | 'giornale'
    for (const [c, ore] of Object.entries(memoriaOrari(giorno))) {
      const m = new Map();
      for (const [n, v] of Object.entries(ore || {})) {
        if (Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]) && v[1] > v[0]) m.set(Number(n), { inizio: v[0], fine: v[1] });
      }
      orari.set(c, m);
      fonte.set(c, 'memoria');
    }
    const elencoOrari = mappa => [...mappa.entries()].sort((x, y) => x[0] - y[0])
      .map(([n, t]) => `${ord(n)} ${fmtMin(t.inizio)}–${fmtMin(t.fine)}`).join(', ');
    const stessiOrari = (a, b) => a.size === b.size && [...a].every(([n, t]) => b.has(n) && b.get(n).inizio === t.inizio && b.get(n).fine === t.fine);

    // Orari del giornale di classe aperto: si ricordano per la giornata. Il passo si
    // mostra solo se sono nuovi o diversi da quelli letti prima.
    let orariCambiati = false;      // un giornale aperto ha orari diversi da quelli ricordati
    async function impara(classe, righe, { silenzioso = false } = {}) {
      const mappa = await orariDalRegistro(righe);
      const c = normClasse(classe);
      const prima = orari.get(c);
      orari.set(c, mappa);
      fonte.set(c, 'giornale');
      ricordaOrari(giorno, c, mappa);
      if (prima && !stessiOrari(prima, mappa)) orariCambiati = true;
      if (silenzioso || (prima && stessiOrari(prima, mappa))) return mappa;
      if (!mappa.size) step(`Nel giornale di ${classe} non trovo gli orari delle ore`, 'warn');
      else step(`${prima ? 'Gli orari' : 'Orari'} di ${classe} letti dal giornale di classe${prima ? ' sono cambiati' : ''}: ${elencoOrari(mappa)}`, prima ? 'warn' : 'ok');
      return mappa;
    }

    // Orario stimato di un'ora che il giornale di `classe` non scrive (vedi stimaOrario), dagli
    // orari di quella classe (`propri`, se no quelli ricordati) e delle altre lette oggi.
    const nomi = new Map();       // classe normalizzata → nome come nella Home («3Ser»)
    function stimaPer(classe, n, propri = null) {
      const c = normClasse(classe);
      const altri = [...orari].filter(([k]) => k !== c).map(([k, m]) => [nomi.get(k) || k, m]);
      return stimaOrario(n, propri || orari.get(c) || new Map(), altri);
    }

    // Orari noti → lezioni (la Home non li ha: vengono dal giornale di ogni classe). Se il
    // giornale della classe non scrive l'orario di quell'ora, una stima (l.stimato).
    function applicaOrari(lezioni) {
      for (const l of lezioni) nomi.set(normClasse(l.classe), l.classe);
      for (const l of lezioni) {
        const c = normClasse(l.classe);
        if (!orari.has(c)) continue;
        const t = orari.get(c).get(l.numOra);
        l.noto = true;
        const da = fonte.get(c) === 'memoria' ? `letto oggi nel giornale di ${l.classe}` : `dal giornale di ${l.classe}`;
        if (t) Object.assign(l, { inizio: t.inizio, fine: t.fine, origineOrario: da, stimato: false });
        else if (l.origineOrario !== 'Home') {
          const s = stimaPer(l.classe, l.numOra);
          Object.assign(l, s ? { inizio: s.inizio, fine: s.fine, stimato: true, origineOrario: `stimato: il giornale di ${l.classe} non lo scrive; ${s.come}` }
            : { inizio: null, fine: null, origineOrario: '', stimato: false });
        }
      }
    }

    // Stima dell'orario di ogni ora dagli orari già letti in altre classi (serve solo a
    // decidere in quale giornale entrare prima: la firma si decide con l'orario della classe).
    function stime() {
      const s = new Map();
      for (const m of orari.values()) for (const [n, t] of m) if (!s.has(n)) s.set(n, t);
      return s;
    }

    async function leggiRighe() {
      const righe = readRegistroRows();
      const dati = await bridge('registroLessons');
      if (dati.ok && dati.utente) nomeDidup = dati.utente;
      const sappiamoIlNome = Boolean(nomeDidup || mio.cognome || mio.nome);
      const eMio = testo => Boolean(nomeDidup && sameName(nomeDidup, testo)) || sameDocente(testo, mio);
      return assegnaRighe(righe, dati, sappiamoIlNome ? eMio : null);
    }

    async function goHome() {
      if (editingLesson()) {
        fail('Stai modificando una lezione: salva o chiudi la modifica e riprova. ' +
          '(Non clicco «Home» per non farti perdere il testo.)');
      }
      const before = new Set(document.querySelectorAll('.dashboard-card'));
      const newHome = () => {
        const c = classCards();
        return c.length && c.every(x => !before.has(x)) && !loadingMaskShown() ? c : null;
      };
      const home = findHomeMenuItem();
      let cards = null;
      if (home) {
        clickLikeUser(home);
        step('Cliccato «Home» nel menu a sinistra');
        cards = await waitFor(newHome, WAIT_VIEW_MS / 2);
      }
      if (!cards) {
        const r = await bridge('goHome');
        if (!r.ok && !home) {
          fail('Non trovo la voce «Home» nel menu a sinistra ' +
            '(ho cercato una voce del menu con il testo «Home» o l\'icona della casa).');
        }
        if (r.ok) {
          step(home ? 'La Home non si è aperta col clic: riaperta con il comando interno di DidUP'
            : 'Voce «Home» non trovata nel menu: Home aperta con il comando interno di DidUP', 'warn');
        }
        cards = await waitFor(newHome, WAIT_VIEW_MS / 2);
      }
      if (!cards) {
        // Il clic può non ricreare la Home se era già aperta: vanno bene le schede presenti.
        const c = classCards();
        if (c.length && !loadingMaskShown()) cards = c;
      }
      if (!cards) {
        fail(`Ho cliccato «Home», ma dopo ${WAIT_VIEW_MS / 1000} secondi non vedo le schede delle classi ` +
          '(sezione «Le mie classi» della Home).');
      }
      // Le lezioni vengono aggiunte alle schede dopo il caricamento dei dati.
      let count = -1;
      await waitFor(() => {
        const n = document.querySelectorAll('.dashboard-card span[id^="ora_"]').length;
        const stable = n === count;
        count = n;
        return stable;
      }, 2500, 300);
      return cards;
    }

    async function leggiLezioni() {
      const cards = await goHome();
      const lezioni = readDashboardLessons(cards);
      if (lezioni.length === 0) {
        fail(`Nella Home non ci sono lezioni per oggi: ho trovato ${cards.length} ` +
          `${cards.length === 1 ? 'classe' : 'classi'} ma nessuna ora (cercavo le voci «vai al registro di classe ora …»).`);
      }
      // Orari dai dati che la Home ha caricato (se il server li fornisce).
      const dati = await bridge('dashboardLessons');
      if (dati.ok && Array.isArray(dati.classi)) {
        for (const l of lezioni) {
          const c = dati.classi.find(x => normClasse(x.classe) === normClasse(l.classe));
          const d = c && c.lezioni.find(x => x.idx === l.idx && x.numOra === l.numOra);
          const ini = d && d.tempo && minutesOf(d.tempo.inizio);
          const fin = d && d.tempo && minutesOf(d.tempo.fine);
          if (ini != null && fin != null && fin > ini) Object.assign(l, { inizio: ini, fine: fin, origineOrario: 'Home', noto: true });
        }
      }
      const elenco = lezioni.map(l => `${l.classe} ${ord(l.numOra)}${l.stato === 'firmata' ? ' ✓' : ''}`).join(', ');
      step(`Lezioni di oggi nella Home: ${elenco}` + (lezioni.some(l => l.inizio != null) ? '' : ' (la Home non mostra gli orari)'));
      return lezioni;
    }

    // Attesa del giornale di classe dopo un clic (dalla Home o dal planning): righe nuove con
    // le icone di firma, nessun caricamento in corso. Restituisce { msg } se DidUP mostra un
    // messaggio, null se non si apre.
    function attendiGiornale(before, t0) {
      return waitFor(() => {
        const msg = messageBoxText();
        if (msg) return { msg };
        if (loadingMaskShown()) return null;
        const icons = gridIcons();
        if (icons.length && icons.every(i => !before.has(rowOf(i)))) return { ok: true };
        // DidUP può riusare le righe già disegnate (stessa classe riaperta): dopo
        // qualche secondo valgono anche quelle, se sono visibili e non sta caricando.
        if (icons.length && Date.now() - t0 > 4000) return { ok: true };
        // registro aperto ma senza righe con icone di firma
        return Date.now() - t0 > 5000 && !icons.length && appelloButton() ? { ok: true } : null;
      }, WAIT_VIEW_MS);
    }

    async function entraNelRegistro(lezione) {
      const el = findLessonElement(lezione);
      if (!el) fail(`Nella Home non trovo più la ${ord(lezione.numOra)} ora della classe ${lezione.classe}.`);
      const before = new Set(document.querySelectorAll('.x-grid-item, .x-grid-row'));
      const t0 = Date.now();
      clickLikeUser(el);
      step(`Cliccato «${ord(lezione.numOra)} ora - ${lezione.materia || '…'}» della classe ${lezione.classe} nella Home`);
      const ok = await attendiGiornale(before, t0);
      if (!ok || ok.msg) {
        const msg = ok && ok.msg ? ok.msg : messageBoxText();
        fail(`Ho cliccato la ${ord(lezione.numOra)} ora di ${lezione.classe} nella Home, ma il registro di classe ` +
          `non si è aperto entro ${WAIT_VIEW_MS / 1000} secondi` + (msg ? `. DidUP dice: «${msg}»` : '.'));
      }
      await sleep(300);
      step(`Aperto il registro di classe ${lezione.classe}`);
      return leggiRighe();
    }

    // Menu «Registro → Planning Settimanale» e attesa della tabella della settimana. Se il clic
    // sul menu non ha effetto, le volte successive si usa subito il comando interno di DidUP.
    let planningDalPonte = false;
    async function goPlanning() {
      if (editingLesson()) {
        fail('Stai modificando una lezione: salva o chiudi la modifica e riprova. ' +
          '(Non clicco il menu per non farti perdere il testo.)');
      }
      const prima = findPlanning();
      const conRighe = p => p && p.grid.querySelector('.x-grid-item[data-recordindex]') && !loadingMaskShown() ? p : null;
      const nuovo = () => { const p = findPlanning(); return p && (!prima || p.grid !== prima.grid) ? conRighe(p) : null; };
      const m = findPlanningMenuItem();
      let p = null;
      if (m && !planningDalPonte) {
        if (!isShown(ownRow(m.voce)) && m.gruppo) {
          // gruppo «Registro» chiuso: un clic sulla sua riga lo apre (come fa l'utente)
          const row = ownRow(m.gruppo);
          const exp = row.querySelector('.x-treelist-item-expander');
          clickLikeUser(exp && isShown(exp) ? exp : (row.querySelector('.x-treelist-item-text') || row));
          step('Menu a sinistra: apro il gruppo «Registro»');
          await waitFor(() => isShown(ownRow(m.voce)), 3000);
        }
        const row = ownRow(m.voce);
        if (isShown(row)) {
          clickLikeUser(row.querySelector('.x-treelist-item-text') || row);
          step('Cliccato «Planning Settimanale» nel menu a sinistra (Registro)');
          p = await waitFor(nuovo, WAIT_VIEW_MS / 2);
        }
      }
      if (!p) {
        const r = await bridge('goPlanning');
        if (r.ok) {
          step(planningDalPonte ? 'Planning aperto con il comando interno di DidUP'
            : m ? 'Il planning non si è aperto col clic: aperto con il comando interno di DidUP'
              : 'Voce «Planning Settimanale» non trovata nel menu: planning aperto con il comando interno di DidUP', 'warn');
          planningDalPonte = true;
          p = await waitFor(nuovo, WAIT_VIEW_MS / 2);
        } else if (!m) {
          fail('Non trovo la voce «Planning Settimanale» nel menu a sinistra (gruppo «Registro»).');
        }
      }
      if (!p) p = conRighe(findPlanning());          // il clic può non ricreare la tabella se era già aperta
      if (!p) {
        fail(`Ho cliccato «Planning Settimanale», ma dopo ${WAIT_VIEW_MS / 1000} secondi non vedo la tabella delle ` +
          'lezioni della settimana (colonne «Ora», «Lun …», «Mar …»).');
      }
      // DidUP mostra la tabella e poi carica le lezioni: si aspetta che restino uguali.
      let count = -1;
      await waitFor(() => {
        const n = p.grid.querySelectorAll('.icon-ora-da-firmare, .icon-ora-firmata, .materia-classe').length;
        const stable = n === count && !loadingMaskShown();
        count = n;
        return stable;
      }, 2500, 300);
      return p;
    }

    // Orari dalla tabella del registro (o, in mancanza, dai dati del registro).
    async function orariDalRegistro(righe) {
      const mappa = new Map();
      for (const r of righe) if (r.tempo) mappa.set(r.numOra, r.tempo);
      if (mappa.size === 0) {
        const dati = await bridge('registroLessons');
        if (dati.ok) {
          for (const r of dati.righe || []) {
            const ini = r.tempo && minutesOf(r.tempo.inizio);
            const fin = r.tempo && minutesOf(r.tempo.fine);
            if (ini != null && fin != null && fin > ini) mappa.set(r.numOra, { inizio: ini, fine: fin });
          }
        }
      }
      return mappa;
    }

    const statoRiga = r => r.stato === 'da-firmare' ? 'da firmare' : r.stato === 'firmata' ? 'firmata' : 'senza firma';
    // Per il messaggio d'errore: chi c'è nella riga e cosa dice DidUP sull'icona.
    const rigaPerErrore = r => `${r.docente || 'docente non indicato'}` +
      (cleanText(r.etichetta) ? ` — DidUP: «${cleanText(r.etichetta).replace(/ Riga non modificabile.*$/i, '').slice(0, 90)}»` : '');
    const comeMaiNonMia = () => 'DidUP non la indica come tua (l\'icona arancione «da firmare» compare solo sulle righe del docente collegato' +
      (mio.cognome || mio.nome ? `, e nella colonna «Docente» non c'è ${[mio.cognome, mio.nome].filter(Boolean).join(' ')}` : '') +
      '). Succede se l\'ora è assegnata a un collega, è una supplenza o non è prevista dal tuo orario: in quel caso firmala a mano dal registro.';
    const chiRiga = r => `${r.docente || 'docente non indicato'} (${statoRiga(r)}, ${r.mia ? 'tua' : 'di un altro docente'})`;

    // Righe della stessa ora (classe articolata, compresenza): si dice di chi sono.
    function descriviOra(lezione, righe) {
      const allaOra = righe.filter(r => r.numOra === lezione.numOra);
      if (allaOra.length > 1 || allaOra.some(r => !r.mia)) {
        step(`Nella ${ord(lezione.numOra)} ora di ${lezione.classe} ci ${allaOra.length === 1 ? 'è 1 riga' : `sono ${allaOra.length} righe`}: ` +
          allaOra.map(chiRiga).join('; '));
      }
      return allaOra;
    }

    function rigaMia(lezione, righe) {
      const mie = righe.filter(r => r.numOra === lezione.numOra && r.mia);
      return mie.find(r => r.stato === 'da-firmare') || mie.find(r => r.stato === 'firmata') || null;
    }

    // Clicca, una alla volta, le icone arancioni «da firmare» delle tue righe
    // nel registro aperto e aspetta che ogni ora risulti firmata.
    // `firmate` raccoglie i numeri delle ore fatte (anche se poi una fallisce).
    async function cliccaFirme(classe, daFirmare, firmate = []) {
      for (const n of daFirmare) {
        const ora = { numOra: n, classe: classe };
        const riga = rigaMia(ora, await leggiRighe());
        if (!riga) fail(`Non trovo più la tua riga della ${ord(n)} ora nel registro di ${classe}.`);
        if (riga.stato === 'firmata') { firmate.push(n); continue; }
        if (!riga.icon.classList.contains('icon-ora-da-firmare')) {
          fail(`L'icona della ${ord(n)} ora non è un'icona «da firmare»: non la clicco.`);
        }
        clickLikeUser(riga.icon);
        step(`Cliccata l'icona arancione «da firmare» della ${ord(n)} ora` + (riga.docente ? ` (riga di ${riga.docente})` : ''));
        const ok = await waitFor(() => {
          const msg = messageBoxText();
          if (msg) return { msg };
          if (loadingMaskShown()) return null;
          const ora = readRegistroRows().filter(x => x.numOra === n);
          // stessa riga della tabella (DidUP la ridisegna dopo la firma), oppure nessuna icona «da firmare» rimasta a quell'ora
          const stessa = riga.index != null ? ora.find(x => x.index === riga.index) : null;
          // (se DidUP riordina le righe: l'arancione «da firmare» c'è solo sulle tue, quindi a quell'ora non ne restano)
          const fatta = (stessa && stessa.stato === 'firmata') ||
            (ora.length > 0 && !ora.some(x => x.stato === 'da-firmare') && ora.some(x => x.stato === 'firmata' && !x.altroDocente));
          return fatta ? { ok: true } : null;
        }, WAIT_FIRMA_MS);
        if (!ok || ok.msg) {
          fail(`Ho cliccato l'icona di firma della ${ord(n)} ora, ma ` +
            (ok && ok.msg ? `DidUP ha risposto: «${ok.msg}».` : `dopo ${WAIT_FIRMA_MS / 1000} secondi risulta ancora da firmare.`));
        }
        firmate.push(n);
        step(`${ord(n)} ora firmata`);
      }
      return firmate;
    }

    async function firma(lezione, righe) {
      const allaOra = descriviOra(lezione, righe);
      const target = rigaMia(lezione, righe);
      if (!target) {
        fail(`Nel registro di ${lezione.classe} non trovo la tua riga per la ${ord(lezione.numOra)} ora` +
          (allaOra.length ? `: ${allaOra.length === 1 ? 'c\'è solo la riga' : 'ci sono solo le righe'} di ${allaOra.map(rigaPerErrore).join('; ')}. ` + comeMaiNonMia()
            : ` (cercavo un'icona di firma con il numero ${lezione.numOra} nella tabella delle ore).`));
      }
      if (target.stato === 'firmata') {
        return { ok: true, summary: `La ${describe(lezione)} è già firmata da te${target.docente ? ` (${target.docente})` : ''}: non ho cliccato nulla.` };
      }
      // Blocco di ore consecutive tue e da firmare nella stessa classe.
      const mie = new Map(righe.filter(r => r.mia && r.stato === 'da-firmare').map(r => [r.numOra, r]));
      let da = lezione.numOra, a = lezione.numOra;
      while (mie.has(da - 1)) da--;
      while (mie.has(a + 1)) a++;
      const blocco = [];
      for (let n = da; n <= a; n++) blocco.push(n);

      // Fascia oraria di ogni ora: dal giornale di QUESTA classe (colonna FIRMA o dati del
      // registro); se lì manca, quella della lezione scelta (dalla Home); se no una stima
      // (stessa ora di una classe con gli stessi orari, oppure dalle ore vicine).
      const live = await orariDalRegistro(righe);
      const fascia = n => {
        if (live.has(n)) return live.get(n);
        if (n === lezione.numOra && lezione.inizio != null && !lezione.stimato) return { inizio: lezione.inizio, fine: lezione.fine };
        const s = stimaPer(lezione.classe, n, live);
        return s ? { ...s, stimato: true } : null;
      };
      const inCorso = n => { const f = fascia(n); return Boolean(f && f.inizio <= nowMin && nowMin < f.fine); };
      const fmtOra = n => {
        const f = fascia(n);
        if (!f) return `${ord(n)} ora (orario non indicato)`;
        return f.stimato ? `${ord(n)} ora (il giornale non scrive l'orario; stimato ${fmtMin(f.inizio)}–${fmtMin(f.fine)}: ${f.come})`
          : `${ord(n)} ora (${fmtMin(f.inizio)}–${fmtMin(f.fine)})`;
      };
      const elencoOre = list => list.length > 1 ? list.slice(0, -1).map(fmtOra).join(', ') + ' e ' + fmtOra(list[list.length - 1]) : fmtOra(list[0]);
      const subito = blocco.filter(inCorso);
      const fuori = blocco.filter(n => !inCorso(n));
      const stimate = blocco.some(n => fascia(n) && fascia(n).stimato);
      let daFirmare = blocco;
      // Controllo dell'orario prima di firmare: quello scritto nel giornale di questa classe (o stimato).
      step(`Controllo dell'orario nel giornale di ${lezione.classe}: ${blocco.map(fmtOra).join(', ')}; adesso sono le ${fmtMin(nowMin)}` +
        (subito.length ? ` → in corso la ${subito.map(ord).join(' e la ')} ora${subito.some(n => fascia(n).stimato) ? ' (secondo la stima)' : ''}`
          : ' → nessuna di queste ore è in corso'),
        subito.length && !stimate ? 'ok' : 'warn');

      if (fuori.length) {
        const ignoto = fuori.some(n => !fascia(n));
        const domanda = subito.length
          ? `La ${elencoOre(subito)} è in corso e la firmo. Nella ${lezione.classe} ci sono anche ` +
            `${fuori.length > 1 ? 'le ore consecutive' : 'l\'ora consecutiva'} ${elencoOre(fuori)}, da firmare ma non in corso ` +
            `(adesso sono le ${fmtMin(nowMin)}). Firmo anche ${fuori.length > 1 ? 'quelle' : 'quella'}?`
          : `${fuori.length > 1 ? 'Le ore' : 'La'} ${elencoOre(fuori)} · ${lezione.classe}${lezione.materia ? ' · ' + lezione.materia : ''} ` +
            (ignoto ? 'non ha un orario indicato nella pagina, quindi non so se è in corso. '
              : `non ${fuori.length > 1 ? 'sono' : 'è'} in corso: adesso sono le ${fmtMin(nowMin)}. `) +
            `Vuoi ${fuori.length > 1 ? 'firmarle' : 'firmarla'} lo stesso?`;
        const confirmLabel = subito.length ? `Firma anche ${fuori.length > 1 ? 'quelle' : 'quella'}` : 'Firma lo stesso';
        const cancelLabel = subito.length ? `Solo la ${subito.map(ord).join(' e la ')} ora` : 'Non firmare';
        step(`Chiesto il permesso: ${fuori.length > 1 ? 'le ore' : 'la'} ${fuori.map(ord).join(', ')} ` +
          `${fuori.length > 1 ? 'non sono' : 'non è'} in corso${ignoto ? ' (orario non indicato)' : ` (adesso sono le ${fmtMin(nowMin)})`}`, 'ask');
        const si = await ask(domanda, { title: 'Firma ora', confirmLabel, cancelLabel });
        step(`Risposta: «${si ? confirmLabel : cancelLabel}»`);
        if (!si) {
          if (!subito.length) {
            return { ok: true, cancelled: true, summary: `Non ho firmato nulla: la ${describe(lezione)} non era in corso e hai scelto di non firmarla.` };
          }
          daFirmare = subito;
        }
      }

      const firmate = await cliccaFirme(lezione.classe, daFirmare);
      const ore = firmate.map(ord);
      const f1 = firmate.length === 1 ? fascia(firmate[0]) : null;
      const quando = f1 ? ` (${fmtMin(f1.inizio)}–${fmtMin(f1.fine)}${f1.stimato ? ', orario stimato' : ''})` : '';
      return {
        ok: true,
        summary: (ore.length > 1 ? `Firmate la ${ore.slice(0, -1).join(', la ')} e la ${ore[ore.length - 1]} ora`
          : `Firmata la ${ore[0]} ora`) + ` · ${lezione.classe}${lezione.materia ? ' · ' + lezione.materia : ''}${ore.length > 1 ? '' : quando}`
      };
    }

    // «Firma ore di oggi» dal planning settimanale: colonna di oggi, una sola conferma con
    // l'elenco, poi per ogni ora da firmare il clic sulla sua icona arancione nel planning.
    // DidUP firma tutte le lezioni della cella ed entra nel giornale di classe, dove si
    // controlla che la TUA riga risulti firmata; se DidUP ha solo aperto il giornale (più
    // lezioni diverse nella stessa ora, lezione fuori orario) la si firma lì, con le stesse
    // regole di «Firma ora». Poi di nuovo il planning per l'ora successiva.
    async function firmaOggiDalPlanning() {
      await goPlanning();
      const pl = leggiPlanning(now);
      if (!pl) fail('Non riesco a leggere la tabella del planning settimanale.');
      if (!pl.oggi) {
        if (now.getDay() === 0) return { ok: true, summary: 'Oggi è domenica: nel planning settimanale non ci sono lezioni da firmare. Non ho cliccato nulla.' };
        fail(`Nel planning settimanale non trovo la colonna di oggi (${fmtData(now)}): ci sono ${pl.giorni.map(g => g.testo).join(', ')}.`);
      }
      const conLezione = pl.ore.filter(o => o.stato !== 'libera');
      step(`Planning settimanale, colonna di oggi «${pl.oggi.testo}»: ` + (conLezione.length
        ? conLezione.map(o => `${classiDi(o)} ${ord(o.numOra)}${o.stato === 'firmata' ? ' ✓' : ''}`).join(', ') : 'nessuna lezione'));
      if (!conLezione.length) return { ok: true, summary: `Nel planning settimanale oggi (${pl.oggi.testo}) non hai lezioni: non ho cliccato nulla.` };
      const daFare = conLezione.filter(o => o.stato === 'da-firmare');
      if (!daFare.length) {
        if (conLezione.every(o => o.stato === 'firmata')) {
          return { ok: true, summary: 'Tutte le tue lezioni di oggi risultano già firmate: non ho cliccato nulla.' };
        }
        fail('Nel planning non riconosco lo stato di firma delle lezioni di oggi (le icone non sono quelle previste ' +
          '«da firmare» / «firmata»): non clicco nulla, firma a mano.');
      }
      const gruppi = list => {
        const per = new Map();
        for (const o of list) per.set(classiDi(o), [...(per.get(classiDi(o)) || []), ord(o.numOra)]);
        return [...per].map(([c, ore]) => `${c} ${ore.join(', ')}`).join(' · ');
      };
      const elenco = gruppi(daFare);
      const n = daFare.length;
      const confirmLabel = n > 1 ? `Firma ${n} ore` : 'Firma';
      step(`Chiesto il permesso: firmare ${n > 1 ? `le ${n} ore` : 'l\'ora'} di oggi non ancora firmat${n > 1 ? 'e' : 'a'} (${elenco})`, 'ask');
      const si = await ask(`Adesso sono le ${fmtMin(nowMin)}. Firmo ${n > 1 ? `tutte le tue ${n} ore` : 'la tua ora'} di oggi non ancora firmat${n > 1 ? 'e' : 'a'}, ` +
        `comprese quelle non in corso: ${elenco}. Procedo?`, { title: 'Firma ore di oggi', confirmLabel, cancelLabel: 'Non firmare' });
      step(`Risposta: «${si ? confirmLabel : 'Non firmare'}»`);
      if (!si) return { ok: true, cancelled: true, summary: 'Non ho firmato nulla: hai scelto di non procedere.' };

      const fatte = [], problemi = [];
      let sulPlanning = true;
      for (let k = 0; k < daFare.length; k++) {
        const o = daFare[k];
        const chi = `${classiDi(o)} ${ord(o.numOra)} ora`;
        try {
          if (!sulPlanning) await goPlanning();
          sulPlanning = true;
          const ora = ((leggiPlanning(now) || {}).ore || []).find(x => x.numOra === o.numOra);
          if (!ora || ora.stato === 'libera') throw new AzioneError(`${chi}: nel planning di oggi la lezione non c'è più`);
          if (ora.stato === 'firmata') { fatte.push(o); step(`${chi}: risulta già firmata`); continue; }
          if (!ora.icon || !ora.icon.classList.contains('icon-ora-da-firmare') || !ora.cella.contains(ora.icon)) {
            throw new AzioneError(`${chi}: l'icona nel planning non è un'icona «da firmare», non la clicco`);
          }
          const before = new Set(document.querySelectorAll('.x-grid-item, .x-grid-row'));
          const t0 = Date.now();
          clickLikeUser(ora.icon);
          sulPlanning = false;
          step(`Cliccata nel planning l'icona arancione «da firmare» della ${descriviCella(ora)}`);
          const ok = await attendiGiornale(before, t0);
          if (ok && ok.msg) {
            const e = new AzioneError(`${chi}: dopo il clic DidUP ha mostrato il messaggio «${ok.msg}»`);
            e.fermati = true;
            throw e;
          }
          if (!ok) throw new AzioneError(`${chi}: dopo il clic nel planning il giornale di classe non si è aperto entro ${WAIT_VIEW_MS / 1000} secondi`);
          await sleep(300);
          const righe = await leggiRighe();
          const classi = [...new Set(o.lezioni.map(l => l.classe).filter(Boolean))];
          if (classi.length === 1) await impara(classi[0], righe, { silenzioso: true });   // per «Firma ora»
          const riga = rigaMia(o, righe);
          if (riga && riga.stato === 'firmata') {
            fatte.push(o);
            step(`${ord(o.numOra)} ora firmata: nel giornale di ${classiDi(o)} la tua riga risulta firmata` + (riga.docente ? ` (${riga.docente})` : ''));
            continue;
          }
          if (riga && riga.stato === 'da-firmare') {
            step(`DidUP ha aperto il giornale di ${classiDi(o)} senza firmare la ${ord(o.numOra)} ora ` +
              '(succede con più lezioni diverse nella stessa ora o con una lezione fuori orario): la firmo dal giornale', 'warn');
            descriviOra({ ...o, classe: classiDi(o) }, righe);
            await cliccaFirme(classiDi(o), [o.numOra]);
            fatte.push(o);
            continue;
          }
          const allaOra = righe.filter(r => r.numOra === o.numOra);
          throw new AzioneError(`${chi}: non trovo la tua riga nel giornale di classe` +
            (allaOra.length ? ` (${allaOra.map(rigaPerErrore).join('; ')})` : ''));
        } catch (err) {
          if (!(err instanceof AzioneError)) throw err;
          problemi.push(err.message);
          if (err.fermati) {
            const restanti = daFare.slice(k + 1);
            if (restanti.length) problemi.push(`non ho provato: ${gruppi(restanti)}`);
            step(`${err.message}. Mi fermo: chiudi il messaggio di DidUP e controlla le ore rimaste.`, 'warn');
            break;
          }
          step(`${err.message}. Passo all'ora successiva.`, 'warn');
        }
      }
      const fatteTxt = gruppi(fatte);
      if (problemi.length) {
        return { ok: false, errore: `Firmat${fatte.length === 1 ? 'a' : 'e'} ${fatte.length} or${fatte.length === 1 ? 'a' : 'e'} su ${n}` + (fatte.length ? ` (${fatteTxt})` : '') +
          `. Da controllare e firmare a mano: ${problemi.join(' — ')}` };
      }
      return { ok: true, summary: `${n > 1 ? `Firmate le ${n} ore` : 'Firmata l\'ora'} di oggi: ${fatteTxt}` };
    }

    // Solo per «Firma ore di oggi» (non per «Firma ora»): alla fine si torna alla Home di DidUP
    // (richiesta dell'utente, 1.4.0), anche se qualche ora non è stata firmata.
    async function firmaOggi() {
      const esito = await firmaOggiDalPlanning();
      try {
        step('Finito: torno alla Home.');
        await goHome();
      } catch (err) {
        if (!(err instanceof AzioneError)) throw err;
        step(`Non sono riuscito a tornare alla Home: ${err.message}`, 'warn');
      }
      if (esito.errore) fail(esito.errore);
      return esito;
    }

    async function appello(lezione) {
      let btn = await waitFor(appelloButton, 5000);
      if (!btn) {
        fail(`Nel registro di ${lezione.classe} non trovo il pulsante «Appello» ` +
          '(cercavo il pulsante «Appello» nella barra in alto del registro di classe).');
      }
      // DidUP abilita il pulsante dopo aver selezionato la riga dell'ora.
      btn = (await waitFor(() => { const b = appelloButton(); return b && !isDisabled(b) ? b : null; }, 3000)) || appelloButton();
      if (isDisabled(btn)) {
        fail(`Il pulsante «Appello» è disattivato per la ${ord(lezione.numOra)} ora di ${lezione.classe}: ` +
          'DidUP lo attiva quando l\'ora è firmata da te. Firma prima con «Firma ora», poi riprova.');
      }
      clickLikeUser(btn);
      step('Cliccato «Appello» nel registro di classe');
      // La schermata dell'appello è la vista "appello-classe-view" di DidUP.
      const until = Date.now() + WAIT_VIEW_MS;
      let aperto = false, msg = '';
      while (!aperto && Date.now() < until) {
        await sleep(300);
        if (loadingMaskShown()) continue;
        msg = messageBoxText();
        if (msg) break;
        aperto = [...document.querySelectorAll('[id^="appello-classe-view"]')].some(isShown);
        if (!aperto) {
          const vis = await bridge('viewVisible', { xtype: 'appello-classe-view' }, 1500);
          aperto = Boolean(vis.ok && vis.visible);
        }
      }
      if (!aperto) {
        fail(`Ho cliccato «Appello», ma la schermata dell'appello non si è aperta` +
          (msg ? `. DidUP dice: «${msg}»` : ` entro ${WAIT_VIEW_MS / 1000} secondi.`));
      }
      return { ok: true, summary: `Appello aperto · ${describe(lezione)}` };
    }

    try {
      const sess = await bridge('session');
      if (sess.ok && sess.state && sess.state !== 'logged') {
        fail('Il registro non è pronto: accesso non completato o pagina ancora in caricamento.');
      }

      if (action === 'firma-oggi') return { ...(await firmaOggi()), steps };

      const lezioni = await leggiLezioni();
      let aCasa = true;              // la Home è aperta
      let aperto = null;             // giornale di classe aperto: { classe, numOra, righe }
      const giaLetti = [...new Set(lezioni.map(l => l.classe))].filter(c => fonte.get(normClasse(c)) === 'memoria');
      if (giaLetti.length) step(`Orari già letti oggi nel giornale di classe: ${giaLetti.join(', ')}`);

      // Entra nel giornale di classe di una lezione (dalla Home) e ne legge gli orari.
      async function apri(l) {
        if (!aCasa) await goHome();
        const righe = await entraNelRegistro(l);
        aCasa = false;
        aperto = { classe: l.classe, numOra: l.numOra, righe };
        await impara(l.classe, righe);
        applicaOrari(lezioni);
        return righe;
      }

      // Gli orari si leggono nel giornale di ogni classe: si entra in una classe alla volta
      // finché non si trova la lezione in corso (o finché non si conoscono tutti gli orari).
      async function scegli() {
        for (let giro = 0; giro <= lezioni.length + 1; giro++) {
          applicaOrari(lezioni);
          const piano = pianifica(action, lezioni, nowMin, stime());
          if (!piano.visita) return piano;
          const l = piano.visita;
          step(`Per sapere l'orario della ${ord(l.numOra)} ora di ${l.classe} apro il suo giornale di classe`);
          await apri(l);
        }
        fail('Non riesco a leggere gli orari delle lezioni di oggi nei giornali di classe.');
      }

      // Se il giornale aperto ha orari diversi da quelli letti prima (oggi, in questa scheda),
      // la scelta si rifà con gli orari nuovi.
      let lezione = null, righe = null, scelta = null;
      for (let tentativo = 0; ; tentativo++) {
        orariCambiati = false;
        scelta = await scegli();
        lezione = scelta.lezione;
        if (!lezione) {
          // La Home segna «firmata» l'ora in corso: in una classe articolata può
          // essere la firma di un collega. Si controlla nella tabella del registro.
          if (action === 'firma' && scelta.inCorso) {
            const l = scelta.inCorso;
            step(`La Home indica come già firmata la lezione in corso (${describe(l)}): controllo nel registro che la firma sia tua`);
            const rr = aperto && normClasse(aperto.classe) === normClasse(l.classe) ? await leggiRighe() : await apri(l);
            if (orariCambiati && tentativo < 2) { step('Con gli orari letti adesso nel giornale scelgo di nuovo la lezione', 'warn'); continue; }
            descriviOra(l, rr);
            const mia = rigaMia(l, rr);
            if (mia && mia.stato === 'da-firmare') {
              step(`La tua riga della ${ord(l.numOra)} ora non è firmata: la firmo`, 'warn');
              const t = rr.find(r => r.numOra === l.numOra && r.tempo);
              if (t && l.inizio == null) Object.assign(l, { inizio: t.tempo.inizio, fine: t.tempo.fine });
              return { ...(await firma(l, rr)), steps };
            }
            if (!mia) {
              fail(`Nel registro di ${l.classe} non trovo la tua riga per la ${ord(l.numOra)} ora: la firma che si vede nella Home è di un altro docente ` +
                `(${rr.filter(r => r.numOra === l.numOra).map(rigaPerErrore).join('; ') || 'nessuna riga a quell\'ora'}). ` + comeMaiNonMia());
            }
            return { ok: true, steps, summary: `La lezione in corso (${describe(l)}) è già firmata da te${mia.docente ? ` (${mia.docente})` : ''}.` +
              (scelta.prossima ? ` La prossima da firmare è la ${describe(scelta.prossima)}.`
                : scelta.parziale ? '' : scelta.motivo === 'tutte-firmate' ? ' Le altre lezioni di oggi risultano già firmate.' : ' Non ci sono altre lezioni da firmare dopo.') };
          }
          if (scelta.motivo === 'tutte-firmate') {
            return { ok: true, steps, summary: 'Tutte le tue lezioni di oggi risultano già firmate: non ho cliccato nulla.' };
          }
          if (scelta.motivo === 'icone-sconosciute') {
            fail('Nella Home non riconosco lo stato di firma delle lezioni (le icone non sono quelle previste ' +
              '«da firmare» / «firmata»): non clicco nulla, firma a mano.');
          }
          fail('Nella Home non trovo lezioni tue per oggi.');
        }
        step(`Ora attuale ${fmtMin(nowMin)} → ${MOTIVI[scelta.motivo] || scelta.motivo}: ${describe(lezione)}` +
          (lezione.origineOrario && lezione.origineOrario !== 'Home' ? ` [orario ${lezione.origineOrario}]` : ''));

        // Entra nel registro giusto (per l'appello serve entrare dall'ora scelta,
        // così DidUP seleziona quella riga).
        const giaDentro = aperto && normClasse(aperto.classe) === normClasse(lezione.classe) &&
          (action === 'firma' || aperto.numOra === lezione.numOra);
        righe = giaDentro ? await leggiRighe() : await apri(lezione);
        if (orariCambiati && tentativo < 2) { step('Con gli orari letti adesso nel giornale scelgo di nuovo la lezione', 'warn'); continue; }
        break;
      }
      const t = righe.find(r => r.numOra === lezione.numOra && r.tempo);
      if (t && lezione.inizio == null) Object.assign(lezione, { inizio: t.tempo.inizio, fine: t.tempo.fine });

      const esito = action === 'appello' ? await appello(lezione) : await firma(lezione, righe);
      return { ...esito, steps };
    } catch (err) {
      const msg = err instanceof AzioneError ? err.message : `Errore imprevisto: ${err && err.message ? err.message : err}`;
      step(msg, 'error');
      return { ok: false, steps, error: msg, title: nome };
    }
  }

  return { esegui, askInPage, scegliLezione, pianifica, stimaOrario, parseRange, readDashboardLessons, readRegistroRows, findHomeMenuItem,
    findPlanningMenuItem, leggiPlanning, sameName, sameDocente, assegnaRighe };
})();
