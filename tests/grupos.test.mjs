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
