const $ = (id) => document.getElementById(id);
const steps = ['step-phone', 'step-code', 'step-done', 'step-error'];
function showStep(id) {
  for (const s of steps) $(s).hidden = s !== id;
}

let poller = null;

function formatCode(code) {
  return (code || '----').match(/.{1,4}/g).join(' - ');
}

async function startPairing() {
  const phone = $('phone').value.replace(/\D/g, '');
  $('phone-err').hidden = true;
  if (phone.length < 8) {
    $('phone-err').textContent = 'Inserisci un numero valido con prefisso internazionale (es. 393331234567).';
    $('phone-err').hidden = false;
    return;
  }
  $('go').disabled = true;
  $('go').textContent = 'Generazione in corso...';
  try {
    const res = await fetch('/api/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Errore sconosciuto.');
    poll(data.sessionId);
  } catch (e) {
    showError(e.message);
  } finally {
    $('go').disabled = false;
    $('go').textContent = 'Genera codice';
  }
}

function poll(sessionId) {
  clearInterval(poller);
  poller = setInterval(async () => {
    try {
      const res = await fetch('/api/status/' + sessionId);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sessione scaduta.');
      if (data.status === 'code' && data.code) {
        $('code').textContent = formatCode(data.code);
        showStep('step-code');
      } else if (data.status === 'connected') {
        clearInterval(poller);
        showStep('step-done');
      } else if (data.status === 'error') {
        clearInterval(poller);
        showError(data.error || 'Si è verificato un errore. Riprova.');
      }
    } catch (e) {
      clearInterval(poller);
      showError(e.message);
    }
  }, 2000);
}

function showError(msg) {
  $('error-msg').textContent = msg;
  showStep('step-error');
}

$('go').addEventListener('click', startPairing);
$('phone').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') startPairing();
});
$('retry').addEventListener('click', () => {
  clearInterval(poller);
  $('phone').value = '';
  showStep('step-phone');
});
