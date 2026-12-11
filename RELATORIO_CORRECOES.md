# Relatório de correções — Six Player

## Migração para Media3/ExoPlayer e correções de letras — 11/12/2026

O player deixou de usar `expo-audio` e `expo-media-control`. A reprodução agora
mora num módulo Expo local (`modules/six-media3`), escrito em Kotlin, em que um
`MediaSessionService` cria o `ExoPlayer`, a `MediaSession` e a notificação
padrão do Media3. O JS fala com esse serviço por um `MediaController`, e
`lib/media3-player.ts` expõe uma API parecida com a do `expo-audio`, para que a
tela do player não precisasse ser reescrita. O `+5 dB` de volume e o equalizador
continuam sendo aplicados na sessão de áudio real do ExoPlayer, e a forma de
onda do fundo reativo vem de um `Visualizer` anexado à mesma sessão.

Os três modos do botão usam o `repeatMode` nativo: normal toca uma faixa e
pausa (`REPEAT_MODE_OFF` com fila de um item), próxima automática usa a playlist
em loop (`REPEAT_MODE_ALL`) e repetir uma usa `REPEAT_MODE_ONE`. Trocar de modo
remonta a fila mantendo a posição atual e sem iniciar a música quando ela estava
pausada. Com a tela bloqueada ou o app fora do primeiro plano, o serviço em
primeiro plano continua tocando e a notificação mostra capa, título, artista e
os controles de pausa, avançar e voltar.

O pedido de bateria virou o diálogo direto do Android
(`ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`): o modal interno do app, que
aparecia antes da tela de permissão, foi removido.

As letras passaram a ser buscadas direto no LRCLIB, com cache local em
AsyncStorage de 30 dias para letras sincronizadas, 7 dias para letra simples e
12 horas para "não encontrado", além de uma fila de uma requisição por segundo.
O backend antigo só é consultado se a chamada direta falhar com erro de rede. O
botão "Tentar novamente" ignora o cache.

Na interface das letras, a linha ativa não cresce mais — o `scale` era o que
cortava o texto na borda esquerda — e o destaque ficou por opacidade e sombra,
com um respiro lateral de 22 dp e piso de opacidade 0,45, para nenhuma linha
sumir sobre o wallpaper colorido.

### Verificações

| Verificação | Resultado |
|---|---|
| `pnpm exec tsc --noEmit` | Passou |
| `pnpm lint` | Passou sem avisos |
| `pnpm exec vitest run` | 25 arquivos passaram, 1 ignorado; 159 testes passaram |
| `node scripts/verify-android-manifest.cjs` | Passou; serviço Media3 e permissões de reprodução em segundo plano presentes |
| `./gradlew :app:assembleDebug` no sandbox | Passou com o Android SDK local |
| GitHub Actions | Build release e conferência do serviço no APK pelo `aapt` |

## Correção definitiva do encerramento em segundo plano — 11/12/2026

A causa exata era a combinação de dois defeitos nativos. O `AudioModule` do `expo-audio` executava `it.ref.stop()` no `OnDestroy` quando o bridge React Native era destruído. A sessão do `expo-media-control` continuava viva, mas o ExoPlayer real já estava parado. Em paralelo, o patch de ações da notificação era aplicado duas vezes em instalações com pnpm. Como seus hunks tinham pouco contexto, a segunda aplicação inseria ações dentro do `BroadcastReceiver` e gerava Kotlin inválido.

A correção mantém o ExoPlayer ativo durante o teardown do bridge e deixa o serviço de mídia continuar sendo a autoridade de reprodução. A tela React Native continua controlando fila, estado, capas, letras, favoritos e repetição quando está disponível. O serviço continua `START_STICKY`, não trata a remoção dos recentes como `STOP` e mantém os controles da notificação.

O patch de ações agora separa a aplicação do serviço da cópia dos recursos de favoritos. Se o serviço já contém os marcadores do patch versionado, ele não é reaplicado. Os ícones são copiados de `native/android` de forma idempotente. Também foram adicionadas regressões que verificam a proteção do teardown e a ausência da dupla aplicação.

## Alterações implementadas

