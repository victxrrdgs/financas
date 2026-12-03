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

// ---------- Categorias de rolê (D2): iguais para todo grupo e 1:1 ----------
// Cada uma aponta para uma categoria pessoal, onde a minha parte cai nos relatórios.
export const CATS_GRUPO = {
  'Alimentação': { e: '🍔', c: '#facc15', pessoal: 'Restaurantes' },
  'Bebidas': { e: '🍺', c: '#fb923c', pessoal: 'Restaurantes' },
  'Mercado': { e: '🛒', c: '#4ade80', pessoal: 'Alimentação' },
  'Lazer': { e: '🎮', c: '#f472b6', pessoal: 'Lazer' },
  'Transporte': { e: '🚗', c: '#60a5fa', pessoal: 'Transporte' },
  'Hospedagem': { e: '🏨', c: '#c084fc', pessoal: 'Lazer' },
  'Casa': { e: '🏠', c: '#ff8a4c', pessoal: 'Moradia' },
  'Outros': { e: '📦', c: '#a1a1aa', pessoal: 'Outros' },
};
// Gastos antigos só têm a categoria pessoal: traduz para a de rolê mais próxima.
const DE_PESSOAL = { Restaurantes: 'Alimentação', 'Alimentação': 'Mercado', Lazer: 'Lazer', Transporte: 'Transporte', Moradia: 'Casa', 'Água/Luz/Internet': 'Casa' };
export const catGrupo = (g) => (g && CATS_GRUPO[g.catGrupo] ? g.catGrupo : DE_PESSOAL[g && g.categoria] || 'Outros');
export const catPessoal = (k) => (CATS_GRUPO[k] || CATS_GRUPO.Outros).pessoal;

// Resumo do grupo: total gasto, minha parte, por categoria (maior primeiro) e por pessoa (pagou × consumiu).
export function resumoGrupo(gastos, membros = [], eu = null) {
  const cat = {}; const pes = Object.fromEntries(membros.map((u) => [u, { pagou: 0, consumiu: 0 }]));
  const p = (u) => (pes[u] = pes[u] || { pagou: 0, consumiu: 0 });
  let total = 0;
  gastos.forEach((g) => {
    total += cent(g.valor);
    const k = catGrupo(g); cat[k] = (cat[k] || 0) + cent(g.valor);
    Object.entries(g.pagadores || {}).forEach(([u, v]) => { p(u).pagou += cent(v); });
    Object.entries(g.partes || {}).forEach(([u, v]) => { p(u).consumiu += cent(v); });
  });
  return {
    total: real(total),
    minha: eu && pes[eu] ? real(pes[eu].consumiu) : 0,
    porCategoria: Object.entries(cat).sort((a, b) => b[1] - a[1]).map(([k, c]) => ({ categoria: k, valor: real(c), pct: total ? c / total : 0 })),
    porPessoa: Object.entries(pes).map(([u, x]) => ({ uid: u, pagou: real(x.pagou), consumiu: real(x.consumiu) })).sort((a, b) => b.consumiu - a.consumiu),
  };
}

// Visão geral: o que cada pessoa me deve (positivo) ou eu devo a ela (negativo), somando todos os grupos.
// fontes: [{ id, gastos, acertos }] (grupos) e extras: [{ id, uid, valor }] (ex.: a conexão 1:1 antiga).
// Usa a dívida entre pares (porPar), que é a relação real entre as duas pessoas, sem a simplificação do grupo.
export function visaoGeral(fontes, eu, extras = []) {
  const m = new Map();
  const add = (uid, id, c) => {
    if (!c) return;
    const x = m.get(uid) || { uid, total: 0, onde: [] };
    x.total += c; x.onde.push({ id, valor: real(c) }); m.set(uid, x);
  };
  fontes.forEach((f) => porPar(f.gastos || [], f.acertos || []).forEach((t) => {
    if (t.para === eu) add(t.de, f.id, cent(t.valor));
    else if (t.de === eu) add(t.para, f.id, -cent(t.valor));
  }));
  extras.forEach((e) => add(e.uid, e.id, cent(e.valor)));
  const pessoas = [...m.values()].filter((x) => x.total !== 0).map((x) => ({ ...x, total: real(x.total) })).sort((a, b) => b.total - a.total);
  return {
    pessoas,
    meDevem: real(pessoas.filter((x) => x.total > 0).reduce((t, x) => t + cent(x.total), 0)),
    devo: real(-pessoas.filter((x) => x.total < 0).reduce((t, x) => t + cent(x.total), 0)),
  };
}

