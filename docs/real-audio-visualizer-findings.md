# Descobertas do visualizador de áudio real

## Expo Audio SDK 54 instalado

A documentação local de `expo-audio` descreve reprodução e status, mas não documenta o sampling de áudio. A implementação nativa instalada em `node_modules/expo-audio/android/src/main/java/expo/modules/audio/AudioPlayer.kt` confirma que `setSamplingEnabled(true)` só funciona quando `android.permission.RECORD_AUDIO` foi concedida. Sem essa permissão, o método retorna sem criar o `Visualizer`, portanto nenhum evento `audioSampleUpdate` chega ao JavaScript.

No Android, o módulo cria `android.media.audiofx.Visualizer` associado ao `audioSessionId` do player. Ele captura a forma de onda por `onWaveFormDataCapture`, converte os bytes para floats entre aproximadamente -1 e 1 e emite `audioSampleUpdate` com `channels[0].frames` e `timestamp`. A implementação Android não usa o callback FFT nativo; `onFftDataCapture` é vazio. Portanto, a aplicação precisa calcular a energia de graves e batidas a partir da forma de onda real recebida, com janela, FFT ou filtros temporais no JavaScript.

A captura é registrada com `Visualizer.getMaxCaptureRate() / 2`, indicando atualização frequente. O visualizador nativo só envia amostras enquanto `ref.isPlaying` é verdadeiro.

## Consequência para a correção

A correção precisa: solicitar `RECORD_AUDIO` no fluxo de permissões do Android; garantir que o plugin `expo-audio` gere essa permissão no build; ativar o sampling somente após a permissão; analisar a forma de onda em janelas; calcular energia de graves e detecção de ataque; suavizar o envelope; e remover a fase baseada em timer, derivando movimento somente dos dados reais de áudio.