A reprodução em segundo plano mantém a sessão e o serviço de mídia durante a recriação da tela React Native e ao remover o app dos recentes. O serviço retorna `START_STICKY`; o fechamento dos recentes não envia `STOP`, remove a notificação nem encerra o serviço. A fila nativa preserva os três modos: faixa atual e pausa ao terminar (`off`), playlist contínua (`auto`) e repetição da faixa atual (`repeat`). A atualização do modo não depende de recriar a tela.

O fluxo de permissão impede cliques duplicados e registra a resposta uma vez. Se o Android já concedeu a autorização opcional, o app não apresenta o pedido novamente. A reprodução não depende dessa autorização como substituto do serviço de mídia em primeiro plano.

O painel de letras agora informa quando está buscando e mostra erro, ausência de resultado e opção para tentar novamente. Mantém LRCLIB, cache, letras sincronizadas com fallback para texto sem sincronização e alinhamento à esquerda com margem para evitar cortes. O preenchimento karaokê usa o relógio reportado pelo player: aproveita tempos de palavra somente quando existem no Enhanced LRC; para LRC comum, interpola entre marcações de frase reais. A cascata usa atraso de 60 ms por linha, limitado a 360 ms.

O workflow Android habilita cache Gradle e execução paralela limitada a dois workers. Mudanças que atualizam somente `one-release.apk` e este relatório não disparam uma compilação redundante.

## Arquivos alterados

- `.github/workflows/build-android.yml`
- `app/(tabs)/index.tsx`
- `components/player-lyrics.tsx`
- `lib/lyrics-motion.ts`
- `lib/lyrics-parser.ts`
- `lib/lyrics.ts`
- `plugins/with-one-audio-metadata.cjs`
- `plugins/with-media-control-notification-actions.cjs`
- `native/android/one_favorite_on.xml`
- `native/android/one_favorite_off.xml`
- `scripts/ensure-media-control-patch.cjs`
- `tests/lyrics-motion.test.ts`
- `tests/lyrics.test.ts`
- `tests/media-control-plugin.test.ts`
- `tests/play-mode-controls.test.ts`
- `tests/round2-features.test.ts`
- `tests/round3-features.test.ts`
- `tests/visual-player.test.ts`
- `one-release.apk` (substituído pelo APK gerado no CI)
- `RELATORIO_CORRECOES.md` (este relatório)

## Testes e build

| Verificação | Resultado |
|---|---|
| `pnpm test` | 23 arquivos passaram; 146 testes passaram e 1 foi ignorado |
| `pnpm check` | Passou |
| `pnpm lint` | Passou sem avisos |
| `npx expo prebuild --platform android --no-install` | Passou |
| `node scripts/verify-android-manifest.cjs` | Passou; permissões de reprodução em segundo plano presentes e `RECORD_AUDIO` removida |
| `node scripts/ensure-media-control-patch.cjs` | Passou; patch nativo sticky sem encerramento por remoção dos recentes |
| `expo prebuild --platform android --no-install --clean` | Passou; serviço Kotlin gerado com chaves balanceadas e sem inserção no receiver |
| `./gradlew assembleRelease` no sandbox | Bloqueado antes da compilação por ausência de Android SDK (`android/local.properties`/`ANDROID_HOME`); não foi erro do código Kotlin |
| API publicada `/api/lyrics` | Duas consultas retornaram HTTP 200, provedor LRCLIB, letras sincronizadas (60 e 51 linhas) |
| GitHub Actions | Build release, verificações do APK e upload do artefato passaram em 6 min 30 s |

A execução do GitHub Actions foi [48858830791](https://github.com/sixccu/Six-Player/actions/runs/48858830791), disparada pelo commit `1406152`.

O APK gerado tem 33.353.697 bytes e SHA-256 `a19c81929a2ddbe4c61467d59241836c1b38539c17cf931a4c1b113132b56102`. Esse hash foi conferido antes de substituir o APK versionado.

## Observações

O GitHub Actions avisou que `DATABASE_URL` não está configurada como segredo disponível ao workflow. Isso não bloqueou o build, e as duas consultas feitas à API publicada foram bem-sucedidas; o aviso refere-se ao ambiente do workflow, não a uma falha observada nessas consultas.

Não foi possível executar os testes manuais de bloqueio de tela, remoção dos recentes, avanços entre faixas e retorno ao app em um aparelho físico neste ambiente. O build Android real foi concluído pelo GitHub Actions; o comportamento em dispositivo deve ser confirmado no aparelho de destino.
