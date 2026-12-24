<img src="icon/icon128.png" alt="" width="96" align="right">

# Argo DidUP Booster

Estensione per **Google Chrome** pensata per i docenti che usano il registro elettronico **Argo DidUP**. Con un clic:

- **Accesso automatico.** L'estensione compila il codice scuola, spunta «Ricordami», sceglie SPID (con il tuo provider) o CIE e ti porta all'autenticazione. A te resta solo confermare con l'app del provider o con la CIE; con la CIE, dopo il QR code preme anche **Prosegui**.
- **Firma ora** oppure **Firma ore di oggi.** Un pulsante nella barra del registro trova la tua lezione leggendo gli orari nel giornale di classe e, prima di firmare, controlla che sia quella dell'ora attuale; se preferisci, firma in una volta tutte le tue ore della giornata dal *Planning Settimanale*. Nelle classi articolate e in compresenza firma la **tua** riga, non quella del collega. Se l'ora non è in corso, prima ti chiede il permesso.
- **Appello.** Un pulsante nella barra del registro apre l'appello della lezione più vicina all'ora attuale, da qualsiasi schermata.
- **Argomenti e compiti.** Mentre modifichi una lezione, inserisci con un clic gli argomenti (in *Attività svolta*) e i compiti (in *Compiti*) che hai preparato per ogni disciplina.
- **File dei Messaggi Bacheca.** Il pulsante **Apri file** nella barra in alto, a destra di *Appello*, apre i Messaggi Bacheca dal menu e poi il primo file di ogni messaggio con la presa visione ancora da fare, così ti resta solo da cliccare l'occhio rosso; nella bacheca di una classe apre i file lì. **La presa visione (e la lettura in classe) la confermi sempre tu**: l'estensione non la clicca mai.
- **Sessione sempre attiva.** Quando non usi il registro da qualche minuto, l'estensione ricarica la pagina e la sessione riparte, anche con la scheda in secondo piano. Mentre lavori non succede mai.

Ogni funzione si può togliere dalle impostazioni. La prima volta che le incontri nel registro, una breve guida spiega cosa fanno.

