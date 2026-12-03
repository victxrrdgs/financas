// Números da tela Hoje (v4.1): cascata do "pode gastar", série de 30 dias e categorias contra a média.
// Funções puras: recebem os dados e devolvem objetos; o HTML fica no app.js.
import * as C from './calc.js?v=5.22.1';

const DIAS_GRAFICO = 30;

// Mesma conta de P.projecao: (saldo + contas e faturas até a próxima entrada) ÷ dias, menos a reserva.
export function cascata(D, p, reserva = 0) {
  const limite = p.prox ? p.prox.d : null;
  const antes = p.ev.filter((e) => e.v < 0 && (limite ? e.d < limite : C.diasAte(e.d) < DIAS_GRAFICO));
  const contas = antes.filter((e) => e.k !== 'fatura');
  const faturas = antes.filter((e) => e.k === 'fatura');
  const soma = (l) => C.r2(l.reduce((t, e) => t - e.v, 0));
  const reservaAplicada = Math.max(0, Number(reserva) || 0);
  const sobra = C.r2(p.saldoAntesDaEntrada - reservaAplicada);
  return {
    saldo: p.saldo0,
    carteiras: C.contasBancarias(D).map((c) => ({ nome: c.nome, valor: C.saldoCarteira(D, c) })),
    contas, faturas, totalContas: soma(contas), totalFaturas: soma(faturas),
    reserva: reservaAplicada, sobra, janela: p.janela, ate: limite,
    porDia: Math.max(0, C.r2(sobra / p.janela)),
  };
}

// Saldo dia a dia (índice = dias a partir de hoje) e os vencimentos de cada dia.
export function grafico30(p) {
  const serie = p.serie.slice(0, DIAS_GRAFICO + 1);
  const eventos = {};
  p.ev.forEach((e) => {
    const n = C.diasAte(e.d);
    if (n < 0 || n > DIAS_GRAFICO) return;
    (eventos[n] = eventos[n] || []).push(e);
  });
  let pior = 0;
  serie.forEach((x, i) => { if (x.s < serie[pior].s) pior = i; });
  return { serie, eventos, pior, falta: serie[pior].s < 0 ? -serie[pior].s : 0 };
}

// Gasto do mês por categoria, com a média dos 3 meses anteriores (só conta os meses que tiveram gasto).
export function categoriasVsMedia(D, ym) {
  const atual = Object.fromEntries(C.gastosPorCategoria(D, ym));
  const antes = [1, 2, 3].map((k) => Object.fromEntries(C.gastosPorCategoria(D, C.somarMes(ym, -k))));
  const meses = Math.max(1, antes.filter((m) => Object.keys(m).length > 0).length);
  return Object.entries(atual).map(([cat, valor]) => {
    const media = C.r2(antes.reduce((t, m) => t + (m[cat] || 0), 0) / meses);
    return { cat, valor, media };
  }).sort((a, b) => b.valor - a.valor);
}

// Lançamentos que formam o gasto de uma categoria no mês (mesmas regras de C.gastosPorCategoria).
export function lancamentosDaCategoria(D, ym, cat) {
  const k = (x) => x || 'Outros';
  const l = [];
  C.vis(D.contas).filter((c) => C.noMes(c.data, ym) && k(c.categoria) === cat)
    .forEach((c) => l.push({ data: c.data, descricao: c.descricao, valor: C.r2(c.valor * C.minhaFracao(c)) }));
  C.cartoes(D).forEach((card) => {
    C.vis(D.compras).filter((x) => x.carteiraId === card.id && k(x.categoria) === cat).forEach((cp) => {
      C.parcelasDe(cp, card).filter((p) => C.noMes(C.diaNoMes(p.ym, card.vencimento), ym))
        .forEach((p) => l.push({ data: cp.data, descricao: cp.descricao, valor: C.r2(p.valor * C.minhaFracao(cp)) }));
    });
  });
  (D.divGastos || []).filter((x) => C.noMes(x.data, ym) && k(x.categoria) === cat)
    .forEach((x) => l.push({ data: x.data, descricao: x.descricao || 'Conta dividida', valor: x.valor }));
  return l.filter((x) => x.valor > 0).sort((a, b) => (b.data || '').localeCompare(a.data || ''));
}
