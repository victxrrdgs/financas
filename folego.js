// "Quantos meses eu aguento" (v4.2): saldo mês a mês até o dinheiro acabar.
// Funções puras: recebem os dados e devolvem objetos; o HTML fica no app.js.
import * as C from './calc.js?v=5.31.0';

export const HORIZONTE = 12;
const SEGURO = /seguro[\s-]*desemprego/i;
export const ehSeguro = (desc) => SEGURO.test(String(desc || ''));

// Recorrência gerada para o mês: `${r.id}_${ym}`.
const daRecorrencia = (D, x) => D.recorrentes.some((r) => String(x.id || '').startsWith(`${r.id}_`));
const ativa = (r, m) => r.inicio && r.inicio <= m && (!r.fim || m <= r.fim);

// Gasto "do dia a dia": o que não é conta fixa nem assinatura (contas avulsas e compras no cartão pela data da compra),
// média dos 3 meses financeiros anteriores que tiveram gasto. Parcelas de compras antigas já estão nas faturas.
// Contas fixas lançadas à mão (mesma descrição de uma recorrência ou de uma conta deste mês em diante) também ficam de fora:
// elas já entram na conta como contas, e contar de novo no dia a dia encurtaria o fôlego à toa.
const chave = (s) => String(s || '').toLowerCase().replace(/\s*·.*$/, '').trim();
export function diaADia(D, ym = C.ymAtual()) {
  const ini = C.periodo(ym)[0];
  const fixas = new Set([...D.recorrentes.map((r) => chave(r.descricao)), ...C.vis(D.contas).filter((c) => c.data >= ini).map((c) => chave(c.descricao))]);
  // Renegociação de fatura e pagamento de cartão não são gasto novo: as parcelas já estão nas faturas.
  const avulsa = (x) => !daRecorrencia(D, x) && !fixas.has(chave(x.descricao)) && x.categoria !== 'Cartão de crédito' && !/renegocia/i.test(x.descricao || '');
  const meses = [1, 2, 3].map((k) => C.somarMes(ym, -k)).map((m) => {
    const contas = C.vis(D.contas).filter((c) => C.noMes(c.data, m) && avulsa(c));
    const compras = C.vis(D.compras).filter((x) => C.noMes(x.data, m) && avulsa(x));
    return [...contas, ...compras].reduce((t, x) => t + (Number(x.valor) || 0) * C.minhaFracao(x), 0);
  });
  const comGasto = meses.filter((v) => v > 0);
  return comGasto.length ? C.r2(comGasto.reduce((t, v) => t + v, 0) / comGasto.length) : 0;
}

// Assinaturas no cartão ainda não lançadas que caem na fatura `fym` (mesma regra de P.eventosFuturos).
function assinaturasNaFatura(D, card, fym) {
  const md = C.somarMes(fym, -1);
  return D.recorrentes.filter((r) => r.tipo === 'compra' && r.carteiraId === card.id && ativa(r, md))
    .filter((r) => !D.compras.some((x) => x.id === `${r.id}_${md}`) && C.mesFatura(card, C.dataNoPeriodo(md, r.dia)) === fym)
    .reduce((t, r) => t + (Number(r.valor) || 0), 0);
}

