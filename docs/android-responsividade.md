# Correção de DPI e janelas estreitas — One

## Diagnóstico

A captura mostra que o conteúdo do app estava sendo calculado para a largura global do dispositivo, embora a área real da Activity pudesse ser menor. A tela principal já media o próprio frame com `onLayout` para o player, mas os cálculos de escala, cartões, busca e popover ainda usavam `useWindowDimensions()`. Quando os dois valores divergiam — por mudança no tamanho de exibição, densidade ou bounds da janela — partes da interface ficavam grandes para o espaço disponível e eram cortadas.

## Correções

A tela agora usa a largura e altura medidas no contêiner real do app para orientar player, escala de controles, cartões, busca, configurações e folhas de ação. O root explicita largura total e permite encolher (`width: "100%"`, `minWidth: 0`). Em janelas estreitas, os cartões e capas reduzem de tamanho, títulos e espaçamentos da biblioteca acompanham uma escala moderada e os popovers respeitam a largura/altura úteis. A escala visual dos controles tem piso de 0,8 para não tornar botões e ícones minúsculos; em largura normal o desenho mantém o tamanho original.

Foi adicionado um plugin de configuração Expo para declarar a Activity Android redimensionável, tanto no nível da aplicação quanto da `MainActivity`, mantendo a orientação retrato existente. Isso permite que o Android entregue as novas dimensões à interface ao mudar a densidade, o tamanho de exibição ou os bounds da janela.

As correções anteriores de rolagem em painéis extensos, altura natural das letras, fundo animado do player e hierarquia/capa do mini player foram preservadas.

## Verificação

`npx expo prebuild --platform android --no-install` confirmou no `AndroidManifest.xml` gerado `android:resizeableActivity="true"` para a aplicação e a Activity, além de manter `android:screenOrientation="portrait"`. Também passaram `pnpm check`, `pnpm test`, `pnpm lint` e `git diff --check`; a suíte registra 95 testes aprovados e 1 ignorado. Foram incluídos testes lógicos para viewports estreitos (incluindo 148 dp), largura padrão de 360 dp e insets laterais.

Este ambiente não possui aparelho conectado nem emulador Android, então não foi possível reproduzir visualmente o ajuste de DPI específico do usuário. O teste de unidade simula larguras lógicas e o build Android será gerado pelo GitHub Actions após o envio do commit.
