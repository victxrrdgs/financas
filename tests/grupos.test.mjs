import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../grupos.js';

test('grupos: divisão igual fecha o total, com a sobra do arredondamento nos primeiros', () => {
  assert.deepEqual(G.calcularPartes(100, 'igual', ['a', 'b', 'c']), { a: 33.34, b: 33.33, c: 33.33 });
  assert.deepEqual(G.calcularPartes(90, 'igual', ['a', 'b']), { a: 45, b: 45 });
});

test('grupos: divisão por valor, porcentagem e cotas', () => {
  assert.deepEqual(G.calcularPartes(100, 'valor', ['a', 'b'], { a: 70, b: 30 }), { a: 70, b: 30 });
  assert.equal(G.calcularPartes(100, 'valor', ['a', 'b'], { a: 70, b: 20 }), null); // não fecha o total
  assert.deepEqual(G.calcularPartes(200, 'pct', ['a', 'b'], { a: 25, b: 75 }), { a: 50, b: 150 });
  assert.equal(G.calcularPartes(200, 'pct', ['a', 'b'], { a: 25, b: 70 }), null);   // não soma 100%
  assert.deepEqual(G.calcularPartes(120, 'cotas', ['a', 'b', 'c'], { a: 2, b: 1, c: 1 }), { a: 60, b: 30, c: 30 });
});

test('grupos: saldos, acertos e mínimo de transferências', () => {
  const gastos = [
    { pagadores: { a: 90 }, partes: G.calcularPartes(90, 'igual', ['a', 'b', 'c']) },  // b e c devem 30 cada a a
    { pagadores: { b: 60 }, partes: G.calcularPartes(60, 'igual', ['b', 'c']) },       // c deve 30 a b
  ];
  const s = G.saldos(gastos, [], ['a', 'b', 'c']);
  assert.deepEqual(s, { a: 60, b: 0, c: -60 });
  assert.deepEqual(G.simplificar(s), [{ de: 'c', para: 'a', valor: 60 }]);         // 1 Pix em vez de 3 dívidas
  assert.equal(G.porPar(gastos, []).length, 3);                                    // sem simplificar: b→a, c→a e c→b
  const depois = G.saldos(gastos, [{ de: 'c', para: 'a', valor: 60 }], ['a', 'b', 'c']);
  assert.deepEqual(G.simplificar(depois), []);
});

test('grupos: vários pagadores', () => {
  const g = { pagadores: { a: 50, b: 50 }, partes: { a: 25, b: 25, c: 25, d: 25 } };
  assert.deepEqual(G.saldos([g], [], ['a', 'b', 'c', 'd']), { a: 25, b: 25, c: -25, d: -25 });
  assert.equal(G.simplificar(G.saldos([g], [], [])).length, 2);
});

test('pix: CRC16 do exemplo do manual do BC e copia e cola completo', () => {
  assert.equal(G.crc16('00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304'), '1D3D');
  const p = G.pixCopiaECola({ chave: 'fulano@exemplo.com', nome: 'José da Silva', cidade: 'São Paulo', valor: 42.5 });
  assert.match(p, /^000201/);
  assert.ok(p.includes('5405' + '42.50'));
  assert.ok(p.includes('5913JOSE DA SILVA'));
  assert.ok(p.includes('6009SAO PAULO'));
  assert.equal(p.slice(-4), G.crc16(p.slice(0, -4)));
});

test('grupos: 1:1 usa o nome da outra pessoa como título', () => {
  const g = { tipo: '1:1', nome: 'Rafa', membros: ['eu'], nomes: { eu: 'Eu' } };
  assert.equal(G.eh11(g), true);
  assert.equal(G.tituloGrupo(g, 'eu'), 'Rafa');
  assert.equal(G.tituloGrupo({ ...g, membros: ['eu', 'r'], nomes: { eu: 'Eu', r: 'Rafaella' } }, 'eu'), 'Rafaella');
  assert.equal(G.tituloGrupo({ nome: 'Casa', membros: ['eu'] }, 'eu'), 'Casa');
  assert.equal(G.eh11({ nome: 'Casa' }), false);
});

