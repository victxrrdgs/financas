// Testes da caixa de entrada e das regras de categoria (v5.2). Rodar: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as K from '../caixa.js';

const carteiras = [{ id: 'nu', nome: 'Nubank', tipo: 'cartao' }, { id: 'it', nome: 'Itaú', tipo: 'banco' }];

test('chaveLoja igual à do bot', () => {
  assert.equal(K.chaveLoja('IFOOD *Ifood 123'), 'ifood ifood');
  assert.equal(K.chaveLoja('Padaria Pão Quente'), 'padaria pao quente');
  assert.equal(K.idRegra('Padaria Pão Quente'), 'padaria-pao-quente');
});

test('captura no cartão vira compra com a categoria escolhida', () => {
  const r = K.lancamentoDaCaptura({ tipo: 'compra', valor: 42.9, descricao: 'ifood', data: '2026-12-01', carteiraId: 'nu', categoria: 'Outros' }, carteiras, 'Restaurantes');
  assert.equal(r.col, 'compras');
  assert.equal(r.doc.categoria, 'Restaurantes');
  assert.equal(r.doc.parcelas, 1);
});

test('captura na conta vira conta paga; sem carteira dá erro; entrada não precisa', () => {
  const r = K.lancamentoDaCaptura({ tipo: 'conta', valor: 10, descricao: 'pix', data: '2026-12-01', carteiraId: 'it' }, carteiras);
  assert.equal(r.col, 'contas');
  assert.equal(r.doc.pago, true);
  assert.equal(r.doc.pagoEm, '2026-12-01');
  assert.ok(K.lancamentoDaCaptura({ tipo: 'compra', valor: 10, data: '2026-12-01' }, carteiras).erro);
  assert.equal(K.lancamentoDaCaptura({ tipo: 'entrada', valor: 10, data: '2026-12-01' }, carteiras).col, 'entradas');
});

test('ordem e lista de regras', () => {
  assert.deepEqual(K.ordenarCapturas([{ id: 'a', criadoEm: 1 }, { id: 'b', criadoEm: 2 }]).map((x) => x.id), ['b', 'a']);
  assert.deepEqual(K.listarRegras([{ chave: 'b' }, { chave: '' }, { chave: 'a' }]).map((x) => x.chave), ['a', 'b']);
});
