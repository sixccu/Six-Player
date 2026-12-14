# Reprodução Media3 / ExoPlayer

O Six Player reproduz música com Media3/ExoPlayer em um `MediaSessionService` Android. O serviço fornece áudio em segundo plano, controles de mídia e a notificação. O JavaScript controla o player por um `MediaController`; ele não acessa o `ExoPlayer` diretamente.

## Componentes

| Camada | Arquivo | Responsabilidade |
| --- | --- | --- |
| Serviço | `modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixPlaybackService.kt` | Cria o ExoPlayer e a MediaSession, persiste a fila e coordena a notificação. |
| Notificação | `modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixNotificationProvider.kt` | Renderiza capa, metadados, ações e a indicação do modo de reprodução. |
| Módulo nativo | `modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixMedia3Module.kt` | Expõe comandos, fila, eventos, metadados e diálogo de bateria ao JavaScript. |
| Efeitos | `modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixAudioEffects.kt` | Mantém as implementações de LoudnessEnhancer e Equalizer para compatibilidade. |
| Ponte | `modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixPlaybackBridge.kt` | Compartilha o player atual, `audioSessionId` e amostras de forma de onda. |
| Adaptador | `lib/media3-player.ts` | Expõe comandos de player e o hook `useMedia3Status`. |
| Tela | `app/(tabs)/index.tsx` | Integra fila, metadados, conversão de capas e controles da interface. |
| Wallpaper | `lib/app-wallpaper.ts`, `components/app-wallpaper-layer.tsx` | Armazena e renderiza wallpaper de imagem ou vídeo curto. |

## Metadados e capas na notificação

A fila fornece título, artista, álbum e URI da capa ao MediaSession desde a criação do item. Quando a capa é descoberta ou algum metadado muda depois, `updateMetadata` substitui os metadados do item sem trocar a faixa. O serviço recebe `onMediaMetadataChanged` e pede uma nova notificação.

O provedor prefere os bytes de capa embutidos no `MediaMetadata` e usa a URI como alternativa. Ele cria uma imagem quadrada de até 288 px para o cartão de mídia do Android. A chave de cache considera o identificador da faixa, a URI e o SHA-256 dos bytes. O serviço também invalida o bitmap em transições e mudanças de metadata, inclusive quando a URI permanece igual. Falhas de leitura ou dados inválidos deixam a notificação sem capa, sem interromper o áudio.

A notificação apresenta anterior, reproduzir/pausar e próxima como ações principais. Favorito e fechar são ações adicionais. Fechar pausa e remove a notificação sem limpar a fila. O modo da interface viaja em `MediaMetadata.extras`, é persistido junto da fila e aparece no subtexto da notificação. O subtexto identifica corretamente a fila uma vez mesmo quando ela contém uma só faixa. A notificação não oferece um botão próprio para alternar o modo.

## Fila e modos de reprodução

`configureNativeQueue` monta a fila de acordo com o modo da interface. O modo de faixa única envia apenas a faixa selecionada. O modo de fila envia a pasta selecionada, inicia no item ativo e termina na última faixa, com repetição nativa desligada. O modo de repetir envia a fila e usa `REPEAT_MODE_ONE`, que repete a faixa selecionada sem avançar.

| Modo | Fila no Media3 | Comportamento |
| --- | --- | --- |
| Faixa única | Só a faixa selecionada | Toca uma vez e para. |
| Fila uma vez | Pasta selecionada, com início no item ativo | Avança até a última faixa e para. |
| Repetir faixa | Fila atual, com `REPEAT_MODE_ONE` | Repete a faixa selecionada indefinidamente. |

Ao trocar de modo, a tela salva a posição atual e o estado de reprodução. A fila-fonte completa é preservada mesmo quando o modo faixa única instala um só item no Media3. A remontagem usa o índice nativo atual para não voltar a uma faixa anterior durante um avanço. A reprodução permanece pausada se já estava pausada.

## Lifecycle do serviço

O serviço declara `android:foregroundServiceType="mediaPlayback"` e `android:stopWithTask="false"`. O manifesto também declara as permissões de foreground service de mídia, `WAKE_LOCK` e a solicitação de exceção de otimização de bateria existente no projeto.

`onTaskRemoved` salva a posição e a fila. Não para o player, limpa os itens, remove a notificação ou chama `stopSelf`. Ir para a tela inicial ou remover a Activity dos recentes não é tratado como um comando para parar a reprodução.

A fila, o item atual, a posição e o modo de repetição são gravados em `SharedPreferences`. Se o Android recriar o serviço com `START_STICKY`, os dados são restaurados com a reprodução pausada, aguardando uma ação explícita do usuário. A remoção forçada pelo usuário, pressão de memória e políticas do fabricante podem encerrar o processo; o app não promete reprodução contínua após qualquer encerramento do Android.

## Cache de variantes JPEG

`lib/artwork-variants.ts` guarda variantes por identificador da faixa, URI de origem e qualidade. O modo Performance solicita JPEG 90; o modo normal solicita JPEG 100. A conversão é sob demanda e serializada, a fila de espera é limitada e pedidos obsoletos podem ser cancelados. A cache usa LRU com até 24 entradas e apaga os arquivos de variante ao removê-los da cache. O original da biblioteca não é sobrescrito.

## Wallpaper de vídeo

O seletor aceita imagens e vídeos. A opção de duração do seletor é de até 15 segundos, mas a tela também mede a duração do arquivo copiado antes de salvá-lo. Duração ausente, inválida ou maior que 15 segundos é rejeitada com uma mensagem clara; o arquivo original da galeria não é modificado.

A cópia aprovada fica em `Documents/wallpapers/`. O vídeo é reproduzido em loop, mudo e sem notificação própria. A camada pausa quando o app sai de `active` e volta a tocar quando retorna ao primeiro plano. O player de wallpaper não permanece ativo em segundo plano; o áudio da música continua sob responsabilidade do Media3. Ao trocar, remover ou invalidar um wallpaper, o app apaga somente arquivos dentro do diretório privado que criou para essa função.

## Testes e build Android

`tests/media3-player.test.ts` verifica o registro do módulo, a fila, a atualização de metadados, o lifecycle e as ações da notificação. `tests/play-mode-controls.test.ts` cobre a semântica dos três modos. `tests/artwork-variants.test.ts` cobre chave por faixa/qualidade, limite LRU, serialização e cancelamento. `tests/app-wallpaper.test.ts` cobre tipos de mídia, limite de duração, propriedade dos arquivos e player mudo em loop.

`pnpm check`, `pnpm test` e `pnpm lint` validam TypeScript, testes e estilo. O workflow `.github/workflows/build-android.yml` executa o prebuild, valida o manifesto e compila o APK release. Testes em aparelho ainda são necessários para confirmar comportamento real em lockscreen, recentes, troca de faixa em segundo plano e políticas específicas de fabricantes.
