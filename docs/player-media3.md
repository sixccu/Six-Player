# Player Media3 / ExoPlayer

O Six Player deixou o `expo-audio` (e o `expo-media-control`) e agora toca música
com o Media3/ExoPlayer. O áudio roda dentro de um serviço Android em primeiro
plano, então continua com a tela bloqueada, com o app em segundo plano e fora
do app. A notificação de mídia e os controles da tela de bloqueio são publicados
pelo próprio Media3 a partir da `MediaSession`.

## Como as peças se encaixam

| Camada | Arquivo | Papel |
| --- | --- | --- |
| Serviço | `modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixPlaybackService.kt` | `MediaSessionService` que cria o `ExoPlayer`, a `MediaSession` e a notificação padrão do Media3 |
| Módulo JS | `.../SixMedia3Module.kt` | Fala com o serviço por um `MediaController` (comandos, fila, eventos, diálogo de bateria) |
| Efeitos | `.../SixAudioEffects.kt` | `LoudnessEnhancer` (+5 dB) e `Equalizer` na sessão de áudio real do ExoPlayer |
| Ponte | `.../SixPlaybackBridge.kt` | Player atual, `audioSessionId` e última forma de onda capturada |
| Adaptador | `lib/media3-player.ts` | API no estilo do `expo-audio` (`play`, `pause`, `seekTo`, `setNativeQueue`...) + hook `useMedia3Status` |
| Tela | `app/(tabs)/index.tsx` | Usa `getSixMedia3Player()` e `useMedia3Status(audioPlayer)` |

O JS nunca toca no `ExoPlayer` diretamente: o `MediaController` conecta ao
serviço por `SessionToken`, que é o caminho recomendado pelo Media3 e o que
mantém o estado sincronizado entre app, notificação e tela de bloqueio.

## Fila nativa e modos de reprodução

`setQueue(queueJson, startIndex, autoPlay, repeatMode, startPositionSeconds)`
monta a fila no ExoPlayer. O modo escolhido no botão do player vira o
`repeatMode` nativo:

| Modo | Comportamento | `repeatMode` | Fila |
| --- | --- | --- | --- |
| Normal | A música termina e o player pausa | `REPEAT_MODE_OFF` (0) | Só a faixa atual |
| Próxima automática | Avança sozinho e a playlist fica em loop | `REPEAT_MODE_ALL` (2) | Playlist inteira |
| Repetir uma | A mesma faixa recomeça, sem avançar | `REPEAT_MODE_ONE` (1) | Só a faixa atual |

Trocar de modo não reinicia a música: a posição atual é enviada em
`startPositionSeconds` e a fila é remontada com `autoPlay = false` quando a
reprodução estava pausada.

## Eventos enviados ao JS

O módulo emite `onProgress` (a cada 150 ms), `onPlaybackState`,
`onTrackChanged`, `onQueueEnded` e `onAudioSample`. O adaptador converte os três
primeiros em `playbackStatusUpdate`, que alimenta o `useMedia3Status`.

`onAudioSample` leva a forma de onda do `Visualizer` (o mesmo recurso que o
`expo-audio` usava) anexado à sessão do ExoPlayer no serviço. O envio só é
ligado quando alguém pede com `setAudioSamplingEnabled(true)`, como o fundo
reativo faz, para não montar o evento à toa. O `Visualizer` exige
`RECORD_AUDIO`; como o app remove essa permissão do manifesto, a captura falha
em silêncio e o fundo fica no movimento base.

## Reprodução em segundo plano

O manifesto do módulo declara o serviço com
`android:foregroundServiceType="mediaPlayback"`,
`android:stopWithTask="false"` e o filtro
`androidx.media3.session.MediaSessionService`, além das permissões
`FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`,
`WAKE_LOCK` e `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`.

`onTaskRemoved` preserva o serviço sempre que `playWhenReady` estiver ativo
(inclusive durante buffering), então remover o app da lista de recentes não
corta a música. O JS apenas salva o ponto e reconcilia o estado MediaSession ao
voltar: não manda um `play()` automático que poderia desfazer uma pausa acionada
pela notificação ou tela bloqueada. A taxa de reprodução é persistida junto da
fila nativa e reaplicada quando o serviço é recriado. Com a tela bloqueada, a
notificação mostra capa, título, artista e controles de pausa/avançar/voltar.

## Diálogo de bateria

O pedido de otimização de bateria não passa mais por nenhuma tela do app: o
botão chama `requestIgnoreBatteryOptimizations()`, que abre direto o diálogo do
Android (`ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`) com
`package:<applicationId>`. Se o app já estiver isento, o módulo devolve `true`
sem abrir nada. `isIgnoringBatteryOptimizations()` permite checar o estado
antes.

## Testes

`tests/media3-player.test.ts` confere o registro do módulo, o manifesto do
serviço, o `MediaController`, os modos de repetição, o diálogo de bateria e a
ausência do `expo-audio`/`expo-media-control` no código da tela.
`scripts/verify-android-manifest.cjs` valida o serviço no manifesto gerado e o
workflow `.github/workflows/build-android.yml` confere com `aapt` se o serviço
entrou no APK final.
