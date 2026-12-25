/* Guild backend — Cloudflare Worker.
   Holds the Google tokens, proxies Gmail and YouTube, and freezes every
   side effect into a ticket that only a tap can execute.

   Bindings (see SETUP.md):
     TOKENS             KV namespace
     GOOGLE_CLIENT_ID   secret
     GOOGLE_CLIENT_SECRET secret
     PAIR_CODE          secret, used once to pair a device
     PUBLIC_BASE        var, the worker's own https URL
     APP_ORIGIN         var, https://diviksh-editor.github.io
*/
import {
  corsHeaders, json, stripHtml, hostAllowed, base64url, rfc822,
  makeTicket, previewFor, ticketUsable, randomId, deviceKeyOk
} from './lib.js';

const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/yt-analytics.readonly'
].join(' ');

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin') || '';
    const cors = corsHeaders(origin);
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    try {
      const route = `${request.method} ${url.pathname}`;

      if (route === 'GET /health') {
        return json({ ok: true, service: 'guild-backend', time: new Date().toISOString() }, 200, cors);
      }

      /* the access code, checked HERE and nowhere else. The page ships no salt and no
         hash, so there is nothing in the build to grind offline. Set GATE_HASH as a
         secret: it is sha256(salt + ':' + code) in hex, the same shape the page used to
         compute locally. Rate limited per IP so it cannot be brute forced. */
      if (route === 'POST /api/gate') {
        const body = await readJson(request);
        const code = String((body && body.code) || '').trim();
        if (!env.GATE_HASH) return json({ ok: false, error: 'gate not configured' }, 503, cors);
        if (!code) return json({ ok: false }, 400, cors);
        const ip = request.headers.get('cf-connecting-ip') || 'unknown';
        const key = `gate:${ip}`;
        if (env.TOKENS) {
          const tries = parseInt((await env.TOKENS.get(key)) || '0', 10) || 0;
          if (tries >= 12) return json({ ok: false, error: 'too many tries' }, 429, cors);
          await env.TOKENS.put(key, String(tries + 1), { expirationTtl: 3600 });
        }
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
        const hex = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
        const want = String(env.GATE_HASH).toLowerCase();
        /* constant-time-ish compare: same length, no early exit on the first byte */
        let diff = 0;
        for (let i = 0; i < want.length; i++) diff |= (hex.charCodeAt(i) || 0) ^ want.charCodeAt(i);
        return json({ ok: diff === 0 && hex.length === want.length }, 200, cors);
      }

      /* pairing: one code, one device key, then the code is spent */
      if (route === 'POST /api/pair') {
        const body = await readJson(request);
        if (!env.PAIR_CODE || body.code !== env.PAIR_CODE) {
          return json({ error: 'pair code galat hai' }, 403, cors);
        }
        const key = 'dk_' + randomId(40);
        await env.TOKENS.put(`dev:${key}`, JSON.stringify({ created: Date.now(), label: body.label || 'phone' }));
        return json({ device: key }, 200, cors);
      }

      /* google oauth */
      if (route === 'GET /auth/google/start') {
        const device = url.searchParams.get('device') || '';
        if (!deviceKeyOk(device)) return json({ error: 'bad device' }, 400, cors);
        const known = await env.TOKENS.get(`dev:${device}`);
        if (!known) return json({ error: 'device not paired' }, 403, cors);
        const state = base64url(JSON.stringify({ device, n: randomId(8), t: Date.now() }));
        const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        auth.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
        auth.searchParams.set('redirect_uri', `${env.PUBLIC_BASE}/auth/google/callback`);
        auth.searchParams.set('response_type', 'code');
        auth.searchParams.set('scope', SCOPES);
        auth.searchParams.set('access_type', 'offline');
        auth.searchParams.set('prompt', 'consent');
        auth.searchParams.set('state', state);
        return Response.redirect(auth.toString(), 302);
      }

      if (route === 'GET /auth/google/callback') {
        const code = url.searchParams.get('code');
        const stateRaw = url.searchParams.get('state') || '';
        if (!code) return html('Google ne code nahi diya. Wapas app me ja ke dobara try karo.');
        let state;
        try {
          state = JSON.parse(new TextDecoder().decode(
            Uint8Array.from(atob(stateRaw.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
          ));
        } catch { return html('State padha nahi ja saka. Dobara try karo.'); }

        const tok = await googleToken(env, {
          code,
          redirect_uri: `${env.PUBLIC_BASE}/auth/google/callback`
        });
        if (!tok || !tok.refresh_token) {
          return html('Token nahi mila. Dobara connect karo (prompt=consent zaroori hai).');
        }
        await env.TOKENS.put(`tok:${state.device}`, JSON.stringify({
          refresh: tok.refresh_token,
          access: tok.access_token,
          exp: Date.now() + (tok.expires_in || 3600) * 1000,
          scopes: tok.scope || SCOPES,
          connected: Date.now()
        }));
        return Response.redirect(`${env.APP_ORIGIN}/guild/?connected=1`, 302);
      }

      /* everything below needs a paired device */
      const device = request.headers.get('x-device') || '';
      if (!deviceKeyOk(device) || !(await env.TOKENS.get(`dev:${device}`))) {
        return json({ error: 'device paired nahi hai' }, 401, cors);
      }

      if (route === 'GET /api/status') {
        const tok = await getStored(env, device);
        return json({
          paired: true,
          google: tok ? { connected: true, at: tok.connected, scopes: tok.scopes } : { connected: false }
        }, 200, cors);
      }

      /* ---------- gmail, read only ---------- */
      if (route === 'POST /api/gmail/search') {
        const { q, max = 5 } = await readJson(request);
        const access = await accessToken(env, device);
        const r = await googleJson(env, access, 'https://gmail.googleapis.com/gmail/v1/users/me/messages', {
          q: q || '', maxResults: Math.min(Number(max) || 5, 10)
        });
        const ids = (r.messages || []).map(m => m.id);
        const out = [];
        for (const id of ids) {
          const m = await googleJson(env, access, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}`, {
            format: 'metadata', metadataHeaders: 'From,To,Subject,Date'
          });
          const h = headersOf(m);
          out.push({ id, from: h.from, subject: h.subject, date: h.date, snippet: m.snippet || '' });
        }
        return json({ messages: out }, 200, cors);
      }

      if (route === 'POST /api/gmail/get') {
        const { id } = await readJson(request);
        const access = await accessToken(env, device);
        const m = await googleJson(env, access, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}`, { format: 'full' });
        const h = headersOf(m);
        return json({ id, from: h.from, subject: h.subject, date: h.date, text: bodyText(m).slice(0, 8000) }, 200, cors);
      }

      if (route === 'POST /api/gmail/draft') {
        const { to, subject, body } = await readJson(request);
        const access = await accessToken(env, device);
        const raw = base64url(rfc822({ to, subject, body }));
        const r = await googleJson(env, access, 'https://gmail.googleapis.com/gmail/v1/users/me/drafts', {}, 'POST', {
          message: { raw }
        });
        return json({ draft: r.id || null }, 200, cors);
      }

      /* ---------- youtube, read only (upload comes later) ---------- */
      if (route === 'POST /api/yt/search') {
        const { q, max = 5 } = await readJson(request);
        const access = await accessToken(env, device);
        const r = await googleJson(env, access, 'https://www.googleapis.com/youtube/v3/search', {
          part: 'snippet', type: 'video', q: q || '', maxResults: Math.min(Number(max) || 5, 10)
        });
        const items = (r.items || []).map(i => ({
          id: i.id && i.id.videoId,
          title: i.snippet && i.snippet.title,
          channel: i.snippet && i.snippet.channelTitle,
          published: i.snippet && i.snippet.publishedAt
        }));
        return json({ results: items, units: 100 }, 200, cors);
      }

      if (route === 'POST /api/yt/video') {
        const { id } = await readJson(request);
        const access = await accessToken(env, device);
        const r = await googleJson(env, access, 'https://www.googleapis.com/youtube/v3/videos', {
          part: 'snippet,statistics,contentDetails', id
        });
        const v = (r.items || [])[0];
        if (!v) return json({ error: 'video nahi mila' }, 404, cors);
        return json({
          id, title: v.snippet.title, channel: v.snippet.channelTitle,
          views: v.statistics && v.statistics.viewCount,
          likes: v.statistics && v.statistics.likeCount,
          comments: v.statistics && v.statistics.commentCount,
          duration: v.contentDetails && v.contentDetails.duration,
          published: v.snippet.publishedAt
        }, 200, cors);
      }

      /* ---------- Compass: read a page, allowlisted only ---------- */
      if (route === 'POST /api/fetch') {
        const { url } = await readJson(request);
        if (!hostAllowed(url)) return json({ error: 'ye site allowed nahi hai' }, 403, cors);
        const r = await fetch(url, { headers: { 'user-agent': 'GuildBot/1.0 (+https://diviksh-editor.github.io/guild/)' }, redirect: 'follow' });
        const text = await r.text();
        return json({ url, status: r.status, text: stripHtml(text).slice(0, 20000) }, 200, cors);
      }

      /* ---------- the approval gate ---------- */
      if (route === 'POST /api/ticket') {
        const body = await readJson(request);
        const made = makeTicket({ action: body.action, payload: body.payload, device });
        if (made.error) return json({ error: made.error }, 400, cors);
        await env.TOKENS.put(`ticket:${made.ticket.id}`, JSON.stringify(made.ticket), { expirationTtl: 900 });
        return json({ id: made.ticket.id, nonce: made.ticket.nonce, preview: made.preview, expires: made.ticket.exp }, 200, cors);
      }

      if (route === 'POST /api/execute') {
        const { id, nonce } = await readJson(request);
        const raw = await env.TOKENS.get(`ticket:${id}`);
        const ticket = raw ? JSON.parse(raw) : null;
        const check = ticketUsable(ticket, { nonce, device });
        if (!check.ok) return json({ error: check.reason }, 409, cors);
        ticket.used = true;
        await env.TOKENS.put(`ticket:${id}`, JSON.stringify(ticket), { expirationTtl: 900 });

        const result = await perform(env, device, ticket);
        await logAction(env, device, ticket.action, result);
        return json({ done: true, action: ticket.action, result }, 200, cors);
      }

      if (route === 'GET /api/log') {
        const raw = await env.TOKENS.get(`log:${device}`);
        return json({ actions: raw ? JSON.parse(raw) : [] }, 200, cors);
      }

      return json({ error: 'route nahi mila' }, 404, cors);
    } catch (e) {
      return json({ error: String((e && e.message) || e) }, 500, cors);
    }
  }
};

