# Moss · Revisão técnica e primeira entrega do Ritmo

## O que mudou na v5.30.0

- **Hoje** traz a fila de pendências logo depois do resumo e dos avisos de contexto. O cálculo, o gráfico de 30 dias e as ações da fila continuam disponíveis.
- **Movimentos** usa um extrato contínuo, total destacado e filtros com indicação visual e `aria-pressed`. As contas e faturas da lista podem ser abertas pelo teclado. Os botões de pagamento na lista têm alvo de 44 px.
- **Planejar** abre com a projeção de 60 dias e informa a data e o valor do menor saldo previsto. Fôlego, dívidas, orçamentos, assinaturas e caixinhas ficam num grupo de ferramentas.
- A entrega usa a mesma identidade escura, navegação e modelos de dados. Os identificadores de versão da casca, imports e service worker foram atualizados em conjunto.

## Avaliação da arquitetura

| Área | Avaliação | Próximo passo sugerido |
| --- | --- | --- |
| Aplicação | JavaScript nativo e deploy estático são proporcionais ao Moss. Cálculos, projeções, parser e armazenamento já têm módulos separados. `app.js` concentra telas, estado, ações e parte da persistência em mais de 5 mil linhas. `styles.css` tem camadas de overrides acumuladas. | Extrair telas e componentes conforme forem alterados, com as regras financeiras protegidas pelos testes existentes. Consolidar estilos por componente. |
| Cloudflare Pages | O domínio do Moss respondeu via HTTPS e serviu a v5.29.1 na data da revisão. O endereço legado do GitHub Pages respondeu via HTTPS e contém redirecionamento por JavaScript. O hospedador atual é adequado à PWA estática. | Documentar o gatilho real de publicação, o rollback e a relação entre o domínio principal e o legado. Separar homologação da produção quando validar integrações. |
| Firebase | Auth e Firestore dão login, sincronização e persistência local. A configuração web é pública por natureza. O controle de acesso depende das regras e da configuração publicada. O repositório tem regras locais para contas, grupos e links de leitura. | Automatizar testes de permissões no Emulator e comparar as regras versionadas com as publicadas quando houver acesso. Usar projeto de homologação para login e testes com dois usuários. |
| PWA | O cache de aplicação e a persistência do Firestore têm papéis separados. Hoje a versão fica repetida em HTML, imports e service worker. Um fallback genérico pode devolver HTML até para arquivos estáticos que faltam no cache. | Automatizar a verificação de versão em CI e testar atualização/offline de uma versão para outra. Restringir o fallback de HTML a navegações em uma mudança dedicada. |
| Integrações | O histórico descreve Cloudflare Worker, Apps Script, Telegram, Drive e Meu Pluggy. Essa composição atende o escopo atual, mas a publicação e o diagnóstico ficam espalhados. | Registrar responsáveis por cada integração, versões publicadas, sinais de falha e roteiro de recuperação. Verificar separadamente as configurações em produção. |

## Validação

- `node --test tests/*.test.mjs` passou com 111 testes.
- Chromium em 320, 390, 768 e 1280 px, com dados fictícios e movimento reduzido. Conferidos posição das pendências, explicação do cálculo, ocultação do valor diário, pagamento e Desfazer, troca de filtros, foco de teclado, abertura de conta, entrada em uma linha e navegação do fluxo de caixa de volta a Planejar.
- Os painéis de Firebase e Cloudflare, as regras efetivamente publicadas, o login real, a sincronização e as integrações externas ficaram fora desta validação. Nenhum dado real foi usado.
