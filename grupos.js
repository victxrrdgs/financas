// Grupos (Fase 5): divisão de gastos entre várias pessoas, saldos, "quem deve para quem" e Pix.
// Funções puras: recebem os dados e devolvem objetos; o HTML fica no app.js.
// Valores em centavos por dentro, para a soma das partes bater sempre com o total.
const cent = (v) => Math.round((Number(v) || 0) * 100);
const real = (c) => c / 100;

// Partes de cada pessoa num gasto. modo: 'igual' | 'valor' | 'pct' | 'cotas'.
// pesos: { uid: número } (valor em R$, % ou cotas; ignorado no 'igual'). Só os participantes entram.
// A sobra do arredondamento vai para os primeiros da lista, um centavo cada.
export function calcularPartes(valor, modo, participantes, pesos = {}) {
  const total = cent(valor);
  const ps = [...new Set(participantes)].filter(Boolean);
  if (!ps.length || total <= 0) return null;
  if (modo === 'valor') {
    const out = Object.fromEntries(ps.map((u) => [u, cent(pesos[u])]));
    if (Object.values(out).some((c) => c < 0) || Object.values(out).reduce((t, c) => t + c, 0) !== total) return null;
    return Object.fromEntries(Object.entries(out).map(([u, c]) => [u, real(c)]));
  }
  const w = ps.map((u) => (modo === 'igual' ? 1 : Math.max(0, Number(pesos[u]) || 0)));
  const soma = w.reduce((t, x) => t + x, 0);
  if (soma <= 0) return null;
  if (modo === 'pct' && Math.abs(soma - 100) > 0.01) return null;
  const base = w.map((x) => Math.floor((total * x) / soma));
  let resto = total - base.reduce((t, c) => t + c, 0);
  for (let i = 0; resto > 0; i = (i + 1) % ps.length) { if (w[i] > 0) { base[i]++; resto--; } }
  return Object.fromEntries(ps.map((u, i) => [u, real(base[i])]));
}

// Saldo de cada pessoa: o que pagou − a sua parte; acertos: quem pagou (de) sobe, quem recebeu (para) desce.
// Positivo = tem a receber; negativo = deve.
export function saldos(gastos, acertos, membros = []) {
  const s = Object.fromEntries(membros.map((u) => [u, 0]));
  const add = (u, c) => { s[u] = (s[u] || 0) + c; };
  gastos.forEach((g) => {
    Object.entries(g.pagadores || {}).forEach(([u, v]) => add(u, cent(v)));
    Object.entries(g.partes || {}).forEach(([u, v]) => add(u, -cent(v)));
  });
  acertos.forEach((a) => { add(a.de, cent(a.valor)); add(a.para, -cent(a.valor)); });
  return Object.fromEntries(Object.entries(s).map(([u, c]) => [u, real(c)]));
}

// Mínimo de transferências: quem mais deve paga para quem mais tem a receber, até zerar.
export function simplificar(sal) {
  const dev = Object.entries(sal).map(([u, v]) => [u, cent(v)]).filter(([, c]) => c < 0).sort((a, b) => a[1] - b[1]);
  const cre = Object.entries(sal).map(([u, v]) => [u, cent(v)]).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
  const out = [];
  let i = 0; let j = 0;
  while (i < dev.length && j < cre.length) {
    const c = Math.min(-dev[i][1], cre[j][1]);
    if (c > 0) out.push({ de: dev[i][0], para: cre[j][0], valor: real(c) });
    dev[i][1] += c; cre[j][1] -= c;
    if (dev[i][1] === 0) i++;
    if (cre[j][1] === 0) j++;
  }
  return out;
}

// Sem simplificar: cada participante deve a cada pagador na proporção do que ele pagou; depois, o líquido por par.
export function porPar(gastos, acertos) {
  const m = new Map();
  const add = (de, para, c) => {
    if (de === para || !c) return;
    const k = de < para ? `${de}|${para}` : `${para}|${de}`;
    m.set(k, (m.get(k) || 0) + (de < para ? c : -c));
  };
  gastos.forEach((g) => {
    const pag = Object.entries(g.pagadores || {}).map(([u, v]) => [u, cent(v)]);
    const tot = pag.reduce((t, [, c]) => t + c, 0); if (!tot) return;
    Object.entries(g.partes || {}).forEach(([u, v]) => pag.forEach(([p, c]) => add(u, p, Math.round((cent(v) * c) / tot))));
  });
  acertos.forEach((a) => add(a.para, a.de, cent(a.valor)));
  const out = [];
  m.forEach((c, k) => { const [a, b] = k.split('|'); if (c > 0) out.push({ de: a, para: b, valor: real(c) }); else if (c < 0) out.push({ de: b, para: a, valor: real(-c) }); });
  return out.sort((x, y) => y.valor - x.valor);
}

// ---------- Pix: BR Code estático (copia e cola), padrão EMV do Banco Central ----------
export function crc16(txt) {
  let crc = 0xffff;
  for (let i = 0; i < txt.length; i++) {
    crc ^= txt.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
const campo = (id, v) => `${id}${String(v.length).padStart(2, '0')}${v}`;
// Nome e cidade sem acento e em maiúsculas (o padrão só aceita ASCII), cortados no tamanho máximo.
const ascii = (s, n) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ]/g, '').trim().toUpperCase().slice(0, n);

export function pixCopiaECola({ chave, nome, cidade = 'BRASIL', valor = 0, txid = '***', descricao = '' }) {
  const k = String(chave || '').trim();
  if (!k) return '';
  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', k) + (descricao ? campo('02', ascii(descricao, 40)) : '');
  const corpo = campo('00', '01') + campo('26', conta) + campo('52', '0000') + campo('53', '986')
    + (valor > 0 ? campo('54', (Math.round(valor * 100) / 100).toFixed(2)) : '')
    + campo('58', 'BR') + campo('59', ascii(nome, 25) || 'RECEBEDOR') + campo('60', ascii(cidade, 15) || 'BRASIL')
    + campo('62', campo('05', String(txid).replace(/[^A-Za-z0-9*]/g, '').slice(0, 25) || '***')) + '6304';
  return corpo + crc16(corpo);
}

// Texto pronto para mandar no WhatsApp com o resumo do grupo.
export function textoResumo(nomeGrupo, transf, nomes, fmt) {
  const n = (u) => nomes[u] || 'Alguém';
  if (!transf.length) return `${nomeGrupo}: tudo acertado! ✅`;
  return `${nomeGrupo}: quem deve para quem\n${transf.map((t) => `• ${n(t.de)} → ${n(t.para)}: ${fmt(t.valor)}`).join('\n')}`;
}

// 1:1 = grupo de 2 com tipo '1:1'. O título é o nome da outra pessoa (antes de ela entrar, o nome dado ao criar).
export const eh11 = (g) => !!g && g.tipo === '1:1';
export function tituloGrupo(g, eu) {
  if (!eh11(g)) return g.nome || 'Grupo';
  const outro = (g.membros || []).find((u) => u !== eu);
  return (outro && g.nomes && g.nomes[outro]) || g.nome || 'Nova pessoa';
}
