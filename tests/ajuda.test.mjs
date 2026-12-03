import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../ajuda.js';

test('ajuda: todo texto tem título e passos, sem emoji', () => {
  for (const [k, a] of Object.entries(A.AJUDA)) {
    assert.ok(a.t && a.passos.length, k);
    assert.ok(!/\p{Extended_Pictographic}/u.test(JSON.stringify(a).replace(/[→×]/g, '')), `emoji em ${k}`);
  }
});

test('ajuda: botão só para chave conhecida, com rótulo para leitor de tela', () => {
  assert.match(A.botao('fechamento'), /data-ajuda="fechamento"[^>]*aria-label="Ajuda: Fechamento × vencimento"/);
  assert.equal(A.botao('nao-existe'), '');
  assert.match(A.corpoHTML('parcelas'), /<ol class="ajuda-passos"><li>/);
});

test('primeiros passos: conta nova mostra tudo por fazer', () => {
  const D = { carteiras: [], recorrentes: [], contas: [], compras: [], entradas: [] };
  assert.deepEqual(Object.values(A.passosFeitos(D)), [false, false, false, false, false]);
  assert.equal(A.mostrarPassos(D, false), true);
  assert.equal(A.mostrarPassos(D, true), false); // dispensado
});

test('primeiros passos: cada passo reconhece o dado certo e some quando completo', () => {
  const D = {
    carteiras: [{ tipo: 'conta' }, { tipo: 'cartao' }],
    recorrentes: [{ tipo: 'conta' }, { tipo: 'entrada' }],
    contas: [{ recorrenteId: 'r1' }], compras: [], entradas: [],
  };
  const f = A.passosFeitos(D);
  assert.deepEqual(f, { conta: true, cartao: true, fixa: true, gasto: false, renda: true });
  D.compras.push({ valor: 10 });
  assert.equal(A.mostrarPassos(D, false), false);
});

test('primeiros passos: financiamento não conta como conta fixa; muitos dados escondem o checklist', () => {
  const D = { carteiras: [], recorrentes: [{ tipo: 'conta', financiamento: true }], contas: [], compras: [], entradas: [] };
  assert.equal(A.passosFeitos(D).fixa, false);
  D.contas = Array.from({ length: 30 }, () => ({ recorrenteId: null }));
  assert.equal(A.mostrarPassos(D, false), false);
});

test('primeiros passos: "não uso cartão" conta o passo como feito', () => {
  const D = { carteiras: [{ tipo: 'conta' }], recorrentes: [{ tipo: 'conta' }, { tipo: 'entrada' }], contas: [], compras: [{}], entradas: [] };
  assert.equal(A.mostrarPassos(D, false), true);
  assert.equal(A.mostrarPassos(D, false, true), false);
});
