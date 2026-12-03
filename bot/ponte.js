// Worker "ponte-bot" (Cloudflare). Três funções no mesmo Worker:
// 1. Ponte do bot: o Telegram chama este Worker por webhook; ele responde 200 na hora e repassa o update
//    ao app da Web do Apps Script, que roda o doPost. O 302 do Google é ignorado.
// 2. Porteiro do app (POST /app): IA e Open Finance. Confere o ID token do Firebase (assinatura com as chaves
//    públicas do Google, projeto, validade), limita pedidos por minuto por usuário e repassa ao Apps Script
//    com o uid já conferido. O app não conhece a URL do Apps Script.
// Secrets do Worker: APPS_SCRIPT_URL (.../exec?k=SEGREDO) e WEBHOOK_SECRET (o mesmo do setWebhook).
// Os valores aparecem no Telegram com /ponte (só para o dono do bot).
// 3. Turnstile (convites e link público): GET /config dá a chave do site (variável TURNSTILE_SITE) e
//    POST /turnstile confere a resposta no Cloudflare (secret TURNSTILE_SECRET). Sem as duas, o app não pede nada.
// Opcional: binding de Rate Limiting "LIMITE" (senão vale o contador em memória abaixo).

const PROJETO = 'minhas-financas-1ed86';
const ORIGENS = ['https://mossapp.pages.dev', 'https://victxrrdgs.github.io', 'http://localhost:8080'];
const POR_MINUTO = 10;
const JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

let chaves = null, chavesAte = 0;
async function chavesGoogle() {
  if (chaves && Date.now() < chavesAte) return chaves;
  const r = await fetch(JWKS);
  const idade = /max-age=(\d+)/.exec(r.headers.get('cache-control') || '');
  chaves = (await r.json()).keys || [];
  chavesAte = Date.now() + (idade ? Number(idade[1]) : 3600) * 1000;
  return chaves;
}
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
const lerJSON = (s) => JSON.parse(new TextDecoder().decode(bytes(s)));

// uid do ID token do Firebase, ou null. `agora` em segundos.
export async function uidDoToken(tk, { agora = Date.now() / 1000, buscarChaves = chavesGoogle } = {}) {
  try {
    const [h, p, s] = String(tk || '').split('.');
    if (!s) return null;
    const cab = lerJSON(h), d = lerJSON(p);
    if (cab.alg !== 'RS256' || d.aud !== PROJETO || d.iss !== 'https://securetoken.google.com/' + PROJETO) return null;
    if (!d.sub || !(d.exp > agora) || d.iat > agora + 300) return null;
    const jwk = (await buscarChaves()).find((k) => k.kid === cab.kid);
    if (!jwk) return null;
    const chave = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', chave, bytes(s), new TextEncoder().encode(h + '.' + p));
    return ok ? d.sub : null;
  } catch (e) { return null; }
}

// Limite por usuário: binding de Rate Limiting se existir; senão janela de 1 min em memória (por instância).
const janelas = new Map();
export async function dentroDoLimite(env, uid, agora = Date.now()) {
  if (env.LIMITE) return (await env.LIMITE.limit({ key: uid })).success;
  const min = Math.floor(agora / 60000), j = janelas.get(uid);
  if (!j || j.min !== min) { janelas.set(uid, { min, n: 1 }); if (janelas.size > 500) janelas.clear(); return true; }
  return ++j.n <= POR_MINUTO;
}

function cors(req) {
  const o = req.headers.get('origin') || '';
  return { 'access-control-allow-origin': ORIGENS.includes(o) ? o : ORIGENS[0], 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' };
}
const resposta = (req, obj) => new Response(JSON.stringify(obj), { headers: { 'content-type': 'application/json', ...cors(req) } });

async function porteiro(req, env) {
  let j;
  try { j = JSON.parse(await req.text()); } catch (e) { return resposta(req, { ok: false, erro: 'Pedido inválido.' }); }
  const rota = j && (j.ia ? { ia: String(j.ia) } : j.of ? { of: String(j.of) } : null);
  if (!rota) return resposta(req, { ok: false, erro: 'Pedido inválido.' });
  const uid = await uidDoToken(j.token);
  if (!uid) return resposta(req, { ok: false, erro: 'Entre de novo no app (login expirado).' });
  if (!(await dentroDoLimite(env, uid))) return resposta(req, { ok: false, erro: 'Muitos pedidos seguidos. Espere 1 minuto.' });
  // A rota vai primeiro (o doPost reconhece pelo começo do corpo); o token não segue, o uid conferido sim.
  const corpo = JSON.stringify({ ...rota, totais: j.totais, pergunta: j.pergunta, uid });
  const r = await fetch(env.APPS_SCRIPT_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: corpo });
  const texto = await r.text();
  try { return resposta(req, JSON.parse(texto)); } catch (e) { return resposta(req, { ok: false, erro: 'O bot não respondeu agora (HTTP ' + r.status + ').' }); }
}

async function turnstile(req, env) {
  if (!env.TURNSTILE_SECRET) return resposta(req, { ok: true });
  let token = '';
  try { token = String(JSON.parse(await req.text()).token || ''); } catch (e) { }
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET); form.append('response', token.slice(0, 2048));
  const ip = req.headers.get('cf-connecting-ip'); if (ip) form.append('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  const j = await r.json().catch(() => ({}));
  return resposta(req, { ok: !!j.success });
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === '/config') return resposta(req, { turnstile: env.TURNSTILE_SECRET ? env.TURNSTILE_SITE || '' : '' });
    if (url.pathname === '/turnstile') {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
      if (req.method === 'POST') return turnstile(req, env);
    }
    if (url.pathname === '/app') {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
      if (req.method === 'POST') return porteiro(req, env);
    }
    if (req.method !== 'POST') return new Response('ok');
    if (req.headers.get('x-telegram-bot-api-secret-token') !== env.WEBHOOK_SECRET) return new Response('proibido', { status: 403 });
    const corpo = await req.text();
    ctx.waitUntil(
      fetch(env.APPS_SCRIPT_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: corpo, redirect: 'manual' })
        .then(r => { if (r.status >= 400) console.log('apps script respondeu ' + r.status); })
        .catch(e => console.log('repasse falhou: ' + e.message))
    );
    return new Response('ok');
  }
};
