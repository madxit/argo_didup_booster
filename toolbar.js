// =====================================================================
// toolbar.js — pulsanti dell'estensione nella barra in alto di DidUP
// (content script sulle pagine del registro).
//   • pulsanti rotondi con un'icona: «Firma ora», «Appello» e, a destra di
//     Appello, «Apri file» dei Messaggi Bacheca (dalla 1.4.3, bacheca.js);
//     passando sopra con il mouse compare la scritta di cosa fanno
//   • posizione (destra, accanto al pulsante di aiuto · centro · sinistra)
//     e stile si scelgono nelle impostazioni (BUTTON_THEMES in settings.js)
//   • pannello dei passi sotto i pulsanti: cosa è stato cliccato, cosa non
//     è stato trovato, le domande (es. ora fuori dalla sua fascia) e l'esito
//   • i pulsanti si possono togliere nelle impostazioni (Funzioni nel registro)
//   • la prima volta, una guida con lo sfondo scuro spiega i pulsanti
//   • avviso «Sessione scaduta» con «Ricarica ora» quando il service
//     worker (mantenimento della sessione) lo segnala
// I pulsanti stanno in un elemento proprio, sopra la barra di DidUP: non si
// tocca il layout di Ext JS, che li ricalcolerebbe o li sovrapporrebbe.
// =====================================================================

