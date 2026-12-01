import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lancamentosAcerto, minhaParteRelatorio } from '../grupos.js';

const claro = { id: 'g1', descricao: 'Claro', valor: 70, data: '2026-12-07', acertoEm: '2027-01-10', categoria: 'Assinaturas', pagadores: { irmao: 70 }, partes: { eu: 70 } };

test('eu devo: vira conta a pagar no dia do acerto, só a parte que muda de mão', () => {
  const [l] = lancamentosAcerto('G', [claro], [], 'eu');
  assert.deepEqual([l.id, l.tipo, l.valor, l.data, l.acertado], ['ac_G_g1', 'conta', 70, '2027-01-10', false]);
});

test('me devem: vira entrada', () => {
  const g = { id: 'g2', descricao: 'Pizza', valor: 100, data: '2026-12-01', acertoEm: '2026-12-15', pagadores: { eu: 100 }, partes: { eu: 50, ana: 50 } };
  const [l] = lancamentosAcerto('G', [g], [], 'eu');
  assert.deepEqual([l.tipo, l.valor, l.data], ['entrada', 50, '2026-12-15']);
});

test('sem data de acerto ou sem dinheiro mudando de mão: nada', () => {
  assert.equal(lancamentosAcerto('G', [{ ...claro, acertoEm: undefined }], [], 'eu').length, 0);
  assert.equal(lancamentosAcerto('G', [{ ...claro, pagadores: { eu: 70 } }], [], 'eu').length, 0);
});

test('acerto pago marca a conta como acertada na data do acerto; desfazer volta', () => {
  const ac = [{ de: 'eu', para: 'irmao', valor: 70, data: '2027-01-09' }];
  const [l] = lancamentosAcerto('G', [claro], ac, 'eu');
  assert.equal(l.acertado, true); assert.equal(l.acertadoEm, '2027-01-09');
  assert.equal(lancamentosAcerto('G', [claro], [{ ...ac[0], valor: 30 }], 'eu')[0].acertado, false);
});

test('acerto parcial quita na ordem da data', () => {
  const b = { ...claro, id: 'g3', acertoEm: '2027-02-10' };
  const r = lancamentosAcerto('G', [b, claro], [{ de: 'eu', para: 'irmao', valor: 70, data: '2027-01-09' }], 'eu');
  assert.deepEqual(r.map((x) => [x.gastoId, x.acertado]), [['g1', true], ['g3', false]]);
});

test('o que devo e o que me devem se compensam', () => {
  const a = { id: 'a', data: '2026-12-01', acertoEm: '2026-12-20', pagadores: { eu: 100 }, partes: { eu: 50, x: 50 } };
  const b = { id: 'b', data: '2026-12-02', acertoEm: '2026-12-20', pagadores: { x: 60 }, partes: { eu: 30, x: 30 } };
  const r = Object.fromEntries(lancamentosAcerto('G', [a, b], [], 'eu').map((l) => [l.gastoId, l]));
  assert.equal(r.b.tipo, 'conta'); assert.equal(r.b.acertado, true);
  assert.equal(r.a.tipo, 'entrada'); assert.equal(r.a.acertado, false);
  const r2 = lancamentosAcerto('G', [a, b], [{ de: 'x', para: 'eu', valor: 20, data: '2026-12-21' }], 'eu');
  assert.ok(r2.every((l) => l.acertado));
});

test('relatórios: com acerto, a parte que eu devo sai daqui (vira conta)', () => {
  assert.equal(minhaParteRelatorio(claro, 'eu'), 0);
  assert.equal(minhaParteRelatorio({ ...claro, acertoEm: undefined }, 'eu'), 70);
  assert.equal(minhaParteRelatorio({ pagadores: { eu: 100 }, partes: { eu: 50 }, acertoEm: 'x' }, 'eu'), 50);
});
