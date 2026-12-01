// Caixa de entrada (gastos capturados das notificações) e regras de categoria aprendidas.
// Puro, sem DOM. Mesma chave do bot (chaveLoja em bot/apps-script.gs): manter as duas em sincronia.

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const chaveLoja = (s) => norm(s).replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
// Id do documento em regras/: a chave com "-" no lugar dos espaços.
export const idRegra = (chave) => chaveLoja(chave).replace(/ /g, '-');

// Captura → lançamento: { col, doc } pronto para gravar, ou { erro }.
export function lancamentoDaCaptura(cap, carteiras, categoria) {
  const cart = carteiras.find((c) => c.id === cap.carteiraId) || null;
  const valor = Number(cap.valor) || 0;
  if (!(valor > 0)) return { erro: 'Valor inválido' };
  const tipo = cap.tipo === 'entrada' ? 'entrada' : cart && cart.tipo === 'cartao' ? 'compra' : 'conta';
  if (tipo !== 'entrada' && !cart) return { erro: 'Escolha o cartão ou a conta' };
  const base = { descricao: cap.descricao || 'Gasto', valor, data: cap.data, carteiraId: cart ? cart.id : null, origem: 'captura' };
  const cat = categoria || cap.categoria || 'Outros';
  if (tipo === 'entrada') return { col: 'entradas', doc: base };
  if (tipo === 'compra') return { col: 'compras', doc: { ...base, parcelas: Number(cap.parcelas) || 1, categoria: cat } };
  return { col: 'contas', doc: { ...base, categoria: cat, pago: true, pagoEm: cap.data } };
}

// Mais novas primeiro.
export const ordenarCapturas = (l) => [...l].sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0) || String(b.data).localeCompare(String(a.data)));

// Regras para a tela: [{ id, chave, categoria }] em ordem alfabética; ignora as sem chave.
export const listarRegras = (l) => l.filter((r) => r.chave).sort((a, b) => a.chave.localeCompare(b.chave));