test('grupos: categorias de rolê e tradução das antigas', () => {
  assert.equal(G.catGrupo({ catGrupo: 'Bebidas', categoria: 'Restaurantes' }), 'Bebidas');
  assert.equal(G.catGrupo({ categoria: 'Restaurantes' }), 'Alimentação');   // gasto antigo
  assert.equal(G.catGrupo({ categoria: 'Alimentação' }), 'Mercado');
  assert.equal(G.catGrupo({ categoria: 'Saúde' }), 'Outros');
  assert.equal(G.catPessoal('Bebidas'), 'Restaurantes');
  assert.equal(G.catPessoal('Hospedagem'), 'Lazer');
  assert.equal(G.catPessoal('xyz'), 'Outros');
});

test('grupos: resumo por categoria e por pessoa', () => {
  const gastos = [
    { valor: 90, catGrupo: 'Alimentação', pagadores: { a: 90 }, partes: { a: 30, b: 30, c: 30 } },
    { valor: 60, catGrupo: 'Bebidas', pagadores: { b: 60 }, partes: { b: 30, c: 30 } },
    { valor: 30, categoria: 'Restaurantes', pagadores: { c: 30 }, partes: { a: 15, c: 15 } },
  ];
  const r = G.resumoGrupo(gastos, ['a', 'b', 'c'], 'a');
  assert.equal(r.total, 180);
  assert.equal(r.minha, 45);
  assert.deepEqual(r.porCategoria.map((x) => [x.categoria, x.valor]), [['Alimentação', 120], ['Bebidas', 60]]);
  assert.deepEqual(r.porPessoa.find((x) => x.uid === 'c'), { uid: 'c', pagou: 30, consumiu: 75 });
});

test('grupos: visão geral soma a mesma pessoa em vários grupos', () => {
  const viagem = { id: 'v', gastos: [{ pagadores: { eu: 100 }, partes: { eu: 50, ana: 50 } }], acertos: [] };
  const casa = { id: 'c', gastos: [{ pagadores: { ana: 60 }, partes: { eu: 30, ana: 30 } }, { pagadores: { bia: 40 }, partes: { eu: 20, bia: 20 } }], acertos: [] };
  const v = G.visaoGeral([viagem, casa], 'eu', [{ id: 'cx', uid: 'ana', valor: 5 }]);
  assert.deepEqual(v.pessoas.map((p) => [p.uid, p.total, p.onde.length]), [['ana', 25, 3], ['bia', -20, 1]]);
  assert.equal(v.meDevem, 25);
  assert.equal(v.devo, 20);
  // Depois do acerto com a Bia ela some da lista.
  casa.acertos = [{ de: 'eu', para: 'bia', valor: 20 }];
  assert.deepEqual(G.visaoGeral([casa], 'eu').pessoas.map((p) => p.uid), ['ana']);
});

test('grupos: conexão antiga vira 1:1 de grupo com o mesmo saldo', () => {
  const itens = [
    { id: 'i1', descricao: 'Mercado', valor: 100, parte: 50, pagou: 'eu', categoria: 'Alimentação', data: '2026-11-02', criadoPor: 'eu', lancado: true, origem: { col: 'compras', id: 'c1' }, pago: true },
    { id: 'i2', descricao: 'Pizza', valor: 80, parte: 40, pagou: 'rafa', categoria: 'Restaurantes', data: '2026-11-20', criadoPor: 'rafa', pago: false },
    { id: 'i3', descricao: 'Presente', valor: 60, parte: 60, pagou: 'rafa', data: '2026-11-25', criadoPor: 'rafa', pago: false },
  ];
  const acertos = [{ id: 'a1', de: 'rafa', para: 'eu', valor: 50, data: '2026-11-10' }, { id: 'a0', de: 'eu', para: 'rafa', valor: 0 }];
  const m = G.migrarConexao(itens, acertos, 'eu', 'rafa', Date.UTC(2026, 11, 3));
  assert.equal(m.gastos.length, 3);
  const [id1, g1] = m.gastos[0];
  assert.equal(id1, 'cx_i1');
  assert.deepEqual(g1.partes, { rafa: 50, eu: 50 });
  assert.equal(g1.lancadoPor, 'eu');
  assert.deepEqual(g1.origem, { col: 'compras', id: 'c1' });
  assert.equal(g1.catGrupo, 'Mercado');
  assert.deepEqual(m.gastos[2][1].partes, { eu: 60 });           // "tudo é seu"
  assert.equal(m.gastos[1][1].lancadoPor, undefined);
  assert.equal(m.acertos.length, 1);                             // o de valor zero fica de fora; sem ajuste
  // Saldo igual ao da conexão: eu devo 40 + 60 = 100.
  const s = G.saldos(m.gastos.map(([, g]) => g), m.acertos.map(([, a]) => a), ['eu', 'rafa']);
  assert.equal(s.eu, -100);
});

