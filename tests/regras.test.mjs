// Testes das regras de cartão, renegociação, simulador de dívidas e leitura em uma linha.
// Rodar: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../calc.js';
import * as P from '../planos.js';
import { interpretar } from '../parser.js';

const itau = { id: 'it', nome: 'Itaú Platinum', tipo: 'cartao', fechamento: 3, vencimento: 10 };
const nubank = { id: 'nu', nome: 'Nubank', tipo: 'cartao', fechamento: 27, vencimento: 2 };

test('compra cai na fatura certa conforme o fechamento', () => {
  assert.equal(C.mesFatura(itau, '2026-11-24'), '2026-12');   // depois do fechamento de 03/11 → fatura de dezembro
  assert.equal(C.mesFatura(itau, '2026-11-02'), '2026-11');   // antes do fechamento → novembro
  assert.equal(C.mesFatura(itau, '2026-11-03'), '2026-12');   // no dia do fechamento já vai para a próxima
  assert.equal(C.mesFatura(nubank, '2026-11-24'), '2026-12'); // vence dia 2 (antes do fechamento): fatura do mês seguinte
  assert.equal(C.mesFatura(nubank, '2026-11-28'), '2027-01');
});

test('parcelas dividem os centavos e seguem mês a mês', () => {
  const p = C.parcelasDe({ data: '2026-11-24', valor: 100, parcelas: 3 }, itau);
  assert.deepEqual(p.map((x) => x.ym), ['2026-12', '2027-01', '2027-02']);
  assert.deepEqual(p.map((x) => x.valor), [33.34, 33.33, 33.33]); // o resto vai na 1ª
  assert.equal(C.r2(p.reduce((t, x) => t + x.valor, 0)), 100);
});

test('fatura renegociada não conta como pago no resumo do mês', () => {
  const D = { contas: [], entradas: [], compras: [{ id: 'a', carteiraId: 'it', valor: 658.42, parcelas: 1, data: '2026-10-20' }],
    carteiras: [itau], faturas: [{ id: 'it_2026-11', pago: true, valor: 0, renegociada: true }], transferencias: [], recorrentes: [], comissoes: [] };
  const f = C.faturaDe(D, itau, '2026-11');
  assert.equal(f.pago, true);
  assert.equal(f.renegociada, true);
  assert.equal(C.resumoMes(D, '2026-11').pago, 0);
});

test('simulador: mínimo é o mês mais pesado e crédito vale uma vez só', () => {
  const ds = [{ id: 'r', saldo: 300, parcela: 100 }, { id: 'aj', saldo: -50, parcela: -50 }];
  const s = P.simular(ds, 0);
  assert.equal(s.minimo, 100);                     // mês 1 = 100 − 50 = 50; meses 2 e 3 = 100
  assert.equal(P.simular(ds, 100).viavel, true);
  assert.equal(P.simular(ds, 60).viavel, false);
});

test('simulador: rotativo do cartão respeita o teto de 100% de juros', () => {
  const s = P.simular([{ id: 'mp', saldo: 100, taxa: 15, teto: 100 }, { id: 'x', saldo: 10000, parcela: 1 }], 1);
  assert.ok(s.juros <= 100.001, `juros ${s.juros} passou do teto`);
});

test('leitura em uma linha igual à do bot', () => {
  const carts = [nubank, { id: 'i', nome: 'Itaú', tipo: 'conta' }];
  const a = interpretar('50 salgado nubank', carts);
  assert.equal(a.tipo, 'compra'); assert.equal(a.valor, 50); assert.equal(a.cart.id, 'nu'); assert.equal(a.categoria, 'Restaurantes');
  const b = interpretar('32,90 ifood pizza nubank', carts);
  assert.equal(b.valor, 32.9); assert.equal(b.descricao, 'Ifood pizza');
  assert.equal(interpretar('1.200 salário itaú', carts).valor, 1200);
  assert.ok(interpretar('salgado nubank', carts).erro);
});

// ----- Hoje visual (v4.1) -----
import * as H from '../hoje.js';