(() => {
  const ATTR = 'data-argo-assistant';
  const instanceId = Math.random().toString(36).slice(2);
  document.documentElement.dataset.argoAssistantToolbar = instanceId;
  document.querySelectorAll(`[${ATTR}="toolbar"], [${ATTR}="run"]`).forEach(el => el.remove());
  const isCurrent = () => document.documentElement.dataset.argoAssistantToolbar === instanceId && extensionAlive();

  const BTN = BOOSTER_BUTTON_SIZE;
  const GAP = BOOSTER_BUTTON_GAP;
  const MARGIN = 12;           // distanza dagli elementi di DidUP
  const GUIDE_STABLE_TICKS = 4;  // la barra deve restare ferma ~2,4 s prima della guida

  let settings = null;
  let accepted = false;        // avvertenze d'uso accettate (impostazioni): senza, niente pulsanti
  let bar = null;              // { host, root, themeStyle, buttons, ids }
  let running = false;
  let guideTicks = 0;

  // ------------------------------------------------------------------
  // Dove mettere i pulsanti
  // ------------------------------------------------------------------

  function shown(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && getComputedStyle(el).visibility !== 'hidden';
  }

  // Barra in alto di DidUP (WSX.view.main.HeaderPanel): logo e nome della
  // scuola a sinistra, «Aggiorna APP», aiuto e profilo a destra.
  // Il pulsante di aiuto è un'immagine alta 34 px dentro un pulsante Ext più
  // grande e allineato in alto: i nostri pulsanti si centrano sull'immagine,
  // non sulla barra, così stanno sulla stessa riga dell'aiuto.
  function headerParts() {
    const header = [...document.querySelectorAll('.header')].find(h =>
      shown(h) && (h.querySelector('.logo_programma, #intestazioneId') || h.querySelector('img[src*="help"]')));
    if (!header) return null;
    const help = header.querySelector('img[src*="help"]');
    const helpBtn = help ? help.closest('.x-btn') || help : null;
    const profile = header.querySelector('.btn-profile');
    // Gruppo di destra: i pulsanti visibili accanto ad aiuto e profilo.
    const rightBtns = [...header.querySelectorAll('.x-btn')].filter(b => shown(b) &&
      (b === helpBtn || b === profile || (helpBtn && b.parentElement === helpBtn.parentElement)));
    // Bordo sinistro del gruppo: per l'aiuto conta l'immagine (il pulsante Ext è più largo).
    const lefts = rightBtns.map(b => (b === helpBtn && shown(help) ? help : b).getBoundingClientRect().left);
    const rightLeft = lefts.length ? Math.min(...lefts) : null;
    let centerY = null;
    if (help && shown(help)) {
      const r = help.getBoundingClientRect();
      centerY = r.top + r.height / 2;
    } else if (profile && shown(profile)) {
      const r = profile.getBoundingClientRect();
      centerY = r.top + r.height / 2;
    }
    // Fine del nome della scuola (il testo, non il riquadro che può essere largo).
    let leftEnd = null;
    const intest = header.querySelector('#intestazioneId');
    const logo = header.querySelector('.logo_programma');
    if (intest && shown(intest)) {
      const range = document.createRange();
      range.selectNodeContents(intest);
      const r = range.getBoundingClientRect();
      leftEnd = r.width > 0 ? r.right : intest.getBoundingClientRect().right;
    } else if (logo && shown(logo)) {
      leftEnd = logo.getBoundingClientRect().right;
    }
    return { header, rect: header.getBoundingClientRect(), rightLeft, leftEnd, centerY };
  }

  function place() {
    if (!bar) return;
    const n = bar.ids.length;
    const width = n * BTN + (n - 1) * GAP;
    const parts = headerParts();
    const h = bar.host.style;
    if (n === 0) {
      h.display = 'none';
      bar.host.dataset.where = 'hidden';
      return;
    }
    if (!parts) {
      // Barra di DidUP nascosta (es. schermata ingrandita): pulsanti in basso a destra, se il registro è aperto.
      const app = document.querySelector('.x-treelist') && shown(document.querySelector('.x-treelist'));
      h.display = app ? '' : 'none';
      h.left = `${window.innerWidth - width - 24}px`;
      h.top = `${window.innerHeight - BTN - 24}px`;
      bar.host.dataset.where = app ? 'floating' : 'hidden';
      return;
    }
    const { rect, rightLeft, leftEnd, centerY } = parts;
    const minX = (leftEnd != null ? leftEnd : rect.left) + MARGIN;
    const maxX = (rightLeft != null ? rightLeft : rect.right) - MARGIN - width;
    let x;
    const pos = settings.buttonsPosition;
    if (pos === 'left') x = minX;
    else if (pos === 'center') x = rect.left + (rect.width - width) / 2;
    else x = maxX;
    if (maxX >= minX) x = Math.min(Math.max(x, minX), maxX);
    h.display = '';
    h.left = `${Math.round(x)}px`;
    const cy = centerY != null && centerY > rect.top && centerY < rect.bottom ? centerY : rect.top + rect.height / 2;
    h.top = `${Math.round(cy - BTN / 2)}px`;
    bar.host.dataset.where = pos;
  }

  // ------------------------------------------------------------------
  // Pulsanti
  // ------------------------------------------------------------------

  function applyTheme() {
    if (!bar) return;
    bar.themeStyle.textContent = `:host { ${buttonThemeCss(settings.buttonsTheme)} }`;
    bar.host.dataset.theme = buttonTheme(settings.buttonsTheme).id;
  }

  // Pulsanti e loro scritte (cambiano con la modalità di firma).
  const barKey = actions => actions.map(a => `${a.id}:${a.label}`).join();

  function createBar() {
    if (bar) bar.host.remove();
    const host = document.createElement('div');
    host.setAttribute(ATTR, 'toolbar');
    // Sopra la barra di DidUP ma sotto le sue finestre e maschere (z-index da 19000 in su).
    host.style.cssText = 'position:fixed;left:0;top:0;z-index:10000;display:none;';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { all: initial; }
        ${boosterButtonsCss()}
        :host([data-where="floating"]) .tip { top: auto; bottom: calc(100% + 8px); }
      </style>
      <style class="theme"></style>
      <div class="bar" role="toolbar" aria-label="Argo DidUP Booster"></div>`;
    const wrap = root.querySelector('.bar');
    const buttons = {};
    const actions = enabledActions(settings);
    for (const a of actions) {
      wrap.insertAdjacentHTML('beforeend', boosterButtonHtml(a));
      const b = wrap.lastElementChild;
      for (const type of ['mousedown', 'pointerdown', 'mouseup', 'keydown']) b.addEventListener(type, e => e.stopPropagation());
      b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); runAction(a.id); });
      wrap.appendChild(b);
      buttons[a.id] = b;
    }
    document.body.appendChild(host);
    bar = { host, root, themeStyle: root.querySelector('.theme'), buttons, ids: actions.map(a => a.id), key: barKey(actions) };
    applyTheme();
    place();
  }

  const barMatchesSettings = () => bar && bar.key === barKey(enabledActions(settings));

  function setBusy(action) {
    if (!bar) return;
    for (const [id, b] of Object.entries(bar.buttons)) {
      b.disabled = Boolean(action);
      b.classList.toggle('busy', id === action);
    }
  }

  // ------------------------------------------------------------------
  // Pannello dei passi
  // ------------------------------------------------------------------

  const panel = createStepsPanel({
    attr: 'run',
    // sotto i pulsanti (sopra se sono in basso a destra); senza pulsanti, in alto a destra
    anchor: () => bar && bar.host.style.display !== 'none'
      ? { rect: bar.host.getBoundingClientRect(), above: bar.host.dataset.where === 'floating' } : null,
    // i clic sui pulsanti della barra non chiudono il pannello
    isInside: path => Boolean(bar && path.includes(bar.host))
  });

  async function runAction(action) {
    // Il pulsante di firma avvia «Firma ora» o «Firma ore di oggi» secondo le impostazioni.
    const mode = firmaMode(settings);
    const bacheca = action === 'bacheca';
    const title = bacheca ? 'Apri file dei messaggi' : action === 'appello' ? 'Appello' : mode.label;
    const run = action === 'firma' ? mode.action : action;
    if (running) { panel.show(); return; }
    if (bacheca ? typeof ArgoBacheca === 'undefined' : typeof ArgoAzioni === 'undefined') {
      panel.open(title);
      panel.addStep({ text: 'La pagina non ha caricato gli script dell\'estensione: ricaricala e riprova.', kind: 'error' });
      panel.done({ ok: false });
      return;
    }
    running = true;
    document.documentElement.dataset.argoBoosterBusy = action;   // il mantenimento della sessione non ricarica la pagina
    setBusy(action);
    panel.open(title);
    let result;
    try {
      // «Apri file»: apre i Messaggi Bacheca dal menu e il primo file dei messaggi con la
      // presa visione da fare (la presa visione la fa sempre l'utente).
      result = bacheca
        ? await ArgoBacheca.esegui(s => panel.addStep(s), { ask: (q, o) => panel.ask(q, o) })
        : await ArgoAzioni.esegui(run, s => panel.addStep(s), {
          ask: (q, o) => panel.ask(q, o),
          docente: { cognome: settings.docenteCognome, nome: settings.docenteNome }
        });
    } catch (err) {
      result = { ok: false, error: String((err && err.message) || err) };
      panel.addStep({ text: 'Errore imprevisto: ' + result.error, kind: 'error' });
    } finally {
      running = false;
      delete document.documentElement.dataset.argoBoosterBusy;
      setBusy(null);
    }
    panel.done(result);
  }

  // ------------------------------------------------------------------
  // Sessione scaduta (segnalata dal service worker)
  // ------------------------------------------------------------------

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || !isCurrent()) return;
    if (msg.type === 'argo-session-expired') {
      assistantToast.show('Sessione di Argo scaduta', msg.text || 'Ricarico il registro appena smetti di usarlo.', {
        warn: true,
        actions: [
          { label: 'Ricarica ora', onClick: () => location.reload() },
          { label: 'Più tardi', ghost: true, onClick: () => {} }
        ]
      });
      sendResponse({ ok: true });
    }
  });

  // ------------------------------------------------------------------
  // Guida della prima volta (si spegne da sola dopo essere stata mostrata;
  // si riattiva dalle impostazioni)
  // ------------------------------------------------------------------

  let guideShown = false;

  // Guida completa (guidaPulsanti) oppure, per chi l'aveva già vista prima della 1.4.3, solo
  // il passo del nuovo pulsante «Apri file» (guidaBacheca).
  const wantsGuide = () => Boolean(settings.guidaPulsanti || (settings.guidaBacheca && bar && bar.ids.includes('bacheca')));

  function guideReady() {
    if (guideShown || !bar || !bar.ids.length || !wantsGuide()) return false;
    if (document.visibilityState !== 'visible' || assistantGuide.isOpen() || running) return false;
    const where = bar.host.dataset.where;
    if (!where || where === 'hidden') return false;
    // DidUP sta ancora caricando (maschera) o ha una finestra aperta: si aspetta.
    const busy = [...document.querySelectorAll('.x-mask, .x-window, .x-message-box')].some(el => {
      if (!shown(el)) return false;
      const r = el.getBoundingClientRect();
      return r.right > 0 && r.bottom > 0 && r.left < window.innerWidth && r.top < window.innerHeight;
    });
    return !busy;
  }

  const bachecaStep = () => ({
    target: () => bar && bar.buttons.bacheca, round: true, title: 'Apri file dei messaggi',
    text: 'Apre i Messaggi Bacheca dal menu a sinistra (Bacheca → Messaggi da leggere) e, dopo averti mostrato l\'elenco, ' +
      'apre in nuove schede il primo file di ogni messaggio con la presa visione ancora da fare (occhio rosso). ' +
      'Nella bacheca della classe («Messaggi da leggere in classe») apre i file lì.\n' +
      'La presa visione NON la fa l\'estensione (e nemmeno la conferma della lettura in classe): la fai sempre tu, cliccando l\'occhio rosso dopo aver letto.'
  });

  function showGuide() {
    guideShown = true;
    const btn = id => () => bar && bar.buttons[id];
    if (!settings.guidaPulsanti) {
      // solo il nuovo pulsante «Apri file»
      saveSettings({ guidaBacheca: false }).catch(() => {});
      assistantGuide.show([{ ...bachecaStep(), title: 'Nuovo pulsante: Apri file dei messaggi',
        text: 'Questo pulsante non è di Argo: l\'ha aggiunto l\'estensione «Argo DidUP Booster».\n' + bachecaStep().text +
          '\nPuoi toglierlo dalle impostazioni (Funzioni nel registro).' }]);
      return;
    }
    saveSettings(bar.ids.includes('bacheca') ? { guidaPulsanti: false, guidaBacheca: false } : { guidaPulsanti: false }).catch(() => {});
    const steps = [{
      target: () => bar && bar.root.querySelector('.bar'), round: true,
      title: 'Nuovi pulsanti nel registro',
      text: `${bar.ids.length > 1 ? 'Questi pulsanti non sono' : 'Questo pulsante non è'} di Argo: ${bar.ids.length > 1 ? 'li ha aggiunti' : 'l\'ha aggiunto'} l'estensione «Argo DidUP Booster».\n` +
        'Passa sopra con il mouse per leggere cosa fanno. Quando li premi, sotto si apre l\'elenco dei passi: cosa è stato cliccato e perché.'
    }];
    if (bar.ids.includes('firma')) steps.push({
      target: btn('firma'), round: true, title: firmaMode(settings).label,
      text: (settings.firmaMode === 'oggi'
        ? 'Apre il Planning Settimanale, legge le tue lezioni di oggi e, dopo averti mostrato l\'elenco e chiesto conferma, firma tutte quelle non ancora firmate, una alla volta.\n'
        : 'Va nella Home, legge gli orari delle tue lezioni nel giornale di classe e firma quella in corso (o la prossima). Se l\'ora non è in corso, prima ti chiede il permesso.\n') +
        'Nelle classi articolate firma solo la tua riga. Non clicca mai un\'ora già firmata. ' +
        'Nelle impostazioni puoi scegliere tra «Firma ora» e «Firma ore di oggi».'
    });
    if (bar.ids.includes('appello')) steps.push({
      target: btn('appello'), round: true, title: 'Appello',
      text: 'Apre l\'appello della lezione più vicina all\'ora attuale, da qualsiasi schermata del registro.\n' +
        'DidUP lo permette dopo che hai firmato l\'ora: se non è possibile, il pannello ti dice perché.'
    });
    if (bar.ids.includes('bacheca')) steps.push(bachecaStep());
    steps.push({
      target: () => bar && bar.root.querySelector('.bar'), round: true,
      title: 'Puoi cambiarli quando vuoi',
      text: 'Nelle impostazioni dell\'estensione scegli quali funzioni mostrare, dove mettere i pulsanti e il loro stile. ' +
        'Le apri con un clic sull\'icona dell\'estensione mentre sei nel registro.\nQuesta guida non comparirà più: puoi rivederla dalle impostazioni.',
      action: { label: 'Apri impostazioni', onClick: openExtensionOptions }
    });
    assistantGuide.show(steps);
  }

  // ------------------------------------------------------------------
  // Avvio
  // ------------------------------------------------------------------

  function tick() {
    if (!isCurrent()) {
      clearInterval(timer);
      if (bar) bar.host.remove();
      return;
    }
    if (!settings || !accepted || !isArgoDashboardUrl(location.href, settings)) {
      if (bar) bar.host.style.display = 'none';
      if (!accepted && !running) panel.close();
      return;
    }
    if (!bar || !bar.host.isConnected || !barMatchesSettings()) createBar();
    place();
    guideTicks = guideReady() ? guideTicks + 1 : 0;
    if (guideTicks >= GUIDE_STABLE_TICKS) showGuide();
  }

  let timer = null;
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'local' || !isCurrent()) return;
    if (changes.disclaimer) {
      accepted = disclaimerOk(changes.disclaimer.newValue);
      if (settings) tick();
    }
    if (['buttonsTheme', 'buttonsPosition', 'docenteCognome', 'docenteNome', 'argoDashboardPattern', 'argoLoginUrl', 'showFirma', 'firmaMode', 'showAppello', 'showBacheca', 'guidaPulsanti', 'guidaBacheca'].some(k => k in changes)) {
      settings = await loadSettings();
      // riattivata dalle impostazioni
      if ((changes.guidaPulsanti && changes.guidaPulsanti.newValue === true) || (changes.guidaBacheca && changes.guidaBacheca.newValue === true)) guideShown = false;
      applyTheme();
      tick();
      panel.position();
    }
  });

  Promise.all([loadSettings(), isDisclaimerAccepted()]).then(([s, ok]) => {
    settings = s;
    accepted = ok;
    if (!isArgoPortalUrl(location.href) && !isArgoDashboardUrl(location.href, s)) return;
    tick();
    // La barra di DidUP compare dopo l'accesso e cambia con la finestra: si ricontrolla spesso (costa poco).
    timer = setInterval(tick, 600);
    window.addEventListener('resize', () => { place(); panel.position(); });
  }).catch(err => console.warn('[Argo DidUP Booster] Pulsanti:', err));
})();
