// Fechamento do mês em cards (Fase 7): só monta os textos a partir de números já calculados.
// d = { nome, r, rAnt, cats: [{cat, valor, media}], dividas: {total, pct, antes} | null, cx: {noMes, total, n} | null }

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

// Variação percentual de b para a (null sem base).
export function variacao(a, b) {
  if (!(Number(b) > 0)) return null;
  return Math.round(((Number(a) - Number(b)) / Number(b)) * 100);
}

export function cards(d, fmt) {
  const l = [];
  const { r, rAnt } = d;
  l.push({ k: 'numeros', cap: `${d.nome} em números`, big: r.sobra >= 0 ? fmt(r.sobra) : `−${fmt(-r.sobra)}`,
    sub: `${r.sobra >= 0 ? 'sobrou' : 'faltou'} · entrou ${fmt(r.entrou)}, saiu ${fmt(r.pago)}`, cls: r.sobra >= 0 ? 'pos' : 'neg' });
  const top = (d.cats || [])[0];
  if (top && top.valor > 0) {
    const vm = variacao(top.valor, top.media);
    l.push({ k: 'categoria', cap: 'Onde mais foi dinheiro', big: top.cat,
      sub: `${fmt(top.valor)}${vm === null ? '' : vm === 0 ? ' · igual à média' : ` · ${Math.abs(vm)}% ${vm > 0 ? 'acima' : 'abaixo'} da média`}` });
  }
  if (rAnt && (rAnt.pago > 0 || rAnt.entrou > 0)) {
    const v = variacao(r.pago, rAnt.pago);
    const dif = r2(r.pago - rAnt.pago);
    l.push({ k: 'comparacao', cap: 'Comparado ao mês anterior', big: v === null ? fmt(r.pago) : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}%`,
      sub: dif === 0 ? 'gastou o mesmo' : `gastou ${fmt(Math.abs(dif))} a ${dif > 0 ? 'mais' : 'menos'}`, cls: dif > 0 ? 'neg' : dif < 0 ? 'pos' : '' });
  }
  if (d.dividas && d.dividas.total > 0) {
    const menos = d.dividas.antes != null ? r2(d.dividas.antes - d.dividas.total) : null;
    l.push({ k: 'dividas', cap: 'Dívidas', big: `${d.dividas.pct}% pago`,
      sub: `faltam ${fmt(d.dividas.total)}${menos > 0 ? ` · ${fmt(menos)} a menos que no último fechamento` : ''}`, cls: menos > 0 ? 'pos' : '' });
  } else if (d.dividas && d.dividas.antes > 0) {
    l.push({ k: 'dividas', cap: 'Dívidas', big: 'Zeradas', sub: 'nenhuma dívida em aberto', cls: 'pos' });
  }
  if (d.cx && d.cx.n > 0) {
    l.push({ k: 'caixinhas', cap: 'Caixinhas', big: d.cx.noMes > 0 ? `+${fmt(d.cx.noMes)}` : fmt(d.cx.total),
      sub: d.cx.noMes > 0 ? `guardado no mês · ${fmt(d.cx.total)} no total` : d.cx.noMes < 0 ? `retirou ${fmt(-d.cx.noMes)} · ${fmt(d.cx.total)} guardado` : 'guardado no total · nada entrou este mês',
      cls: d.cx.noMes > 0 ? 'pos' : '' });
  }
  return l;
}

// Totais que vão para a IA (só números agregados e nomes de categoria).
export function totaisIA(d) {
  return {
    mesFechado: d.nome, entrou: d.r.entrou, saiu: d.r.pago, sobra: d.r.sobra,
    mesAnterior: d.rAnt ? { entrou: d.rAnt.entrou, saiu: d.rAnt.pago, sobra: d.rAnt.sobra } : null,
    categorias: (d.cats || []).slice(0, 6).map((c) => ({ categoria: c.cat, noMes: c.valor, media3meses: c.media })),
    dividas: d.dividas ? { emAberto: d.dividas.total, pctPago: d.dividas.pct, noFechamentoAnterior: d.dividas.antes } : null,
    caixinhas: d.cx ? { guardadoNoMes: d.cx.noMes, totalGuardado: d.cx.total } : null,
  };
}
