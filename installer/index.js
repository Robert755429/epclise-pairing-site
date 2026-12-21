'use strict';
/**
 * ECLIPSE ANTI-NUKE — Mini-installer per Katabump.
 *
 * Nel container di Katabump deve esserci SOLO:
 *   - questo file (index.js)
 *   - package.json (quello scaricato insieme a questo file)
 *   - ./session/creds.json  (ricevuto in chat con te stesso dal sito di pairing)
 *
 * Al primo avvio questo script scarica da Mega il bot completo, installa le
 * sue dipendenze e lo avvia, usando la sessione già presente in ./session.
 * Ai riavvii successivi, se il bot è già stato scaricato, salta il download.
 *
 * IMPOSTA il link Mega del bot con la variabile d'ambiente MEGA_BOT_URL
 * (pannello Katabump → Variabili d'ambiente), oppure incollalo qui sotto.
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const MEGA_BOT_URL = process.env.MEGA_BOT_URL || 'INCOLLA_QUI_IL_LINK_MEGA_DEL_BOT.ZIP';
const ROOT = __dirname;
const ENTRY = path.join(ROOT, 'index_bot.js');
const SESSION_DIR = path.join(ROOT, 'session');

function log(msg) {
  console.log('[installer] ' + msg);
}

function botAlreadyDownloaded() {
  return fs.existsSync(ENTRY);
}

function ensureHelperDeps() {
  const missing = ['megajs', 'adm-zip'].filter((mod) => {
    try {
      require.resolve(mod, { paths: [ROOT] });
      return false;
    } catch (_) {
      return true;
    }
  });
  if (missing.length) {
    log('Installo gli strumenti per scaricare il bot: ' + missing.join(', '));
    execSync('npm install --no-save --no-audit --no-fund ' + missing.join(' '), {
      stdio: 'inherit',
      cwd: ROOT,
    });
  }
}

async function downloadBot() {
  if (!MEGA_BOT_URL || MEGA_BOT_URL.includes('INCOLLA_QUI')) {
    throw new Error(
      'MEGA_BOT_URL non impostato. Aggiungi la variabile d\'ambiente MEGA_BOT_URL su Katabump con il link pubblico .zip del bot caricato su Mega.'
    );
  }
  ensureHelperDeps();
  const { File } = require(path.join(ROOT, 'node_modules', 'megajs'));
  const AdmZip = require(path.join(ROOT, 'node_modules', 'adm-zip'));

  log('Scarico il pacchetto del bot da Mega...');
  const file = File.fromURL(MEGA_BOT_URL);
  await file.loadAttributes();
  const buffer = await file.downloadBuffer();

  const zipPath = path.join(ROOT, '_eclipse_bot.zip');
  fs.writeFileSync(zipPath, buffer);

  log('Estraggo i file del bot...');
  const zip = new AdmZip(zipPath);
  const entries = zip.getEntries();
  const roots = new Set(entries.map((e) => e.entryName.split('/')[0]).filter(Boolean));
  const singleRoot = roots.size === 1 ? Array.from(roots)[0] : null;

  for (const e of entries) {
    if (e.isDirectory) continue;
    let rel = e.entryName;
    if (singleRoot && rel.startsWith(singleRoot + '/')) rel = rel.slice(singleRoot.length + 1);
    if (!rel) continue;
    // Non toccare mai la sessione già presente (il creds.json ricevuto dal pairing)
    if (rel === 'session' || rel.startsWith('session/')) continue;
    // Il bot nello zip ha come entry point "index.js": lo rinominiamo per non
    // sovrascrivere questo mini-installer, che resta sempre lui "index.js".
    if (rel === 'index.js') rel = 'index_bot.js';
    const dest = path.join(ROOT, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, e.getData());
  }

  fs.unlinkSync(zipPath);
  log('Bot scaricato ed estratto correttamente.');
}

function installBotDependencies() {
  const pkgPath = path.join(ROOT, 'package.json');
  if (!fs.existsSync(pkgPath)) return;
  const needsInstall = !fs.existsSync(path.join(ROOT, 'node_modules', '@whiskeysockets'));
  if (needsInstall) {
    log('Installo le dipendenze del bot (puo\' volerci un minuto)...');
    execSync('npm install --no-audit --no-fund', { stdio: 'inherit', cwd: ROOT });
  }
}

async function main() {
  fs.mkdirSync(SESSION_DIR, { recursive: true });

  if (!fs.existsSync(path.join(SESSION_DIR, 'creds.json')) && !fs.existsSync(path.join(SESSION_DIR, 'creds.js'))) {
    log('⚠️  Nessun creds.json trovato in ./session/.');
    log('👉 Vai sul sito di pairing, collega il tuo numero e scarica da WhatsApp il file creds.json nella cartella session.');
  }

  if (!botAlreadyDownloaded()) {
    await downloadBot();
  } else {
    log('Bot gia\' presente, download saltato.');
  }

  installBotDependencies();

  log('Avvio Eclipse Anti-Nuke...');
  require(ENTRY);
}

main().catch((e) => {
  log('Errore: ' + (e && e.message ? e.message : e));
  log('Il processo riproverà al prossimo riavvio del container.');
  process.exitCode = 1;
});
