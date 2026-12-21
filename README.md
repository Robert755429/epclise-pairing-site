# Eclipse — sito di pairing

Sito che genera il pairing code WhatsApp per il bot **Eclipse Anti-Nuke** e
consegna il `creds.json` direttamente nella chat "Messaggi a te stesso" del
numero che ha fatto il pairing. Il server non conserva nessuna credenziale
dopo l'invio: la cartella di sessione temporanea viene cancellata subito dopo.

## Avvio
```
npm install
npm start
```
Il sito parte sulla porta `3000` (modificabile con la variabile `PORT`).

## Flusso per chi usa il sito
1. Inserisce il proprio numero (con prefisso internazionale, es. `393331234567`).
2. Il sito genera un pairing code: lo inserisce in WhatsApp → Impostazioni →
   Dispositivi collegati → Collega un dispositivo → Collega con numero di
   telefono.
3. Appena il telefono conferma, il sito manda **a quello stesso numero**, nella
   sua chat con se stesso, il file `creds.json`.
4. La pagina mostra "Bot connesso" e i link per scaricare il mini-installer
   (`index.js` + `package.json`) da mettere su Katabump insieme alla cartella
   `session` con dentro quel `creds.json`.

## Collegamento con il bot su Mega
1. Prendi lo zip del bot (`eclipse-bot.zip`), caricalo sul tuo Mega e genera
   il link pubblico del file .zip.
2. Su Katabump, nelle variabili d'ambiente del container del bot, imposta
   `MEGA_BOT_URL` con quel link (oppure incollalo direttamente dentro
   `installer/index.js`, dove c'è scritto `INCOLLA_QUI_IL_LINK_MEGA_DEL_BOT.ZIP`).
3. Nel container Katabump carica solo: `index.js`, `package.json` (quelli
   scaricati dal sito) e `session/creds.json` (ricevuto su WhatsApp).
4. All'avvio il mini-installer scarica da Mega il resto del bot, installa le
   sue dipendenze e lo avvia già collegato a quella sessione.

## Sicurezza
- Il `creds.json` dà pieno controllo di quel numero WhatsApp: viene mandato
  solo al numero che lo ha generato, mai conservato sul server oltre la
  consegna, e il messaggio lo ricorda esplicitamente all'utente.
- Chi fa il pairing deve avere accesso reale a quel telefono: il codice va
  confermato dal dispositivo stesso, quindi non si può collegare un numero
  che non è il proprio.