> Progetto indipendente e **non ufficiale**: non è collegato in alcun modo ad Argo Software né al Ministero dell'Istruzione e del Merito, e viene fornito **senza alcuna garanzia**. Controlla sempre nel registro che firme e appelli siano corretti; la presa visione dei messaggi della Bacheca la confermi sempre tu. Al primo avvio l'estensione chiede di leggere e accettare le [avvertenze d'uso](#avvertenze-duso): senza accettazione non funziona.

---

## Indice

1. [Requisiti](#requisiti)
2. [Installazione](#installazione)
3. [Avvertenze d'uso](#avvertenze-duso)
4. [Prima configurazione](#prima-configurazione)
5. [Uso quotidiano](#uso-quotidiano)
6. [Guida alle funzionalità](#guida-alle-funzionalità)
7. [Aggiornare l'estensione](#aggiornare-lestensione)
8. [Disinstallare l'estensione](#disinstallare-lestensione)
9. [Problemi frequenti](#problemi-frequenti)
10. [Privacy e permessi](#privacy-e-permessi)
11. [Per chi sviluppa](#per-chi-sviluppa)

---

## Requisiti

- **Google Chrome** per computer (Windows, macOS o Linux), aggiornato. Va bene anche un browser basato su Chromium, come Edge o Brave, ma l'estensione è provata su Chrome.
- Un account **docente** su Argo DidUP e un'identità **SPID** o la **CIE**.
- Il **codice scuola** di Argo, quello che inserisci nella pagina di accesso (es. `SG12345`).

## Installazione

L'estensione non è sul Chrome Web Store: si installa da una cartella, come "estensione non pacchettizzata". Bastano pochi minuti.

1. **Scarica l'ultima versione.** Apri la pagina dell'[**ultima release**](https://github.com/madxit/argo_didup_booster/releases/latest) e, sotto *Assets*, scarica **`argo_didup_booster-X.Y.Z.zip`**, dove `X.Y.Z` è la versione (es. `argo_didup_booster-1.3.1.zip`). Non serve *Source code*: contiene anche i file per gli sviluppatori.
2. **Estrai il file zip** (doppio clic su Mac; su Windows tasto destro → *Estrai tutto*). Ottieni la cartella **`argo_didup_booster`**.
3. **Sposta la cartella in una posizione che non cambierà nel tempo** e **non cancellarla dopo l'installazione**: Chrome legge i file direttamente da lì. Se la sposti o la rinomini, Chrome la considera un'estensione nuova e le impostazioni ripartono da zero. Consiglio:
   - crea una cartella **`Estensioni Chrome`** nella tua cartella personale: su Mac è quella con la casetta (nel Finder: *Vai → Inizio*), su Windows `C:\Users\<tuo nome>\`;
   - mettici dentro la cartella `argo_didup_booster`, senza rinominarla: così gli aggiornamenti andranno sempre nella stessa cartella;
   - evita *Download*, *Scrivania* e le cartelle sincronizzate (iCloud, OneDrive, Google Drive): vengono svuotate o spostate più facilmente. Su Windows evita anche *Programmi*, che richiede i permessi di amministratore.
4. Apri Chrome e scrivi nella barra degli indirizzi: `chrome://extensions`
5. In alto a destra attiva **Modalità sviluppatore**.
6. Premi **Carica estensione non pacchettizzata** e seleziona la cartella `argo_didup_booster` del passo 3, cioè quella che contiene il file `manifest.json`.
7. Fissa l'icona nella barra: premi l'icona a forma di **puzzle** in alto a destra, poi la **puntina** accanto ad *Argo DidUP Booster*.
8. Si apre da sola la pagina delle **Impostazioni** con le [avvertenze d'uso](#avvertenze-duso): leggile e accettale, poi continua con la [prima configurazione](#prima-configurazione).

> **Nota.** Lascia attiva la *Modalità sviluppatore*: Chrome la richiede per le estensioni installate da una cartella. Può capitare che mostri un avviso sulle estensioni in modalità sviluppatore: è normale.

## Avvertenze d'uso

Al primo avvio la pagina delle Impostazioni mostra le **avvertenze e condizioni d'uso**. Le mostra di nuovo quando il loro testo cambia: è successo con la 1.3 (prima versione) e con la **1.4**, che aggiunge le parti sulla **presa visione dei messaggi della Bacheca** e sul tasto **Prosegui** della CIE (vedi [Aggiornare dalla 1.3 alla 1.4](#aggiornare-dalla-13-alla-14-avvertenze-da-riaccettare)). Finché non le accetti **l'estensione non fa nulla**: nessun accesso automatico, nessun pulsante nel registro, nessun mantenimento della sessione; l'icona mostra un punto esclamativo rosso e un clic riapre le avvertenze.

<img src="docs/img/avvertenze.png" alt="Avvertenze e condizioni d'uso al primo avvio" width="640">

In breve, dicono che:

- è un software **non ufficiale**: non è di Argo Software, né del Ministero dell'Istruzione e del Merito, né della tua scuola;
- funziona «così com'è», **senza alcuna garanzia**: se Argo cambia le sue pagine può smettere di funzionare o sbagliare;
- lo sviluppatore **non risponde** di errori, malfunzionamenti o danni derivanti dall'uso (o dal mancato funzionamento) dell'estensione;
- funziona sulle pagine del registro e su quelle di accesso (Argo, Ministero dell'Istruzione e, con la CIE, Ministero dell'Interno), che possono cambiare senza preavviso;
- la responsabilità del registro resta tua: **dopo ogni azione controlla il risultato**, aiutandoti con l'elenco dei passi che si apre sotto i pulsanti (*Firma ora*, *Firma ore di oggi*, *Appello* e *Apri file* della Bacheca);
- **la presa visione dei messaggi della Bacheca la fai sempre e solo tu**: il pulsante *Apri file* apre soltanto i file, non clicca mai la colonna *PRESA VISIONE* e non conferma nulla al posto tuo. Confermare la presa visione vuol dire dichiarare di aver preso conoscenza del messaggio: prima leggi i messaggi e i file che ti riguardano. Lo sviluppatore non risponde di file aperti o non aperti, né di una presa visione che DidUP non accetta;
- l'estensione non conosce le tue credenziali SPID o CIE; con la CIE preme soltanto **Prosegui** dopo che ti sei autenticato tu con il QR code (se l'opzione è attiva); i file della Bacheca si aprono in nuove schede, da chiudere se il computer è condiviso;
- i problemi vanno segnalati nella sezione [**Issues**](https://github.com/madxit/argo_didup_booster/issues) del progetto su GitHub.

Per accettare spunta la casella *Ho letto e compreso le avvertenze: so che è un software non ufficiale, senza garanzie, che devo sempre controllare nel registro ciò che ha fatto e che la presa visione dei messaggi la confermo sempre io* e premi **Accetto e attivo l'estensione**. Con **Non accetto** l'estensione resta disattivata, le impostazioni si bloccano e compaiono le istruzioni per [disinstallarla](#disinstallare-lestensione).

Puoi rileggerle quando vuoi in *Impostazioni → Avvertenze d'uso → Rileggi le avvertenze*. Da lì, se non le condividi più, **Non le accetto più** ritira l'accettazione: l'estensione si disattiva subito (le impostazioni non vengono cancellate) e ti viene proposto di disinstallarla. L'accettazione vale per il computer su cui la dai: non fa parte del file di esportazione delle impostazioni.

### Aggiornare dalla 1.3 alla 1.4: avvertenze da riaccettare

Se avevi già accettato le avvertenze con una versione 1.3, dopo l'aggiornamento alla **1.4** (in pratica dalla 1.4.6 in poi):

1. l'estensione **si ferma** finché non accetti il testo nuovo: niente accesso automatico, niente pulsanti nel registro, niente mantenimento della sessione; l'icona mostra il punto esclamativo rosso;
2. si aprono da sole le **Impostazioni** con le avvertenze aggiornate (se non succede, fai clic sull'icona dell'estensione);
3. leggi in particolare il **punto 4** (*La presa visione dei messaggi della Bacheca la fai sempre e solo tu*) e il **punto 5** (il tasto *Prosegui* della CIE);
4. spunta la casella e premi **Accetto e attivo l'estensione**: tutto riparte subito, anche nelle schede del registro già aperte. Le tue impostazioni restano quelle di prima.

Se invece non le accetti, l'estensione resta disattivata e le Impostazioni ti spiegano come [disinstallarla](#disinstallare-lestensione).

## Prima configurazione

Le impostazioni si aprono con un clic sull'icona quando sei già nel registro, oppure con il **tasto destro sull'icona → Opzioni**. Ogni modifica viene salvata subito.

<img src="docs/img/impostazioni-accesso.png" alt="Impostazioni: scuola e accesso" width="760">

1. **Codice scuola Argo**: obbligatorio. Finché manca, l'icona mostra un punto esclamativo rosso.
2. **Cognome** e **Nome** del docente (in due campi separati): scrivili come compaiono nella colonna *Docente* del registro (es. `ROSSI MARIO` → cognome `ROSSI`, nome `MARIO`). Maiuscole, accenti e apostrofi non contano. Servono a riconoscere le tue righe: **senza, Firma e Appello restano disattivati** e i loro pulsanti non compaiono nel registro. Se arrivi da una versione precedente, il vecchio campo unico viene diviso da solo: controlla che la divisione sia giusta.
3. **Entro con**: *SPID* oppure *CIE*. Nel riquadro subito sotto (la freccetta indica il metodo scelto) c'è l'opzione di quel metodo:
   - con *SPID*, **Provider SPID**: lo stesso che scegli nella pagina del Ministero (Poste ID, Aruba ID, InfoCert ID, …). Con *"Scelgo ogni volta"* l'estensione apre l'elenco dei provider e lascia scegliere a te;
   - con *CIE*, l'interruttore **Clicca in automatico sul tasto "Prosegui" una volta autenticati con CIE** (acceso in modo predefinito): vedi [Accesso automatico con SPID o CIE](#accesso-automatico-con-spid-o-cie).
4. **Accesso automatico**: con l'opzione attiva l'accesso parte appena si apre la pagina di accesso di Argo. Con l'opzione spenta parte solo quando premi l'icona.
5. **Spunta «Ricordami»** (attiva in modo predefinito): spunta la casella *Ricordami* della pagina di accesso di Argo. Senza, dopo circa un'ora Argo chiede di nuovo SPID o CIE; con *Ricordami* rinnova l'accesso da solo. **Spegnila su un computer usato anche da altri**, per esempio il PC dell'aula.

## Uso quotidiano

- **Per entrare nel registro**, premi l'icona dell'estensione da qualsiasi scheda. Si apre Argo, l'estensione fa tutti i passaggi e tu confermi l'accesso sull'app del provider (o con la CIE). Se il registro è già aperto, l'estensione ti porta a quella scheda; se la sessione è scaduta, rifà l'accesso.
- **Dentro il registro**, nella barra in alto, a sinistra del pulsante di aiuto (il punto interrogativo), trovi tre pulsanti rotondi: **Firma ora** (matita), **Appello** (casella con la spunta) e **Apri file** dei [Messaggi Bacheca](#file-dei-messaggi-bacheca) (foglio con una freccia). Passando sopra con il mouse compare la scritta di cosa fanno:

<img src="docs/img/pulsanti-barra.png" alt="I pulsanti Firma ora, Appello e Apri file nella barra di DidUP, accanto al pulsante di aiuto" width="580">

- **La prima volta** che apri il registro, una guida con lo sfondo scuro ti mostra i pulsanti e spiega cosa fanno. Poi non ricompare, a meno che tu non la riattivi dalle impostazioni:

<img src="docs/img/guida-pulsanti.png" alt="La guida della prima volta sui pulsanti" width="580">

- **L'icona dell'estensione**, quando sei già nel registro e la sessione è valida, apre le **Impostazioni**.
- **Se la sessione scade**, l'estensione ricarica il registro appena smetti di usarlo; nel registro compare anche un avviso con **Ricarica ora**.

## Guida alle funzionalità

### Accesso automatico con SPID o CIE

Quando premi l'icona fuori dal registro, l'estensione:

1. apre `https://www.portaleargo.it/voti/`;
2. nella pagina di Argo inserisce il **codice scuola**, spunta **Ricordami** (se l'opzione è attiva) e preme **SPID - CIE - EIDAS**;
3. nella pagina del Ministero (`eid.istruzione.it`) sceglie il **tuo provider SPID** oppure **Entra con CIE**;
4. con la **CIE**, dopo che hai inquadrato il QR code con l'app CieID, nella pagina del Ministero dell'Interno (`idserver.servizicie.interno.gov.it/idp/profile/SAML2/POST/SSO?execution=…`) preme **Prosegui**. Lo fa solo se in *Impostazioni → Scuola e accesso* c'è *Entro con CIE* con l'interruttore **Clicca in automatico sul tasto "Prosegui"…** acceso, se l'accesso è partito da Argo da meno di 10 minuti e se la richiesta è per il Ministero dell'Istruzione; una volta sola per pagina, e mai su *Annulla*;
5. se dopo SPID hai **più profili Argo**, sceglie quello del tuo codice scuola.

A te resta l'autenticazione sull'app del provider o con la CIE. *Ricordami* viene spuntato anche quando premi tu **SPID - CIE - EIDAS**.

Se l'accesso non va a buon fine o lo annulli, per 90 secondi l'estensione non riparte da sola, per non ripetere i tentativi all'infinito. In quel caso compare un avviso con il pulsante **Riprova**.

### Firma ora

Con il pulsante **Firma ora**, da qualsiasi schermata del registro, l'estensione:

1. clicca **Home** nel menu a sinistra e legge le tue lezioni di oggi;
2. legge gli **orari**. La Home e il planning di DidUP non li mostrano più: ci sono solo nel **giornale di classe**, sotto l'icona di ogni ora (es. *08:50-09:40*), e ogni classe può avere i suoi. L'estensione entra nel giornale delle tue classi, una alla volta, finché non trova la lezione in corso: comincia da quella che, con gli orari già letti, è più vicina all'ora attuale. Gli orari letti restano in memoria nella scheda **fino a fine giornata**, così la volta dopo entra subito nella classe giusta. Se il giornale non scrive l'orario di un'ora (DidUP lo mostra solo per le ore configurate dalla scuola, spesso non dalla 7ª in su), l'estensione lo **stima** e lo dice nei passi: usa la stessa ora di un'altra tua classe con gli stessi orari, altrimenti le ore vicine della classe (per esempio la 7ª subito dopo la 6ª, con la stessa durata);
3. sceglie la lezione **in corso**. Se non c'è, sceglie la **prossima più vicina**; se non ce ne sono più, l'**ultima passata non ancora firmata**;
4. entra nel registro di quella classe e, **prima di firmare, controlla l'orario nel giornale di quella classe**: se la fascia dell'ora non contiene l'ora attuale, ti chiede il permesso (vedi sotto);
5. cerca la **tua riga** di quell'ora e clicca la sua icona arancione **"da firmare"**. Firma anche le altre tue ore consecutive nella stessa classe (es. 2ª e 3ª ora).

Se gli orari del giornale sono cambiati rispetto a quelli letti prima nella giornata, l'estensione lo scrive in giallo e rifà la scelta con quelli nuovi.

**Classi articolate e compresenze.** Nella stessa ora possono esserci più righe, una per docente. L'estensione firma solo la riga che è tua e ignora quelle dei colleghi, anche se sono già firmate. La riconosce, in quest'ordine:
- dai dati di DidUP (il docente collegato);
- dall'icona, che DidUP disegna con la stessa regola: quella arancione *da firmare* c'è solo sulle tue righe, mentre su quelle dei colleghi c'è scritto *«… un altro docente»*;
- solo se DidUP non dice nulla, dal **cognome** e dal **nome** scritti nelle Impostazioni, confrontati con la colonna *Docente* (Argo scrive `COGNOME NOME`; l'estensione accetta anche `NOME COGNOME`, i secondi nomi e i cognomi composti).

Cognome e nome non possono mai escludere una riga che DidUP indica come tua: fino alla 1.2.1 succedeva, e bastava averli scritti in modo diverso da Argo perché *Firma ora* non trovasse la riga.

Se la Home mostra l'ora in corso come già firmata, l'estensione controlla nel registro che la firma sia davvero tua. Se non lo è, firma la tua riga. I passi indicano di chi è ogni riga:

<img src="docs/img/pannello-firma.png" alt="Passi di Firma ora in una classe articolata" width="560">

**Quando ti chiede il permesso.** Se la fascia oraria dell'ora da firmare, letta nel giornale di quella classe (o stimata, se il giornale non la scrive), **contiene l'ora attuale**, la firma subito. Altrimenti, per esempio per la prossima lezione mentre sei in intervallo, ti chiede prima se procedere:

<img src="docs/img/pannello-domanda.png" alt="Richiesta di permesso per firmare un'ora non in corso" width="560">

- Con **Firma lo stesso** la firma viene fatta.
- Con **Non firmare** l'estensione non tocca nulla.
- Se in un blocco di ore consecutive solo una è in corso, puoi scegliere di firmare solo quella.
- Se chiudi il pannello senza rispondere (con la × o con un clic fuori dal pannello), vale come **Non firmare**. Senza risposta, dopo 2 minuti non firma.

**Cosa non fa mai:**
- non clicca mai su un'ora **già firmata**, perché in DidUP quel clic serve a togliere la firma;
- se stai modificando una lezione, non clicca *Home*, così non perdi il testo che stai scrivendo.

Sotto i pulsanti si apre un pannello che mostra passo per passo cosa è stato cliccato e perché è stata scelta quella lezione. Si chiude con la × o con un clic in qualsiasi punto fuori dal pannello.

### Firma ore di oggi

In **Impostazioni → Funzioni nel registro**, nella riga della firma, puoi scegliere che cosa fa il pulsante: **Firma ora** (come descritto sopra) oppure **Firma ore di oggi**. Il pulsante resta uno solo: cambia la scritta che compare al passaggio del mouse.

Con *Firma ore di oggi* l'estensione:

1. apre il **Planning Settimanale** dal menu a sinistra (*Registro → Planning Settimanale*) e trova la **colonna di oggi** dalla data scritta in cima;
2. ti mostra l'**elenco delle ore non ancora firmate** di oggi (es. *3A 1ª, 2ª · 4B 3ª · 5C 5ª*) e chiede una sola conferma: con **Non firmare**, o chiudendo il pannello, non tocca nulla;
3. per ogni ora clicca nel planning l'icona arancione *da firmare* della colonna di oggi, come faresti tu: DidUP firma la lezione e apre il giornale di classe, dove l'estensione controlla che la **tua** riga risulti firmata (se DidUP ha solo aperto il giornale, la firma da lì con le regole di *Firma ora*). Poi torna al planning per l'ora successiva. Non clicca mai un'icona già firmata, né le ore degli altri giorni;
4. finito il giro **torna alla Home** di DidUP (solo *Firma ore di oggi*: *Firma ora* resta nel registro della classe);
5. riepiloga le ore firmate. Se un'ora non si può firmare (per esempio nel giornale è assegnata a un collega) la salta, firma le altre e ti dice quale resta da firmare a mano.

Tieni presente che firma anche le ore non ancora iniziate: usala se nella tua scuola è permesso firmare in anticipo.

### Appello

Il pulsante **Appello** clicca *Home* e sceglie la lezione più coerente con l'ora attuale. Per primo cerca quella **in corso**. Se non c'è, prende quella che **inizia entro 15 minuti**, poi quella **appena finita**, infine la prossima. Poi entra nel registro di quella classe e apre l'appello.

DidUP attiva il pulsante *Appello* solo quando l'ora è firmata da te, a meno che tu sia coordinatore o docente della classe. Se il pulsante è disattivato, l'estensione lo spiega:

<img src="docs/img/pannello-errore.png" alt="Messaggio di errore esplicito" width="560">

Quando qualcosa non va, il passo in **rosso** dice esattamente cosa è stato cliccato e cosa non è stato trovato. Copialo se devi chiedere aiuto.

### File dei Messaggi Bacheca

In DidUP, per confermare la **presa visione** di un messaggio con allegati bisogna prima aprire almeno un suo file. Quando i messaggi sono tanti e molti non ti riguardano direttamente, aprirli uno per uno richiede tempo. Per questo, nella barra in alto del registro, **a destra di *Appello***, l'estensione aggiunge il pulsante rotondo **Apri file** (un foglio con una freccia). Funziona da qualsiasi schermata del registro. Passando sopra con il mouse compare la scritta *«Apri file per messaggi per i quali non è ancora stata fatta la presa visione»*.

<img src="docs/img/bacheca-pulsante.png" alt="Il pulsante Apri file nella barra di DidUP, a destra di Appello" width="580">

Quando lo premi, l'estensione:

1. va nei **Messaggi Bacheca** cliccando nel menu a sinistra **Bacheca → Messaggi da leggere** (se il gruppo *Bacheca* è chiuso, prima lo apre; se sei già in quella schermata, ci resta). Non lo fa se stai modificando una lezione, per non farti perdere il testo;
2. aspetta che DidUP carichi l'elenco e cerca i messaggi con la presa visione **ancora da fare**, cioè con l'occhio **rosso** nella colonna *PRESA VISIONE* (non quelli con l'occhio verde, già confermati, né quelli senza presa visione);
3. ti mostra l'elenco e chiede conferma (**Apri i file** / **Annulla**);
4. per ogni messaggio clicca l'icona della colonna **File**, nell'elenco degli allegati clicca il **primo file** e torna ai Messaggi Bacheca con **Indietro**. Il file si apre in una **nuova scheda in secondo piano**, così resti sul registro;
5. salta i messaggi senza file (la presa visione si può fare subito) e quelli di cui hai già aperto un file; se non c'è niente da aprire te lo dice;
6. alla fine resta nei Messaggi Bacheca e ti ricorda di fare la presa visione.

**Bacheca della classe.** Se premi **Apri file** mentre sei nella bacheca di una classe (*Messaggi bacheca da leggere in classe*, che si apre dal pulsante *Messaggi da leggere in classe* del giornale di classe o della Home), l'estensione **resta lì** e non va nei Messaggi Bacheca della scuola: apre il primo file di ogni messaggio con la lettura in classe ancora da confermare (occhio rosso nella colonna *LETTURA IN CLASSE*), con gli stessi passi. Anche la **conferma della lettura in classe la fai sempre tu**: l'estensione non clicca mai quella colonna. Se hai aperto la bacheca dalla Home, DidUP non mostra la colonna: per confermare apri la bacheca dal giornale di classe.

<img src="docs/img/bacheca-pannello.png" alt="I passi di Apri file: menu Bacheca, Messaggi da leggere, primo file di ogni messaggio" width="760">

> **La presa visione la fai sempre tu.** L'estensione non clicca mai l'occhio della colonna *PRESA VISIONE* e non conferma niente al posto tuo: apre soltanto i file, così per ogni messaggio ti resta un clic sull'occhio rosso. Confermare la presa visione vuol dire dichiarare di aver preso conoscenza del messaggio: prima leggi i messaggi e i file che ti riguardano. È scritto anche nelle [avvertenze d'uso](#avvertenze-duso) (punto 4), che accetti per usare l'estensione.

DidUP ricorda che hai aperto il file solo finché non ricarichi la pagina: se nel frattempo il registro si ricarica (per esempio per il [mantenimento della sessione](#mantenimento-della-sessione), dopo 10 minuti senza usarlo), premi di nuovo **Apri file** prima di fare la presa visione. Se i file sono documenti da scaricare (non PDF), Chrome li scarica invece di aprirli.

### Scegliere le funzioni e rivedere la guida

Nelle **Impostazioni → Funzioni nel registro** scegli quali funzioni l'estensione aggiunge al registro: la **firma**, l'**Appello**, **Argomenti e compiti** e **Apri file dei messaggi (Bacheca)**. Quelle spente spariscono subito, anche dal registro già aperto; se spegni firma, Appello e Apri file, nella barra di DidUP non resta nessun pulsante. Nella riga della firma scegli anche la modalità: **Firma ora** oppure [**Firma ore di oggi**](#firma-ore-di-oggi).

Firma e Appello richiedono **cognome e nome del docente** (*Scuola e accesso*): finché mancano, i due interruttori sono bloccati e un avviso lo ricorda. *Apri file* non ne ha bisogno.

Nella stessa sezione ci sono le caselle della **guida**: una per tutti i pulsanti della barra, una per *Argomenti e compiti*, una per il solo pulsante *Apri file* (chi aveva già visto la guida dei pulsanti la vede una volta dopo l'aggiornamento). Dopo che la guida è stata mostrata la casella si spegne da sola; spuntala per rivederla la prossima volta.

<img src="docs/img/impostazioni-funzioni.png" alt="Impostazioni: funzioni nel registro e guida" width="760">

### Aspetto e posizione dei pulsanti

Nelle **Impostazioni → Aspetto dei pulsanti** scegli:
- **dove** stanno i pulsanti nella barra: *a destra* (accanto al pulsante di aiuto, predefinito), *al centro* oppure *a sinistra* (dopo il logo di didUP). Stanno sempre a sinistra del pulsante di aiuto, in uno spazio libero della barra: non coprono gli elementi di DidUP, neanche se Argo ne cambia la disposizione;
- **lo stile**: *Simil Argo* (predefinito: bianco con il bordo arancione, come il pulsante di aiuto di DidUP), *Evidenziato* (viola, si vede subito che è un pulsante dell'estensione), *Alto contrasto*, *Seppia*, *Chiaro* oppure *Scuro*.

L'anteprima accanto mostra subito il risultato. Lo stesso stile vale anche per il pulsante *Argomenti e compiti*. Le modifiche si vedono subito nel registro aperto, senza ricaricare la pagina.

<img src="docs/img/impostazioni-pulsanti.png" alt="Impostazioni: aspetto dei pulsanti" width="760">

### Argomenti e compiti

Nelle **Impostazioni → Discipline, argomenti e compiti** crei le tue discipline. Per ognuna ci sono due elenchi separati, ciascuno nella sua scheda:
- **Argomenti**: quello che fai a lezione, va in *Attività svolta*;
- **Compiti**: quello che assegni, va in *Compiti*.

Sotto il nome di ogni disciplina vedi quante voci ha, per esempio *4 argomenti · 3 compiti*. Entrambi gli elenchi funzionano allo stesso modo:
- trascina la maniglia ⠿ o usa le frecce per ordinare le voci;
- fai doppio clic su una voce per modificarla;
- **Ordina A→Z** le mette in ordine alfabetico;
- puoi incollare più voci insieme, una per riga.

<img src="docs/img/impostazioni-argomenti.png" alt="Discipline: la scheda Argomenti" width="760">

<img src="docs/img/impostazioni-compiti.png" alt="Discipline: la scheda Compiti" width="760">

Nel registro, quando **modifichi una lezione**, a destra sulla riga del titolo *Registro di classe · Docenti ed alunni* compare il pulsante **Argomenti e compiti**. Nel pannello scegli la disciplina; sotto ci sono le schede **Argomenti** e **Compiti**, con il numero di voci:
- un clic su un **argomento** lo inserisce in **Attività svolta**;
- un clic su un **compito** lo inserisce in **Compiti**, nella scheda dei compiti aperta.

In entrambi i casi va a capo come fa il pulsante "Argomenti" di Argo, e il testo viene salvato come se l'avessi scritto tu.

<img src="docs/img/argomenti-registro.png" alt="Il pannello con gli argomenti" width="760">

<img src="docs/img/compiti-registro.png" alt="Il pannello con i compiti" width="760">

- **Disciplina proposta.** Viene scelta in base alla materia della lezione, anche se l'hai chiamata con una sigla (es. *TPSIT*). Il pannello si riapre sull'ultima scheda che hai usato.
- **Ricerca.** Il campo *Cerca* filtra l'elenco; con *Invio* inserisce il primo risultato.
- **Limite di 500 caratteri.** Se la voce farebbe superare il limite di DidUP, oppure se la casella è bloccata, viene copiata negli appunti e ti viene detto perché.
- **La prima volta** una guida spiega a cosa serve il pulsante:

<img src="docs/img/guida-argomenti.png" alt="La guida della prima volta su Argomenti e compiti" width="760">

### Mantenimento della sessione

<img src="docs/img/impostazioni-sessione.png" alt="Impostazioni della sessione" width="760">

DidUP usa due credenziali:
- un **token di accesso**, che dura circa un'ora. DidUP lo rinnova da solo, ma Argo lo permette solo se all'accesso hai spuntato **«Ricordami»**: per questo l'estensione la spunta per te (vedi [Prima configurazione](#prima-configurazione));
- una **sessione sul server**, che si chiude se non riceve richieste.

L'estensione tiene viva la sessione con **un solo meccanismo**, senza nulla da scegliere: quando non usi il registro da **10 minuti**, **ricarica la pagina**, come se premessi il tasto Ricarica del browser. Funziona anche se il registro è in una scheda in secondo piano o in un'altra finestra.

- **Mentre lavori non ricarica mai.** Ogni clic, tasto, movimento del mouse o cambio di schermata fa ripartire il conteggio, e così ogni ricarica, tua o automatica.
- **Non ricarica se è aperta una finestra di DidUP**, per esempio la modifica di una lezione, per non farti perdere quello che stai scrivendo.
- **Se la sessione è già scaduta**, ricarica il registro dopo un minuto in cui non lo usi. Con *Ricordami* Argo ti fa rientrare da solo; senza, ti chiede di nuovo SPID o CIE.
- **Impara dalla sessione.** Ogni scadenza viene annotata nelle impostazioni, con quanto era durata e perché. Se il server chiude la sessione prima dei 10 minuti, la ricarica viene anticipata.

La riga di stato sotto l'interruttore indica l'ultimo controllo, quando ci sarà la prossima ricarica, l'ultima ricarica automatica e fino a quando vale il token di accesso.

### Esporta / importa

<img src="docs/img/impostazioni-backup.png" alt="Esporta e importa" width="760">

**Esporta impostazioni** salva tutto in un file `.json`: codice scuola, accesso, sessione, funzioni e aspetto dei pulsanti, discipline con argomenti e compiti. Ti serve per fare un backup o per passare le impostazioni su un altro computer. Quando **importi**, puoi scegliere se **sostituire** tutto oppure solo **aggiungere** argomenti e compiti a quelli che hai già.

## Versione e informazioni

In cima alle **Impostazioni**, accanto al nome, c'è la **versione** installata (es. `v1.4.8`). Ti serve quando chiedi aiuto o devi controllare di avere l'ultima versione: confrontala con quella dell'[ultima release](https://github.com/madxit/argo_didup_booster/releases/latest). Il pulsante **GitHub** in alto a destra (e il link in fondo alla pagina) apre il progetto, dove trovi gli aggiornamenti e puoi segnalare un problema.

## Aggiornare l'estensione

1. Scarica ed estrai **`argo_didup_booster-X.Y.Z.zip`** dall'[ultima release](https://github.com/madxit/argo_didup_booster/releases/latest), come al momento dell'installazione. Poi copia **il contenuto** della cartella estratta nella **stessa cartella** usata per l'installazione (`argo_didup_booster`), sostituendo i file. Non caricare la nuova cartella come seconda estensione: le impostazioni non la seguirebbero.
2. Premi l'icona dell'estensione oppure apri le Impostazioni. L'estensione si accorge che i file sono cambiati e **si ricarica da sola**, poi prosegue con quello che stavi facendo. Nelle schede del registro già aperte i nuovi pulsanti compaiono da soli; se non li vedi, ricarica la pagina.
3. Se non succede, vai su `chrome://extensions` e premi **Ricarica** (la freccia circolare) su *Argo DidUP Booster*.
4. Se il testo delle [avvertenze d'uso](#avvertenze-duso) è cambiato (è il caso del passaggio dalla 1.3 alla **1.4**), le Impostazioni te le mostrano di nuovo e l'estensione resta ferma finché non le riaccetti: vedi [Aggiornare dalla 1.3 alla 1.4](#aggiornare-dalla-13-alla-14-avvertenze-da-riaccettare).

## Disinstallare l'estensione

Se non ti serve più, o se non accetti le [avvertenze d'uso](#avvertenze-duso):

1. fai clic con il **tasto destro sull'icona** di Argo DidUP Booster nella barra di Chrome (se non la vedi, apri prima il menu a forma di puzzle), scegli **Rimuovi da Chrome…** e conferma con **Rimuovi**;
2. oppure apri `chrome://extensions` (menu ⋮ → *Estensioni* → *Gestisci estensioni*), cerca *Argo DidUP Booster* e premi **Rimuovi**;
3. se non hai accettato le avvertenze, nelle Impostazioni trovi anche il pulsante **Disinstalla ora…** (Chrome chiede conferma).

Con la disinstallazione Chrome cancella le impostazioni dell'estensione: se vuoi conservarle, prima esportale (*Impostazioni → Esporta / Importa*). Dopo puoi eliminare anche la cartella `argo_didup_booster`.

## Problemi frequenti

| Problema | Cosa fare |
|---|---|
| L'icona ha un punto esclamativo e si aprono sempre le Impostazioni | Non hai ancora accettato le [avvertenze d'uso](#avvertenze-duso) (oppure manca il codice scuola). Leggile e accettale: fino ad allora l'estensione non fa nulla. |
| Dopo l'aggiornamento sono spariti i pulsanti e l'accesso automatico | Le [avvertenze d'uso](#avvertenze-duso) vanno accettate (dalla 1.3.0) e di nuovo dopo l'aggiornamento dalla 1.3 alla 1.4, che ha un testo nuovo sulla presa visione della Bacheca: apri le Impostazioni con un clic sull'icona e [riaccettale](#aggiornare-dalla-13-alla-14-avvertenze-da-riaccettare). |
| Al clic sull'icona non succede nulla | Vai su `chrome://extensions` e premi **Ricarica** sull'estensione. Controlla che la *Modalità sviluppatore* sia attiva. |
| Si aprono le Impostazioni invece di Argo | Manca il **codice scuola**: inseriscilo. |
| Nella pagina del Ministero non viene scelto il provider | Controlla di aver scelto il **Provider SPID** nelle Impostazioni. Con *"Scelgo ogni volta"* l'elenco viene aperto e scegli tu. |
| «Accesso automatico in pausa» | L'ultimo tentativo non è andato a buon fine: premi **Riprova** o l'icona. |
| *Firma ora* dice che non trova la tua riga | Il passo in rosso elenca chi c'è nelle righe di quell'ora e cosa indica DidUP. Se l'ora è assegnata a un collega, è una supplenza o non è nel tuo orario, DidUP non mostra l'icona arancione e va firmata a mano. Se la riga è tua ma DidUP non lo indica, controlla **Cognome** e **Nome** nelle Impostazioni (come nella colonna *Docente*). Se non torna, [segnalalo](https://github.com/madxit/argo_didup_booster/issues) copiando il testo del passo in rosso. |
| *Firma ora* ha scelto un'ora che non è in corso | Ti chiede sempre conferma: rispondi **Non firmare** se non è quella giusta. Controlla anche che l'ora del computer sia corretta. I passi dicono gli orari letti nel giornale di ogni classe e quelli stimati (ore senza orario nel giornale). Se non c'è nessun orario da cui partire, l'estensione sceglie in base al numero dell'ora e chiede sempre prima di firmare. |
| *Firma ora* entra in più classi prima di firmare | La Home non mostra gli orari: l'estensione li legge nel giornale di ogni classe finché non trova la lezione in corso. Lo fa una volta al giorno per scheda; le volte successive entra subito nella classe giusta. |
| *Firma ore di oggi* non trova la colonna di oggi | Apri tu il *Planning Settimanale* e controlla che mostri la settimana corrente; se il passo in rosso elenca giorni diversi da quelli che vedi, [segnalalo](https://github.com/madxit/argo_didup_booster/issues). |
| «Il pulsante Appello è disattivato» | In DidUP l'appello si apre dopo aver firmato l'ora: usa prima **Firma ora**. |
| Dopo circa un'ora Argo chiede di nuovo SPID o CIE | Controlla che in *Impostazioni → Scuola e accesso* sia attiva **Spunta «Ricordami»** e rifai l'accesso una volta: da lì in poi Argo rinnova l'accesso da solo. La riga di stato in *Impostazioni → Sessione* dice quando e perché la sessione è scaduta. |
| Il registro si è ricaricato da solo | È il mantenimento della sessione: succede solo dopo 10 minuti senza usarlo e mai con una finestra di DidUP aperta. Puoi spegnerlo in *Impostazioni → Sessione*. |
| Non vedo i pulsanti Firma e Appello | Controlla di aver scritto **Cognome** e **Nome** in *Impostazioni → Scuola e accesso*: senza, restano disattivati. Poi controlla che siano attivi in *Impostazioni → Funzioni nel registro*. Compaiono nella barra in alto del registro dopo l'accesso; se la barra è nascosta (schermata ingrandita) stanno in basso a destra. Prova a cambiare posizione o a ricaricare la pagina. |
| Il pulsante *Apri file* non compare | Controlla che *Apri file dei messaggi (Bacheca)* sia attivo in *Impostazioni → Funzioni nel registro*. Sta nella **barra in alto**, a destra di *Appello*, in tutte le schermate del registro (anche senza cognome e nome del docente). Nelle schermate senza la barra (per esempio a tutto schermo) i pulsanti stanno in basso a destra. |
| *Apri file* dice che non trova «Messaggi da leggere» o la tabella | Apri tu i Messaggi Bacheca dal menu a sinistra (*Bacheca → Messaggi da leggere*) e premi di nuovo il pulsante: se sei già in quella schermata, l'estensione non usa il menu. Se succede sempre, [segnalalo](https://github.com/madxit/argo_didup_booster/issues) copiando il passo in rosso. |
| La presa visione non viene accettata dopo aver aperto i file | Se nel frattempo la pagina del registro si è ricaricata, DidUP non ricorda più i file aperti: premi di nuovo *Apri file*, poi fai la presa visione. |
| Con la CIE l'estensione non preme «Prosegui» | Controlla in *Impostazioni → Scuola e accesso* di avere *Entro con CIE* e l'interruttore *Clicca in automatico sul tasto "Prosegui"…* acceso. L'estensione lo preme solo se l'accesso è partito da Argo da meno di 10 minuti. |
| Il pulsante «Argomenti e compiti» non compare | Controlla che sia attivo in *Impostazioni → Funzioni nel registro*. Compare solo nella schermata di **modifica** di una lezione, a destra sulla riga di *Registro di classe · Docenti ed alunni*. |
| Voglio rivedere la guida | Spunta la casella della guida in *Impostazioni → Funzioni nel registro*. |
| Un passo in rosso nel pannello | Leggi cosa non è stato trovato e controlla di essere nel registro DidUP. Se DidUP è cambiato, segnala il messaggio su [GitHub](https://github.com/madxit/argo_didup_booster/issues). |

## Privacy e permessi

- **Dove restano i dati.** Impostazioni, discipline, argomenti e compiti restano **solo nel tuo browser** (memoria locale di Chrome). L'estensione non usa server propri e non invia dati a terzi.
- **Niente password.** L'estensione **non legge e non salva** password o credenziali SPID/CIE: l'autenticazione la fai sempre tu sull'app del provider o con la CIE.
- **Uso del registro.** Per il mantenimento della sessione l'estensione annota solo **l'ora** dell'ultimo clic, tasto o movimento del mouse nella pagina del registro, non cosa hai cliccato o scritto. L'informazione resta nella pagina.
- **Su quali siti lavora.** Agisce solo su `portaleargo.it`, su `eid.istruzione.it` (la pagina di accesso del Ministero) e, per il tasto *Prosegui* della CIE, su `idserver.servizicie.interno.gov.it` (pagine della CIE).
- **File della Bacheca.** Gli indirizzi dei file li fornisce DidUP; l'estensione li apre in una nuova scheda senza leggerli né salvarli.
- **Permessi richiesti:**
  - `storage` per salvare le impostazioni;
  - `scripting` e `activeTab` per Firma, Appello e il controllo della sessione nella scheda del registro (le nuove schede dei file della Bacheca non richiedono permessi aggiuntivi);
  - `alarms` per il controllo della sessione ogni minuto;
  - `clipboardWrite` per copiare un argomento o un compito negli appunti quando non può essere inserito.

## Per chi sviluppa

- **Struttura e funzionamento.** Sono descritti in [`CLAUDE.md`](CLAUDE.md).
- **Test.** Servono Node.js 20+ e Google Chrome. Si lanciano con `node tests/run-all.mjs`; con `--reali` provano anche l'accesso sulle pagine vere di Argo e del Ministero, fermandosi alla pagina del provider e senza credenziali.
- **Immagini di questa guida.** Si rigenerano con `node tests/screenshots.mjs`.
- **Versione.** A ogni modifica aumenta `version` in `manifest.json` (numerazione `MAJOR.MINOR.PATCH`, partita da 1.0.0): è così che l'estensione già installata si accorge dell'aggiornamento e si ricarica.
- **Rilascio.** Il workflow [`.github/workflows/release.yml`](.github/workflows/release.yml) parte quando si pubblica un tag `Release-X.Y.Z` (quello di git flow; vanno bene anche `vX.Y.Z` e `X.Y.Z`) oppure a mano da *Actions → Rilascio → Run workflow*. Controlla che il tag corrisponda a `version` del manifest, toglie `tests/`, `docs/img/`, i file `.md` e i file di sviluppo, crea `argo_didup_booster-X.Y.Z.zip` con dentro la cartella `argo_didup_booster` e lo allega alla release del tag (la crea se non esiste).
