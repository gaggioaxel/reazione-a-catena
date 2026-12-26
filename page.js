// Le schermate comuni ai due giochi.
export const NAMES = { story: 'Le parole mancanti', intesa: "L'intesa vincente" };
export const DIRS = { story: 'parole-mancanti', intesa: 'intesa-vincente' };
export const page = game => `<div id="net" role="status" hidden>Connessione persa, provo a ricollegarmi…</div>

<main id="home" hidden>
  <svg id="chain" viewBox="0 0 400 190" role="img" aria-label="Una catena di anelli colorati">
    <g fill="none" stroke-width="22">
      <g stroke="#1d1442"><rect x="-52" y="60" width="130" height="70" rx="35" transform="rotate(-14 13 95)"/><rect x="142" y="60" width="130" height="70" rx="35" transform="rotate(-14 207 95)"/><rect x="336" y="60" width="130" height="70" rx="35" transform="rotate(-14 401 95)"/></g>
      <rect x="46" y="60" width="130" height="70" rx="35" stroke="#e8321f" transform="rotate(16 111 95)"/>
      <rect x="240" y="60" width="130" height="70" rx="35" stroke="#1f4fe0" transform="rotate(16 305 95)"/>
    </g>
    <g fill="#fff"><path d="m200 4 6 15 15 6-15 6-6 15-6-15-15-6 15-6zM64 146l4 10 10 4-10 4-4 10-4-10-10-4 10-4zM348 140l4 10 10 4-10 4-4 10-4-10-10-4 10-4z"/></g>
  </svg>
  <h1>${NAMES[game]}</h1>
  <p id="homeMsg" class="msg" role="alert" hidden></p>
  <form id="fJoin">
    <label>Codice della sala<input id="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD" required></label>
    <button class="go">Entra nella sala</button>
  </form>
  <div class="or">oppure</div>
  <button id="create" class="dark">Crea una sala come presentatore</button>
  <a class="btn" href="../">Tutti i giochi</a>
  <p class="note">Gioco amatoriale tra amici, senza legami con il programma televisivo.</p>
</main>

<main id="lobby" hidden>
  <header><div><span class="lab">Codice della sala</span><div id="lCode" class="big"></div></div><canvas id="qr" width="8" height="8" aria-label="Codice QR per entrare" hidden></canvas></header>
  <div class="row host"><button id="share">Copia il link</button></div>
  <div class="host names"><div class="row"><label>Nome squadra rossa<input id="nA" autocomplete="off"></label><label>Nome squadra blu<input id="nB" autocomplete="off"></label></div>
  <div class="row"><button id="reroll">Nomi a caso</button><button data-go="editTeams">Elenco delle coppie</button></div></div>
  ${game === 'story' ? `<div class="host"><p class="lead">Quanti giocatori per squadra?</p><div id="size">${[1, 2, 3, 4, 5, 6].map(n => `<button data-n="${n}">${n}</button>`).join('')}</div></div>` : ''}
  <p id="lMsg" class="lead"></p>
  <div id="teams"></div>
    <div class="host cards">
    ${game === 'story' ? `<section><h2>Le parole mancanti</h2><p id="sInfo"></p><div class="row"><button data-go="editStory">Carica o scrivi il testo</button><button class="go" id="startStory">Inizia</button></div></section>` : `<section><h2>L'intesa vincente</h2><p id="wInfo"></p><div class="row"><button data-go="editWords">Cambia le parole</button><button class="go" id="prepTurn">Prepara il turno</button></div></section>`}
  </div>
  <div class="row"><button id="zero" class="host">Azzera i punti</button><button id="leave">Esci</button></div>
</main>

<main id="editTeams" hidden>
  <h2>Coppie per i nomi a caso</h2>
  <label class="grow">Coppie di rivali da cui estrarre<textarea id="tTeams" rows="10"></textarea></label>
  <p id="pCheck" class="note" role="status"></p>
  <div class="row bar"><button id="pReset">Rimetti le coppie di partenza</button><button class="go" data-go="lobby">Fatto</button></div>
</main>

<main id="editStory" hidden>
  <h2>Le parole mancanti</h2>
  <p>Incolla il testo, scrivilo o carica un file txt. Le parole da scoprire vanno in maiuscolo tra asterischi: Non ha suonato la *SVEGLIA*.</p>
  <label class="grow">Testo<textarea id="tStory" rows="11"></textarea></label>
  <div class="row"><button id="sLoad">Carica un file txt</button><button id="wrap">Nascondi la parola selezionata</button></div>
  <input type="file" id="sFile" accept=".txt,text/plain" hidden>
  <p id="sWords" class="note" role="status"></p>
  <div class="row bar"><button id="sReset">Rimetti l'esempio</button><button class="go" data-go="lobby">Fatto</button></div>
</main>

<main id="editWords" hidden>
  <h2>Parole e parole proibite</h2>
  <p>Una per riga: prima la parola, poi due punti e le proibite separate da virgole.</p>
  <label class="grow">Elenco<textarea id="tWords" rows="14" wrap="off"></textarea></label>
  <p id="wCheck" class="note" role="status"></p>
  <div class="row bar"><button id="wReset">Rimetti quelle di partenza</button><button class="go" data-go="lobby">Fatto</button></div>
</main>

<main id="setup" hidden>
  <h2>Quale squadra gioca?</h2>
  <div id="pickTeam" class="row"></div>
  <div id="roles"></div>
  <button id="rotate">Ruota i ruoli</button>
  <div class="row"><label>Tempo<select id="secs"><option value="60">60 secondi</option><option value="90">90 secondi</option><option value="120">120 secondi</option></select></label>
  <label>Se sbaglia<select id="pen"><option value="1">Perde 1 punto</option><option value="0">Nessuna penalità</option></select></label></div>
  <p id="rMsg" class="msg" role="alert" hidden></p>
  <div class="row bar"><button data-go="lobby">Indietro</button><button class="go" id="startTurn">Vai al turno</button></div>
</main>

<main id="game" hidden>
  <div id="score"></div>
  <div id="clock" class="big" hidden></div>
  <p id="status" class="lead" role="status"></p>
  <div id="stage"></div>
  <button id="buzzer" hidden>Prenota</button>
  <div id="ctrl" class="host"></div>
</main>
`;
