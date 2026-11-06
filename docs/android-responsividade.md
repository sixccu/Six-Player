# Correção de DPI e transições — One

## Diagnóstico

A revisão da captura mostrou que a correção anterior aumentava algumas áreas conforme a escala de texto, mas não tratava o estreitamento da largura lógica (dp) provocado por mudanças de densidade/tamanho de exibição do Android. Também tinha removido por engano o renderer animado do player e fazia o crossfade da capa do mini player no meio do gesto, antes de a capa viajante alcançar a posição de destino.

## Correções desta revisão

A geometria do player voltou aos tamanhos lógicos originais em dp, sem aumentar controles ou a altura do mini player por causa do `fontScale`. Quando a largura lógica disponível cai abaixo de 360 dp, uma escala responsiva reduz visualmente os botões e ícones principais do player, os controles de busca e o conteúdo do mini player; em larguras usuais, o tamanho original é preservado. Os cartões da biblioteca também reduzem largura e tamanho da capa para continuar cabendo no viewport estreito.

O texto segue acompanhando a acessibilidade, mas a ampliação foi limitada a 1,15× do tamanho de design para evitar que escalas extremas empurrem títulos e controles para fora da posição. Título e contagem dos cartões usam uma linha com reticências, mantendo o desenho sem sobreposição ou recorte.

O fundo animado Android baseado na capa da música foi restaurado. A ordem visual separa as camadas: o player passa por cima do título, do pause e do fundo da barra do mini player; somente a capa do mini player é renderizada em uma camada independente acima do player. A barra tem fundo cinza quase preto opaco quando está recolhida. O gesto mantém a arte alinhada ao slot do mini player durante os primeiros 12% da subida; a partir daí, a capa viaja para a posição grande. A troca de visibilidade é exclusiva (sem crossfade de duas imagens), e o toque escalonado no botão do mini player foi removido porque deslocava a capa para fora do slot.

As correções anteriores de rolagem em painéis extensos e de altura natural das letras foram mantidas.

## Verificação

`pnpm check`, `pnpm test`, `pnpm lint` e `git diff --check` passaram. A suíte registra 95 testes aprovados e 1 ignorado. A cobertura de responsividade verifica várias larguras e alturas lógicas, escalas de fonte até 3×, estabilidade das dimensões do player, redução de cartões e controles em viewports estreitos, fundo animado Android e handoff tardio da capa.

Este Sandbox não tem `adb` nem emulador Android; por isso, não foi possível comparar visualmente a captura em aparelho nos valores de DPI do usuário. O build Android será acionado pelo GitHub Actions após o envio do commit.
