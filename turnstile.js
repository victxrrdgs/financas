// Turnstile (CAPTCHA grátis do Cloudflare) nos convites e no link público (?ver=).
// A chave do site vem do Worker (GET /config, variável TURNSTILE_SITE) e a resposta é conferida lá
// (POST /turnstile, secret TURNSTILE_SECRET). Sem chave configurada, não pede nada.
import { buscar, carregarScript } from './rede.js?v=5.30.0';

export const PORTEIRO = 'https://ponte-bot.victxrrdgs.workers.dev';
const API = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let config = null, liberadoAte = 0;

async function chaveDoSite() {
  if (!config) config = buscar(`${PORTEIRO}/config`, {}, 8000, 'Verificação').then((r) => r.json()).catch(() => ({}));
  return (await config).turnstile || '';
}

// Mostra o desafio na caixa que `abrirCaixa()` devolve (só chamada se precisar) e resolve true quando o Worker confirmar (vale 10 min).
// Se o Worker não responde ou não há chave, libera: é uma barreira contra robôs, não o controle de acesso.
export async function verificarHumano(abrirCaixa) {
  if (Date.now() < liberadoAte) return true;
  const site = await chaveDoSite();
  if (!site) return true;
  try { await carregarScript(API, null, 15000, 'Verificação'); } catch (e) { return true; }
  const caixa = abrirCaixa();
  const token = await new Promise((ok) => {
    caixa.innerHTML = '<p class="vazio-txt">Confirmando que você não é um robô…</p><div class="ts-caixa"></div>';
    window.turnstile.render(caixa.querySelector('.ts-caixa'), { sitekey: site, language: 'pt-br', theme: 'dark', callback: ok, 'error-callback': () => ok(''), 'expired-callback': () => ok('') });
  });
  if (!token) return false;
  try {
    const r = await buscar(`${PORTEIRO}/turnstile`, { method: 'POST', body: JSON.stringify({ token }) }, 10000, 'Verificação');
    const j = await r.json();
    if (j.ok) { liberadoAte = Date.now() + 10 * 60000; return true; }
  } catch (e) { return true; }
  return false;
}