test('grupos: migração com item marcado sem acerto ganha ajuste', () => {
  const itens = [{ id: 'i1', valor: 100, parte: 50, pagou: 'eu', pago: true }, { id: 'i2', valor: 30, parte: 15, pagou: 'rafa', pago: false }];
  const m = G.migrarConexao(itens, [], 'eu', 'rafa', Date.UTC(2026, 11, 3));
  const aj = m.acertos.find(([id]) => id === 'cx_ajuste')[1];
  assert.deepEqual([aj.de, aj.para, aj.valor, aj.data], ['rafa', 'eu', 50, '2026-12-03']);
  const s = G.saldos(m.gastos.map(([, g]) => g), m.acertos.map(([, a]) => a), ['eu', 'rafa']);
  assert.equal(s.eu, -15);
});

test('grupos: conta por itens com 10% e gorjeta', () => {
  const r = G.partesPorItens([
    { valor: 60, quem: ['a', 'b'] },          // 30 / 30
    { valor: 40, quem: ['a'] },               // a: 40
    { valor: 10, quem: ['a', 'b', 'c'] },     // 3,34 / 3,33 / 3,33
  ], { servico: true, extra: 5 });
  assert.equal(r.subtotal, 110);
  assert.equal(r.servico, 11);
  assert.equal(r.total, 126);
  assert.equal(Object.values(r.partes).reduce((t, v) => Math.round((t + v) * 100) / 100, 0), 126);
  assert.ok(r.partes.a > r.partes.b && r.partes.b > r.partes.c);
  assert.equal(G.partesPorItens([{ valor: 10, quem: [] }]), null);
});

test('grupos: recorrência no grupo gera os meses que faltam, sem repetir', () => {
  const base = { id: 'alug', repete: true, data: '2026-10-31', valor: 1500, descricao: 'Aluguel', pagadores: { a: 1500 }, partes: { a: 750, b: 750 } };
  const f = G.recorrenciasFaltando([base, { id: 'alug_2026-11', recDe: 'alug', data: '2026-11-30' }], '2027-02');
  assert.deepEqual(f.map(([id, g]) => [id, g.data]), [['alug_2026-12', '2026-12-31'], ['alug_2027-01', '2027-01-31'], ['alug_2027-02', '2027-02-28']]);
  assert.equal(f[0][1].recDe, 'alug');
  assert.equal(f[0][1].repete, undefined);
  assert.deepEqual(G.recorrenciasFaltando([{ ...base, ateYm: '2026-11' }], '2027-02').map(([id]) => id), ['alug_2026-11']); // parou em novembro
});

