const API_HOST = 'football-live-streaming-api.p.rapidapi.com';
const API_URL = `https://${API_HOST}/matches`;
const ALLOWED_ORIGINS = ['https://korapluslive.online', 'https://www.korapluslive.online'];

function corsHeaders(origin) {
  const allowed = ALLOWED_ORIGINS.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin || '');
  return {
    'Access-Control-Allow-Origin': allowed ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin'
  };
}

function json(data, status, origin) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(origin) }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405, origin);
    if (url.pathname !== '/api/matches') return json({ error: 'Not found. Use /api/matches' }, 404, origin);
    if (!env.RAPIDAPI_KEY) return json({ error: 'RAPIDAPI_KEY secret is missing in Cloudflare Worker settings.' }, 500, origin);

    const status = url.searchParams.get('status');
    const date = url.searchParams.get('date');
    const requestedPage = Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1);
    const fetchAll = url.searchParams.get('all') === '1';
    if (status && !['live', 'vs'].includes(status)) return json({ error: 'status must be live or vs' }, 400, origin);
    if (date && !/^\d{8}$/.test(date)) return json({ error: 'date must use DDMMYYYY format' }, 400, origin);

    async function getPage(page) {
      const target = new URL(API_URL);
      target.searchParams.set('page', String(page));
      if (status) target.searchParams.set('status', status);
      if (date) target.searchParams.set('date', date);
      const upstream = await fetch(target.toString(), {
        headers: {
          'X-RapidAPI-Key': env.RAPIDAPI_KEY,
          'X-RapidAPI-Host': API_HOST,
          'Accept': 'application/json'
        }
      });
      const bodyText = await upstream.text();
      let body;
      try { body = JSON.parse(bodyText); } catch { body = { raw: bodyText }; }
      if (!upstream.ok) {
        return { error: true, status: upstream.status, body };
      }
      return { body };
    }

    try {
      if (!fetchAll) {
        const result = await getPage(requestedPage);
        if (result.error) return json({ error: 'RapidAPI request failed', upstreamStatus: result.status, details: result.body }, result.status, origin);
        return json(result.body, 200, origin);
      }

      // Fetch all available pages, with a safety cap to protect the daily API quota.
      const first = await getPage(1);
      if (first.error) return json({ error: 'RapidAPI request failed', upstreamStatus: first.status, details: first.body }, first.status, origin);
      const firstBody = first.body || {};
      const matches = Array.isArray(firstBody.matches) ? [...firstBody.matches] : [];
      const pagination = firstBody.pagination || {};
      const totalPages = Math.min(Number(pagination.totalPages) || (pagination.hasNext ? 2 : 1), 50);

      for (let page = 2; page <= totalPages; page++) {
        const next = await getPage(page);
        if (next.error) {
          return json({ error: 'A later page failed', failedPage: page, upstreamStatus: next.status, details: next.body, matches, pagination }, next.status, origin);
        }
        const pageMatches = Array.isArray(next.body?.matches) ? next.body.matches : [];
        matches.push(...pageMatches);
        if (next.body?.pagination && next.body.pagination.hasNext === false) break;
      }

      return json({
        matches,
        pagination: { ...pagination, fetchedPages: totalPages, fetchedMatches: matches.length, cappedAt50Pages: (Number(pagination.totalPages) || 1) > 50 }
      }, 200, origin);
    } catch (error) {
      return json({ error: 'Worker error', message: error?.message || String(error) }, 500, origin);
    }
  }
};
