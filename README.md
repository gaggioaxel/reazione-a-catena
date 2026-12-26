# Reazione a catena

Gioco di parole a squadre, con un presentatore e una sala d'attesa. Ognuno gioca dal proprio telefono, senza account: bastano un nome e il codice della sala.

**Gioca:** https://gaggioaxel.github.io/reazione-a-catena/

## I giochi

- **Le parole mancanti.** Il presentatore scrive un testo (o carica un file txt) con le parole da scoprire in maiuscolo tra asterischi, `*SVEGLIA*`, e lo legge. Chi si prenota per primo dice la parola: se è giusta viene rivelata e la squadra fa un punto, altrimenti si riapre la prenotazione. Una lettera esce ogni 3 secondi dall'ultima, oppure dopo 3 errori di fila: vale quello che arriva prima. Il conto parte quando il presentatore dà il via e si ferma mentre qualcuno risponde.
- **L'intesa vincente.** Due Scambisti vedono la parola e quelle proibite, l'Intenditore ha solo il tasto «Prenota», che ferma il tempo. Il presentatore giudica e riavvia: solo allora compare la parola successiva.

Le parole si scrivono una per riga: `Ombrello: pioggia, bagnare, aprire`.

## Com'è fatto

Pagina statica senza build (GitHub Pages) più Firebase Realtime Database con accesso anonimo. Le regole in `database.rules.json` fanno sì che vinca una sola prenotazione, che la parola segreta la leggano solo presentatore e Scambisti e che i punti li cambi solo il presentatore. I valori in `config.js` sono pubblici per natura.

In locale: `firebase emulators:start --project demo-catena`, poi `python3 -m http.server 8123` e apri `http://localhost:8123/?emu`.

Per pubblicare le regole: `firebase deploy --only database,auth`.

È un gioco amatoriale, senza legami con il programma televisivo.
