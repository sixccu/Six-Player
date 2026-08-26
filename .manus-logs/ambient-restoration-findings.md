# Constatações da restauração das luzes ambiente

- A referência `Screenshot_20260826-161221_one.png` mostra duas formas circulares cinza sobre fundo preto puro: uma grande no canto superior esquerdo, cortada pelas bordas superior/esquerda, e outra no canto inferior direito, cortada pelas bordas inferior/direita.
- A implementação atual agora possui `AmbientLights`, sem FFT, sem pulso, sem rastros e sem duplicação adicional.
- O componente usa `Animated.loop` com ciclo de ida e volta de 18 segundos para um drift lento, com `useNativeDriver: true` e cleanup por `loop.stop()`.
- O preview retrato confirmou que as duas bolas aparecem atrás da Biblioteca sem cobrir o cabeçalho ou deslocar a lista.
- O preview paisagem confirmou a mesma composição em ambas as diagonais e a preservação do layout principal.
- O warning observado no preview é o warning preexistente do React Native Web sobre `props.pointerEvents` e não foi introduzido pela restauração.
- As dimensões atuais de 260 dp e opacidade de 20% mantêm a escala discreta da referência compacta; os estilos usam `left` negativo para a bola superior e `right` negativo para a inferior, garantindo recorte bilateral.
