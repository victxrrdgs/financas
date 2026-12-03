import test from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
const L = await import('../lock.js');

test('espera cresce depois de 5 erros e para em 15 min', () => {
  assert.equal(L.espera(4), 0);
  assert.equal(L.espera(5), 30000);
  assert.equal(L.espera(6), 60000);
  assert.equal(L.espera(20), 900000);
});

test('bioValida confere o endereço da passkey', () => {
  assert.equal(L.bioValida(null, 'a'), false);
  assert.equal(L.bioValida({ credId: 'x' }, 'a'), true);
  assert.equal(L.bioValida({ credId: 'x', rpId: 'a' }, 'a'), true);
  assert.equal(L.bioValida({ credId: 'x', rpId: 'b' }, 'a'), false);
});

test('PIN novo usa PBKDF2 e confere', async () => {
  L.salvar(await L.criarPin('1234'));
  assert.equal(L.config().v, 2);
  assert.equal(await L.conferePin('0000'), false);
  assert.equal(L.tentativas().n, 1);
  assert.equal(await L.conferePin('1234'), true);
  assert.equal(L.tentativas().n, 0);
});

test('trava depois de 5 erros, mesmo com o PIN certo', async () => {
  L.salvar(await L.criarPin('4321'));
  const t = Date.now();
  for (let i = 0; i < 5; i++) await L.conferePin('9999', t);
  assert.equal(await L.conferePin('4321', t + 1000), false);
  assert.equal(await L.conferePin('4321', t + 31000), true);
});

test('PIN antigo (SHA-256) ainda abre e vira v2', async () => {
  const salt = 'abc';
  L.salvar({ salt, pinHash: await L.hashPin('2468', salt, 1), pinLen: 4 });
  assert.equal(await L.conferePin('2468'), true);
  assert.equal(L.config().v, 2);
  assert.equal(await L.conferePin('2468'), true);
});
