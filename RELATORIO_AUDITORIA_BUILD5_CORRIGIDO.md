# Auditoria e correção — Six Player Build 5

## Escopo

A auditoria foi aplicada ao código atual do Six Player no commit `8f69e21`, que contém a correção evolutiva do Build 5: Media3/ExoPlayer, MediaSession, serviço Android em primeiro plano, letras diretas do LRCLIB com cache e correções visuais das letras. O design, as cores, o layout e as animações existentes não foram redesenhados.

## BUG 1 — Reprodução interrompida com a tela bloqueada

- **Localização:** `modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixPlaybackService.kt`, classe `SixPlaybackService`.
- **Causa identificada:** a reprodução não deve depender do ciclo de vida do bridge React Native; se o player estiver na tela JS, ele pode parar quando o app sai do primeiro plano.
- **Correção realizada:** a autoridade da reprodução foi colocada no `MediaSessionService`, que cria e mantém o `ExoPlayer`, a `MediaSession` e a notificação de mídia. O serviço usa `foregroundServiceType="mediaPlayback"`, `stopWithTask="false"` e não encerra uma sessão que ainda está tocando em `onTaskRemoved`.
- **Status:** corrigido no código; não reproduzido em teste físico neste ambiente.
- **Teste:** `tests/media3-player.test.ts`, manifesto Android validado e APK release contém `SixPlaybackService`.

## BUG 2 — Reprodução parava depois de duas ou três músicas

- **Localização:** `SixPlaybackService.kt` e `SixMedia3Module.kt`, montagem da fila e conexão pelo `MediaController`.
- **Causa identificada:** fila e player precisavam ter uma única autoridade nativa para continuar funcionando fora da tela React Native.
- **Correção realizada:** a fila é instalada diretamente no ExoPlayer do serviço por `MediaController`; `onTaskRemoved` só chama `stopSelf()` quando não há item tocando.
- **Status:** corrigido no código; sequência completa depende de teste em aparelho com arquivos reais.
- **Teste:** suíte Vitest passou; testes estruturais conferem `setMediaItems`, eventos de transição e serviço persistente.

## BUG 3 — Troca automática e preservação da posição da fila

- **Localização:** `app/(tabs)/index.tsx`, função `configureNativeQueue`; `SixMedia3Module.kt`, função nativa `setQueue`.
- **Causa identificada:** remontar uma fila sem informar posição e intenção de reprodução pode reiniciar a faixa ou começar a tocar quando o usuário havia pausado.
- **Correção realizada:** `startPositionSeconds` é convertido para milissegundos e enviado ao ExoPlayer; `autoPlay` é preservado. A troca de modo remonta a fila sem reiniciar desnecessariamente.
- **Status:** corrigido.
- **Teste:** `tests/media3-player.test.ts`, `tests/playback-controls.test.ts` e `tests/audio-autoplay.test.ts` passaram.

## BUG 4 — Modos normal, próxima automática e repetir uma

- **Localização:** `app/(tabs)/index.tsx`, `configureNativeQueue`; `SixMedia3Module.kt`, `repeatMode`.
- **Causa identificada:** `REPEAT_MODE_OFF` numa fila com vários itens ainda pode avançar para o próximo item; isso não corresponde ao modo normal solicitado para uma faixa isolada.
- **Correção realizada:** modo normal usa fila de um item e `REPEAT_MODE_OFF`; modo automático usa a playlist com `REPEAT_MODE_ALL`; modo repetir usa `REPEAT_MODE_ONE`. A seleção fica conectada ao botão existente.
- **Status:** corrigido.
- **Teste:** `tests/media3-player.test.ts` e testes de controles passaram.

## BUG 5 — Letras invisíveis ou cortadas na esquerda

- **Localização:** `components/player-lyrics.tsx`, `lib/lyrics-motion.ts` e `lib/lyrics-cascade.ts`.
- **Causa identificada:** a escala aplicada à linha ativa fazia o texto crescer para fora da área disponível; a opacidade baixa e a ausência de sombra reduziam a leitura sobre o wallpaper.
- **Correção realizada:** a escala da linha ativa foi removida; o destaque usa opacidade, cor e sombra. Foi adicionado inset lateral total de 22 dp e piso de opacidade de 0,45.
- **Status:** corrigido estruturalmente.
- **Teste:** `tests/lyrics-cascade.test.ts`, `tests/lyrics-motion.test.ts` e `tests/visual-player.test.ts` passaram.

## BUG 6 — Letras LRC e Enhanced LRC sem sincronização ou cache adequado

