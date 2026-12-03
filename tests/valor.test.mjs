import test from 'node:test';
import assert from 'node:assert/strict';
import { parseValor } from '../calc.js';

test('parseValor aceita os jeitos comuns de digitar', () => {
  const casos = { '1.234,5': 1234.5, '1234.50': 1234.5, '1234,50': 1234.5, 'R$ 12': 12, 'r$12,9': 12.9, '1,234.50': 1234.5,
    '1.234': 1234, '1.234.567,89': 1234567.89, '12.5': 12.5, '0,99': 0.99, ' 45 ': 45, ',5': 0.5, '-10,00': -10, '100 reais': 100 };
  for (const [t, v] of Object.entries(casos)) assert.equal(parseValor(t), v, t);
});

test('parseValor recusa lixo', () => {
  for (const t of ['', 'abc', '12a', '1,2,3', null, undefined, 'R$']) assert.ok(Number.isNaN(parseValor(t)), String(t));
});
