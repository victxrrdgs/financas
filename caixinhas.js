// Caixinhas (Fase 7): objetivos com valor-alvo e prazo. O dinheiro entra e sai por transferências
// ligadas a uma conta (de/para = 'cx:{id}'), então o que está guardado sai do saldo e do "pode gastar".

export const PREFIXO = 'cx:';
export const ehCaixinha = (id) => typeof id === 'string' && id.startsWith(PREFIXO);
export const idCaixinha = (id) => (ehCaixinha(id) ? id.slice(PREFIXO.length) : null);
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

// Meses inteiros entre o mês de hoje e o prazo (o próprio mês do prazo conta).
export function mesesAte(prazo, ymHoje) {
  if (!prazo) return null;
  const [pa, pm] = prazo.split('-').map(Number); const [ha, hm] = ymHoje.split('-').map(Number);
  return Math.max(1, (pa - ha) * 12 + (pm - hm) + 1);
}

// Quanto guardar por mês para chegar no prazo (null sem prazo ou já atingida).
export function porMes(m, ymHoje) {
  const falta = r2(Number(m.alvo) - Number(m.guardado || 0));
  const n = mesesAte(m.prazo, ymHoje);
  if (!n || falta <= 0) return null;
  return r2(Math.ceil((falta / n) * 100) / 100);
}

export const pct = (m) => (Number(m.alvo) > 0 ? Math.min(100, Math.round((Number(m.guardado || 0) / Number(m.alvo)) * 100)) : 0);

// Guardar (sinal 1) ou retirar (-1). Sem conta: só muda o guardado, sem mexer em saldo.
// Retirada nunca passa do que está guardado. Devolve { valor, guardado, transf } ou null.
export function movimento(m, valor, sinal, carteiraId, data) {
  let v = r2(valor);
  if (!(v > 0)) return null;
  if (sinal < 0) v = Math.min(v, r2(m.guardado));
  if (!(v > 0)) return null;
  const guardado = r2(Number(m.guardado || 0) + v * sinal);
  const cx = PREFIXO + m.id;
  const transf = carteiraId
    ? { valor: v, data, metaId: m.id, de: sinal > 0 ? carteiraId : cx, para: sinal > 0 ? cx : carteiraId }
    : null;
  return { valor: v, guardado, transf };
}

// Quanto entrou (líquido) nas caixinhas num mês, pelas transferências.
export function guardadoNoMes(transferencias, noMes) {
  return r2(transferencias.filter((t) => t.metaId && noMes(t.data))
    .reduce((s, t) => s + (ehCaixinha(t.para) ? 1 : -1) * (Number(t.valor) || 0), 0));
}