- **Localização:** `lib/lrclib.ts`, `lib/lyrics-cache.ts`, `lib/lyrics-model.ts` e `lib/lyrics.ts`.
- **Causa identificada:** buscas repetidas e ausência de separação clara entre letras sincronizadas, simples e resultado negativo poderiam gerar chamadas excessivas e resultados inconsistentes.
- **Correção realizada:** chamada direta ao LRCLIB com fallback de `/api/get` para `/api/search`, escolha por duração, parser/reparse do LRC, fila de uma requisição por vez e cache AsyncStorage com TTL de 30 dias para sincronizadas, 7 dias para simples e 12 horas para não encontrado. O backend é apenas reserva.
- **Status:** corrigido.
- **Teste:** `tests/lrclib.test.ts`, `tests/lrclib-cache.test.ts` e `tests/lyrics-provider.test.ts` passaram; o botão de tentar novamente usa `bypassCache`.

## BUG 7 — Capas e metadados desatualizados na notificação

- **Localização:** `SixMedia3Module.kt`, `updateMetadata`; `lib/media3-player.ts`; `app/(tabs)/index.tsx`.
- **Causa identificada:** a capa e os dados da faixa podem ser resolvidos depois que a reprodução já começou e precisam atualizar o item atual da MediaSession.
- **Correção realizada:** o módulo atualiza título, artista e artwork do item atual com `replaceMediaItem`; o Media3 usa a MediaSession para refletir os metadados na notificação e na tela bloqueada.
- **Status:** corrigido no código; confirmação visual em notificação depende de aparelho Android.
- **Teste:** `tests/media3-player.test.ts` e testes de player passaram.

## BUG 8 — Controles da notificação e tela de bloqueio fora de sincronia

- **Localização:** `SixPlaybackService.kt` e `SixMedia3Module.kt`.
- **Causa identificada:** havia dois proprietários de controles de mídia na arquitetura anterior (`expo-audio` e `expo-media-control`).
- **Correção realizada:** `MediaSessionService`/ExoPlayer passou a ser o único proprietário. A notificação é fornecida pelo `DefaultMediaNotificationProvider`, e os comandos chegam pelo `MediaController`.
- **Status:** corrigido no código.
- **Teste:** manifesto, módulo nativo e APK foram verificados; a interação física dos botões deve ser confirmada no aparelho.

## BUG 9 — Pedido de bateria aparecia depois de uma tela intermediária do app

- **Localização:** `SixMedia3Module.kt`, `requestIgnoreBatteryOptimizations`; `app/(tabs)/index.tsx`.
- **Causa identificada:** o app apresentava um modal próprio antes do diálogo Android.
- **Correção realizada:** o modal próprio foi removido; o botão chama diretamente `Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` com o pacote do app.
- **Status:** corrigido.
- **Teste:** `tests/media3-player.test.ts` verifica a Intent direta e a ausência do modal antigo; manifesto contém `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`.

## BUG 10 — Permissões e compatibilidade da reprodução Android