test('hoje: cascata bate com o "pode gastar" do planejamento e a reserva reduz o valor', () => {
  const D = { contas: [], entradas: [], compras: [], carteiras: [{ id: 'c1', nome: 'Conta', tipo: 'banco', saldoInicial: 1000 }],
    faturas: [], transferencias: [], recorrentes: [], comissoes: [], config: [] };
  const p = P.projecao(D, 60, {});
  const c0 = H.cascata(D, p, 0);
  assert.equal(c0.porDia, p.podeGastar);
  assert.equal(c0.saldo, p.saldo0);
  const c1 = H.cascata(D, p, 100);
  assert.equal(C.r2(c0.sobra - c1.sobra), 100);
  assert.ok(c1.porDia <= c0.porDia);
});

test('hoje: gráfico de 30 dias tem 31 pontos e aponta o pior dia', () => {
  const D = { contas: [], entradas: [], compras: [], carteiras: [{ id: 'c1', nome: 'Conta', tipo: 'banco', saldoInicial: 50 }],
    faturas: [], transferencias: [], recorrentes: [], comissoes: [], config: [] };
  const g = H.grafico30(P.projecao(D, 60, {}));
  assert.equal(g.serie.length, 31);
  assert.equal(g.falta, 0);
});

test('hoje: categorias comparam o mês com a média dos 3 anteriores', () => {
  const D = { contas: [
    { id: 'a', descricao: 'Mercado', valor: 300, data: '2026-10-10', categoria: 'Alimentação', pago: true },
    { id: 'b', descricao: 'Mercado', valor: 100, data: '2026-09-10', categoria: 'Alimentação', pago: true },
    { id: 'c', descricao: 'Mercado', valor: 500, data: '2026-11-10', categoria: 'Alimentação', pago: true },
  ], entradas: [], compras: [], carteiras: [], faturas: [], transferencias: [], recorrentes: [], comissoes: [], divGastos: [] };
  const cats = H.categoriasVsMedia(D, '2026-11');
  const a = cats.find((x) => x.cat === 'Alimentação');
  assert.equal(a.valor, 500);
  assert.equal(a.media, 200);
  const l = H.lancamentosDaCategoria(D, '2026-11', 'Alimentação');
  assert.equal(l.length, 1);
  assert.equal(l[0].valor, 500);
});

// ----- Quantos meses eu aguento (v4.2) -----
import * as F from '../folego.js';

// Dados relativos ao mês atual: as recorrências começam no mês que vem, para não depender do dia de hoje.
function cenarioFolego({ saldo = 3000, seguroAte = 2, fim = true } = {}) {
  const m1 = C.somarMes(C.ymAtual(), 1);
  return {
    contas: [], entradas: [], compras: [], faturas: [], transferencias: [], comissoes: [], config: [], divGastos: [],
    carteiras: [{ id: 'c1', nome: 'Conta', tipo: 'banco', saldoInicial: saldo }],
    recorrentes: [
      { id: 'seg', tipo: 'entrada', descricao: 'Seguro-desemprego', valor: 2000, dia: 15, inicio: m1, fim: fim ? C.somarMes(m1, seguroAte - 1) : null },
      { id: 'alu', tipo: 'conta', descricao: 'Aluguel', valor: 1500, dia: 15, inicio: m1, fim: null },
    ],
  };
}

test('fôlego: reconhece o seguro-desemprego pela descrição', () => {
  assert.ok(F.ehSeguro('Seguro-desemprego'));
  assert.ok(F.ehSeguro('seguro desemprego 3/5'));
  assert.ok(!F.ehSeguro('Seguro da moto'));
});

test('fôlego: o dinheiro acaba quando o seguro para e marca a última parcela', () => {
  const r = F.folego(cenarioFolego());
  assert.equal(r.meses.length, F.HORIZONTE);
  assert.equal(r.ultimoSeguro, 2);              // seguro nos meses 1 e 2
  // 3000 → (m1) +2000 −1500 = 3500 → (m2) 4000 → (m3) 2500 → (m4) 1000 → (m5) −500
  assert.equal(r.meses[4].fim, 1000);
  assert.equal(r.acaba, 5);
  assert.equal(F.mesesQueDura(r), 5);
  assert.equal(r.seguroSemFim, false);
});

