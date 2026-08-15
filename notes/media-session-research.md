# Pesquisa sobre controles de faixa na notificação Android

A documentação das tipagens instaladas do `expo-audio` expõe somente `showSeekForward` e `showSeekBackward` em `AudioLockScreenOptions`; não há opções `SkipToNext` ou `SkipToPrevious` nem callbacks remotos para trocar faixa.

Referências consultadas:

- Expo Audio: https://docs.expo.dev/versions/latest/sdk/audio/
- Tipagens locais do projeto: `node_modules/expo-audio/build/AudioConstants.d.ts` e `AudioModule.types.d.ts`.
- Expo issue sobre adicionar comandos next/previous: https://github.com/expo/expo/issues/43538
- Projeto expo-media-control: https://github.com/NO1225/expo-media-control
- React Native Track Player v4: https://github.com/doublesymmetry/react-native-track-player/tree/v4
- Eventos do Track Player v4, incluindo `RemoteNext` e `RemotePrevious`: https://rntp.dev/docs/api/events

A instalação de `react-native-track-player@4.1.2` foi tentada, mas o processo foi encerrado por falta de memória durante o download das dependências; o `package.json` não foi alterado e o lockfile parcial foi restaurado.
