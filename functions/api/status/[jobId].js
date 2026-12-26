export async function onRequestGet(context) {
  const { params, request, env } = context;
  const jobId = params.jobId;
  const apiKey = (request.headers.get('X-Luraph-Key') || env.LURAPH_API_KEY || '').trim();

  if (!apiKey) {
    return json({ error: 'Falta la API key de Luraph.' }, 400);
  }
  if (!jobId) {
    return json({ error: 'Falta el ID del trabajo.' }, 400);
  }

  try {
    const res = await fetch(`https://api.lura.ph/v1/obfuscate/status/${encodeURIComponent(jobId)}`, {
      headers: { 'Luraph-API-Key': apiKey }
    });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }

    if (!res.ok) {
      return json({ error: (data && data.error) ? data.error : (text || 'Error de estado') }, res.status);
    }
    return json(data, 200);
  } catch (e) {
    return json({ error: 'Error interno: ' + String(e && e.message ? e.message : e) }, 500);
  }
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: { 'Content-Type': 'application/json', ...corsHeaders() }
  });
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-Luraph-Key'
  };
}