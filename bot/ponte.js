// Ponte do bot (Cloudflare Worker). O Telegram chama este Worker por webhook; ele responde 200 na hora
// e repassa o update ao app da Web do Apps Script, que roda o doPost. O 302 do Google é ignorado.
// Secrets do Worker: APPS_SCRIPT_URL (.../exec?k=SEGREDO) e WEBHOOK_SECRET (o mesmo do setWebhook).
// Os valores aparecem no Telegram com /ponte (só para o dono do bot).
export default {
  async fetch(req, env, ctx) {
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
