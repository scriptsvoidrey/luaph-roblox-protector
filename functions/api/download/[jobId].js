export async function onRequestGet(context) {
  const { params, request, env } = context;
  const jobId = params.jobId;
  const apiKey = (request.headers.get('X-Luraph-Key') || env.LURAPH_API_KEY || '').trim();

  if (!apiKey) {
    return new Response('Falta la API key de Luraph.', { status: 400 });
  }
  if (!jobId) {
    return new Response('Falta el ID del trabajo.', { status: 400 });
  }

  try {
    const res = await fetch(`https://api.lura.ph/v1/obfuscate/download/${encodeURIComponent(jobId)}`, {
      headers: { 'Luraph-API-Key': apiKey }
    });
    if (!res.ok) {
      const t = await res.text();
      return new Response(t || 'Error al descargar', { status: res.status });
    }
    const buf = await res.arrayBuffer();
    const disp = res.headers.get('Content-Disposition') || 'attachment; filename="protected.lua"';
    return new Response(buf, {
      status: 200,
      headers: {
        'Content-Type': 'text/x-lua; charset=utf-8',
        'Content-Disposition': disp,
        'Cache-Control': 'no-store'
      }
    });
  } catch (e) {
    return new Response('Error interno: ' + String(e && e.message ? e.message : e), { status: 500 });
  }
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-Luraph-Key'
  };
}