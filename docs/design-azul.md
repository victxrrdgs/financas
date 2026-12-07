# Moss v5.31.0 · Interface azul acinzentada

A interface usa Geist, fundo grafite e azul acinzentado (#BED0F6) para seleção, foco e projeção. Pagamentos e lançamentos confirmados usam verde suave (#B8D9BD). Âmbar indica atenção e coral identifica risco. O dock e as folhas têm fundo sólido com desfoque progressivo nos navegadores compatíveis.

- Hoje dá destaque à fila de vencimentos. Ao pagar uma conta, a linha de confirmação mantém sua posição durante a janela de Desfazer.
- Lançar abre com foco no texto. Conferir campos permite edição manual e se expande ao reconhecer um valor. A prévia usa o cálculo de projeção do Moss.
- Movimentos e Planejar usam o mesmo sistema no extrato, filtros, projeção de 60 dias e ferramentas secundárias.
- Dividir mantém os saldos em duas colunas e usa divisórias para reunir pessoas, gastos e acertos. Mais agrupa atividade, integrações e captura, e configuração. O atalho do Open Finance respeita a autorização existente.
- Ícones de instalação, abertura e cores da PWA acompanham a paleta. As fontes latinas Geist e Geist Mono são servidas pelo próprio app e incluídas no cache, com licenças em fonts/.

## Validação

Suíte do projeto com 111 testes. No Chromium local, telas de 320, 390, 768 e 1280 px, com dados fictícios: pendências, pagamento e Desfazer, privacidade, filtros e foco do extrato, edição, prévia e lançamento com Desfazer, projeção, grupo, relatórios, caixa de entrada, regras e perfil. Verificada também a abertura offline após ativar o service worker. Integrações externas com autenticação real dependem de homologação.