/* ---------------------------------------------------------------- helpers */

async function readJson(request) {
  try { return await request.json(); } catch { return {}; }
}

function html(msg) {
  return new Response(
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
     <body style="background:#0a0908;color:#f4f4f2;font:15px/1.6 system-ui;padding:40px 20px;text-align:center">
     <p>${msg}</p><p><a style="color:#C4795A" href="/">wapis</a></p></body>`,
    { headers: { 'content-type': 'text/html; charset=utf-8' } }
  );
}

async function getStored(env, device) {
  const raw = await env.TOKENS.get(`tok:${device}`);
  return raw ? JSON.parse(raw) : null;
}

async function googleToken(env, params) {
  const body = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    ...params
  });
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body
  });
  if (!r.ok) return null;
  return r.json();
}

async function accessToken(env, device) {
  const stored = await getStored(env, device);
  if (!stored) throw new Error('google connected nahi hai');
  if (stored.access && stored.exp > Date.now() + 60000) return stored.access;
  const tok = await googleToken(env, { grant_type: 'refresh_token', refresh_token: stored.refresh });
  if (!tok || !tok.access_token) throw new Error('token refresh fail');
  stored.access = tok.access_token;
  stored.exp = Date.now() + (tok.expires_in || 3600) * 1000;
  await env.TOKENS.put(`tok:${device}`, JSON.stringify(stored));
  return stored.access;
}

async function googleJson(env, access, base, params, method = 'GET', body) {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params || {})) url.searchParams.set(k, String(v));
  const r = await fetch(url.toString(), {
    method,
    headers: {
      authorization: `Bearer ${access}`,
      ...(body ? { 'content-type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`google ${r.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : {};
}

function headersOf(msg) {
  const out = {};
  for (const h of (msg.payload && msg.payload.headers) || []) {
    out[String(h.name).toLowerCase()] = h.value;
  }
  return { from: out.from || '', to: out.to || '', subject: out.subject || '', date: out.date || '' };
}

function bodyText(msg) {
  const parts = [];
  (function walk(p) {
    if (!p) return;
    if (p.body && p.body.data) {
      parts.push(new TextDecoder().decode(
        Uint8Array.from(atob(p.body.data.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
      ));
    }
    (p.parts || []).forEach(walk);
  })(msg.payload);
  return stripHtml(parts.join('\n'));
}

/* the only place a side effect happens */
async function perform(env, device, ticket) {
  const access = await accessToken(env, device);
  const p = ticket.payload;

  if (ticket.action === 'gmail.send') {
    const raw = base64url(rfc822({ to: p.to, subject: p.subject, body: p.body }));
    const r = await googleJson(env, access, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {}, 'POST', { raw });
    return { sent: true, id: r.id, threadId: r.threadId };
  }
  if (ticket.action === 'gmail.delete') {
    const r = await googleJson(env, access, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${p.id}/trash`, {}, 'POST', {});
    return { trashed: true, id: r.id };
  }
  if (ticket.action === 'youtube.update') {
    const body = { id: p.id, snippet: {} };
    if (p.title) body.snippet.title = p.title;
    if (p.description) body.snippet.description = p.description;
    const r = await googleJson(env, access, 'https://www.googleapis.com/youtube/v3/videos', { part: 'snippet' }, 'PUT', body);
    return { updated: true, id: r.id };
  }
  if (ticket.action === 'youtube.delete') {
    const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?id=${encodeURIComponent(p.id)}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${access}` }
    });
    if (!r.ok) throw new Error(`youtube delete ${r.status}`);
    return { deleted: true, id: p.id };
  }
  throw new Error('action nahi pata');
}

async function logAction(env, device, action, result) {
  const raw = await env.TOKENS.get(`log:${device}`);
  const list = raw ? JSON.parse(raw) : [];
  list.unshift({ at: Date.now(), action, result });
  await env.TOKENS.put(`log:${device}`, JSON.stringify(list.slice(0, 50)));
}

export { previewFor };
