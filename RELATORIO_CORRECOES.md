# Relatório de correções — Six Player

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
| GitHub Actions | Build release, verificações do APK e upload do artefato passaram em 10 min 25 s |

A execução do GitHub Actions foi [48806775566](https://github.com/sixccu/Six-Player/actions/runs/48806775566), disparada pelo commit `43b351f`.

O APK gerado tem 33.353.697 bytes e SHA-256 `7a9641fb63c2c15f0168fd8c854aaf341e8987cfb94c8bc781e13175ea1429a9`. Esse hash foi conferido antes de substituir o APK versionado.

## Observações

O GitHub Actions avisou que `DATABASE_URL` não está configurada como segredo disponível ao workflow. Isso não bloqueou o build, e as duas consultas feitas à API publicada foram bem-sucedidas; o aviso refere-se ao ambiente do workflow, não a uma falha observada nessas consultas.

Não foi possível executar os testes manuais de bloqueio de tela, remoção dos recentes, avanços entre faixas e retorno ao app em um aparelho físico neste ambiente. O build Android real foi concluído pelo GitHub Actions; o comportamento em dispositivo deve ser confirmado no aparelho de destino.
