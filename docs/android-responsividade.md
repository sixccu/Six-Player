# Auditoria de responsividade Android — One

## Escopo e conclusão

Foram revisadas as rotas de biblioteca/player, configurações, callback OAuth e telas de desenvolvimento, além de componentes compartilhados, matemática de layout, configuração Expo e renderizadores Kotlin em `native/android/`.

Não foi encontrado uso de pixels físicos (`PixelRatio`/`devicePixelRatio`) para dimensionar a interface. O app é React Native: larguras, alturas, margens e tamanhos de ícones numéricos são unidades lógicas independentes de densidade (dp); o `fontSize` do `Text` segue a escala de fonte do sistema Android, salvo quando explicitamente desativada. O defeito principal era o layout não reservar espaço para essa escala: cabeçalhos, mini player e alguns overlays tinham alturas fixas, e as letras desativavam a escala de acessibilidade.

A cor, o estilo, as animações e os comportamentos do player foram mantidos na escala padrão. As alterações permitem crescimento/refluxo de conteúdo e rolagem apenas quando a janela ou fonte exige.

## Ajustes realizados

- O cálculo do player agora considera `fontScale` recebido de `useWindowDimensions()` para dimensionar a área de metadados e o cabeçalho de painel; a geometria do mini player, da capa e da animação de recolhimento permanece sincronizada com sua altura adaptativa.
- O mini player e a pesquisa acomodam fontes maiores sem cortar verticalmente título, artista ou texto digitado.
- Cartões da biblioteca permitem títulos e contagens em duas linhas, preservando o formato quadrado das capas.
- Letras sincronizadas voltaram a respeitar a escala de fonte do Android; foram removidas alturas de linha fixas que poderiam causar sobreposição/clipping depois da ampliação. As posições de linhas continuam baseadas nas medições reais para manter centralização e seek.
- A folha de ações da faixa e o popover de configurações agora têm limite de altura relativo à janela e rolagem quando necessário. A mensagem de erro OAuth também pode ser percorrida em telas curtas.
- O título da tela de configurações pode encolher e o item expansível ganhou área mínima de toque de 48 dp.
- O código Android nativo foi inspecionado: os fundos customizados desenham nas dimensões medidas do Canvas/View, sem dimensões de tela fixadas em pixels; não foram encontrados overrides nativos de densidade ou de escala de fonte.

## Verificações executadas

- `pnpm check` — TypeScript sem erros.
- `pnpm test` — 94 testes aprovados e 1 ignorado (18 arquivos; a suíte de saída reporta 17 arquivos com testes e 1 ignorado).
- `npx expo config --type public --json` — configuração resolve para orientação `portrait` e package Android `com.app.onemusicplayer`.
- Os novos testes exercitam densidade física 1×, 1,5×, 2×, 2,75× e 3,5× convertida para dp; janelas de 320×568, 360×640, 393×873 e 360×520 dp; escala de fonte 1×, 1,3×, 1,5× e 2×; e um perfil auxiliar de layout horizontal 820×360 dp.

## Limite de verificação nativa

O Sandbox não contém `adb`, SDK ou emulador Android. Portanto, a matriz acima é uma simulação automatizada da geometria em dp e `fontScale`, não um teste de interface instrumentado em aparelho/emulador. O workflow `Build Android APK` do GitHub executa validação TypeScript, prebuild Expo e `assembleRelease`; a entrega do APK será confirmada somente após o resultado real desse workflow. Recomenda-se instalar o APK num aparelho Android para inspeção visual final em tamanhos de fonte/densidade do sistema, pois um build não substitui essa validação de execução.
