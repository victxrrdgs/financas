// Chamadas externas com tempo limite (v5.5): Firebase, app da Web do bot (IA), CDNs (ExcelJS, QR).
// Se estourar o tempo ou der erro, a promessa rejeita com Indisponivel e quem chamou só esconde aquele bloco.
export class Indisponivel extends Error {
  constructor(oque, causa) { super(`${oque} indisponível agora`); this.name = 'Indisponivel'; this.oque = oque; this.causa = causa; }
}

// Corre a promessa contra um relógio. Não cancela o trabalho de fundo; só para de esperar.
export function comTempo(promessa, ms, oque = 'Serviço') {
  let t;
  const relogio = new Promise((_, rej) => { t = setTimeout(() => rej(new Indisponivel(oque, 'tempo')), ms); });
  return Promise.race([Promise.resolve(promessa), relogio]).finally(() => clearTimeout(t));
}

// fetch com AbortController: corta a conexão no tempo limite; resposta não-OK também vira Indisponivel.
export async function buscar(url, opcoes = {}, ms = 15000, oque = 'Serviço') {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...opcoes, signal: ctl.signal });
    if (!r.ok) throw new Indisponivel(oque, `HTTP ${r.status}`);
    return r;
  } catch (e) {
    throw e instanceof Indisponivel ? e : new Indisponivel(oque, e && e.name === 'AbortError' ? 'tempo' : e);
  } finally { clearTimeout(t); }
}

// Carrega um <script> de CDN uma vez só, com tempo limite e SRI. Falhou: tira a tag para tentar de novo depois.
const scripts = new Map();
export function carregarScript(src, integridade, ms = 20000, oque = 'Biblioteca') {
  if (scripts.has(src)) return scripts.get(src);
  const p = comTempo(new Promise((ok, erro) => {
    const s = document.createElement('script');
    s.src = src; s.async = true;
    if (integridade) { s.integrity = integridade; s.crossOrigin = 'anonymous'; }
    s.onload = ok; s.onerror = () => erro(new Indisponivel(oque, 'rede'));
    document.head.append(s);
  }), ms, oque).catch((e) => { scripts.delete(src); document.querySelector(`script[src="${src}"]`)?.remove(); throw e; });
  scripts.set(src, p);
  return p;
}