test('fôlego: cortar gastos e conseguir a vaga empurram o fim', () => {
  const D = cenarioFolego();
  const base = F.folego(D);
  const corte = F.folego(D, { corte: 500 });     // 500 a menos por mês sobre o aluguel de 1500
  assert.equal(corte.meses[5].corte, 500);
  assert.equal(corte.meses[5].fim, C.r2(base.meses[5].fim + 2500));
  assert.equal(corte.acaba, 8);                  // saldo no fim: 2000, 1000, 0 (ainda não falta), −1000
  assert.ok(F.folego(D, { corte: 5000 }).meses[5].corte <= 1500); // não corta mais do que o mês gasta
  const extra = F.folego(D, { extra: 1000 });     // dinheiro extra entra uma vez, no mês atual
  assert.equal(extra.meses[0].extra, 1000);
  assert.equal(extra.meses[5].extra, 0);
  assert.equal(extra.meses[5].fim, C.r2(base.meses[5].fim + 1000));
  const vaga = F.folego(D, { vaga: 2, salario: 3000 });
  assert.equal(vaga.meses[2].seguro, 0);        // com a vaga o seguro para
  assert.equal(vaga.meses[2].salario, 3000);
  assert.equal(vaga.acaba, -1);
  assert.equal(F.mesesQueDura(vaga), F.HORIZONTE);
});

test('fôlego: dia a dia é a média das compras e contas avulsas e o corte sai dele', () => {
  const D = cenarioFolego({ saldo: 10000 });
  const ym = C.ymAtual();
  D.contas.push({ id: 'x', descricao: 'Farmácia', valor: 300, data: `${C.somarMes(ym, -1)}-20`, pago: true });
  D.contas.push({ id: 'alu_' + C.somarMes(ym, -1), descricao: 'Aluguel', valor: 1500, data: `${C.somarMes(ym, -1)}-15`, pago: true });
  D.carteiras.push({ id: 'nu', nome: 'Nu', tipo: 'cartao', fechamento: 1, vencimento: 8 });
  D.compras.push({ id: 'y', carteiraId: 'nu', descricao: 'Mercado', valor: 300, parcelas: 1, data: `${C.somarMes(ym, -2)}-20` });
  assert.equal(F.diaADia(D, ym), 300);          // (300 + 300) ÷ 2 meses com gasto; o aluguel recorrente não entra
  const r = F.folego(D, { corte: 100 });
  assert.equal(r.meses[1].diaADia, 300);
  assert.equal(r.meses[1].corte, 100);
});

test('fôlego: avisa quando o seguro não tem data de fim', () => {
  const r = F.folego(cenarioFolego({ fim: false }));
  assert.equal(r.seguroSemFim, true);
  assert.equal(r.ultimoSeguro, F.HORIZONTE - 1);
});

test('fôlego: conta fixa lançada à mão não entra de novo no dia a dia', () => {
  const D = cenarioFolego();
  const ym = C.ymAtual();
  D.contas.push({ id: 'i1', descricao: 'Internet', valor: 100, data: `${C.somarMes(ym, -1)}-03`, pago: true });
  D.contas.push({ id: 'i2', descricao: 'Internet', valor: 100, data: `${C.somarMes(ym, 1)}-03`, pago: false });
  D.contas.push({ id: 'f1', descricao: 'Farmácia', valor: 80, data: `${C.somarMes(ym, -1)}-12`, pago: true });
  assert.equal(F.diaADia(D, ym), 80);
});

test('fôlego: renegociação não conta como gasto do dia a dia e a vaga mostra quando o saldo volta', () => {
  const D = cenarioFolego({ saldo: 0 });
  const ym = C.ymAtual();
  D.carteiras.push({ id: 'it', nome: 'Itaú', tipo: 'cartao', fechamento: 1, vencimento: 8 });
  D.compras.push({ id: 'rn', carteiraId: 'it', descricao: 'Renegociação Itaú', valor: 746.56, parcelas: 4, data: `${C.somarMes(ym, -1)}-20`, categoria: 'Cartão de crédito' });
  assert.equal(F.diaADia(D, ym), 0);
  D.compras = [];
  D.recorrentes[1].valor = 2500;                 // aluguel maior que o seguro: falta já no mês 1
  const r = F.folego(D, { vaga: 3, salario: 4000 });
  assert.equal(r.acaba, 1);
  assert.equal(r.volta, 3);                      // −500, −1000 e, com o salário no mês 3, +500
});