- **Localização:** `app.config.ts`, manifesto do módulo e workflow Android.
- **Causa identificada:** a reprodução precisava declarar o serviço foreground de mídia corretamente e não solicitar `RECORD_AUDIO` sem necessidade do fluxo principal.
- **Correção realizada:** manifesto declara `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `WAKE_LOCK`, `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` e o serviço Media3. `RECORD_AUDIO` é removida do APK final. A configuração mantém ARM64-v8a.
- **Status:** corrigido e validado no APK.
- **Teste:** `node scripts/verify-android-manifest.cjs`, `aapt dump permissions`, `aapt dump xmltree` e `aapt dump badging` confirmaram serviço presente, `RECORD_AUDIO` ausente e `arm64-v8a` presente.

## BUG 11 — Falha de compilação release no ambiente local ARM64

- **Localização:** `android/app/build.gradle`, configuração automática de `hermesCommand` gerada pelo Expo/React Native.
- **Causa identificada:** o detector do React Native não reconheceu o sistema ARM64 do sandbox e rejeitou o marcador `%OS-BIN%`, embora o compilador Linux Hermes estivesse disponível.
- **Correção realizada:** para a compilação local, foi usado explicitamente `node_modules/react-native/sdks/hermesc/linux64-bin/hermesc`. Esta alteração é específica do ambiente gerado localmente e não altera o código do aplicativo nem o workflow, que continua usando a configuração padrão em runner Ubuntu.
- **Status:** corrigido para o build local.
- **Teste:** `./gradlew :app:assembleRelease --build-cache --parallel --max-workers=2 --no-daemon` concluído com sucesso.

## BUGS ADICIONAIS

### BUG 12 — Fundo animado ausente no APK anterior

- **Localização:** `plugins/with-six-native.cjs`, `android/app/src/main/java/com/app/onemusicplayer/MainApplication.kt` e `components/spicy-dynamic-background.tsx`.
- **Causa identificada:** o APK anterior foi compilado antes de regenerar o projeto Android. O JavaScript renderizava `SpicyDynamicBackground`, mas o `ViewManager` nativo não estava registrado no `MainApplication`.
- **Correção realizada:** o prebuild foi executado novamente e o plugin passou a registrar `SpicyDynamicBackgroundManager` junto com `OneAudioMetadataPackage` e os renderers nativos.
- **Status:** corrigido no código e incluído no APK final.
- **Teste:** o manifesto passou na verificação; a confirmação visual do wallpaper animado ainda depende de aparelho Android.

### BUG 13 — Alteração de velocidade sem alteração de tom

- **Localização:** `modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixMedia3Module.kt`.
- **Causa identificada:** `setPlaybackSpeed(speed)` altera a velocidade, mas preserva o pitch. O Build 5 aplicava a mesma taxa à velocidade e ao tom.
- **Correção realizada:** a aplicação nativa usa `PlaybackParameters(speed, speed)`.
- **Status:** corrigido no código e compilado no APK final.
- **Teste:** teste estrutural do Media3 passou; a percepção auditiva deve ser confirmada em aparelho.

### BUG 14 — Notificação diferente do Build 5

- **Localização:** `modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixPlaybackService.kt`.
- **Causa identificada:** a migração para Media3 deixou de expor as ações rápidas que existiam no Build 5 com `expo-media-control`.
- **Correção realizada:** a `MediaSession` recebeu `customLayout` com repetir e favorito, usando os ícones Media3 e o comando `SIX_FAVORITE`. O serviço Media3 continua como único proprietário da notificação.
- **Status:** corrigido estruturalmente e incluído no APK final.
- **Teste:** `tests/media3-player.test.ts`, manifesto e APK foram validados; a aparência final e o toque nos botões dependem de aparelho Android.

### BUG 15 — Letras invisíveis após a regeneração do APK

- **Localização:** `components/player-lyrics.tsx` e `lib/lyrics-motion.ts`.
- **Causa identificada:** linhas sem segmentos resultantes do parser podiam renderizar uma cascata sem texto visível. A combinação de opacidade e recorte lateral também reduzia a leitura.
- **Correção realizada:** toda linha sem segmentos recebe um fallback de texto; a cascata mantém piso de opacidade, sombra e recuo lateral sem alterar o design do Build 5.
- **Status:** corrigido estruturalmente e coberto pela suíte final.
- **Teste:** testes de motion, cascade, provider e player passaram; a leitura visual final deve ser confirmada em aparelho.

Não foi possível reproduzir fisicamente, neste sandbox, bloqueio de tela, Bluetooth, remoção da lista de recentes, avanço de várias faixas com arquivos reais ou interação dos botões da notificação. Esses itens foram validados estruturalmente no serviço, no manifesto, no módulo Media3 e no APK.

### BUG 16 — Chiado semelhante a rádio em alguns aparelhos

- **Localização:** `modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixPlaybackService.kt` e `SixAudioEffects.kt`.
- **Causa identificada:** o serviço anexava `LoudnessEnhancer` com ganho de +5 dB e um equalizador. A combinação podia saturar o áudio em determinados codecs, volumes e aparelhos.
- **Correção realizada:** os efeitos legados ficaram desativados por padrão. O ExoPlayer mantém o caminho de áudio limpo e o código dos efeitos permanece disponível para compatibilidade futura.
- **Status:** corrigido no APK v3.
- **Teste:** build release passou. A confirmação deve ser feita reproduzindo as mesmas faixas no aparelho que apresentou o chiado.

### BUG 17 — Notificação sem logo e sem ação de fechamento

- **Localização:** `SixPlaybackService.kt` e `modules/six-media3/android/src/main/res/drawable/`.
- **Causa identificada:** o `DefaultMediaNotificationProvider` usava a nota musical genérica do Media3 e o layout personalizado tinha apenas repetir e favorito.
- **Correção realizada:** o provedor agora usa o logo monocromático do app como ícone pequeno. Foi adicionada a ação X `SIX_CLOSE_NOTIFICATION`, com ícone vetorial próprio, que para a reprodução, limpa a fila e encerra a notificação.
- **Status:** corrigido no APK v3.
- **Teste:** compilação Kotlin e release passaram; manifesto e recursos Android foram empacotados. A confirmação visual do X e do logo deve ser feita no aparelho.

### BUG 18 — Capa, título e artista permaneciam na faixa anterior

- **Localização:** `app/(tabs)/index.tsx`, troca automática de faixa, e `SixPlaybackService.kt`.
- **Causa identificada:** a fila podia iniciar antes de a capa embutida ser extraída. Na troca automática, a nova faixa era exibida sem uma segunda tentativa de carregar e publicar a capa.
- **Correção realizada:** ao detectar mudança de índice nativo, o app atualiza imediatamente título e artista e tenta extrair a capa da nova URI. Quando a extração termina, o item atual da `MediaSession` é atualizado novamente.
- **Status:** corrigido no APK v3.
- **Teste:** TypeScript, lint e 159 testes passaram antes do build; release passou. A sincronização final precisa ser confirmada durante uma fila real no aparelho.

### BUG 19 — Letras invisíveis apesar da área continuar clicável

- **Localização:** `components/player-lyrics.tsx`, estilo animado `opacityStyle`.
- **Causa identificada:** em alguns ciclos de layout do Android, a animação de opacidade podia ficar em zero. O `Pressable` continuava montado, por isso o toque ainda alterava o tempo da música.
- **Correção realizada:** o estilo animado agora aplica um piso de opacidade de `0.45`, mantendo a cascata e impedindo que a linha desapareça visualmente.
- **Status:** corrigido no APK v3.
- **Teste:** TypeScript, lint, testes de letras e suíte completa passaram; a leitura visual deve ser confirmada no aparelho.

### BUG 20 — Painel de letras recebia toque, mas permanecia invisível

- **Localização:** `app/(tabs)/index.tsx`, `lyricsReveal` e o `Animated.View` do painel.
- **Causa identificada:** o painel usava uma animação de opacidade separada do estado de visibilidade. Em alguns ciclos de abertura, o pai ficava em `0` enquanto `pointerEvents` continuava ativo.
- **Correção realizada:** quando `lyricsViewActive` é verdadeiro, o painel recebe opacidade `1`; quando é falso, recebe `0`. A animação de conteúdo das linhas permanece ativa.
- **Status:** corrigido no APK v4.
- **Teste:** TypeScript, lint e suíte de 159 testes passaram.

### BUG 21 — Botões anterior, reproduzir e próxima ausentes na notificação

- **Localização:** `SixPlaybackService.kt`, função `notificationButtons`.
- **Causa identificada:** o `customLayout` substituía os botões padrão do Media3 e continha apenas ações secundárias.
- **Correção realizada:** o layout agora declara explicitamente anterior, reproduzir/pausar e próxima nos slots principais. Repetir, favorito e fechar ficam nos slots secundários/overflow.
- **Status:** corrigido no APK v4.
- **Teste:** compilação Kotlin e release passaram; a presença visual deve ser confirmada no aparelho.

### BUG 22 — Capa não preenchia a notificação

- **Localização:** `SixMedia3Module.kt`, função `updateMetadata`.
- **Causa identificada:** enviar apenas `artworkUri` dependia do carregador de bitmap conseguir abrir a URI local em segundo plano.
- **Correção realizada:** além da URI, o módulo lê capas locais de até 4 MB e publica `artworkData` na `MediaMetadata`. O BitmapLoader do Media3 pode então preencher o large icon diretamente.
- **Status:** corrigido no APK v4.
- **Teste:** build release passou; a capa precisa ser confirmada com faixas que tenham artwork embutido.

### BUG 23 — Áudio travava ou o app fechava ao sair e ao trocar de pasta

- **Localização:** `SixPlaybackService.kt`, captura `Visualizer`, e `app/(tabs)/index.tsx`, `configureNativeQueue`.
- **Causa identificada:** o `Visualizer` permanecia ativo sem necessidade durante a reprodução em segundo plano. A troca de pasta também disparava uma nova fila sem aguardar a conclusão da anterior.
- **Correção realizada:** a captura do `Visualizer` deixou de ser iniciada pelo serviço durante a reprodução. A montagem da fila agora é assíncrona e aguardada dentro da fila de transição antes de preparar a próxima fonte.
- **Status:** corrigido no APK v4.
- **Teste:** TypeScript, lint, 159 testes e release passaram; reprodução em segundo plano e troca de pasta precisam ser retestadas no aparelho.

### BUG 24 — Pasta Lixeira removida da interface

- **Localização:** `app/(tabs)/index.tsx`, rails de pastas da biblioteca.
- **Causa identificada:** a pasta Lixeira continuava sendo exibida entre Favoritas, embora o usuário não queira mais esse destino visual.
- **Correção realizada:** a Lixeira deixou de ser renderizada na biblioteca. A lógica interna antiga permanece isolada para não apagar arquivos do dispositivo sem uma nova confirmação de produto.
- **Status:** removida da interface no APK v4.
- **Teste:** suíte automatizada e build release passaram.

### BUG 25 — Linha acima era empurrada para baixo durante a centralização

- **Localização:** `components/player-lyrics.tsx`, `LyricsLineItem`.
- **Causa identificada:** cada linha tinha um `translateY` próprio. A cascata aplicava deslocamento também a linhas acima da ativa, enquanto o `ScrollView` centralizava o painel.
- **Correção realizada:** o `translateY` individual foi removido. O `ScrollView` é agora o único responsável pelo movimento vertical. A opacidade muda sem atraso para evitar o piscar.
- **Status:** corrigido no código do APK v5.
- **Teste:** TypeScript, lint e suíte completa passaram.

### BUG 26 — Letras continuavam se movendo quando os controles sumiam

- **Localização:** `app/(tabs)/index.tsx`, cálculo de `lyricsPanelBottom`.
- **Causa identificada:** o desaparecimento dos controles alterava a altura disponível do painel. Isso disparava novo layout e novo alvo de centralização sem interação do usuário.
- **Correção realizada:** `lyricsPanelBottom` permanece fixo em `playerLayout.panelBottom`. Os controles continuam desaparecendo apenas por opacidade, sem alterar a geometria das letras.
- **Status:** corrigido no código do APK v5.
- **Teste:** teste estrutural atualizado, TypeScript, lint e suíte completa passaram.

### BUG 27 — Serviço podia ser encerrado ao remover o app dos recentes

- **Localização:** `SixPlaybackService.kt`, `onTaskRemoved`.
- **Causa identificada:** o ciclo de vida da tarefa React Native não deve controlar o serviço que mantém o áudio. Encerrar ou reinicializar essa sessão causa travamentos e cortes fora do app.
- **Correção realizada:** `onTaskRemoved` não chama mais `stopSelf()`. A sessão permanece viva durante a reprodução. O comando explícito Fechar continua parando o player e o serviço.
- **Status:** corrigido no código do APK v5.
- **Teste:** compilação Kotlin e release passaram; a confirmação de tela bloqueada e remoção dos recentes depende do aparelho.

### BUG 28 — Notificação sem próxima faixa, logo correto e preenchimento consistente da capa

- **Localização:** `SixPlaybackService.kt`, `notificationButtons`; `SixMedia3Module.kt`, `readArtworkBytes`; recursos `drawable/`.
- **Causa identificada:** comandos de anterior/próxima baseados diretamente na disponibilidade momentânea do Player podiam ser omitidos pelo provedor Media3. O large icon recebia imagens retangulares sem normalização. O small icon era uma imagem grande com fundo escuro, inadequada para o padrão monocromático do Android.
- **Correção realizada:** anterior e próxima passaram a usar comandos de sessão `SIX_PREVIOUS` e `SIX_NEXT`, com execução nativa da fila. A capa é recortada ao centro e normalizada para 768 × 768 antes de virar `artworkData`. O logo foi convertido em símbolo branco transparente para `setSmallIcon`.
- **Status:** corrigido no código do APK v5.
- **Teste:** recursos Android, compilação Kotlin, manifesto e release passaram; a aparência e o toque dos controles precisam ser confirmados no aparelho.

### BUG 29 — Serviço perdia prioridade quando a atividade era encerrada pelo Android

- **Localização:** `SixPlaybackService.kt`, ciclo de vida do `MediaSessionService`.
- **Causa identificada:** manter `onTaskRemoved` vazio impede o `stopSelf`, mas não solicita explicitamente ao Android a recriação do serviço caso o processo da atividade seja eliminado.
- **Correção realizada:** `onStartCommand` agora retorna `START_STICKY`. O serviço Media3 continua separado da atividade e a reprodução não depende do React Native permanecer aberto.
- **Status:** corrigido no código do APK v6.
- **Teste:** compilação Kotlin, manifesto e release passaram; o encerramento real da atividade precisa ser confirmado no mesmo aparelho do relato.

### BUG 30 — Recorte inferior das letras cobria os botões fixos

- **Localização:** `app/(tabs)/index.tsx`, cálculo de `lyricsPanelBottom`.
- **Causa identificada:** a correção anterior fixou o painel até a base do player e removeu o espaço reservado aos três botões inferiores.
- **Correção realizada:** o painel agora termina acima de `bottomActionsTop`, com margem fixa de 10 dp. A margem não muda quando os controles temporários aparecem ou desaparecem.
- **Status:** corrigido no código do APK v6.
- **Teste:** TypeScript, lint e suíte completa passaram.

### BUG 31 — Favorito e X eram descartados ou remapeados na notificação

- **Localização:** `SixPlaybackService.kt`, `notificationButtons`; provider `DefaultMediaNotificationProvider` do Media3 1.6.1.
- **Causa identificada:** o provider aceita os botões principais nos slots 2 e 3 e só preserva ações secundárias customizadas no `SLOT_OVERFLOW` (6). `SLOT_BACK_SECONDARY` e `SLOT_FORWARD_SECONDARY` eram descartados.
- **Correção realizada:** repetir, favorito e fechar usam `SLOT_OVERFLOW`. Anterior, reproduzir/pausar e próxima permanecem nos slots principais.
- **Status:** corrigido no código do APK v6.
- **Teste:** bytecode do provider Media3 inspecionado, compilação Kotlin e release passaram; a aparência final depende do aparelho.

### BUG 32 — Capa, título e artista não acompanhavam a faixa corrente

- **Localização:** `SixMedia3Module.kt`, `updateMetadata`; `lib/media3-player.ts`; `app/(tabs)/index.tsx`.
- **Causa identificada:** a atualização procurava sempre o item corrente no instante da chamada. Durante uma transição automática, o controller podia ainda apontar para a faixa anterior.
- **Correção realizada:** o app envia o `mediaId` da faixa. O módulo procura esse id na fila nativa e substitui os metadados do item correto, incluindo a capa quadrada em `artworkData`.
- **Status:** corrigido no código do APK v6.
- **Teste:** TypeScript, lint, suíte completa, compilação Kotlin e release passaram; a sincronização visual precisa ser confirmada no aparelho.

### BUG 33 — Cascata atrasada das letras removida durante a correção de estabilidade

- **Localização:** `components/player-lyrics.tsx`, `LyricsLineItem`.
- **Causa identificada:** a remoção necessária do `translateY` individual também removeu o atraso visual entre linhas.
- **Correção realizada:** a cascata foi restaurada por `opacity` com `getLyricsCascadeDelay`. O ScrollView continua sendo o único movimento vertical, então a entrada atrasada não empurra linhas nem altera a geometria.
- **Status:** corrigido no código do APK v6.
- **Teste:** TypeScript, lint e suíte completa passaram.

## TESTES FINAIS

- `pnpm exec tsc --noEmit`: passou.
- `pnpm lint`: passou sem erros ou avisos.
- `pnpm exec vitest run`: 25 arquivos passaram, 1 foi ignorado; 159 testes passaram e 1 foi ignorado.
- `node scripts/verify-android-manifest.cjs`: passou.
- `./gradlew :app:assembleRelease --build-cache --parallel --max-workers=2 --no-daemon`: passou para o APK v6.
- APK final: serviço Media3 presente; permissão `RECORD_AUDIO` ausente; `FOREGROUND_SERVICE_MEDIA_PLAYBACK` presente; ABI `arm64-v8a` mantida na configuração do projeto.

## APK FINAL

- **Status:** compilado com sucesso.
- **Arquivo:** `Six-Player-build-corrigido-v6.apk`
- **Tamanho:** 32.759.606 bytes.
- **SHA-256:** `ffe974077ae7d0dfb599ed381f07b3e382efb34500fa93ca54769b363eaca377`.


## AUDITORIA ESPECÍFICA DO v9 — RETORNO FIEL AO BUILD #5

### BUG 34 — Cascata vertical atrasada das letras não correspondia ao Build #5

- **Localização:** `components/player-lyrics.tsx`, `LyricsLineItem`; `lib/lyrics-motion.ts`.
- **Causa identificada:** a versão v8 havia removido o deslocamento vertical individual para estabilizar o layout, mas isso também eliminou o efeito visual solicitado: cada linha de baixo deve subir com atraso em relação à anterior.
- **Correção realizada:** o componente foi restaurado diretamente da referência do Build #5, com `verticalOffset`, `translateY`, `targetScale`, `getLyricsCascadeRise(distance)`, `getLyricsCascadeDelay(distance)` e animações `withDelay`/`withTiming`. A opacidade permanece em cascata e a linha ativa usa escala `1.03` como na referência.
- **Status:** corrigido no código e incluído no APK v9; confirmação visual final depende de aparelho Android.
- **Teste:** `tests/lyrics-motion.test.ts` e `tests/visual-player.test.ts` passaram.

### BUG 35 — Recorte inferior das letras não era o recorte original do Build #5

- **Localização:** `app/(tabs)/index.tsx`, cálculo do limite inferior do painel de letras.
- **Causa identificada:** a v8 introduziu uma máscara preta e usava a geometria fixa dos botões inferiores, divergindo do recorte dinâmico original.
- **Correção realizada:** a máscara preta foi removida e o limite voltou à fórmula do Build #5: quando os controles de letras estão visíveis, o painel usa `Math.max(playerLayout.panelBottom, playerLayout.height - playerLayout.progressTop + 10)`; caso contrário, usa `playerLayout.panelBottom`.
- **Status:** corrigido no código e incluído no APK v9.
- **Teste:** `tests/round2-features.test.ts`, TypeScript, lint e suíte Vitest passaram.

### BUG 36 — Reconexão da interface podia remontar a fila e interromper a faixa

- **Localização:** `app/(tabs)/index.tsx`, restauração do estado do player; `lib/media3-player.ts`; `SixMedia3Module.kt`.
- **Causa identificada:** ao recriar a interface React Native depois de longo período em segundo plano, a camada JS precisava distinguir um serviço Media3 já tocando de uma fila ainda não configurada.
- **Correção realizada:** o status nativo agora expõe `mediaItemId`, título e artista. A restauração chama `audioPlayer.refreshStatus()` antes de `playTrack`; se o serviço `:playback` já possui faixa, a fila não é remontada e a música não é pausada ou reiniciada. A identificação usa `mediaItemId` com fallback para URI.
- **Status:** corrigido estruturalmente e incluído no APK v9; o cenário de longo segundo plano precisa de confirmação física.
- **Teste:** `tests/player-layout.test.ts`, `tests/media3-player.test.ts`, TypeScript, lint e suíte Vitest passaram.

### BUG 37 — Notificação v9 divergente na composição dos controles e ícones

- **Localização:** `modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixPlaybackService.kt`; `modules/six-media3/android/src/main/res/drawable/`.
- **Causa identificada:** a migração para Media3 precisava preservar a composição visual do Build #5 sem reintroduzir um segundo proprietário de áudio baseado em `expo-media-control`; o botão repetir extra também não fazia parte da composição principal do Build #5.
- **Correção realizada:** o serviço Media3 permanece como único proprietário do ExoPlayer e da MediaSession. A sequência principal mantém anterior, reproduzir/pausar e próxima; o repetir extra foi removido da composição principal. O small icon passou a usar `ic_notification_app.xml`, baseado no logo monocromático do app, e o favorito desligado usa `ic_notification_favorite_off.xml`; o X usa o recurso vetorial próprio.
- **Status:** corrigido estruturalmente e incluído no APK v9; aparência, posição final no Android e funcionamento do toque devem ser confirmados no aparelho.
- **Teste:** compilação Gradle release, verificação do manifesto, recursos Android e suíte automatizada passaram.

### BUG 38 — Metadados da faixa corrente precisavam sobreviver à recriação da interface

- **Localização:** `SixMedia3Module.kt`, `statusMap`; `lib/media3-player.ts`; restauração do player em `app/(tabs)/index.tsx`.
- **Causa identificada:** sem o identificador nativo do item atual, a interface recriada poderia procurar apenas pela posição JS antiga e perder a sincronização com a fila Media3 viva.
- **Correção realizada:** `statusMap()` e `Media3Status` agora expõem `mediaItemId`, `mediaItemTitle` e `mediaItemArtist`; a sincronização encontra a faixa por id ou URI e conserva a autoridade do serviço de playback.
- **Status:** corrigido estruturalmente e compilado no APK v9; confirmação com troca de várias faixas depende de aparelho.
- **Teste:** testes de Media3/player, TypeScript, lint, 159 testes aprovados e build release passaram.

## TESTES FINAIS DO v9

- `npx tsc --noEmit`: passou.
- `npm run lint --if-present`: passou.
- `npx vitest run`: 25 arquivos passaram, 1 foi ignorado; 159 testes passaram e 1 foi ignorado.
- `node scripts/verify-android-manifest.cjs`: passou; confirmou Activity redimensionável, bloqueio de orientação em runtime, serviço Media3 de playback, permissões de segundo plano e ausência de `RECORD_AUDIO`.
- `./gradlew :app:assembleRelease --build-cache --parallel --max-workers=2 --no-daemon`: passou.
- O APK release foi gerado com bundle JavaScript e código Kotlin/Media3 atualizados.

## APK v9

- **Status:** compilado com sucesso.
- **Arquivo:** `Six-Player-player-v9.apk`.
- **Tamanho:** 32.760.190 bytes.
- **SHA-256:** `49656edf27881ab30d038934a3092b5a01fa1345f5829d14f6a0540b2732e927`.
- **Confirmação física:** ainda não realizada neste ambiente. Bloqueio de tela, reprodução prolongada fora do app, recriação após longo segundo plano, aparência final da notificação, sincronização de capa/título/artista e toque em favorito/X/próxima/anterior devem ser testados em um aparelho Android.


## AUDITORIA ESPECÍFICA DO v10

### BUG 39 — Linha ativa das letras aplicava zoom diferente do solicitado

- **Localização:** `components/player-lyrics.tsx`, `LyricsLineItem`.
- **Causa identificada:** o v9 mantinha `targetScale = 1.03` na linha ativa. Embora a cascata vertical estivesse correta, esse destaque ampliava visualmente o texto.
- **Correção realizada:** `targetScale` foi fixado em `1`. O deslocamento `verticalOffset`, `translateY`, o atraso por distância e a animação de opacidade foram preservados, portanto as letras continuam subindo em cascata sem zoom.
- **Status:** corrigido no código e incluído no APK v10.
- **Teste:** `tests/lyrics-motion.test.ts`, `tests/visual-player.test.ts`, TypeScript, lint e Vitest passaram.

### BUG 40 — Texto das letras não estava centralizado

- **Localização:** `components/player-lyrics.tsx`, estilos `line` e `compactLine`.
- **Causa identificada:** os estilos do v9 estavam com `textAlign: "left"`, apesar do painel e da animação serem baseados no centro visual da área de letras.
- **Correção realizada:** as linhas normal e compacta passaram para `textAlign: "center"`, sem alterar tamanho da fonte, altura das linhas, recorte ou a animação vertical atrasada.
- **Status:** corrigido no código e incluído no APK v10.
- **Teste:** testes de round2, round3 e visual player passaram.

### BUG 41 — Atualização do pacote Android precisava ser instalável sobre o v9

- **Localização:** `app.config.ts` e `android/app/build.gradle`.
- **Causa identificada:** o v9 utilizava `versionCode 3`; uma nova instalação sobre ele precisava de um código de versão superior.
- **Correção realizada:** o v10 usa `versionName "1.1.1"` e `versionCode 4`.
- **Status:** corrigido e confirmado no APK release.
- **Teste:** compilação Gradle release concluída com sucesso.

### BUG 42 — Composição da notificação precisava continuar no modelo do Build #5 sem segundo serviço

- **Localização:** `SixPlaybackService.kt`, `notificationButtons`, `DefaultMediaNotificationProvider` e recursos `drawable/`.
- **Causa identificada:** a notificação Media3 não pode reproduzir literalmente o provider legado do `expo-media-control` sem reintroduzir dois proprietários de sessão. O provider Media3 limita a visualização compacta aos três controles principais, enquanto as ações de favorito e fechamento permanecem nas ações adicionais.
- **Correção realizada:** o v10 preserva um único serviço Media3/ExoPlayer, a ordem anterior–reproduzir/pausar–próxima, favorito e X, o small icon do logo do app e os recursos próprios de favorito/X. A referência do Build #5 foi revisada novamente para evitar o botão repetir extra na composição principal.
- **Status:** composição estrutural alinhada; a aparência exata em estado compacto/expandido e a posição dos botões dependem do fabricante e precisam ser confirmadas no aparelho.
- **Teste:** recursos Android, manifesto, compilação Kotlin/Gradle e suíte automatizada passaram.

## TESTES FINAIS DO v10

- `npx tsc --noEmit`: passou.
- `npm run lint --if-present`: passou.
- `npx vitest run`: 25 arquivos passaram, 1 foi ignorado; 159 testes passaram e 1 foi ignorado.
- `node scripts/verify-android-manifest.cjs`: passou; confirmou serviço Media3, permissões de reprodução em segundo plano e ausência de `RECORD_AUDIO`.
- `./gradlew :app:assembleRelease --build-cache --parallel --max-workers=2 --no-daemon`: passou.
- Manifesto release confirmou `SixPlaybackService` com `android:process=":playback"`.

## APK v10

- **Status:** compilado com sucesso.
- **Arquivo:** `Six-Player-player-v10.apk`.
- **Tamanho:** 32.760.174 bytes.
- **SHA-256:** `50a48742d8f4e5fd7ca6650bfde74161e99c76d4ebda5bb38c38c2c87f5a579c`.
- **Versão Android:** `1.1.1`, `versionCode 4`.
- **Confirmação física:** ainda não realizada neste ambiente. É necessário testar no aparelho a centralização visual, a cascata sem zoom, a notificação em modo compacto/expandido, o logo, a capa, título/artista, favorito, X, anterior/próxima e reprodução prolongada em segundo plano.
