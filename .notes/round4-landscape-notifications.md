# Rodada 4 — paisagem, barras laterais, notificação e autoplay

Repo: sixccu/Six-Player (Expo 54 / RN 0.81, módulo nativo six-media3, Media3 1.6.1).

## Diagnóstico

1. **Rotação**: `app/_layout.tsx` trava `ScreenOrientation.lockAsync(PORTRAIT_UP)` em tempo de
   execução; `scripts/verify-android-manifest.cjs` exige essa linha. `app.config.ts` tem
   `orientation: "default"` e o plugin `with-android-resizable-activity.cjs` já adiciona
   `orientation` em configChanges (a Activity não é recriada ao girar).
2. **Notificação sem capa / sem X e estrela**: `SixPlaybackService.notificationButtons()` usava
   `SLOT_BACK_SECONDARY`/`SLOT_FORWARD_SECONDARY` (4/5). Em `CommandButton.getCustomLayoutFromMediaButtonPreferences`
   (media3 1.6.1) só entram no layout as ações com `SLOT_BACK`(2), `SLOT_FORWARD`(3) ou que
   contenham `SLOT_OVERFLOW`(6) — os botões secundários são descartados por completo, então
   desaparecem do PlaybackStateCompat (cartão de mídia do Android 13+) e da notificação.
   Além disso, o provedor padrão depende de artworkUri/file:// ou artworkData; o card do
   Android 13+ só mostra capa quando há bitmap (artworkData) no MediaMetadata.
   Solução: provedor próprio `SixNotificationProvider` (MediaStyle + largeIcon explícito +
   ações anterior/play/próxima/favorito/fechar) e `SLOT_OVERFLOW` nas preferências para o
   sistema também enxergar as ações customizadas.
3. **Toca sozinho com o app fechado**: `SixPlaybackService.restorePlaybackState()` chamava
   `player.play()` quando `KEY_PLAY_WHEN_READY` era true. O serviço é recriado (START_STICKY ou
   `connect()` ao abrir o app), então a última faixa voltava tocando sem o usuário pedir.
   Correção: restaurar sempre pausado.
4. **Paisagem**: `computeDesktopPlayerLayout` empilhava controles de baixo para cima e o
   cabeçalho do painel direito tinha abas "Letras/Playlist"; as barras (action sheets e pasta)
   ocupavam a largura inteira. Agora: coluna esquerda (capa, título, progresso, transporte,
   volume, ações) e painel direito; barras viram painel à direita.

## Arquivos alterados

- `lib/player-layout.ts`: novos campos (panelRight/panelWidth, playerColumnLeft/Width,
  metaHeight, progressTrackWidth) e `computeDesktopPlayerLayout` reescrito.
- `app/(tabs)/index.tsx`: cabeçalho paisagem sem abas, título/ações alinhados, controles na
  coluna, barras laterais na paisagem, `landscape` para FolderSelectionSheet.
- `components/folder-selection-sheet.tsx`: modo paisagem (painel direito).
- `app/_layout.tsx`: `unlockAsync()`.
- `app.config.ts`: iOS com paisagem; versão 1.1.6 / versionCode 10.
- `scripts/verify-android-manifest.cjs`: exige `unlockAsync`.
- `modules/six-media3/.../SixPlaybackService.kt`: provedor novo, SLOT_OVERFLOW, sem autoplay,
  X pausa/para e limpa o estado salvo.
- `modules/six-media3/.../SixNotificationProvider.kt` (novo).
- `modules/six-media3/.../SixMedia3Module.kt`: artworkData já na fila inicial.
- `modules/six-media3/android/src/main/res/drawable/ic_notification_{play,pause,previous,next}.xml`.
- Testes em `tests/` (strings e geometria paisagem).

## CI

`.github/workflows/build-android.yml` roda `pnpm check`, lint, `pnpm test`, `expo prebuild`,
`verify-android-manifest.cjs`, `./gradlew assembleRelease` e publica o APK como artifact em
push para `main`.
