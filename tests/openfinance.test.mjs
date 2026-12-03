// Testes do Open Finance na caixa de entrada (v5.7). Rodar: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../caixa.js';

const carteiras = [{ id: 'nu', nome: 'Nubank', tipo: 'cartao' }, { id: 'it', nome: 'Itaú', tipo: 'banco' }, { id: 'din', nome: 'Dinheiro', tipo: 'dinheiro' }];

test('captura do banco mantém a origem e o id da Pluggy', () => {
  const r = K.lancamentoDaCaptura({ tipo: 'conta', valor: 18.5, descricao: 'Padaria', data: '2026-12-01', carteiraId: 'it', origem: 'openfinance', ofId: 'abc' }, carteiras);
  assert.equal(r.col, 'contas');
  assert.equal(r.doc.origem, 'openfinance');
  assert.equal(r.doc.ofId, 'abc');
  const n = K.lancamentoDaCaptura({ tipo: 'compra', valor: 10, data: '2026-12-01', carteiraId: 'nu' }, carteiras);
  assert.equal(n.doc.origem, 'captura');
  assert.equal(n.doc.ofId, undefined);
});

test('compra parcelada do banco vira compra com as parcelas', () => {
  const r = K.lancamentoDaCaptura({ tipo: 'compra', valor: 600, parcelas: 6, data: '2026-12-01', carteiraId: 'nu', origem: 'openfinance' }, carteiras);
  assert.equal(r.col, 'compras');
  assert.equal(r.doc.parcelas, 6);
  assert.equal(r.doc.valor, 600);
});

test('porDia agrupa e ordena do dia mais recente', () => {
  const g = K.porDia([{ id: 'a', data: '2026-11-30' }, { id: 'b', data: '2026-12-01' }, { id: 'c', data: '2026-11-30' }]);
  assert.deepEqual(g.map(([d, l]) => [d, l.length]), [['2026-12-01', 1], ['2026-11-30', 2]]);
});

test('repetidoDe acha o mesmo valor a até 1 dia, inclusive pela data de pagamento', () => {
  const D = { compras: [{ id: 'x', valor: 42.9, data: '2026-11-30' }], contas: [{ id: 'y', valor: 100, data: '2026-12-10', pagoEm: '2026-12-02' }], entradas: [{ id: 'z', valor: 50, data: '2026-12-01' }] };
  assert.equal(K.repetidoDe({ tipo: 'compra', valor: 42.9, data: '2026-12-01' }, D).id, 'x');
  assert.equal(K.repetidoDe({ tipo: 'compra', valor: 42.9, data: '2026-12-03' }, D), null);
  assert.equal(K.repetidoDe({ tipo: 'conta', valor: 100, data: '2026-12-01' }, D).id, 'y');
  assert.equal(K.repetidoDe({ tipo: 'compra', valor: 50, data: '2026-12-01' }, D), null, 'entrada não conta como gasto repetido');
  assert.equal(K.repetidoDe({ tipo: 'entrada', valor: 50, data: '2026-12-01' }, D).id, 'z');
  assert.equal(K.repetidoDe({ tipo: 'compra', valor: 42.9, data: '2026-12-01' }, { compras: [{ valor: 42.9, data: '2026-12-01', excluida: true }] }), null);
});

test('conferencia de saldo', () => {
  assert.deepEqual(K.conferencia(1500.004, 1500), { ok: true, diferenca: 0 });
  assert.deepEqual(K.conferencia(1450.5, 1500), { ok: false, diferenca: -49.5 });
});

test('carteirasPara: cartão com cartão, conta com banco/dinheiro', () => {
  assert.deepEqual(K.carteirasPara({ tipo: 'cartao' }, carteiras).map((c) => c.id), ['nu']);
  assert.deepEqual(K.carteirasPara({ tipo: 'conta' }, carteiras).map((c) => c.id), ['it', 'din']);
});

test('dadoVelho: mais de 36 h ou sem data', async () => {
  const K = await import('../caixa.js');
  const agora = Date.parse('2026-12-03T12:00:00Z');
  assert.equal(K.dadoVelho('2026-12-03T08:00:00Z', agora), false);
  assert.equal(K.dadoVelho('2026-12-01T08:00:00Z', agora), true);
  assert.equal(K.dadoVelho('', agora), true);
  assert.equal(K.dadoVelho(agora - 3600000, agora), false);
});
