import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../assinaturas.js';

const vazio = () => ({ contas: [], compras: [], capturas: [], recorrentes: [], entradas: [] });
const compra = (descricao, valor, data, extra = {}) => ({ id: `${descricao}-${data}`, descricao, valor, data, parcelas: 1, categoria: 'Outros', carteiraId: 'nu', ...extra });

test('chave junta a mesma loja com sufixos diferentes', () => {
  assert.equal(S.chave('NETFLIX.COM 0123 SAO PAULO'), S.chave('Netflix.com 9988 Sao Paulo'));
  assert.equal(S.chave('Spotify · dez'), S.chave('SPOTIFY'));
  assert.equal(S.chave('12345'), '');
});

test('três meses seguidos com valor parecido viram assinatura', () => {
  const D = vazio();
  D.compras = [compra('Spotify', 21.9, '2026-09-10'), compra('Spotify', 21.9, '2026-10-10'), compra('Spotify', 21.9, '2026-11-11')];
  const r = S.radar(D, { hoje: '2026-12-03', ano: 2026 });
  assert.equal(r.lista.length, 1);
  const a = r.lista[0];
  assert.equal(a.valor, 21.9);
  assert.equal(a.dia, 10);
  assert.equal(a.ativa, true);
  assert.equal(a.proxima, '2026-12-10');
  assert.deepEqual(Object.keys(a.meses), ['2026-09', '2026-10', '2026-11']);
  assert.equal(a.pagoAno, 65.7);
  assert.equal(r.porMes, 21.9);
  assert.equal(r.porAno, 262.8);
  assert.equal(r.pagoAno, 65.7);
});

test('dois meses bastam quando é claramente assinatura (nome ou categoria)', () => {
  const D = vazio();
  D.contas = [{ id: 'a', descricao: 'Netflix', valor: 44.9, data: '2026-10-05', categoria: 'Lazer', pago: true },
    { id: 'b', descricao: 'Netflix', valor: 44.9, data: '2026-11-05', categoria: 'Lazer', pago: true },
    { id: 'c', descricao: 'Academia', valor: 99, data: '2026-10-05', categoria: 'Saúde', pago: true },
    { id: 'd', descricao: 'Academia', valor: 99, data: '2026-11-05', categoria: 'Saúde', pago: true }];
  const r = S.radar(D, { hoje: '2026-11-20', ano: 2026 });
  assert.deepEqual(r.lista.map((a) => a.nome), ['Netflix']);
});

test('gasto várias vezes no mês ou com valor que varia muito não é assinatura', () => {
  const D = vazio();
  ['2026-09', '2026-10', '2026-11'].forEach((m) => {
    D.compras.push(compra('Padaria Pao Quente', 12, `${m}-02`), compra('Padaria Pao Quente', 9, `${m}-15`));
    D.compras.push(compra('Mercado Bom', 80, `${m}-05`));
  });
  D.compras.push(compra('Uber', 20, '2026-09-03'), compra('Uber', 95, '2026-10-03'), compra('Uber', 41, '2026-11-03'));
  assert.equal(S.radar(D, { hoje: '2026-11-20', ano: 2026 }).lista.map((a) => a.nome).join(), 'Mercado Bom');
});

test('parcelas, pagamento de fatura, renegociação e entradas ficam de fora', () => {
  const D = vazio();
  ['2026-09', '2026-10', '2026-11'].forEach((m) => {
    D.compras.push(compra('Geladeira', 300, `${m}-01`, { parcelas: 10 }));
    D.contas.push({ id: 'f' + m, descricao: 'Fatura Nubank', valor: 500, data: `${m}-08`, categoria: 'Cartão de crédito', pago: true });
    D.compras.push(compra('Acordo', 100, `${m}-09`, { origem: 'renegociacao' }));
    D.entradas.push({ id: 'e' + m, descricao: 'Salário', valor: 3000, data: `${m}-05` });
  });
  assert.equal(S.radar(D, { hoje: '2026-11-20', ano: 2026 }).lista.length, 0);
});

test('Open Finance ainda na caixa de entrada conta, sem duplicar o que já foi lançado', () => {
  const D = vazio();
  D.compras = [compra('Claude.ai', 110, '2026-09-20'), compra('Claude.ai', 110, '2026-10-20')];
  D.capturas = [
    { id: 'of_1', origem: 'openfinance', tipo: 'conta', descricao: 'CLAUDE.AI SUBSCRIPTION', valor: 110, data: '2026-10-20', carteiraId: 'nu' },
    { id: 'of_2', origem: 'openfinance', tipo: 'conta', descricao: 'Claude.ai', valor: 110, data: '2026-11-20', carteiraId: 'nu' },
    { id: 'cap', origem: 'captura', tipo: 'conta', descricao: 'Claude.ai', valor: 110, data: '2026-11-21' },
  ];
  const a = S.radar(D, { hoje: '2026-11-25', ano: 2026 }).lista[0];
  assert.deepEqual(Object.keys(a.meses), ['2026-09', '2026-10', '2026-11']);
  assert.equal(a.pagoAno, 330);
  assert.ok(a.fontes.includes('Open Finance'));
});

