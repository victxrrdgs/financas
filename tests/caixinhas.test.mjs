import test from 'node:test';
import assert from 'node:assert/strict';
import * as X from '../caixinhas.js';

test('guarde por mês até o prazo', () => {
  assert.equal(X.porMes({ alvo: 1200, guardado: 0, prazo: '2027-11' }, '2026-12'), 100);
  assert.equal(X.porMes({ alvo: 1000, guardado: 0, prazo: '2026-12' }, '2026-12'), 1000);
  assert.equal(X.porMes({ alvo: 100, guardado: 0, prazo: '2027-02' }, '2026-12'), 33.34);
  assert.equal(X.porMes({ alvo: 100, guardado: 100, prazo: '2027-02' }, '2026-12'), null);
  assert.equal(X.porMes({ alvo: 100, guardado: 0 }, '2026-12'), null);
  assert.equal(X.porMes({ alvo: 100, guardado: 0, prazo: '2026-01' }, '2026-12'), 100);
});

test('guardar tira da conta e põe na caixinha', () => {
  const r = X.movimento({ id: 'a', guardado: 50 }, 25, 1, 'nu', '2026-12-03');
  assert.equal(r.guardado, 75);
  assert.deepEqual(r.transf, { valor: 25, data: '2026-12-03', metaId: 'a', de: 'nu', para: 'cx:a' });
});

test('retirar não passa do guardado e volta para a conta', () => {
  const r = X.movimento({ id: 'a', guardado: 30 }, 50, -1, 'nu', '2026-12-03');
  assert.equal(r.valor, 30);
  assert.equal(r.guardado, 0);
  assert.equal(r.transf.de, 'cx:a');
  assert.equal(r.transf.para, 'nu');
  assert.equal(X.movimento({ id: 'a', guardado: 0 }, 10, -1, 'nu', 'x'), null);
});

test('sem conta não cria transferência', () => {
  assert.equal(X.movimento({ id: 'a', guardado: 0 }, 10, 1, null, 'x').transf, null);
});

test('guardado no mês é líquido', () => {
  const t = [{ metaId: 'a', para: 'cx:a', valor: 100, data: '2026-12-01' }, { metaId: 'a', de: 'cx:a', para: 'nu', valor: 30, data: '2026-12-05' }, { para: 'x', valor: 9, data: '2026-12-02' }];
  assert.equal(X.guardadoNoMes(t, (d) => d.startsWith('2026-12')), 70);
  assert.equal(X.pct({ alvo: 200, guardado: 50 }), 25);
});
