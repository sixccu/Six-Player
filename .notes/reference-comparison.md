# Referência `nilendz-ship-it/one`

Fonte externa: https://github.com/nilendz-ship-it/one

## Estado observado

- Commit de referência: `c6d02cb` — `Remove temporary test track`.
- A referência possui `.github/workflows/build-apk.yml`, com timeout de 60 minutos, validação TypeScript, verificação/aplicação do patch do `expo-media-control`, `expo prebuild --platform android --no-install --non-interactive`, `./gradlew assembleRelease --no-daemon --stacktrace` e dois artefatos: APK release e mapping quando disponível.
- O projeto de referência possui o plugin `plugins/with-one-audio-metadata.js`, que cria o módulo Android `OneAudioMetadata`. Ele usa `MediaMetadataRetriever` em executor separado para obter título, artista, álbum, capa incorporada e cor dominante, e registra manualmente o pacote em `MainApplication.kt`.
- A referência usa `app.config.ts` com `owner: "onexxem"`, orientação `default`, teclado Android `pan`, permissões `POST_NOTIFICATIONS`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK` e `WAKE_LOCK`, ícone monocromático XML nas notificações, plugin do metadata nativo, `expo-screen-orientation`, `expo-navigation-bar`, `expo-media-control`, `expo-media-library` com áudio/vídeo e `expo-audio`.
- O pipeline da tela de referência combina o módulo nativo com parser ID3 parcial, copia URIs `content://` para cache quando necessário, pré-carrega capas/metadados em segundo plano com cache e inicia a reprodução antes de aplicar metadados/artwork.
- A referência inclui `lib/audio-metadata.ts`, testes `tests/audio-metadata.test.ts`, `lib/playback-modes.ts`, `lib/playback-speed.ts`, cache de letras e cache de artista Spotify, além do patch `patches/expo-media-control@1.0.12.patch`.

## Diferenças iniciais contra o projeto atual

- O workflow local já gera release arm64, mas ainda não tem timeout de 60 minutos, validação TypeScript, verificação do patch nem upload do mapping.
- O `app.config.ts` local já possui orientação default, teclado pan, permissões de mídia e `android_icon_monochrome.png`, mas não inclui o plugin nativo `with-one-audio-metadata`, `expo-screen-orientation`, `expo-navigation-bar` ou o XML de ícone de notificação usado pela referência.
- O package local possui `expo-media-control`, `expo-media-library` e `jpeg-js`, porém suas versões e dependências diferem da referência; qualquer atualização deve respeitar o lockfile e o funcionamento atual.
- A referência é a fonte de comportamento e configuração; nenhuma alteração foi aplicada ao projeto local nesta etapa.

## Componentes visuais confirmados na referência

A referência usa `ArtistSpotifyAvatar` opcional dentro de `ArtistLabel`, com imagem circular pequena e link para o perfil do artista no Spotify quando há dados em cache/API. O `ArtistLabel` aparece abaixo do título na biblioteca, no mini-player e no player expandido. A tela principal mantém cabeçalho com marca à esquerda, busca escura compacta à direita, abas Biblioteca/Favoritas, linhas de 76px e mini-player absoluto inferior.

Fonte local de referência: `/tmp/one-reference/app/(tabs)/index.tsx` (linhas 263-325 e 1284-1311).
