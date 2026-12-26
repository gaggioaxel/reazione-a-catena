# Reazione a catena

Gioco di parole a squadre, con un presentatore e una sala d'attesa. Ognuno gioca dal proprio telefono, senza account: basta il link o il codice della sala. Non si chiedono nomi: ogni telefono ha un identificativo anonimo interno e a schermo compaiono solo i ruoli.

**Gioca:** https://gaggioaxel.github.io/reazione-a-catena/

Ogni gioco ha la sua pagina e le sue sale: [Le parole mancanti](https://gaggioaxel.github.io/reazione-a-catena/parole-mancanti/) e [L'intesa vincente](https://gaggioaxel.github.io/reazione-a-catena/intesa-vincente/).

## I giochi

- **Le parole mancanti.** Il presentatore scrive un testo (o carica un file txt) con le parole da scoprire in maiuscolo tra asterischi, `*SVEGLIA*`, e lo legge. Chi si prenota per primo dice la parola: se è giusta viene rivelata e la squadra fa un punto, altrimenti si riapre la prenotazione. Una lettera esce ogni 3 secondi dall'ultima, oppure dopo 3 errori di fila: vale quello che arriva prima. Il conto parte quando il presentatore dà il via e si ferma mentre qualcuno risponde.
- **L'intesa vincente.** Due Scambisti vedono la parola e quelle proibite, l'Intenditore ha solo il tasto «Prenota», che ferma il tempo. Il presentatore giudica e riavvia: solo allora compare la parola successiva.

Le parole si scrivono una per riga: `Ombrello: pioggia, bagnare, aprire`.

Nelle Parole mancanti il presentatore decide quanti giocatori per squadra, poi ognuno sceglie il posto; si parte solo a squadre pari. Nell'Intesa i posti sono sempre 3 contro 3.

Le squadre prendono a caso una coppia di rivali; il presentatore può scrivere altri nomi o cambiare l'elenco delle coppie.

## Cambiare i valori di partenza

Stanno tutti in [`default.json`](default.json): si modifica da GitHub con la matita e il sito si aggiorna in un paio di minuti.

| Voce | Cosa fa |
|---|---|
| `paroleMancanti.testo` | Il testo, con le parole da scoprire tra asterischi: `*SVEGLIA*`. A capo: `\n`, oppure un elenco di righe `["riga 1", "riga 2"]` |
| `paroleMancanti.secondiPerLettera` | Ogni quanti secondi esce una lettera |
| `paroleMancanti.erroriPerLettera` | Dopo quanti errori di fila esce una lettera |
| `intesaVincente.secondi` | Durata del turno |
| `intesaVincente.puntiPersiSeSbaglia` | Punti persi per errore o parola proibita (0 = nessuno) |
| `intesaVincente.passi` | Quanti «passo» per turno |
| `intesaVincente.parole` | Le parole con le relative proibite |
| `squadreRivali` | Le coppie di nomi da estrarre a caso |

I testi cambiati dal gioco restano nel browser di chi li ha cambiati e valgono al posto di quelli del file, finché non si tocca «Rimetti».

## Com'è fatto

Pagina statica senza build (GitHub Pages) più Firebase Realtime Database con accesso anonimo. Le regole in `database.rules.json` fanno sì che vinca una sola prenotazione, che la parola segreta la leggano solo presentatore e Scambisti e che i punti li cambi solo il presentatore. I valori in `config.js` sono pubblici per natura.

In locale: `firebase emulators:start --project demo-catena`, poi `python3 -m http.server 8123` e apri `http://localhost:8123/parole-mancanti/?emu`.

Per pubblicare le regole: `firebase deploy --only database,auth`.

È un gioco amatoriale, senza legami con il programma televisivo.
