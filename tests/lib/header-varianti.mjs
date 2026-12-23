// Barre in alto di DidUP su cui provare la posizione dei pulsanti (toolbar.js):
// quella vecchia (fino alla 4.55.0) e modifiche ipotetiche di quella della 4.55.2.
// `js` cambia la barra del DidUP finto; `help` è il selettore dell'aiuto (null = tolto).
const right = `document.querySelector('.hdr-right')`;
export const HEADER_VARIANTI = [
  { nome: 'barra della 4.55.2', js: '', help: '#btnNews' },
  { nome: 'con «Aggiorna APP» visibile prima dell\'aiuto', help: '#btnNews',
    js: `${right}.insertAdjacentHTML('afterbegin', '<a class="x-btn" style="background:#11799c;color:#fff;padding:8px 20px;margin:0 40px">Aggiorna APP</a>');` },
  { nome: 'barra vecchia (immagine help2.png, nome della scuola a sinistra, profilo)', help: '#oldHelp',
    js: `const h = document.getElementById('headerpnl-1'); h.className = 'x-panel header'; h.innerHTML = '<div style="display:flex;padding:10px"><div class="logo_programma"></div><div id="intestazioneId">ITT di prova</div></div>' +
      '<div style="margin-left:auto;display:flex;gap:20px;align-items:flex-start;padding:3px 16px"><a class="x-btn" style="width:45px;text-align:center"><img id="oldHelp" width="36" height="34" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=#help2.png"></a><a class="x-btn btn-profile">Profilo</a></div>';` },
  { nome: 'classi dell\'aiuto cambiate (resta il tooltip)', help: '#btnNews',
    js: `const b = document.getElementById('btnNews'); b.style.cssText = 'display:block;width:36px;height:36px;border:2px solid orange;box-sizing:border-box'; b.className = 'zz'; b.innerHTML = '';` },
  { nome: 'tutte le classi cambiate, resta il «?»', help: '#btnNews',
    js: `const h = document.getElementById('headerpnl-1'); h.style.cssText = 'position:fixed;top:0;left:0;right:0;height:60px;display:flex;align-items:center;justify-content:space-between';
      h.className = 'k1'; h.innerHTML = '<b>didUP</b><p style="display:flex;align-items:center;gap:20px"><a id="btnNews" style="width:36px;text-align:center">?</a><span>Rossi Mario</span></p>';` },
  { nome: 'aiuto spostato in fondo a destra, dopo nome e logo', help: '#btnNews', js: `${right}.append(document.getElementById('btnNews'));` },
  { nome: 'senza aiuto', help: null, js: `document.getElementById('btnNews').remove();` }
];