test('grupos: pagamento por gasto (celular em parcelas)', () => {
  const cel = { id: 'cel', valor: 1200, pagadores: { rafa: 1200 }, partes: { eu: 1200 } };
  const jantar = { id: 'j', valor: 100, pagadores: { rafa: 60, eu: 40 }, partes: { eu: 50, rafa: 50 } };
  assert.equal(G.devidoNoGasto(cel, 'eu', 'rafa'), 1200);
  assert.equal(G.devidoNoGasto(jantar, 'eu', 'rafa'), 30);   // minha parte 50 × 60% que ela pagou
  const acs = [
    { de: 'eu', para: 'rafa', valor: 200, gastoId: 'cel', data: '2026-12-05' },
    { de: 'eu', para: 'rafa', valor: 50, data: '2026-12-06' },                 // saldo geral
    { de: 'eu', para: 'rafa', valor: 200, gastoId: 'cel', data: '2027-01-05' },
  ];
  const p = G.pagamentosPorGasto(acs, 'eu', 'rafa');
  assert.equal(p.cel.pago, 400);
  assert.equal(p.cel.lista.length, 2);
  assert.equal(p.j, undefined);
  // O saldo geral conta todos os acertos, ligados ou não.
  assert.equal(G.saldos([cel], acs, ['eu', 'rafa']).eu, -750);
});

test('grupos: o que falta por gasto abate os mais antigos com o saldo geral', () => {
  const gastos = [
    { id: 'uber', data: '2026-11-20', pagadores: { rafa: 30 }, partes: { eu: 15, rafa: 15 } },
    { id: 'pizza', data: '2026-12-01', pagadores: { rafa: 80 }, partes: { eu: 40, rafa: 40 } },
    { id: 'merc', data: '2026-12-02', pagadores: { eu: 100 }, partes: { eu: 70, rafa: 30 } },   // ela me deve 30
    { id: 'cel', data: '2026-12-01', pagadores: { rafa: 1200 }, partes: { eu: 1200 } },
  ];
  const acertos = [{ de: 'eu', para: 'rafa', valor: 15 }, { de: 'eu', para: 'rafa', valor: 200, gastoId: 'cel' }];
  const l = G.emAbertoPorGasto(gastos, acertos, 'eu', 'rafa');
  const f = Object.fromEntries(l.map((x) => [x.gasto.id, x.falta]));
  assert.equal(f.uber, 0);        // pago com os 15 do saldo geral
  assert.equal(f.cel, 1000);      // só o pagamento ligado (o que ela me deve não abate)
  assert.equal(f.pizza, 40);
  // Do outro lado: o mercado que ela me deve continua em aberto, mesmo eu devendo mais.
  assert.equal(G.emAbertoPorGasto(gastos, acertos, 'rafa', 'eu').find((x) => x.gasto.id === 'merc').falta, 30);
});

test('grupos: gasto parcelado vira uma conta por mês e mostra parcelas pagas', () => {
  const cel = { id: 'cel', descricao: 'Celular', valor: 1000, data: '2026-12-01', acertoEm: '2027-01-31', parcelas: 10, pagadores: { rafa: 1000 }, partes: { eu: 1000 } };
  const l = G.lancamentosAcerto('g', [cel], [], 'eu');
  assert.equal(l.length, 10);
  assert.deepEqual([l[0].id, l[0].valor, l[0].data, l[0].descricao], ['ac_g_cel_1', 100, '2027-01-31', 'Celular (1/10)']);
  assert.equal(l[1].data, '2027-02-28');                // fevereiro curto
  assert.equal(l[9].data, '2027-10-31');
  // Pagou 250: duas parcelas inteiras pagas (a terceira pela metade); as contas 1 e 2 ficam acertadas.
  const l2 = G.lancamentosAcerto('g', [cel], [{ de: 'eu', para: 'rafa', valor: 250, data: '2027-02-10' }], 'eu');
  assert.deepEqual(l2.slice(0, 3).map((x) => x.acertado), [true, true, false]);
  assert.deepEqual(G.situacaoParcelas(cel, 1000, 750), { n: 10, valor: 100, pagas: 2, proxima: '2027-03-31' });
  assert.equal(G.situacaoParcelas({ ...cel, parcelas: 1 }, 1000, 750), null);
  assert.equal(G.dataParcela('2026-11-15', 3), '2027-02-15');
});
