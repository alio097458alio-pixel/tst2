const API_HOST = 'football-live-streaming-api.p.rapidapi.com';
const API_URL = `https://${API_HOST}/matches`;
const ALLOWED_ORIGINS = ['https://korapluslive.online', 'https://www.korapluslive.online'];
const MAX_PAGES = 5;      // أقصى عدد صفحات مع all=1
const LIVE_TTL = 60;      // مدة كاش المباريات المباشرة بالثواني
const DEFAULT_TTL = 900;  // مدة كاش باقي الطلبات (15 دقيقة)

function corsHeaders(origin) {
  const allowed = ALLOWED_ORIGINS.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin);
  return {
    'Access-Control-Allow-Origin': allowed ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin'
  };
}

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(origin) }
  });
}

async function getPage(env, page, status, date) {
  const target = new URL(API_URL);
  target.searchParams.set('page', String(page));
  if (status) target.searchParams.set('status', status);
  if (date) target.searchParams.set('date', date);

  const res = await fetch(target.toString(), {
    headers: {
      'X-RapidAPI-Key': env.RAPIDAPI_KEY,
      'X-RapidAPI-Host': API_HOST,
      'Accept': 'application/json'
    }
  });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch {}
  return { ok: res.ok && body !== null, status: res.ok ? 502 : res.status, body };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405, origin);
    if (url.pathname !== '/api/matches') return json({ error: 'Not found. Use /api/matches' }, 404, origin);
    if (!env.RAPIDAPI_KEY) return json({ error: 'RAPIDAPI_KEY secret is missing' }, 500, origin);

    const status = url.searchParams.get('status');
    const date = url.searchParams.get('date');
    const fetchAll = url.searchParams.get('all') === '1';
    const page = Math.min(50, Math.max(1, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1));

    if (status && !['live', 'vs'].includes(status)) return json({ error: 'status must be live or vs' }, 400, origin);
    if (date && !/^\d{8}$/.test(date)) return json({ error: 'date must use DDMMYYYY format' }, 400, origin);

    // مفتاح الكاش من القيم المعروفة فقط، فأي باراميتر زيادة مش هيتخطى الكاش
    const params = new URLSearchParams({
      status: status || '',
      date: date || '',
      page: fetchAll ? 'all' : String(page)
    });
    const cacheKey = new Request(`${url.origin}/api/matches?${params}`);
    const cache = caches.default;

    const cached = await cache.match(cacheKey);
    if (cached) return json(await cached.json(), 200, origin);

    try {
      const first = await getPage(env, fetchAll ? 1 : page, status, date);
      if (!first.ok) {
        return json({ error: 'RapidAPI request failed', upstreamStatus: first.status }, first.status, origin);
      }

      let data = first.body;
      let complete = true;

      if (fetchAll) {
        const matches = Array.isArray(data.matches) ? [...data.matches] : [];
        let pagination = data.pagination || {};
        let current = 1;

        while (pagination.hasNext && current < MAX_PAGES) {
          const next = await getPage(env, current + 1, status, date);
          if (!next.ok) { complete = false; break; }
          current++;
          matches.push(...(next.body.matches || []));
          pagination = next.body.pagination || {};
        }

        data = {
          matches,
          pagination: {
            ...pagination,
            fetchedPages: current,
            fetchedMatches: matches.length,
            truncated: !complete || Boolean(pagination.hasNext)
          }
        };
      }

      // حذف روابط البث قبل الإرسال
      data.matches = (data.matches || []).map(({ servers, ...match }) => match);

      if (complete) {
        const ttl = status === 'live' ? LIVE_TTL : DEFAULT_TTL;
        ctx.waitUntil(cache.put(cacheKey, new Response(JSON.stringify(data), {
          headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${ttl}` }
        })));
      }

      return json(data, 200, origin);
    } catch (error) {
      console.error(error);
      return json({ error: 'Worker error' }, 500, origin);
    }
  }
};
