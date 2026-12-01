import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comTempo, buscar, Indisponivel } from '../rede.js';

test('comTempo devolve o valor quando chega a tempo', async () => {
  assert.equal(await comTempo(Promise.resolve(7), 50), 7);
});

test('comTempo rejeita com Indisponivel quando estoura', async () => {
  await assert.rejects(comTempo(new Promise(() => {}), 20, 'IA'), (e) => e instanceof Indisponivel && e.oque === 'IA' && e.message === 'IA indisponível agora');
});

test('buscar corta a conexão no tempo limite e transforma erro de rede', async () => {
  const antes = globalThis.fetch;
  globalThis.fetch = (url, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' }))));
  try { await assert.rejects(buscar('https://x', {}, 20, 'IA'), (e) => e instanceof Indisponivel && e.causa === 'tempo'); }
  finally { globalThis.fetch = antes; }
});

test('buscar trata resposta não-OK como indisponível', async () => {
  const antes = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 503 });
  try { await assert.rejects(buscar('https://x', {}, 100), (e) => e instanceof Indisponivel && e.causa === 'HTTP 503'); }
  finally { globalThis.fetch = antes; }
});
