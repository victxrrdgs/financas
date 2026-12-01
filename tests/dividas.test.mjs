// Testes das dívidas interativas (v4.3). Rodar: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../planos.js';
import * as V from '../dividas.js';

const DS = [
  { id: 'neg_inter', nome: 'Inter · saldo negativo', tipo: 'Cheque especial', saldo: 1687.34, taxa: 8, parcela: null },
  { id: 'cp_nu', nome: 'Nubank · acordo', tipo: 'Parcelado no Nubank', saldo: 3061.86, taxa: 0, parcela: 510.31, restantes: 6 },
  { id: 'cp_it', nome: 'Itaú Platinum', tipo: 'Parcelado no Itaú', saldo: 746.56, taxa: 0, parcela: 186.64, restantes: 4 },
];

test('simular guarda o saldo de cada dívida no fim de cada mês', () => {
  const s = P.simular(DS, 1200);
  assert.ok(s.viavel);
  assert.equal(s.linhas.length, s.meses);
  s.linhas.forEach((l) => DS.forEach((d) => assert.ok(l.saldos[d.id] >= 0)));
  // A parcela do Itaú cai 186,64 por mês até zerar
  assert.equal(s.linhas[0].saldos.cp_it, 746.56 - 186.64);
  // No último mês tudo zerou
  assert.deepEqual(Object.values(s.linhas.at(-1).saldos), [0, 0, 0]);
  // Quitação bate com o saldo: zerou no mês da quitação e não antes
  DS.forEach((d) => {
    const k = s.quitacao[d.id];
    assert.equal(s.linhas[k - 1].saldos[d.id], 0);
    if (k > 1) assert.ok(s.linhas[k - 2].saldos[d.id] > 0);
  });
});

test('colunas: hoje + um mês por linha, o total encolhe e o extra só esvazia o fim', () => {
  const ef = V.efeitoExtra(DS, 1200, 300);
  const cols = V.colunas(DS, ef.base, ef.com);
  assert.equal(cols.length, ef.base.meses + 1);
  assert.equal(cols[0].total, 5495.76);
  for (let k = 1; k < cols.length; k++) assert.ok(cols[k].total <= cols[k - 1].total);
  cols.forEach((c) => assert.ok(c.total <= c.totalBase + 0.01)); // com extra nunca falta mais que sem
  assert.equal(cols.at(-1).totalBase, 0);
  assert.ok(cols.slice(ef.com.meses + 1).every((c) => c.total === 0));
});

test('efeito do extra: prazo menor, juros a menos e quem zera antes', () => {
  const sem = V.efeitoExtra(DS, 1200, 0);
  assert.equal(sem.meses, 0); assert.equal(sem.juros, 0); assert.deepEqual(sem.adiantadas, []);
  const ef = V.efeitoExtra(DS, 1200, 500);
  assert.ok(ef.meses >= 1);
  assert.ok(ef.juros > 0); // o cheque especial zera antes, com menos juros
  const inter = ef.adiantadas.find((a) => a.id === 'neg_inter');
  assert.ok(inter && inter.para < inter.de);
});

test('efeito do extra não inventa ganho quando o plano não fecha', () => {
  const ef = V.efeitoExtra(DS, 100, 50);
  assert.equal(ef.base.viavel, false);
  assert.equal(ef.meses, 0); assert.equal(ef.juros, 0);
});

test('cores seguem a dívida, não a posição', () => {
  const a = V.coresDe(DS);
  assert.equal(new Set(Object.values(a)).size, 3);
  const b = V.coresDe([DS[2], DS[0]]); // o Nubank sumiu e a ordem mudou
  assert.equal(b.cp_it, a.cp_it);
  assert.equal(b.neg_inter, a.neg_inter);
});

test('nome curto para as marcas', () => {
  assert.equal(V.curto('Inter · saldo negativo'), 'Inter');
  assert.equal(V.curto('Renegociação Pão de Açúcar'), 'Renegociaçã…');
  assert.equal(V.curto('Itaú'), 'Itaú');
});

test('quitações de verdade: só o que sumiu desde a última visita', () => {
  assert.deepEqual(V.quitadasDesde(DS, undefined).sumiram, []); // primeira visita não comemora
  const vistas = [...DS, { id: 'cp_pa', nome: 'Pão de Açúcar' }].map((d) => ({ id: d.id, nome: d.nome }));
  const r = V.quitadasDesde(DS, vistas);
  assert.deepEqual(r.sumiram, [{ id: 'cp_pa', nome: 'Pão de Açúcar' }]);
  assert.ok(V.mesmaLista(r.agora, V.quitadasDesde(DS, []).agora));
  assert.ok(!V.mesmaLista(r.agora, vistas));
});