export const catDePessoal = (k) => DE_PESSOAL[k] || 'Outros';

// D1: a conexão 1:1 antiga vira um 1:1 de grupo. Cada item vira um gasto (pagou tudo quem pagou; a "parte" é de
// quem não pagou) e cada acerto com valor vira acerto. Ids fixos (cx_…) para não duplicar se rodar de novo.
// Se o saldo do grupo não bater com o saldo em aberto da conexão (item marcado sem acerto), entra um acerto de ajuste.
// Devolve { gastos: [[id, dados]], acertos: [[id, dados]] }; quem grava (eu) fica como criadoPor, o autor original em `autor`.
export function migrarConexao(itens, acertos, eu, outro, agora = Date.now()) {
  const gastos = itens.filter((x) => Number(x.valor) > 0 && (x.pagou === eu || x.pagou === outro)).map((x) => {
    const valor = real(cent(x.valor)); const parte = real(Math.min(cent(x.parte), cent(x.valor)));
    const quem = x.pagou; const devedor = quem === eu ? outro : eu;
    const partes = { [devedor]: parte }; const resto = real(cent(valor) - cent(parte));
    if (resto > 0) partes[quem] = resto;
    const d = {
      descricao: x.descricao || 'Item dividido', valor, data: x.data || '', categoria: x.categoria || 'Outros', catGrupo: catDePessoal(x.categoria),
      pagadores: { [quem]: valor }, partes, modo: 'valor', pesos: { ...partes },
      criadoPor: eu, criadoEm: x.criadoEm || agora, autor: x.criadoPor || null, migrado: true,
    };
    if (x.lancado && x.origem && x.criadoPor) Object.assign(d, { origem: x.origem, lancadoPor: x.criadoPor });
    return [`cx_${x.id}`, d];
  });
  const acs = acertos.filter((a) => Number(a.valor) > 0 && [eu, outro].includes(a.de) && [eu, outro].includes(a.para) && a.de !== a.para)
    .map((a) => [`cx_${a.id}`, { de: a.de, para: a.para, valor: real(cent(a.valor)), data: a.data || '', em: a.em || agora, criadoPor: eu, migrado: true }]);
  // Saldo em aberto da conexão (positivo = o outro me deve) × saldo do grupo depois da conversão.
  const alvo = itens.filter((x) => !x.pago).reduce((t, x) => t + (x.pagou === eu ? 1 : -1) * cent(x.parte), 0);
  const tem = cent(saldos(gastos.map(([, g]) => g), acs.map(([, a]) => a), [eu, outro])[eu] || 0);
  const dif = alvo - tem;
  if (dif) acs.push(['cx_ajuste', { de: dif > 0 ? eu : outro, para: dif > 0 ? outro : eu, valor: real(Math.abs(dif)), data: new Date(agora).toISOString().slice(0, 10), em: agora, criadoPor: eu, migrado: true, ajuste: true }]);
  return { gastos, acertos: acs };
}

