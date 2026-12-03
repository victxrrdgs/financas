import { test } from 'node:test';
import assert from 'node:assert/strict';
import ponte, { uidDoToken, dentroDoLimite } from '../bot/ponte.js';

const b64 = (b) => Buffer.from(b).toString('base64url');
const par = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', par.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const buscarChaves = async () => [jwk];
const agora = 1_800_000_000;
async function token(mudar = {}, kid = 'k1') {
  const h = b64(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' }));
  const p = b64(JSON.stringify({ aud: 'minhas-financas-1ed86', iss: 'https://securetoken.google.com/minhas-financas-1ed86', sub: 'u1', iat: agora - 10, exp: agora + 3000, ...mudar }));
  const s = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', par.privateKey, new TextEncoder().encode(h + '.' + p));
  return `${h}.${p}.${b64(new Uint8Array(s))}`;
}

test('token válido devolve o uid', async () => {
  assert.equal(await uidDoToken(await token(), { agora, buscarChaves }), 'u1');
});
test('token vencido, de outro projeto, com chave desconhecida ou adulterado é recusado', async () => {
  assert.equal(await uidDoToken(await token({ exp: agora - 1 }), { agora, buscarChaves }), null);
  assert.equal(await uidDoToken(await token({ aud: 'outro' }), { agora, buscarChaves }), null);
  assert.equal(await uidDoToken(await token({}, 'k2'), { agora, buscarChaves }), null);
  const [h, , s] = (await token()).split('.');
  const falso = b64(JSON.stringify({ aud: 'minhas-financas-1ed86', iss: 'https://securetoken.google.com/minhas-financas-1ed86', sub: 'dono', iat: agora, exp: agora + 3000 }));
  assert.equal(await uidDoToken(`${h}.${falso}.${s}`, { agora, buscarChaves }), null);
  assert.equal(await uidDoToken('lixo', { agora, buscarChaves }), null);
});
test('limite por minuto em memória', async () => {
  const t = 60_000 * 1000;
  for (let i = 0; i < 10; i++) assert.equal(await dentroDoLimite({}, 'x', t), true);
  assert.equal(await dentroDoLimite({}, 'x', t), false);
  assert.equal(await dentroDoLimite({}, 'y', t), true);
  assert.equal(await dentroDoLimite({}, 'x', t + 60_000), true);
});
test('/app sem token válido não chega ao Apps Script; com CORS do app', async () => {
  const antes = globalThis.fetch; let chamou = false;
  globalThis.fetch = async () => { chamou = true; return new Response('{}'); };
  try {
    const req = new Request('https://w.dev/app', { method: 'POST', headers: { origin: 'https://victxrrdgs.github.io' }, body: JSON.stringify({ ia: 'insight', token: 'x.y.z' }) });
    const r = await ponte.fetch(req, { APPS_SCRIPT_URL: 'https://as/exec?k=1' }, {});
    assert.equal(r.headers.get('access-control-allow-origin'), 'https://victxrrdgs.github.io');
    assert.equal((await r.json()).ok, false);
    assert.equal(chamou, false);
  } finally { globalThis.fetch = antes; }
});
test('webhook do Telegram continua exigindo o segredo', async () => {
  const r = await ponte.fetch(new Request('https://w.dev/', { method: 'POST', body: '{}' }), { WEBHOOK_SECRET: 's' }, { waitUntil() {} });
  assert.equal(r.status, 403);
});
test('Turnstile: sem chaves não pede nada; com chaves confere no Cloudflare', async () => {
  const cfg = await (await ponte.fetch(new Request('https://w.dev/config'), {}, {})).json();
  assert.equal(cfg.turnstile, '');
  const env = { TURNSTILE_SITE: 'site', TURNSTILE_SECRET: 'seg' };
  assert.equal((await (await ponte.fetch(new Request('https://w.dev/config'), env, {})).json()).turnstile, 'site');
  const antes = globalThis.fetch; let enviado;
  globalThis.fetch = async (u, o) => { enviado = o.body; return Response.json({ success: o.body.get('response') === 'bom' }); };
  try {
    const pedir = (token) => ponte.fetch(new Request('https://w.dev/turnstile', { method: 'POST', body: JSON.stringify({ token }) }), env, {}).then((r) => r.json());
    assert.equal((await pedir('bom')).ok, true);
    assert.equal(enviado.get('secret'), 'seg');
    assert.equal((await pedir('ruim')).ok, false);
  } finally { globalThis.fetch = antes; }
});
