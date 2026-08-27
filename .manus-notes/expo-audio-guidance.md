# Expo Audio — notas de implementação

Fonte local: /home/ubuntu/one-music-player_helper/docs/media/audio/DOCS.md

- `useAudioPlayerStatus(player)` é o padrão para observar `playing`, `currentTime` e `duration`.
- `expo-audio` não oferece análise FFT/espectro de áudio; um efeito de grave baseado apenas no status não deve fingir ser FFT real.
- Listeners manuais devem ser removidos no cleanup; players manuais devem ser removidos/liberados.
- Ao terminar, `expo-audio` permanece pausado no fim; para repetir é necessário `seekTo(0)` antes de `play()`.
- O áudio é interrompido automaticamente quando fones/Bluetooth são desconectados.
- Configurar o modo de áudio antes da reprodução e manter o fluxo compatível com Android/iOS/Web.
