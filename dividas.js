// Dívidas interativas (v4.3): barra empilhada que encolhe mês a mês, efeito do extra mensal e quitações de verdade.
// Funções puras: recebem as dívidas (P.listaDividas) e devolvem objetos; o HTML fica no app.js.
import * as C from './calc.js?v=5.31.0';
import * as P from './planos.js?v=5.31.0';

// Uma cor por dívida (paleta categórica validada no fundo #15171c). O lima fica para "quitada".
export const CORES = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#9085e9'];
export const MAX_COLUNAS = 25; // hoje + 24 meses; além disso as barras ficariam finas demais

// A cor segue a dívida, não a posição na lista: sai de um hash do id, e só desvia para a próxima livre se colidir.
// Assim, quando uma dívida some, as outras não mudam de cor (a não ser numa colisão).
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
export function coresDe(ds) {
  const out = {}; const usadas = new Set();
  [...ds].sort((a, b) => String(a.id).localeCompare(String(b.id))).forEach((d) => {
    let i = hash(d.id) % CORES.length;
    for (let n = 0; n < CORES.length && usadas.has(i); n++) i = (i + 1) % CORES.length;
    usadas.add(i); out[d.id] = CORES[i];
  });
  return out;
}

// Nome curto para as marcas do gráfico: "Inter · saldo negativo" → "Inter"; "Acordo Pão de Açúcar 6x" → "Acordo Pão…".
export function curto(nome) {
  const s = String(nome || '').split(/\s+[·\-–]\s+/)[0].trim();
  return s.length > 12 ? s.slice(0, 11).trimEnd() + '…' : s;
}

// Saldo de cada dívida no fim de cada mês do plano. Coluna 0 = hoje.
export function saldosEm(ds, sim, k) {
  if (k === 0) return Object.fromEntries(ds.map((d) => [d.id, d.saldo]));
  const l = sim.linhas[k - 1];
  return l ? { ...l.saldos } : Object.fromEntries(ds.map((d) => [d.id, 0]));
}
export const totalEm = (ds, sim, k) => C.r2(Object.values(saldosEm(ds, sim, k)).reduce((t, v) => t + v, 0));

// Colunas do gráfico: do hoje até a quitação no plano sem extra (o extra só encurta; as colunas finais ficam vazias).
export function colunas(ds, base, com = base) {
  const n = Math.min(MAX_COLUNAS, base.meses + 1);
  return Array.from({ length: n }, (_, k) => ({ k, saldos: saldosEm(ds, com, k), total: totalEm(ds, com, k), totalBase: totalEm(ds, base, k), quitadas: (com.linhas[k - 1]?.quitadas) || [] }));
}

// Efeito de separar `extra` a mais por mês: novo prazo, juros a menos e quais dívidas zeram antes.
export function efeitoExtra(ds, aporte, extra, estrategia = 'avalanche') {
  const base = P.simular(ds, aporte, estrategia);
  const com = extra > 0 ? P.simular(ds, aporte + extra, estrategia) : base;
  const ok = base.viavel && com.viavel;
  return {
    base, com,
    meses: ok ? base.meses - com.meses : 0,
    juros: ok ? C.r2(Math.max(0, base.juros - com.juros)) : 0,
    adiantadas: ok ? ds.filter((d) => com.quitacao[d.id] < base.quitacao[d.id]).map((d) => ({ id: d.id, de: base.quitacao[d.id], para: com.quitacao[d.id] })) : [],
  };
}

// Quitações de verdade: dívidas que estavam na lista da última visita e sumiram (última parcela paga, saldo coberto).
// vistas: [{ id, nome }] guardado em prefs. Devolve as que sumiram e a lista nova para guardar.
export function quitadasDesde(ds, vistas) {
  const agora = ds.map((d) => ({ id: d.id, nome: d.nome }));
  if (!Array.isArray(vistas)) return { sumiram: [], agora };
  const ids = new Set(ds.map((d) => d.id));
  return { sumiram: vistas.filter((v) => !ids.has(v.id)), agora };
}
export const mesmaLista = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x.id === b[i].id && x.nome === b[i].nome);