// Gasto dividido com data de acerto (v5.6): o dinheiro que muda de mão vira lançamento meu no dia do acerto.
// Por gasto com `acertoEm`: líquido = o que paguei − a minha parte. Negativo → conta a pagar; positivo → entrada.
// Quitação em ordem de data (gastos sem acertoEm também consomem, por serem mais antigos):
//   dívidas cobertas = o que paguei em acertos + compensação; créditos cobertos = o que recebi + compensação,
//   onde compensação = min(total que devo, total que me devem) (um abate o outro sem Pix).
// Devolve [{ id, gastoId, tipo: 'conta'|'entrada', valor, data, descricao, categoria, acertado, acertadoEm }].
export function lancamentosAcerto(gid, gastos, acertos, eu) {
  // Gasto parcelado com data de acerto: cada parcela é um item (e vira uma conta ou entrada no mês dela).
  const itens = gastos.flatMap((g) => {
    const liq = cent((g.pagadores || {})[eu]) - cent((g.partes || {})[eu]);
    const n = nParcelas(g);
    if (n < 2 || !g.acertoEm) return [{ g, liq, data: g.acertoEm || g.data || '', k: null }];
    const partes = dividirCent(Math.abs(liq), n);
    return partes.map((c, k) => ({ g, liq: Math.sign(liq) * c, data: dataParcela(g.acertoEm, k), k, n }));
  }).filter((x) => x.liq !== 0).sort((a, b) => a.data.localeCompare(b.data) || String(a.g.id).localeCompare(String(b.g.id)) || (a.k || 0) - (b.k || 0));
  // Sem compensação (v5.28): o que eu devo e o que me devem correm separados; cada lado só fica acertado com
  // pagamento registrado naquela direção. Pagamento ligado a um gasto (gastoId) quita as parcelas DELE primeiro;
  // o resto (saldo geral) quita na ordem da data.
  const lig = { conta: {}, entrada: {} }; const datasLig = {};
  acertos.filter((a) => a.gastoId).forEach((a) => {
    const t = a.de === eu ? 'conta' : a.para === eu ? 'entrada' : null; if (!t) return;
    lig[t][a.gastoId] = (lig[t][a.gastoId] || 0) + cent(a.valor);
    if (!datasLig[a.gastoId] || (a.data || '') > datasLig[a.gastoId]) datasLig[a.gastoId] = a.data || '';
  });
  const soltos = { conta: acertos.filter((a) => a.de === eu && !a.gastoId).sort((a, b) => (a.data || '').localeCompare(b.data || '')),
    entrada: acertos.filter((a) => a.para === eu && !a.gastoId).sort((a, b) => (a.data || '').localeCompare(b.data || '')) };
  const pool = { conta: soltos.conta.reduce((t, a) => t + cent(a.valor), 0), entrada: soltos.entrada.reduce((t, a) => t + cent(a.valor), 0) };
  const usado = { conta: 0, entrada: 0 };
  // Data em que o acumulado dos pagamentos soltos alcança `alvo`.
  const quando = (lista, alvo, padrao) => { let s = 0; for (const a of lista) { s += cent(a.valor); if (s >= alvo) return a.data || padrao; } return padrao; };
  const out = [];
  itens.forEach(({ g, liq, data, k, n }) => {
    const tipo = liq < 0 ? 'conta' : 'entrada';
    const precisa = Math.abs(liq);
    const doLig = Math.min(lig[tipo][g.id] || 0, precisa); if (doLig) lig[tipo][g.id] -= doLig;
    const doPool = Math.min(pool[tipo], precisa - doLig); pool[tipo] -= doPool; usado[tipo] += doPool;
    if (!g.acertoEm) return;
    const acertado = doLig + doPool >= precisa;
    out.push({
      id: `ac_${gid}_${g.id}${k === null || k === undefined ? '' : `_${k + 1}`}`, gastoId: g.id, tipo, valor: real(precisa), data, descricao: `${g.descricao || 'Gasto dividido'}${n ? ` (${k + 1}/${n})` : ''}`, categoria: g.categoria || 'Outros',
      acertado, acertadoEm: acertado ? (doPool ? quando(soltos[tipo], usado[tipo], data) : datasLig[g.id] || data) : null,
    });
  });
  return out;
}

