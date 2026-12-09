# Correção de DPI e janelas estreitas — One

## Diagnóstico

A tela principal mede o próprio contêiner com `onLayout`, mas descartava essa medição quando ela diferia de `useWindowDimensions()`. Em uma Activity redimensionável, esses valores podem representar áreas diferentes. O player acabava usando a dimensão global enquanto sua camada absoluta ocupava apenas o contêiner local, deslocando capa e controles em tela dividida.

## Correções

A medição válida do contêiner agora permanece como referência do player, mesmo quando difere das dimensões globais. `useWindowDimensions()` serve apenas como fallback antes da primeira medição. O root explicita largura total e permite encolher (`width: "100%"`, `minWidth: 0`). Em janelas estreitas, cartões e capas reduzem de tamanho, títulos e espaçamentos acompanham uma escala moderada e os popovers respeitam a área útil.

O app continua bloqueado em retrato no Android e no iOS. A Activity Android é redimensionável. O player usa o layout em duas colunas quando uma janela split-screen fica mais larga que alta, sem fechar o app por causa da proporção temporária da janela.

O wallpaper personalizado aceita somente imagens. A camada não reproduz vídeos nem animações de arquivos de imagem; resultados antigos de wallpaper em vídeo são descartados ao carregar as preferências. O fundo animado do player continua usando a capa da faixa atual.

As correções anteriores de rolagem em painéis extensos, altura natural das letras, fundo animado do player e hierarquia/capa do mini player foram preservadas.

## Verificação

`npx expo prebuild --platform android --no-install` confirma `android:resizeableActivity="true"` e `android:screenOrientation="portrait"` na MainActivity. Testes cobrem divergência entre o frame local e a janela global, além da geometria do player em uma janela larga.

Este ambiente não possui aparelho conectado nem emulador Android. A validação visual em um dispositivo real precisa ser feita após instalar o APK; os testes automatizados cobrem as dimensões de janela e o layout calculado.
