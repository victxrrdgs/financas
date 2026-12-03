import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../fechamento.js';

const fmt = (v) => `R$${v}`;
const base = { nome: 'Novembro', r: { entrou: 3000, pago: 2500, sobra: 500 }, rAnt: { entrou: 3000, pago: 2000, sobra: 1000 },
  cats: [{ cat: 'Mercado', valor: 900, media: 600 }], dividas: { total: 4000, pct: 30, antes: 4500 }, cx: { noMes: 200, total: 800, n: 1 } };

test('monta os cards na ordem', () => {
  const c = F.cards(base, fmt);
  assert.deepEqual(c.map((x) => x.k), ['numeros', 'categoria', 'comparacao', 'dividas', 'caixinhas']);
  assert.equal(c[0].big, 'R$500');
  assert.match(c[1].sub, /50% acima da média/);
  assert.equal(c[2].big, '+25%');
  assert.match(c[2].sub, /R\$500 a mais/);
  assert.match(c[3].sub, /R\$500 a menos/);
  assert.equal(c[4].big, '+R$200');
});

test('sem dados opcionais, só o essencial', () => {
  const c = F.cards({ nome: 'X', r: { entrou: 0, pago: 100, sobra: -100 }, cats: [] }, fmt);
  assert.deepEqual(c.map((x) => x.k), ['numeros']);
  assert.equal(c[0].cls, 'neg');
});

test('dívidas zeradas comemora', () => {
  const c = F.cards({ ...base, dividas: { total: 0, pct: 100, antes: 300 } }, fmt);
  assert.equal(c.find((x) => x.k === 'dividas').big, 'Zeradas');
});

test('variação e totais para a IA', () => {
  assert.equal(F.variacao(150, 100), 50);
  assert.equal(F.variacao(10, 0), null);
  const t = F.totaisIA(base);
  assert.equal(t.saiu, 2500);
  assert.equal(t.dividas.noFechamentoAnterior, 4500);
});
