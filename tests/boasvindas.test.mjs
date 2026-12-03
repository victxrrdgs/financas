import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../ajuda.js';

const vazio = { contas: [], compras: [], entradas: [], recorrentes: [], carteiras: [] };

test('aparece para conta nova', () => {
  assert.equal(A.mostrarBoasVindas(vazio, {}), true);
});

test('some depois de vista, aqui ou em outro aparelho', () => {
  assert.equal(A.mostrarBoasVindas(vazio, {}, true), false);
  assert.equal(A.mostrarBoasVindas(vazio, { bemVindo: true }), false);
});

test('não aparece para quem já usa o app', () => {
  const muitos = { ...vazio, compras: Array.from({ length: 30 }, (_, i) => ({ id: i })) };
  assert.equal(A.mostrarBoasVindas(muitos, {}), false);
  assert.equal(A.mostrarBoasVindas(vazio, { passosOk: true }), false);
});

test('tem de 2 a 3 cards', () => {
  assert.ok(A.BOAS_VINDAS.length >= 2 && A.BOAS_VINDAS.length <= 3);
});
