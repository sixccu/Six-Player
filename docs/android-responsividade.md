# Correção de DPI e janelas estreitas — One

## Diagnóstico

A captura mostra que o conteúdo do app estava sendo calculado para a largura global do dispositivo, embora a área real da Activity pudesse ser menor. A tela principal já media o próprio frame com `onLayout` para o player, mas os cálculos de escala, cartões, busca e popover ainda usavam `useWindowDimensions()`. Quando os dois valores divergiam — por mudança no tamanho de exibição, densidade ou bounds da janela — partes da interface ficavam grandes para o espaço disponível e eram cortadas.

## Correções

A tela agora usa a largura e altura medidas no contêiner real do app para orientar player, escala de controles, cartões, busca, configurações e folhas de ação. O root explicita largura total e permite encolher (`width: "100%"`, `minWidth: 0`). Em janelas estreitas, os cartões e capas reduzem de tamanho, títulos e espaçamentos da biblioteca acompanham uma escala moderada e os popovers respeitam a largura/altura úteis. A escala visual dos controles tem piso de 0,8 para não tornar botões e ícones minúsculos; em largura normal o desenho mantém o tamanho original.

O app é bloqueado em retrato no Android e no iOS. A Activity Android continua redimensionável para mudanças de DPI e limites de janela, mas o manifesto exige `screenOrientation="portrait"`; um guard de runtime fecha o app se Android ou uma ferramenta externa ainda entregar dimensões de paisagem. A lógica de layout paisagem permanece apenas como fallback interno e não é um modo utilizável.

O wallpaper personalizado aceita somente imagens. A camada não reproduz vídeos nem animações de arquivos de imagem; resultados antigos de wallpaper em vídeo são descartados ao carregar as preferências. O fundo animado do player continua usando a capa da faixa atual.

As correções anteriores de rolagem em painéis extensos, altura natural das letras, fundo animado do player e hierarquia/capa do mini player foram preservadas.

## Verificação

`npx expo prebuild --platform android --no-install` confirma `android:resizeableActivity="true"` e `android:screenOrientation="portrait"` na MainActivity. O verificador do manifesto falha se a orientação for alterada; testes também cobrem o encerramento se a janela assumir dimensões de paisagem.

Este ambiente não possui aparelho conectado nem emulador Android, então não foi possível reproduzir visualmente o ajuste de DPI específico do usuário. O teste de unidade simula larguras lógicas e o build Android será gerado pelo GitHub Actions após o envio do commit.
