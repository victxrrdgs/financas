import { test } from 'node:test';
import assert from 'node:assert/strict';
import { empilhar, acaoVoltar } from '../voltar.js';

test('subtela empilha a tela de onde veio; voltar pela seta desempilha', () => {
  let p = empilhar([], { tela: 'mais' }, 'grupos');
  assert.deepEqual(p, [{ tela: 'mais' }]);
  p = empilhar(p, { tela: 'grupos' }, 'grupo');
  assert.deepEqual(p.map((x) => x.tela), ['mais', 'grupos']);
  p = empilhar(p, { tela: 'grupo' }, 'grupos');
  assert.deepEqual(p.map((x) => x.tela), ['mais']);
});

test('aba do dock zera o caminho e volta para a Hoje', () => {
  const p = [{ tela: 'mais' }, { tela: 'grupos' }];
  assert.deepEqual(empilhar(p, { tela: 'grupo' }, 'planejar'), [{ tela: 'inicio' }]);
  assert.deepEqual(empilhar(p, { tela: 'grupo' }, 'inicio'), []);
});

test('mesma tela não empilha de novo', () => {
  const p = [{ tela: 'inicio' }];
  assert.equal(empilhar(p, { tela: 'mais' }, 'mais'), p);
});

test('caminho tem limite', () => {
  let p = [];
  for (let i = 0; i < 50; i++) p = empilhar(p, { tela: 't' + i }, 't' + (i + 1));
  assert.equal(p.length, 30);
});

test('ordem do voltar: ajuda, formulário, tela, sair', () => {
  assert.equal(acaoVoltar({ ajuda: true, modal: true, tela: 'grupo', pilha: [1] }), 'ajuda');
  assert.equal(acaoVoltar({ ajuda: false, modal: true, tela: 'inicio', pilha: [] }), 'modal');
  assert.equal(acaoVoltar({ ajuda: false, modal: false, tela: 'grupo', pilha: [1] }), 'tela');
  assert.equal(acaoVoltar({ ajuda: false, modal: false, tela: 'planejar', pilha: [] }), 'tela');
  assert.equal(acaoVoltar({ ajuda: false, modal: false, tela: 'inicio', pilha: [] }), 'sair');
});