// opts: { vaga: meses até a vaga (0 = já neste mês) ou null, salario, corte (R$/mês a menos de gasto), extra (dinheiro que entra uma vez, neste mês), comissoes }
export function folego(D, opts = {}) {
  const { vaga = null, salario = 0, corte = 0, extra = 0, comissoes = false } = opts;
  const hoje = C.hojeISO();
  const ym0 = C.ymAtual();
  const yms = Array.from({ length: HORIZONTE }, (_, k) => C.somarMes(ym0, k));
  const idx = (iso) => { const k = yms.indexOf(C.mesDe(iso)); return k; };
  const comVaga = (k) => vaga !== null && vaga !== undefined && k >= vaga;
  const meses = yms.map((m) => ({ ym: m, entradas: [], seguro: 0, salario: 0, contas: [], faturas: [], diaADia: 0 }));

  // Entradas já lançadas e recorrências ainda não geradas
  C.vis(D.entradas).filter((e) => e.data > hoje).forEach((e) => {
    const k = idx(e.data); if (k < 0) return;
    if (ehSeguro(e.descricao)) { if (!comVaga(k)) meses[k].seguro += Number(e.valor) || 0; return; }
    meses[k].entradas.push({ t: e.descricao, v: Number(e.valor) || 0, d: e.data });
  });
  if (comissoes) C.parcelasComissao(D).filter((p) => !p.recebido && p.data >= hoje).forEach((p) => {
    const k = idx(p.data); if (k >= 0) meses[k].entradas.push({ t: `Comissão · ${p.com.empresa}`, v: p.valor, d: p.data });
  });
  // Contas em aberto (as vencidas contam já neste mês)
  C.vis(D.contas).filter((c) => !c.pago).forEach((c) => {
    const k = c.data < hoje ? 0 : idx(c.data); if (k < 0) return;
    meses[k].contas.push({ t: c.descricao, v: Number(c.valor) || 0, d: c.data < hoje ? hoje : c.data });
  });
  yms.forEach((m, k) => {
    D.recorrentes.forEach((r) => {
      if (r.tipo === 'compra' || !ativa(r, m)) return;
      const col = r.tipo === 'entrada' ? D.entradas : D.contas;
      if (col.some((x) => x.id === `${r.id}_${m}`)) return;
      const d = C.dataNoPeriodo(m, r.dia);
      if (d <= hoje) return;
      const v = Number(r.valor) || 0;
      if (r.tipo !== 'entrada') meses[k].contas.push({ t: r.descricao, v, d });
      else if (ehSeguro(r.descricao)) { if (!comVaga(k)) meses[k].seguro += v; }
      else meses[k].entradas.push({ t: r.descricao, v, d });
    });
  });
  // Faturas a vencer (as atrasadas já entram somadas na seguinte), com as parcelas e assinaturas
  C.cartoes(D).forEach((card) => {
    for (let j = -1; j <= HORIZONTE; j++) {
      const f = C.faturaDe(D, card, C.somarMes(ym0, j));
      const v = C.r2(f.valor + assinaturasNaFatura(D, card, f.ym));
      if (f.pago || v <= 0 || f.data < hoje) continue;
      const k = idx(f.data); if (k >= 0) meses[k].faturas.push({ t: f.descricao, v, d: f.data });
    }
  });

  // Dia a dia e corte: no mês atual, só a parte que ainda falta do período
  const base = diaADia(D, ym0);
  const dias = C.diasDoPeriodo(ym0);
  const resto = dias.filter((d) => d > hoje).length / Math.max(1, dias.length);

  let s = C.saldoTotal(D);
  const saldo0 = s;
  meses.forEach((x, k) => {
    if (comVaga(k)) x.salario = Number(salario) || 0;
    x.extra = k === 0 ? C.r2(Math.max(0, Number(extra) || 0)) : 0;
    const fr = k === 0 ? resto : 1;
    x.diaADia = C.r2(base * fr);
    const soma = (l) => C.r2(l.reduce((t, e) => t + e.v, 0));
    x.totalEntradas = soma(x.entradas); x.totalContas = soma(x.contas); x.totalFaturas = soma(x.faturas);
    // O corte pode sair de qualquer gasto (dia a dia, uma assinatura cancelada…), mas não passa do que o mês gasta.
    x.corte = C.r2(Math.min(Math.max(0, Number(corte) || 0) * fr, x.totalContas + x.totalFaturas + x.diaADia));
    x.seguro = C.r2(x.seguro);
    x.ini = C.r2(s);
    s = C.r2(s + x.totalEntradas + x.extra + x.seguro + x.salario - x.totalContas - x.totalFaturas - x.diaADia + x.corte);
    x.fim = s;
  });

  const acaba = meses.findIndex((x) => x.fim < 0);
  // Mês em que o saldo volta a ficar positivo e não cai mais dentro do horizonte (ex.: depois da vaga).
  let volta = -1;
  if (acaba >= 0) for (let k = HORIZONTE - 1; k > acaba && meses[k].fim >= 0; k--) volta = k;
  let ultimoSeguro = -1;
  meses.forEach((x, k) => { if (x.seguro > 0) ultimoSeguro = k; });
  const recSeguro = D.recorrentes.filter((r) => r.tipo === 'entrada' && ehSeguro(r.descricao) && (!r.fim || r.fim >= ym0));
  return {
    saldo0, meses, acaba, volta, ultimoSeguro, diaADiaBase: base,
    // Seguro cadastrado como recorrência sem fim: a conta supõe que ele não para, o que costuma ser otimista demais.
    seguroSemFim: recSeguro.some((r) => !r.fim),
    temSeguro: recSeguro.length > 0 || ultimoSeguro >= 0,
  };
}

// Quantos meses o dinheiro cobre (meses inteiros com saldo ≥ 0) e o rótulo curto do resultado.
export const mesesQueDura = (r) => (r.acaba === -1 ? HORIZONTE : r.acaba);
