// =====================================================================
// toolbar.js — pulsanti dell'estensione nella barra in alto di DidUP
// (content script sulle pagine del registro).
//   • pulsanti rotondi con un'icona: «Firma ora», «Appello» e, a destra di
//     Appello, «Apri file» dei Messaggi Bacheca (dalla 1.4.3, bacheca.js);
//     passando sopra con il mouse compare la scritta di cosa fanno
//   • posizione (destra, accanto al pulsante di aiuto · centro · sinistra),
//     sempre in uno spazio libero della barra, e stile si scelgono nelle impostazioni (BUTTON_THEMES in settings.js)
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

  // La barra in alto di DidUP cambia ogni tanto: fino alla 4.55.0 l'aiuto era
  // un'immagine (help2.png) seguita da .btn-profile, dalla 4.55.2 è il pulsante
  // .hdr-help-btn seguito da nome, iniziali e logo Argo. Per questo la posizione
  // non dipende da un solo nome di classe:
  //   1. si trova la barra (fascia larga in cima alla pagina con logo o aiuto);
  //   2. si trova l'aiuto, con più indizi: classe, immagine, tooltip, icona, «?»;
  //   3. si misura tutto ciò che nella barra si vede (testi, immagini, bottoni) e
  //      si usa uno spazio LIBERO, sempre a sinistra dell'aiuto. Senza aiuto,
  //      lo spazio libero più largo: non si copre mai un elemento di DidUP.
  const HEADER_SELECTORS = '.hdr-header, .header, header, [role="banner"], [class*="header" i], [class*="hdr" i]';
  const LOGO_SELECTORS = '.logo_programma, #intestazioneId, [class*="logo" i], img[src*="logo" i]';
  const HELP_SELECTORS = [
    '.hdr-help-btn',
    'img[src*="help" i]',
    '[class*="help" i]',
    ...['data-qtip', 'title', 'aria-label'].flatMap(a => ['supporto', 'aiuto', 'help'].map(w => `[${a}*="${w}" i]`)),
    '[class*="bi-question"], [class*="fa-question"]'
  ];
  const HELP_MAX = 80;         // px: più largo di così non è il pulsante rotondo dell'aiuto

  function isTopBar(el) {
    if (!shown(el) || el.closest('.x-window, .x-message-box, .x-grid')) return false;
    const r = el.getBoundingClientRect();
    return r.top < 160 && r.height >= 30 && r.height <= 140 && r.width >= window.innerWidth * 0.55;
  }

  function findHelp(scope) {
    const small = el => shown(el) && el.getBoundingClientRect().width <= HELP_MAX && el.getBoundingClientRect().bottom < 300;
    // Dall'icona al suo pulsante; l'immagine invece conta da sola (il pulsante Ext attorno è più largo).
    const button = el => {
      const btn = el.tagName === 'IMG' ? null : el.closest('.x-btn, button, a, [role="button"]');
      return btn && small(btn) ? btn : el;
    };
    for (const sel of HELP_SELECTORS) {
      const el = [...scope.querySelectorAll(sel)].find(small);
      if (el) return button(el);
    }
    const mark = [...scope.querySelectorAll('a, button, span, div, i')].find(el => el.textContent.trim() === '?' && small(el));
    return mark ? button(mark) : null;
  }

  function findHeader() {
    const bars = [...document.querySelectorAll(HEADER_SELECTORS)].filter(isTopBar);
    const known = bars.find(findHelp) || bars.find(b => b.querySelector(LOGO_SELECTORS));
    if (known) return known;
    // Nomi delle classi tutti cambiati: dall'aiuto si risale alla fascia che lo contiene.
    for (let el = findHelp(document); el && el !== document.body; el = el.parentElement) if (isTopBar(el)) return el;
    return null;
  }

  // Riquadri di ciò che si vede davvero nella barra (non dei contenitori, che sono larghi e vuoti).
  function headerBoxes(header) {
    const bar = header.getBoundingClientRect();
    const boxes = [];
    const add = r => {
      if (r.width > 1 && r.height > 1 && r.right > bar.left && r.left < bar.right && r.bottom > bar.top && r.top < bar.bottom) boxes.push(r);
    };
    const clear = c => c === 'transparent' || /,\s*0\)$/.test(c);
    for (const el of header.querySelectorAll('*')) {
      if (el.parentElement.closest('svg') || !shown(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.opacity === '0') continue;
      const r = el.getBoundingClientRect();
      const icon = ['::before', '::after'].some(p => !['none', 'normal', '""'].includes(getComputedStyle(el, p).content));
      const painted = cs.backgroundImage !== 'none' || (!clear(cs.backgroundColor) && cs.backgroundColor !== 'rgb(255, 255, 255)') ||
        (parseFloat(cs.borderLeftWidth) > 0 && cs.borderLeftStyle !== 'none' && !clear(cs.borderLeftColor));
      if (/^(img|svg|canvas|input|select|textarea)$/i.test(el.tagName) || ((icon || painted) && r.width < bar.width * 0.4)) add(r);
      for (const node of el.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE || !node.data.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        add(range.getBoundingClientRect());
      }
    }
    return boxes.sort((a, b) => a.left - b.left);
  }

  // Dove vanno i pulsanti (larghi `width`) nella barra: { x, centerY }, oppure null se la barra non c'è.
  function headerSpot(width, pos) {
    const header = findHeader();
    if (!header) return null;
    const bar = header.getBoundingClientRect();
    const help = findHelp(header);
    const helpRect = help && help.getBoundingClientRect();
    const limit = helpRect ? helpRect.left : bar.right;
    const boxes = headerBoxes(header).filter(r => r.left < limit);
    // Spazi liberi tra un elemento e l'altro, fino all'aiuto.
    const gaps = [];
    let from = bar.left;
    for (const r of [...boxes, { left: limit, right: limit }]) {
      if (r.left > from) gaps.push({ min: from + MARGIN, max: r.left - MARGIN - width, next: r.left < limit ? r : helpRect });
      from = Math.max(from, r.right);
    }
    const free = gaps.filter(g => g.max >= g.min);
    const widest = free.reduce((a, g) => (!a || g.max - g.min > a.max - a.min ? g : a), null);
    let x, gap;
    if (pos !== 'left' && pos !== 'center' && !helpRect && widest) {
      gap = widest;
      x = gap.max;
    } else {
      const want = pos === 'left' ? bar.left : pos === 'center' ? bar.left + (bar.width - width) / 2 : limit - MARGIN - width;
      const clamp = g => Math.min(Math.max(want, g.min), g.max);
      gap = free.reduce((a, g) => (!a || Math.abs(clamp(g) - want) < Math.abs(clamp(a) - want) ? g : a), null);
      x = gap ? clamp(gap) : limit - MARGIN - width;   // finestra strettissima: comunque a sinistra dell'aiuto
    }
    // In verticale: sulla riga dell'aiuto (o dell'elemento accanto), non al centro della barra.
    const ref = helpRect || (gap && gap.next);
    const mid = ref ? ref.top + ref.height / 2 : NaN;
    return { x, centerY: mid > bar.top && mid < bar.bottom ? mid : bar.top + bar.height / 2 };
  }

  function place() {
    if (!bar) return;
    const n = bar.ids.length;
    const width = n * BTN + (n - 1) * GAP;
    const h = bar.host.style;
    if (n === 0) {
      h.display = 'none';
      bar.host.dataset.where = 'hidden';
      return;
    }
    const pos = settings.buttonsPosition;
    const spot = headerSpot(width, pos);
    if (!spot) {
      // Barra di DidUP nascosta (es. schermata ingrandita): pulsanti in basso a destra, se il registro è aperto.
      const app = document.querySelector('.x-treelist') && shown(document.querySelector('.x-treelist'));
      h.display = app ? '' : 'none';
      h.left = `${window.innerWidth - width - 24}px`;
      h.top = `${window.innerHeight - BTN - 24}px`;
      bar.host.dataset.where = app ? 'floating' : 'hidden';
      return;
    }
    h.display = '';
    h.left = `${Math.round(spot.x)}px`;
    h.top = `${Math.round(spot.centerY - BTN / 2)}px`;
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
