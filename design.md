# Plano de design — one

## Direção visual

O one será um reprodutor de música Android em orientação retrato, otimizado para uso com uma mão. A interface usará preto puro (#000000) como fundo principal, superfícies quase pretas (#0B0B0B e #151515), branco suave para ações principais (#F5F5F5) e cinza neutro para metadados (#8A8A8A). Não haverá textos explicativos longos nem elementos decorativos que disputem atenção com a música.

## Tela inicial — Biblioteca

A tela inicial terá um cabeçalho compacto com o ícone circular do one e o nome `one` em minúsculas. Abaixo, uma lista FlatList de músicas locais, com cada item contendo miniatura circular, botão de reprodução, título em uma linha, artista em cinza e botão de favorito à direita. Divisores finos quase invisíveis separarão as faixas. A barra inferior terá apenas dois destinos: Biblioteca e Favoritos, com ícones lineares e rótulos curtos.

## Tela Favoritos

A tela de favoritos repetirá a estrutura da referência enviada: título curto `Favoritas` no topo e estado vazio centralizado com o círculo escuro contendo a nota musical e o texto discreto `Nenhuma favorita.`. Quando houver favoritos, será exibida uma lista idêntica à biblioteca, filtrada pelos itens marcados.

## Player expandido

O player será uma tela/modal de tela cheia com fundo preto e círculos de luz cinza muito escuros ao fundo, deslocando-se lentamente para criar profundidade sem ruído visual. No topo haverá um botão de voltar/fechar. No centro superior ficará a capa circular da música, com a arte da faixa quando disponível; sem arte, o logo do one será usado. Durante a reprodução, a capa girará lentamente e de forma contínua; pausada, permanecerá parada.

Abaixo da capa aparecerão título e artista, seguidos por barra de progresso, tempo atual e duração. Os controles serão grandes e claros: aleatório, anterior, pausa/reprodução central, próxima e favorito. Um mini-queue com as próximas faixas virá abaixo do player, incluindo a opção de reprodução automática da próxima faixa e seus estados visuais.

## Permissões e primeiro acesso

Na primeira abertura, o app apresentará uma solicitação curta para permitir acesso a músicas/áudio locais e notificações. O pedido nativo aparecerá somente quando necessário, com uma tela intermediária minimalista e um único botão de ação. O texto será curto e direto, sem onboarding extenso.

## Fluxos principais

1. Usuário abre o one → app verifica permissões → solicita áudio e notificações quando necessário → mostra Biblioteca.
2. Usuário toca em uma faixa → faixa começa a tocar → player compacto/expandido atualiza capa, título e progresso.
3. Usuário toca na capa ou no item em reprodução → abre o player expandido → controles e fila ficam disponíveis.
4. Usuário toca no coração → marca/desmarca favorito → estado é salvo localmente.
5. Usuário ativa aleatório → próxima faixa é escolhida da biblioteca sem repetir a faixa atual quando possível.
6. Faixa termina → se reprodução automática estiver ativa, a próxima faixa começa; caso contrário, o player permanece pausado.
7. Usuário toca Favoritos → vê as faixas salvas ou o estado vazio centralizado.

## Cores e movimento

| Elemento | Cor / comportamento |
|---|---|
| Fundo | #000000 |
| Superfície da miniatura | #151515 |
| Texto principal | #F5F5F5 |
| Texto secundário | #8A8A8A |
| Divisor | rgba(255,255,255,0.06) |
| Ação ativa | #FFFFFF |
| Ação inativa | #6F6F6F |
| Luz ambiente | círculos #171717 e #202020 com baixa opacidade |
| Rotação da capa | 24–32 segundos por volta, apenas enquanto toca |
| Movimento do fundo | deslocamento lento de 18–30 segundos, sem aceleração brusca |

## Acessibilidade e uso com uma mão

Alvos de toque terão pelo menos 44 dp. O botão central de reprodução será o maior controle. Títulos longos serão truncados com reticências e não haverá parágrafos longos dentro das telas de reprodução.