// A minha parte de um gasto que pesa nos relatórios como gasto dividido: com data de acerto, o que eu devo
// já vira conta a pagar (no mês do acerto), então aqui fica só o que eu mesmo paguei da minha parte.
export function minhaParteRelatorio(g, eu) {
  const parte = Number((g.partes || {})[eu]) || 0;
  if (!g.acertoEm) return parte;
  return real(Math.min(cent(parte), cent((g.pagadores || {})[eu])));
}

// D5: conta por itens (restaurante). Cada item é dividido igual entre quem consumiu; serviço (10%) e gorjeta/extra
// entram na proporção do que cada um consumiu. Centavos: a sobra vai para quem consumiu mais.
// itens: [{ descricao, valor, quem: [uid] }]; devolve { subtotal, servico, extra, total, partes } ou null.
export function partesPorItens(itens, { servico = false, extra = 0 } = {}) {
  const sub = {};
  const validos = (itens || []).filter((i) => cent(i.valor) > 0 && (i.quem || []).length);
  if (!validos.length) return null;
  validos.forEach((i) => {
    const c = cent(i.valor); const q = [...new Set(i.quem)];
    const base = Math.floor(c / q.length); let resto = c - base * q.length;
    q.forEach((u) => { sub[u] = (sub[u] || 0) + base + (resto-- > 0 ? 1 : 0); });
  });
  const subtotal = Object.values(sub).reduce((t, c) => t + c, 0);
  const add = Math.round(servico ? subtotal * 0.1 : 0) + Math.max(0, cent(extra));
  const us = Object.keys(sub).sort((a, b) => sub[b] - sub[a]);
  const out = Object.fromEntries(us.map((u) => [u, sub[u] + Math.floor((add * sub[u]) / subtotal)]));
  let resto = subtotal + add - Object.values(out).reduce((t, c) => t + c, 0);
  for (let i = 0; resto > 0; i = (i + 1) % us.length) { out[us[i]]++; resto--; }
  return {
    subtotal: real(subtotal), servico: real(Math.round(servico ? subtotal * 0.1 : 0)), extra: real(Math.max(0, cent(extra))),
    total: real(subtotal + add), partes: Object.fromEntries(Object.entries(out).map(([u, c]) => [u, real(c)])),
  };
}

// D5: gasto que se repete todo mês no grupo (aluguel, internet da casa). Devolve as cópias que faltam até `ateYm`,
// com id fixo {base}_{AAAA-MM} (quem abrir primeiro gera; a outra pessoa grava o mesmo documento).
export function recorrenciasFaltando(gastos, ateYm) {
  const ids = new Set(gastos.map((g) => g.id));
  const out = [];
  gastos.filter((g) => g.repete && !g.recDe && g.data).forEach((g) => {
    const dia = Number(g.data.slice(8, 10));
    let [a, m] = g.data.slice(0, 7).split('-').map(Number);
    for (let k = 0; k < 36; k++) {
      m++; if (m > 12) { m = 1; a++; }
      const ym = `${a}-${String(m).padStart(2, '0')}`;
      if (ym > ateYm || (g.ateYm && ym > g.ateYm)) break;
      const id = `${g.id}_${ym}`;
      if (ids.has(id)) continue;
      const ult = new Date(a, m, 0).getDate();
      const data = `${ym}-${String(Math.min(dia, ult)).padStart(2, '0')}`;
      const { id: _i, repete: _r, ateYm: _a, ...resto } = g;
      out.push([id, { ...resto, data, acertoEm: data, recDe: g.id, criadoEm: Date.now() }]);
    }
  });
  return out;
}

