const $ = (id) => document.getElementById(id);

const state = {
  code: '',
  fileName: 'protected.lua',
  jobId: null,
  apiKey: localStorage.getItem('lph_api_key') || ''
};

// Init API key field
const apiKeyInput = $('apiKey');
apiKeyInput.value = state.apiKey;
apiKeyInput.addEventListener('input', () => {
  state.apiKey = apiKeyInput.value.trim();
  localStorage.setItem('lph_api_key', state.apiKey);
});

// Tabs
document.querySelectorAll('.tab').forEach((t) => {
  t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
    t.classList.add('active');
    const tab = t.dataset.tab;
    $('panel-paste').classList.toggle('hidden', tab !== 'paste');
    $('panel-file').classList.toggle('hidden', tab !== 'file');
  });
});

// Char count
const codeArea = $('code');
codeArea.addEventListener('input', () => {
  state.code = codeArea.value;
  $('charCount').textContent = codeArea.value.length.toLocaleString() + ' caracteres';
});
$('clearBtn').addEventListener('click', () => {
  codeArea.value = '';
  state.code = '';
  $('charCount').textContent = '0 caracteres';
});

// File upload
const dropzone = $('dropzone');
const fileInput = $('fileInput');
$('browseBtn').addEventListener('click', () => fileInput.click());
dropzone.addEventListener('click', (e) => { if (e.target === dropzone || e.target.classList.contains('drop-inner') || e.target.classList.contains('drop-icon')) fileInput.click(); });

dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('drag'); });
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag'));
dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('drag');
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) handleFile(f);
});
fileInput.addEventListener('change', () => {
  const f = fileInput.files && fileInput.files[0];
  if (f) handleFile(f);
});

function handleFile(f) {
  if (f.size > 50 * 1024 * 1024) {
    showError('El archivo supera los 50 MB.');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    state.code = String(reader.result || '');
    codeArea.value = state.code;
    $('charCount').textContent = state.code.length.toLocaleString() + ' caracteres';
    $('fileName').value = f.name.replace(/\.[^.]+$/, '') + '.lua' || 'protected.lua';
    state.fileName = f.name;
    $('uploadedFileName').textContent = f.name;
    $('fileInfo').classList.remove('hidden');
  };
  reader.readAsText(f);
}
$('removeFile').addEventListener('click', () => {
  state.code = '';
  codeArea.value = '';
  $('charCount').textContent = '0 caracteres';
  $('fileInfo').classList.add('hidden');
  fileInput.value = '';
});

// Status helpers
function showStatus(text, working) {
  $('statusBox').classList.remove('hidden');
  $('statusText').textContent = text;
  $('statusDot').classList.toggle('working', !!working);
}
function hideStatus() { $('statusBox').classList.add('hidden'); }
function showError(msg) {
  const b = $('errorBox');
  b.textContent = msg;
  b.classList.remove('hidden');
}
function hideError() { $('errorBox').classList.add('hidden'); }

function setProgress(pct) { $('progressBar').style.width = Math.max(0, Math.min(100, pct)) + '%'; }

// Protect
$('protectBtn').addEventListener('click', async () => {
  hideError();
  $('resultBox').classList.add('hidden');

  const code = codeArea.value;
  if (!code.trim()) {
    showError('Pega tu código o sube un archivo primero.');
    return;
  }
  const apiKey = state.apiKey;
  // API key may be configured server-side; still send if present
  const fileName = $('fileName').value.trim() || 'protected.lua';

  const btn = $('protectBtn');
  btn.disabled = true;
  $('spinner').classList.remove('hidden');
  $('btn-text') && ($('btn-text').textContent = 'Protegiendo…');
  document.querySelector('.btn-text').textContent = 'Protegiendo…';

  showStatus('Conectando con Luraph v15…', true);
  setProgress(10);

  try {
    const res = await fetch('/api/obfuscate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ script: code, fileName, apiKey })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al iniciar la protección.');

    state.jobId = data.jobId;
    setProgress(25);
    showStatus('Trabajo creado (' + (data.version || 'v15') + '). Procesando…', true);

    // Poll status
    let done = false;
    let attempts = 0;
    const maxAttempts = 90;
    while (!done && attempts < maxAttempts) {
      attempts++;
      await sleep(2000);
      try {
        const sRes = await fetch('/api/status/' + encodeURIComponent(state.jobId), {
          headers: { 'X-Luraph-Key': apiKey }
        });
        const sData = await sRes.json();
        if (!sRes.ok) throw new Error(sData.error || 'Error de estado');
        if (sData.error) throw new Error(sData.error);
        // completed if no error field and status ok
        done = true;
      } catch (e) {
        // retry on transient errors
        if (attempts >= maxAttempts) throw e;
        showStatus('Procesando… (' + attempts + ')', true);
      }
    }
    if (!done) throw new Error('Tiempo de espera agotado.');

    setProgress(80);
    showStatus('Descargando resultado…', true);

    // Download
    const dRes = await fetch('/api/download/' + encodeURIComponent(state.jobId), {
      headers: { 'X-Luraph-Key': apiKey }
    });
    if (!dRes.ok) {
      const t = await dRes.text();
      throw new Error(t || 'Error al descargar');
    }
    const text = await dRes.text();
    $('result').value = text;
    $('resultBox').classList.remove('hidden');

    setProgress(100);
    showStatus('¡Listo! Tu script está protegido.', false);
    $('statusDot').style.background = 'var(--ok)';
    $('statusDot').style.boxShadow = '0 0 8px var(--ok)';

    // wire download button
    $('downloadBtn').onclick = () => {
      const blob = new Blob([text], { type: 'text/x-lua' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    };
  } catch (e) {
    showError(e.message || 'Ocurrió un error.');
    hideStatus();
  } finally {
    btn.disabled = false;
    $('spinner').classList.add('hidden');
    document.querySelector('.btn-text').textContent = 'Proteger script';
  }
});

$('copyBtn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('result').value);
    $('copyBtn').textContent = 'Copiado';
    setTimeout(() => ($('copyBtn').textContent = 'Copiar'), 1500);
  } catch {}
});

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }