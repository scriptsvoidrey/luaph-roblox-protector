export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    const body = await request.json();
    const script = (body && body.script) ? String(body.script) : '';
    const fileName = (body && body.fileName) ? String(body.fileName) : 'script.lua';
    const apiKey = (body && body.apiKey) ? String(body.apiKey).trim() : (env.LURAPH_API_KEY || '');

    if (!apiKey) {
      return json({ error: 'Falta la API key de Luraph. Configúrala en el panel o en el servidor.' }, 400);
    }
    if (!script.trim()) {
      return json({ error: 'El script está vacío.' }, 400);
    }

    const headers = { 'Luraph-API-Key': apiKey, 'Content-Type': 'application/json' };

    // 1. Obtener nodos disponibles
    const nodesRes = await fetch('https://api.lura.ph/v1/obfuscate/nodes', { headers });
    if (!nodesRes.ok) {
      const t = await nodesRes.text();
      return json({ error: 'No se pudieron obtener los nodos: ' + t }, nodesRes.status);
    }
    const nodesData = await nodesRes.json();
    const nodes = nodesData.nodes || {};

    // Preferir un nodo con Luraph v15
    let nodeId = nodesData.recommendedId;
    const v15Id = Object.keys(nodes).find((id) => String(nodes[id].version || '').startsWith('15.'));
    if (v15Id) nodeId = v15Id;
    const node = nodes[nodeId];
    if (!node) {
      return json({ error: 'No hay nodos disponibles.' }, 503);
    }

    // 2. Valores por defecto inteligentes para las opciones
    const options = {};
    if (node.options) {
      for (const [opt, meta] of Object.entries(node.options)) {
        if (!meta) continue;
        if (meta.type === 'CHECKBOX') {
          options[opt] = false;
        } else if (meta.type === 'DROPDOWN') {
          const choices = Array.isArray(meta.choices) ? meta.choices : [];
          const roblox = choices.find((c) => String(c).toLowerCase() === 'roblox');
          options[opt] = roblox !== undefined ? roblox : (choices.length ? choices[0] : '');
        } else if (meta.type === 'TEXT') {
          options[opt] = '';
        }
      }
    }

    // 3. Codificar script en base64 (seguro con unicode)
    const b64 = btoa(unescape(encodeURIComponent(script)));

    // 4. Crear trabajo de ofuscación
    const newRes = await fetch('https://api.lura.ph/v1/obfuscate/new', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        fileName: fileName.slice(0, 255),
        node: nodeId,
        script: b64,
        options,
        enforceSettings: false,
        useTokens: false
      })
    });
    if (!newRes.ok) {
      const t = await newRes.text();
      return json({ error: 'Error al crear el trabajo: ' + t }, newRes.status);
    }
    const newData = await newRes.json();
    if (!newData.jobId) {
      return json({ error: 'No se recibió un ID de trabajo.' }, 500);
    }

    return json({
      jobId: newData.jobId,
      node: nodeId,
      version: node.version || ''
    });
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