// Pagamento de um gasto específico (ex.: o celular pago em parcelas): o acerto leva gastoId.
// devidoNoGasto: quanto `de` deve a `para` só por este gasto (a parte de `de` na proporção do que `para` pagou).
export function devidoNoGasto(g, de, para) {
  const pag = g.pagadores || {}; const tot = Object.values(pag).reduce((t, v) => t + cent(v), 0);
  if (!tot || de === para) return 0;
  return real(Math.round((cent((g.partes || {})[de]) * cent(pag[para])) / tot));
}
// Pagamentos ligados a cada gasto, de `de` para `para`: { gastoId: { pago, lista: [acertos por data] } }.
export function pagamentosPorGasto(acertos, de, para) {
  const out = {};
  acertos.filter((a) => a.gastoId && a.de === de && a.para === para).sort((a, b) => (a.data || '').localeCompare(b.data || '') || (a.em || 0) - (b.em || 0)).forEach((a) => {
    const x = out[a.gastoId] = out[a.gastoId] || { pago: 0, lista: [] };
    x.pago = real(cent(x.pago) + cent(a.valor)); x.lista.push(a);
  });
  return out;
}

// Quanto falta em cada gasto que `de` deve a `para`. Primeiro descontam os pagamentos ligados ao gasto; depois os
// pagamentos do saldo geral (de `de` para `para`) abatem os mais antigos primeiro.
// Devolve [{ gasto, devido, pago (ligado), falta }] dos gastos com dívida, do mais antigo para o mais novo.
export function emAbertoPorGasto(gastos, acertos, de, para) {
  const ligados = pagamentosPorGasto(acertos, de, para);
  const linhas = gastos.map((g) => {
    const devido = devidoNoGasto(g, de, para); const pago = (ligados[g.id] || {}).pago || 0;
    return { gasto: g, devido, pago, falta: Math.max(0, cent(devido) - cent(pago)) };
  }).filter((x) => x.devido > 0).sort((a, b) => (a.gasto.data || '').localeCompare(b.gasto.data || '') || String(a.gasto.id).localeCompare(String(b.gasto.id)));
  const soma = (l) => l.reduce((t, a) => t + cent(a.valor), 0);
  // Só pagamentos de `de` para `para` (sem abater o que `para` deve a `de`: cada lado é controlado à parte).
  let pool = soma(acertos.filter((a) => a.de === de && a.para === para && !a.gastoId));
  linhas.forEach((x) => { const c = Math.min(pool, x.falta); x.falta -= c; pool -= c; });
  return linhas.map((x) => ({ ...x, falta: real(x.falta) }));
}

// ---------- Parcelas no gasto do grupo ----------
export const nParcelas = (g) => Math.max(1, Math.min(48, Math.floor(Number(g && g.parcelas) || 1)));
// Divide centavos em n partes; a sobra fica nas primeiras.
function dividirCent(c, n) { const b = Math.floor(c / n); let r = c - b * n; return Array.from({ length: n }, () => b + (r-- > 0 ? 1 : 0)); }
// Data da parcela k (0 = a primeira), no mesmo dia do mês (ou no último dia, se o mês for mais curto).
export function dataParcela(iso, k) {
  let [a, m, d] = String(iso).split('-').map(Number);
  m += k; a += Math.floor((m - 1) / 12); m = ((m - 1) % 12) + 1;
  const ult = new Date(a, m, 0).getDate();
  return `${a}-${String(m).padStart(2, '0')}-${String(Math.min(d, ult)).padStart(2, '0')}`;
}
// Situação das parcelas de quanto `de` deve neste gasto: { n, valor (de cada), pagas, proxima (data) } ou null.
// "falta" vem de emAbertoPorGasto (pagamentos ligados + saldo geral abatendo os mais antigos).
export function situacaoParcelas(g, devido, falta) {
  const n = nParcelas(g); if (n < 2 || !(devido > 0)) return null;
  const ps = dividirCent(cent(devido), n);
  let pago = cent(devido) - cent(falta); let pagas = 0;
  for (const c of ps) { if (pago >= c) { pagas++; pago -= c; } else break; }
  const base = g.acertoEm || g.data;
  return { n, valor: real(ps[ps.length - 1]), pagas, proxima: pagas < n && base ? dataParcela(base, pagas) : null };
}
