// Voltar do Android (botão ou gesto): o app segura uma entrada no histórico e decide o que fechar.
// Ordem: ajuda → formulário → tela anterior → na Hoje, pede um segundo voltar para sair.

// Abas do dock: ir a uma delas zera o caminho (de uma aba, o voltar leva à Hoje).
export const ABAS = ['inicio', 'lanc', 'planejar', 'mais'];
const LIMITE = 30;

// Caminho de telas depois de ir de `atual` (foto da tela de agora) para `destino`.
// Ir para a tela que está no topo do caminho conta como voltar (seta do topo das subtelas).
export function empilhar(pilha, atual, destino) {
  const topo = pilha[pilha.length - 1];
  if (topo && topo.tela === destino) return pilha.slice(0, -1);
  if (atual.tela === destino) return pilha;
  if (ABAS.includes(destino)) return destino === 'inicio' ? [] : [{ tela: 'inicio' }];
  return [...pilha, atual].slice(-LIMITE);
}

// O que o voltar faz agora.
export function acaoVoltar({ ajuda, modal, tela, pilha }) {
  if (ajuda) return 'ajuda';
  if (modal) return 'modal';
  if (pilha.length || tela !== 'inicio') return 'tela';
  return 'sair';
}