test('aviso quando o valor sobe', () => {
  const D = vazio();
  D.compras = [compra('Netflix', 39.9, '2026-08-05'), compra('Netflix', 39.9, '2026-09-05'), compra('Netflix', 44.9, '2026-10-05'), compra('Netflix', 44.9, '2026-11-05')];
  const r = S.radar(D, { hoje: '2026-11-20', ano: 2026 });
  const a = r.lista[0];
  assert.deepEqual(a.aumento, { de: 39.9, para: 44.9, diff: 5, pct: 13, ym: '2026-10', porAno: 60 });
  assert.equal(r.aumentos.length, 1);
  // Baixou: sem aviso
  D.compras = [compra('Netflix', 44.9, '2026-08-05'), compra('Netflix', 44.9, '2026-09-05'), compra('Netflix', 39.9, '2026-10-05'), compra('Netflix', 39.9, '2026-11-05')];
  assert.equal(S.radar(D, { hoje: '2026-11-20', ano: 2026 }).lista[0].aumento, null);
});

test('assinatura que parou não entra no total e aparece como parada', () => {
  const D = vazio();
  D.compras = [compra('Disney Plus', 33.9, '2026-03-12'), compra('Disney Plus', 33.9, '2026-04-12'), compra('Disney Plus', 33.9, '2026-05-12')];
  const r = S.radar(D, { hoje: '2026-11-20', ano: 2026 });
  assert.equal(r.lista[0].ativa, false);
  assert.equal(r.lista[0].proxima, null);
  assert.equal(r.porAno, 0);
  assert.equal(r.pagoAno, 101.7);
});

test('assinatura programada no cartão aparece mesmo sem histórico e prevê os meses que faltam', () => {
  const D = vazio();
  D.recorrentes = [{ id: 'r1', tipo: 'compra', descricao: 'YouTube Premium', valor: 26.9, dia: 15, inicio: '2026-11', categoria: 'Assinaturas', carteiraId: 'nu' }];
  const a = S.radar(D, { hoje: '2026-11-20', ano: 2026 }).lista[0];
  assert.equal(a.nome, 'YouTube Premium');
  assert.equal(a.ativa, true);
  assert.equal(a.proxima, '2026-12-15');
  assert.deepEqual(S.linhaDoAno(a, 2026, '2026-11-20').map((c) => c.estado).slice(9), ['', '', 'previsto']);
});

test('linha do ano: pago, previsto, aumento e vazio', () => {
  const D = vazio();
  D.compras = [compra('Netflix', 39.9, '2026-08-05'), compra('Netflix', 39.9, '2026-09-05'), compra('Netflix', 44.9, '2026-10-05')];
  const a = S.radar(D, { hoje: '2026-10-20', ano: 2026 }).lista[0];
  const l = S.linhaDoAno(a, 2026, '2026-10-20');
  assert.equal(l.length, 12);
  assert.deepEqual(l.map((c) => c.estado), ['', '', '', '', '', '', '', 'pago', 'pago', 'subiu', 'previsto', 'previsto']);
  assert.equal(l[11].valor, 44.9);
  // Ano que vem inteiro previsto; ano passado vazio
  assert.equal(S.linhaDoAno(a, 2027, '2026-10-20').filter((c) => c.estado === 'previsto').length, 12);
  assert.equal(S.linhaDoAno(a, 2025, '2026-10-20').filter((c) => c.estado).length, 0);
});

test('ocultas pelo usuário saem do radar e do total', () => {
  const D = vazio();
  D.compras = [compra('Mercado Bom', 80, '2026-09-05'), compra('Mercado Bom', 80, '2026-10-05'), compra('Mercado Bom', 80, '2026-11-05')];
  const r = S.radar(D, { hoje: '2026-11-20', ano: 2026, ocultas: [S.chave('Mercado Bom')] });
  assert.equal(r.lista.length, 0);
  assert.equal(r.porAno, 0);
});

test('aviso pendente some depois de visto, volta se subir de novo', () => {
  const r = { aumentos: [{ chave: 'netflix', aumento: { para: 44.9 } }] };
  assert.equal(S.avisosNovos(r, {}).length, 1);
  assert.equal(S.avisosNovos(r, { netflix: 44.9 }).length, 0);
  assert.equal(S.avisosNovos({ aumentos: [{ chave: 'netflix', aumento: { para: 49.9 } }] }, { netflix: 44.9 }).length, 1);
});
