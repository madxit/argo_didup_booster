// =====================================================================
// cie.js — pagine della CIE (Ministero dell'Interno,
// https://idserver.servizicie.interno.gov.it/idp/…), dalla 1.4.0.
//
// Dopo aver inquadrato il QR code (pagina /idp/login/livello2?…&SPName=…),
// la CIE porta a /idp/profile/SAML2/POST/SSO?execution=e1sN, dove bisogna
// premere «Prosegui» per tornare al Ministero dell'Istruzione e poi ad Argo.
// Con «Entro con CIE» e l'opzione «Clicca in automatico sul tasto
// "Prosegui"…» (cieProsegui, attiva di default) il clic lo fa l'estensione.
//
// Agisce solo se:
//   • le avvertenze d'uso sono accettate;
//   • nelle impostazioni c'è «Entro con CIE» e l'opzione è attiva;
//   • l'accesso è partito da Argo da poco (loginFlow nei passi 'eid' o
//     'idp', da meno di 10 minuti: inquadrare il QR richiede tempo);
//   • il servizio indicato nella pagina del QR (SPName, ricordato in
//     sessionStorage) è quello del Ministero dell'Istruzione, se si conosce;
//   • nella pagina c'è un pulsante con la scritta esatta «Prosegui».
// Un solo clic per pagina, e non di nuovo sulla stessa pagina entro 30 s
// (es. se la pagina si ricarica con un errore). Non inserisce credenziali.
// =====================================================================

(() => {
  if (window.__argoBoosterCie) return;
  window.__argoBoosterCie = true;

  const FLOW_TTL_MS = 10 * 60 * 1000;
  const REPEAT_GUARD_MS = 30 * 1000;
  const SP_KEY = 'argoBoosterCieSPName';
  const DONE_KEY = 'argoBoosterCieProsegui';

  const path = location.pathname;

  // Pagina del QR code: si ricorda per quale servizio è l'accesso.
  if (/\/idp\/login\//.test(path)) {
    const sp = new URLSearchParams(location.search).get('SPName');
    try { if (sp) sessionStorage.setItem(SP_KEY, sp); } catch (e) { /* ignora */ }
    return;
  }
  if (!/\/idp\/profile\/SAML2\/POST\/SSO\/?$/.test(path)) return;

  function shown(el) {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  }

  // Il pulsante «Prosegui» (scritta esatta): mai «Annulla», «Rifiuta» o altro.
  function findProsegui() {
    const els = [...document.querySelectorAll('button, input[type="submit"], input[type="button"], a[role="button"], a.btn, a.button')];
    return els.find(el => {
      const text = (el.tagName === 'INPUT' ? el.value : el.textContent) || '';
      return /^\s*prosegui\s*$/i.test(text) && !el.disabled && shown(el);
    }) || null;
  }

  function spOk() {
    let sp = null;
    try { sp = sessionStorage.getItem(SP_KEY); } catch (e) { /* ignora */ }
    return !sp || /istruzione\.it/i.test(sp);
  }

  function recentlyClicked() {
    try {
      const d = JSON.parse(sessionStorage.getItem(DONE_KEY) || 'null');
      return Boolean(d && d.url === location.href && Date.now() - d.at < REPEAT_GUARD_MS);
    } catch (e) {
      return false;
    }
  }

  async function run() {
    if (!await isDisclaimerAccepted()) return;       // avvertenze non accettate: l'estensione non fa nulla
    const settings = await loadSettings();
    if (settings.loginMethod !== 'cie' || !settings.cieProsegui) return;
    const flow = await getLoginFlow();
    if (!isFlowStage(flow, 'idp', FLOW_TTL_MS) && !isFlowStage(flow, 'eid', FLOW_TTL_MS)) return;   // accesso non partito da Argo
    if (!spOk() || recentlyClicked()) return;
    const btn = await waitForElement(findProsegui, 15000);
    if (!btn) return;
    try { sessionStorage.setItem(DONE_KEY, JSON.stringify({ url: location.href, at: Date.now() })); } catch (e) { /* ignora */ }
    assistantToast.show('Accesso automatico', 'Autenticazione CIE completata: premo «Prosegui»…', { duration: 6000 });
    btn.click();
  }

  run().catch(err => console.warn('[Argo DidUP Booster] CIE:', err));
})();
