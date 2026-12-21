'use strict';
/**
 * Eclipse — sito di pairing.
 * L'utente inserisce il proprio numero, riceve un pairing code, collega
 * il proprio WhatsApp come dispositivo e riceve il file creds.json
 * direttamente nella propria chat "Messaggi a te stesso".
 * Il server non conserva nessuna credenziale dopo la consegna.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const express = require('express');
const pino = require('pino');
const B = require('@whiskeysockets/baileys');

const makeWASocket = B.default || B;
const { useMultiFileAuthState, DisconnectReason } = B;

const PORT = process.env.PORT || 3000;
const TMP_ROOT = path.join(__dirname, 'tmp_sessions');
const SESSION_TTL_MS = 10 * 60 * 1000; // sessioni abbandonate vengono ripulite dopo 10 minuti

fs.mkdirSync(TMP_ROOT, { recursive: true });

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/download', express.static(path.join(__dirname, 'installer')));

/** @type {Map<string, {status:string, code?:string, error?:string, sock?:any, createdAt:number}>} */
const sessions = new Map();

function log(...a) {
  console.log('[pairing]', ...a);
}

function newId() {
  return crypto.randomBytes(8).toString('hex');
}

function cleanDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (_) {}
}

// Pulizia periodica di sessioni morte/abbandonate
setInterval(() => {
  const now = Date.now();
  for (const [id, s] of sessions) {
    if (now - s.createdAt > SESSION_TTL_MS) {
      try {
        s.sock && s.sock.end();
      } catch (_) {}
      cleanDir(path.join(TMP_ROOT, id));
      sessions.delete(id);
    }
  }
}, 60 * 1000).unref();

app.post('/api/pair', async (req, res) => {
  const phone = String((req.body && req.body.phone) || '').replace(/\D/g, '');
  if (!phone || phone.length < 8 || phone.length > 15) {
    return res.status(400).json({ error: 'Numero non valido. Usa il formato internazionale senza + o spazi, es. 393331234567.' });
  }
  const id = newId();
  const dir = path.join(TMP_ROOT, id);
  fs.mkdirSync(dir, { recursive: true });
  sessions.set(id, { status: 'starting', createdAt: Date.now() });
  startPairing(id, dir, phone).catch((e) => {
    const s = sessions.get(id);
    if (s) {
      s.status = 'error';
      s.error = e && e.message ? e.message : String(e);
    }
    cleanDir(dir);
  });
  res.json({ sessionId: id });
});

app.get('/api/status/:id', (req, res) => {
  const s = sessions.get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Sessione scaduta. Riprova.' });
  res.json({ status: s.status, code: s.code, error: s.error });
});

async function startPairing(id, dir, phone) {
  const { state, saveCreds } = await useMultiFileAuthState(dir);
  let requested = false;

  function connect() {
    const sock = makeWASocket({
      auth: state,
      logger: pino({ level: 'silent' }),
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      getMessage: async () => undefined,
    });

    const current = sessions.get(id);
    if (current) current.sock = sock;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (u) => {
      const { connection, lastDisconnect } = u;

      if (!sock.authState.creds.registered && !requested) {
        requested = true;
        try {
          const code = await sock.requestPairingCode(phone);
          const s = sessions.get(id);
          if (s) {
            s.status = 'code';
            s.code = code;
          }
          log('codice generato per', phone);
        } catch (e) {
          requested = false;
          const s = sessions.get(id);
          if (s) {
            s.status = 'error';
            s.error = 'Impossibile generare il codice. Controlla il numero e riprova.';
          }
          log('richiesta pairing fallita:', e && e.message);
        }
      }

      if (connection === 'open') {
        const s = sessions.get(id);
        if (s) s.status = 'connected';
        log('connesso:', phone);
        await deliverCreds(sock, dir);
        setTimeout(() => {
          try {
            sock.end();
          } catch (_) {}
          cleanDir(dir);
          sessions.delete(id);
        }, 4000);
      }

      if (connection === 'close') {
        const code =
          lastDisconnect && lastDisconnect.error && lastDisconnect.error.output
            ? lastDisconnect.error.output.statusCode
            : undefined;
        if (code === DisconnectReason.restartRequired) {
          connect();
          return;
        }
        const s = sessions.get(id);
        if (s && s.status !== 'connected') {
          s.status = 'error';
          s.error = 'Connessione interrotta prima del collegamento. Riprova.';
          cleanDir(dir);
        }
      }
    });
  }

  connect();
}

async function deliverCreds(sock, dir) {
  try {
    const credsPath = path.join(dir, 'creds.json');
    const myJid = sock.user && sock.user.id;
    if (!myJid || !fs.existsSync(credsPath)) return;
    const buffer = fs.readFileSync(credsPath);
    await sock.sendMessage(myJid, {
      document: buffer,
      fileName: 'creds.json',
      mimetype: 'application/json',
      caption:
        '🛡️ *Eclipse Anti-Nuke*\n\n' +
        'Questo file collega il bot a QUESTO numero WhatsApp.\n' +
        'Mettilo dentro la cartella "session" del bot su Katabump.\n\n' +
        '⚠️ Non condividerlo con nessuno: chi lo ha può operare come questo numero.',
    });
    log('creds.json inviato nella chat personale di', myJid);
  } catch (e) {
    log('invio creds fallito:', e && e.message);
  }
}

app.listen(PORT, () => log('Sito di pairing online sulla porta ' + PORT));
