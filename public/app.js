const $ = (id) => document.getElementById(id);

const state = {
  code: '',
  fileName: 'protected.lua'
};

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
    $('fileName').value = (f.name.replace(/\.[^.]+$/, '') || 'protected') + '.lua';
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
$('protectBtn').addEventListener('click', () => {
  hideError();
  $('resultBox').classList.add('hidden');

  const code = codeArea.value;
  if (!code.trim()) {
    showError('Pega tu código o sube un archivo primero.');
    return;
  }
  const fileName = $('fileName').value.trim() || 'protected.lua';

  const btn = $('protectBtn');
  btn.disabled = true;
  $('spinner').classList.remove('hidden');
  document.querySelector('.btn-text').textContent = 'Protegiendo…';

  showStatus('Ofuscando localmente…', true);
  setProgress(20);

  try {
    setProgress(40);
    const out = (window.LuaObfuscator || globalThis.LuaObfuscator).obfuscate(code);
    setProgress(80);
    const text = out.code;
    $('result').value = text;
    $('resultBox').classList.remove('hidden');

    setProgress(100);
    showStatus('¡Listo! Tu script está protegido.', false);
    $('statusDot').style.background = 'var(--ok)';
    $('statusDot').style.boxShadow = '0 0 8px var(--ok)';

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
