# Auditoria técnica do aplicativo one

**Data da auditoria:** 25 de agosto de 2026  
**Escopo:** análise somente de leitura do estado local de `/home/ubuntu/one-music-player`, complementada pelo conteúdo enviado em `pasted_content.txt`. Nenhum código do aplicativo foi alterado durante a auditoria.  
**Objetivo principal:** permitir que outra IA reproduza e investigue os problemas do player, com prioridade para a ausência de reação visível das bolas aos graves da música.

> **Conclusão executiva:** o projeto compila em TypeScript, o lint termina sem erros e os testes automatizados passam. O visualizador possui uma implementação nominal de sampling real do Android e uma FFT JavaScript, mas ainda existem motivos técnicos plausíveis para ele não reagir no aparelho: o sampling depende de uma permissão de microfone concedida no runtime e de uma build nativa específica; a aplicação não registra métricas nem fallback visível quando não chegam eventos; os limiares são absolutos e dependem da escala real da waveform; e a FFT é executada no thread JavaScript em todos os callbacks. A reação em um Android físico com uma faixa grave não foi confirmada nesta auditoria.

## 1. Identificação e stack

| Item | Valor observado |
|---|---|
| Nome exibido | `one` |
| Slug | `one-music-player` |
| Versão | `1.0.0` |
| Framework | Expo SDK 54 / React Native 0.81 / Expo Router 6 |
| React | 19.1.0 |
| Node no CI | 22 |
| Gerenciador | pnpm 9.12.0 |
| Plataforma principal | Android; há target Web para preview |
| New Architecture | Ativada (`newArchEnabled: true`) |
| Orientação | `default`; runtime observa mudanças de orientação |
| Backend | Template possui servidor TRPC/Express, mas o fluxo do player é local e não depende dele |
| Identificador Expo | Projeto EAS configurado em `extra.eas.projectId`; nenhum segredo foi incluído neste relatório |

As versões do `package.json` são compatíveis com a linha Expo 54, mas o `pnpm outdated` identifica versões mais novas da linha Expo 57. Isso não é, por si só, um erro: atualizar Expo é uma migração coordenada e não deve ser feita durante a correção deste bug sem testes nativos.

## 2. Estrutura principal

| Caminho | Responsabilidade |
|---|---|
| `app/(tabs)/index.tsx` | Tela principal e quase toda a lógica: scanner de mídia, metadados, player, vídeo local, seek, favoritos, modos de reprodução, MediaSession e visualizador |
| `app/_layout.tsx` | Layout raiz e providers do Router |
| `app/(tabs)/_layout.tsx` | Configuração da navegação de abas |
| `components/screen-container.tsx` | Área segura e fundo da tela |
| `app.config.ts` | Manifesto Expo, permissões, plugins nativos, orientação, ícones e package Android |
| `plugins/with-one-audio-metadata.js` | Config plugin que injeta `OneAudioMetadataModule.kt` e registra o módulo Android customizado |
| `patches/expo-media-control@1.0.12.patch` | Ajuste do serviço Android de MediaSession/foreground notification |
| `lib/audio-metadata.ts` | Parser TypeScript independente para ID3v2/ID3v1 e artwork |
| `tests/audio-metadata.test.ts` | Testes de metadados ID3 e imagens incorporadas |
| `tests/auth.logout.test.ts` | Teste de autenticação do template; atualmente pulado |
| `docs/local-video-orientation-findings.md` | Decisões do vídeo local e orientação |
| `docs/real-audio-visualizer-findings.md` | Descobertas sobre sampling do `expo-audio` Android |
| `.github/workflows/build-android.yml` | Workflow de APK release e upload do artefato |
| `package.json` / `pnpm-lock.yaml` | Dependências, scripts e resolução travada |
| `server/` e `shared/` | Infraestrutura genérica do template; não é necessária para tocar arquivos locais |
| `assets/` | Ícones, capa bundled e áudio de teste; contém arquivo de áudio de teste empacotado |

## 3. Funcionalidades implementadas

O app mantém uma interface preta minimalista, logo circular, capa circular rotativa enquanto o áudio toca, biblioteca local, favoritos persistidos, busca local, navegação por swipe entre Biblioteca e Favoritas, mini-player, player expandido, controles de play/pause, anterior, próxima, shuffle e ciclo de repetição/automático. Também há iluminação ambiente baseada na cor dominante da capa, Instagram clicável, seek com preview durante o gesto, varredura de áudio e vídeo local, correspondência aproximada de vídeo pelo nome, vídeo mudo sincronizado ao áudio, orientação retrato/paisagem e integração de controles de mídia Android.

A lista usa `FlatList`. O scanner limita a consulta a 100 áudios e 200 vídeos. A capa é pré-carregada em lotes de três e armazenada em cache persistente.

## 4. Reprodução de áudio

### Biblioteca e ciclo de vida

A biblioteca é `expo-audio`. `useAudioPlayer()` cria um único player de áudio no componente principal e `useAudioPlayerStatus(audioPlayer)` fornece `playing`, `currentTime`, `duration` e `isLoaded`. Em `playTrack()` (aprox. linhas 905–939), o fluxo pausa a faixa anterior, chama `audioPlayer.replace({ uri })`, atualiza `activeTrack` e chama `audioPlayer.play()` explicitamente. Isso evita a antiga condição em que duas faixas tocavam juntas.

`togglePlay()` (978–990) pausa ou reproduz. Ao retomar uma faixa no final, faz seek para zero. `skip()` (1032–1043) calcula a faixa seguinte/anterior e chama `playTrack()`. O encerramento é tratado no efeito das linhas 726–742: quando `currentTime >= duration - 0.25`, repete, avança ou pausa.

O progresso é renderizado a partir de `status.currentTime`; durante o gesto usa `seekPreviewTime`. O `PanResponder` das linhas 992–1030 altera apenas o preview durante `onPanResponderMove` e executa `audioPlayer.seekTo()` e seek do vídeo somente no release/terminate. Há uma pequena tolerância de `0.08` segundos para evitar seeks repetitivos no vídeo.

### Scanner e metadados

Em `prepare()` (770–836), o app baixa o asset bundled, inicializa o modo de áudio, pede `RECORD_AUDIO`, solicita `MediaLibrary` para áudio e vídeo, busca até 100 áudios e até 200 vídeos e chama `getAssetInfoAsync()` para obter `localUri`. Cada faixa recebe título, artista, URI, duração, asset ID, capa e cor dominante.

O parser prioritário Android é `NativeModules.OneAudioMetadata.getMetadata(uri)`, injetado pelo plugin customizado. Há fallback manual em `readEmbeddedAudioMetadata()` para ID3v2.2/v2.3/v2.4 e ID3v1, incluindo TPE1/TIT2, artwork APIC/PIC e algumas codificações de texto. `parseTrackMetadata()` remove apenas extensões finais conhecidas e usa artista/título incorporados antes de tentar separar o filename por ` - `. Álbum é lido pelo parser independente em `lib/audio-metadata.ts`, mas não é armazenado no tipo `Track` nem exibido pelo player. Letras não são implementadas.

## 5. Visualizador e análise de áudio

### Implementação existente

`AmbientLights` (490–520) preserva o desenho atual das duas bolas, com drift lento de 36 segundos e movimento derivado de `visualizerLevel` e `visualizerPhase`. O drift é apenas a posição ambiente de fundo; a agitação deveria vir dos dados de áudio.

`audioPlayer.addListener("audioSampleUpdate", ...)` (633–678) é registrado somente quando não é Web, a permissão de sampling foi concedida e `audioPlayer.isAudioSamplingSupported` é verdadeiro. O callback ignora amostras quando `statusRef.current.playing` é falso, chama `analyzeAudioSpectrum()`, calcula força de graves, força de banda de batida, aumento em relação ao frame anterior e atualiza dois `Animated.Value`.

`analyzeAudioSpectrum()` (393–460) mistura os canais, aplica janela Hann, executa uma FFT radix-2 manual em `Float64Array`, calcula magnitude/potência e soma bins 1–6 para bass e 1–18 para beat. Com FFT 512, os bins dependem da taxa de amostragem; em 44,1 kHz, o bass nominal cobre aproximadamente 86–516 Hz, não apenas subgrave. A aplicação devolve `bassRms` e `beatRms`.

### Como as bolas deveriam reagir

A especificação correta é: a waveform real do player deve ser capturada enquanto a faixa toca; a energia dos bins graves deve formar um envelope; um aumento rápido em relação à energia anterior deve formar o ataque da batida; o nível deve subir rapidamente, ampliar a bola e aumentar a agitação, e cair lentamente; em silêncio ou trecho suave, deve convergir para quase zero. A direção/phase pode alternar no ataque, mas não pode ser a origem da intensidade. O sistema precisa mostrar telemetria interna temporária em build de diagnóstico — eventos por segundo, tamanho de frame, bassRms e nível final — para distinguir “não chegaram samples” de “samples chegaram, mas os limiares zeraram o nível”.

### Limitações e suspeita principal do bug

O Android nativo do `expo-audio` usa `android.media.audiofx.Visualizer` associado ao `audioSessionId`, exige `RECORD_AUDIO` e emite waveform através de `audioSampleUpdate`; a implementação instalada não usa callback FFT nativo. Portanto, a FFT JS é tecnicamente possível, mas só depois de a permissão ser concedida e de uma build nativa conter o módulo correto.

O problema não pode ser confirmado apenas no preview Web: o listener é deliberadamente desativado na Web. Também pode não funcionar em Expo Go ou em um APK instalado antes da inclusão de `RECORD_AUDIO`. Mesmo com samples, os limiares absolutos nas linhas 639–640 (`0.012`, `0.11`, `0.01`, `0.095`) podem ser altos ou inadequados para a escala efetiva da waveform do dispositivo. Não há log, contador ou indicador que comprove se o callback está chegando. A FFT, `Math.hypot`, redução de canais e alocação de três typed arrays acontecem no JS em cada callback, o que pode atrasar a UI em aparelhos modestos.

## 6. Vídeo local

O vídeo usa `useVideoPlayer(localVideo?.uri ?? null, ...)` (545–549), fica mudo, tem `staysActiveInBackground = false` no callback e `timeUpdateEventInterval = 0.1`. `findMatchingVideo()` normaliza nome de arquivo, artista e título e escolhe correspondência exata, inclusão do alvo ou inclusão do título.

O efeito das linhas 594–603 compara tempo de vídeo e áudio e faz seek se a diferença exceder `0.18` s; depois reproduz ou pausa de acordo com o áudio ou `videoManualPlayback`. O vídeo é mostrado com `VideoView` e `contentFit="contain"` dentro de `youtubeFrame`, tanto em retrato quanto no rail direito em paisagem. Ao tocar o vídeo, o áudio pausa e o vídeo começa manualmente.

Riscos: `localVideoPlayer` é um único player cuja fonte muda conforme `activeTrack`; a dependência do efeito usa `localVideo?.id`, mas o lint acusa que `localVideo` inteiro falta. O seek periódico a cada update de status pode causar trabalho elevado, e o seek do vídeo durante mudanças rápidas de faixa pode competir com a troca de source. Não há garantia de 60 FPS: `expo-video` pode reproduzir a taxa suportada pelo decoder e pela mídia; a configuração atual não mede frames nem força 60 FPS.

## 7. Notificações e MediaSession

A integração ativa é dinâmica via `import("expo-media-control")` em `initializeMediaControls()` (838–869). O app chama `enableMediaControls()` com PLAY, PAUSE, NEXT_TRACK, PREVIOUS_TRACK e SET_RATING e registra um listener. O cleanup chama o retorno do listener e `disableMediaControls()`.

O metadata effect (941–976) também chama `audioPlayer.setActiveForLockScreen()`, `updateLockScreenMetadata()`, `MediaControl.updateMetadata()` e `updatePlaybackState()`. Não há import ou inicialização ativa de `expo-notifications` no arquivo principal, mas `expo-notifications` permanece nas dependências. A notificação duplicada anterior provavelmente envolvia dois provedores ou sessões nativas; no código atual existe uma única chamada explícita a `enableMediaControls`, mas a presença simultânea da sessão de lock screen do `expo-audio` e do serviço `expo-media-control` ainda merece teste em APK.

O patch `patches/expo-media-control@1.0.12.patch` altera `MediaPlaybackService.kt`: remove foreground notification e desativa a sessão em `onTaskRemoved`/`onDestroy`, muda restart para `START_NOT_STICKY` e cancela notificação ao parar. O workflow reaplica o patch caso não encontre `STOP_FOREGROUND_REMOVE`. Isso é essencial para o comportamento atual, mas torna o build dependente da versão exata do módulo.

## 8. Android, permissões e segundo plano

`app.config.ts` declara `POST_NOTIFICATIONS`, `RECORD_AUDIO`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK` e `WAKE_LOCK`. O plugin `expo-media-library` declara granular permissions de `audio` e `video`; o runtime chama `MediaLibrary.requestPermissionsAsync(false, ["audio", "video"])`. `RECORD_AUDIO` é usado pelo `Visualizer` do sampling; a mensagem configurada é de microfone, embora o objetivo seja análise do player.

`expo-audio` recebe `shouldPlayInBackground: backgroundPlayback`. O estado é carregado de `AsyncStorage` e persistido em `one.backgroundPlayback`. O botão visível foi removido, mas o estado, a leitura/escrita e o código nativo continuam no arquivo. No `useVideoPlayer`, `staysActiveInBackground` é explicitamente inicializado como `false` e alterado pelo efeito quando `backgroundPlayback` muda; como o controle foi removido, o valor depende de configuração antiga persistida. Isso é estado órfão e pode produzir comportamento surpreendente.

A auditoria não confirmou Bluetooth, headset disconnect, áudio focus ou retomada após fechar o processo. O modo `interruptionMode: "doNotMix"` pode pausar/interromper outros áudios, mas não substitui testes de áudio focus e dispositivos Bluetooth. O que ocorre quando o Android mata o processo não é garantido pelo JavaScript; depende do serviço nativo e do patch.

## 9. Build e GitHub Actions

`.github/workflows/build-android.yml` dispara manualmente e em push para `main`. Usa `actions/checkout@v4`, pnpm 9.12.0, Node 22 com cache pnpm, Java Temurin 17, Android SDK, `pnpm install --frozen-lockfile`, `pnpm check`, aplica/verifica o patch do `expo-media-control`, executa `npx expo prebuild --platform android --no-install --non-interactive` e executa `./gradlew assembleRelease --no-daemon --stacktrace` em `android/`. O artefato `android/app/build/outputs/apk/release/app-release.apk` é publicado por 14 dias; o mapping file é opcional.

O workflow gera **APK**, não AAB. Para Play Store seria necessário workflow separado com `./gradlew bundleRelease` e uma estratégia de assinatura/keystore segura. O workflow atual não assina explicitamente com um keystore fornecido por secret; o APK release pode usar configuração padrão/debug-like dependendo do projeto gerado. O prebuild é sensível à versão dos plugins, ao patch e à configuração nativa gerada.

## 10. Resultado das verificações automatizadas

| Verificação | Resultado observado |
|---|---|
| `pnpm check` | Passou; `tsc --noEmit`, exit 0 |
| `pnpm lint` | Passou, 0 erros e 6 warnings |
| `pnpm test -- --run` | Passou: 1 arquivo com 4 testes; 1 arquivo pulado; 4 testes aprovados e 1 pulado |
| Build backend | Não foi executado novamente nesta auditoria; o histórico registra builds anteriores aprovados |
| `expo config` | Histórico registra validação anterior de configuração Expo; deve ser repetida no CI após qualquer mudança nativa |
| APK em Android físico | Não confirmado nesta auditoria |
| FFT visual em Android físico | Não confirmado nesta auditoria |

### Warnings de lint reproduzidos

1. Linha aproximada 603: efeito de vídeo não inclui `localVideo`.
2. Linha aproximada 691: efeito de reset do visualizador não inclui `visualizerPhase`.
3. Linha aproximada 742: efeito de fim de faixa não inclui `playTrack`, `skip` e `status`.
4. Linha aproximada 836: efeito `prepare` não inclui `backgroundPlayback`.
5. Linha aproximada 976: efeito de metadata não inclui `activeTrack`, `status.currentTime` e `status.duration`.
6. Linha aproximada 1030: `useMemo` do seek não inclui `localVideo` e `localVideoPlayer`.

Também foi reproduzido o warning do Node sobre `eslint.config.js` usar sintaxe de módulo sem `"type": "module"` no `package.json`; o Node faz reparse como ES module, com custo de performance de inicialização.

## 11. Dependências e APIs

### Dependências principais

`expo@~54.0.29`, `react-native@0.81.5`, `react@19.1.0`, `expo-router@~6.0.19`, `expo-audio@~1.1.0`, `expo-video@~3.0.15`, `expo-media-library@18.2.1`, `expo-media-control@1.0.12`, `expo-screen-orientation@9.0.9`, `expo-notifications@~0.32.15`, `expo-build-properties`, `react-native-reanimated`, `react-native-gesture-handler`, `react-native-safe-area-context`, `react-native-svg`, `@react-native-async-storage/async-storage`, `jpeg-js`, NativeWind, Vitest e ferramentas Expo/TypeScript.

### APIs externas

Não há chamada ativa à Spotify, YouTube Data API ou servidor de busca no fluxo atual do player. O app usa APIs locais/nativas: MediaLibrary, expo-audio, expo-video, expo-screen-orientation, AsyncStorage e MediaControl. Há um link externo estático para Instagram em `index.tsx`; ele abre o sistema de links e não exige autenticação do app. O template contém infraestrutura genérica de servidor e módulos de LLM/storage/auth, mas não foram encontrados como dependência funcional da tela do player.

A dependência `expo-notifications` está instalada, porém não é utilizada diretamente no arquivo principal e não aparece como plugin ativo na configuração atual. Isso é dependência potencialmente obsoleta/órfã, não uma API externa em uso.

### Outdated/deprecated

`pnpm outdated` mostrou que grande parte das dependências Expo possui versões mais novas da linha 57, incluindo Expo, expo-audio, expo-video, expo-media-library, expo-router e pacotes auxiliares. Não foi feita atualização. Não foi possível afirmar que uma dependência esteja formalmente deprecated apenas pelo `outdated`; recomenda-se executar `pnpm audit` e consultar changelogs antes de atualizar. O uso de `expo-file-system/legacy` é intencional segundo o README do template, mas representa API legada e deve ser revisado em futura migração.

## 12. Matriz de problemas encontrados

| Sev. | Arquivo / local | Causa | Impacto | Correção recomendada | Como testar |
|---|---|---|---|---|---|
| **Alta** | `app/(tabs)/index.tsx`, 633–678 | Sampling depende de `RECORD_AUDIO`, suporte nativo e build customizada; não há telemetria quando não chegam eventos | Bolas ficam sem reação e não há como saber se o problema é permissão, ausência de samples ou limiar | Em build de diagnóstico registrar contador de eventos, frame length, timestamp, `bassRms`, `beatRms` e nível; validar `isAudioSamplingSupported` e estado de permissão na UI/logcat | APK novo em Android físico; conceder/recusar microfone; tocar faixa grave; observar contador e reação |
| **Alta** | `index.tsx`, 393–460 e 639–646 | Limiares absolutos dependem da escala efetiva da waveform e não há calibração por faixa/volume | Mesmo com FFT válida, `bassStrength` pode ficar sempre zero | Normalizar por envelope/percentis de uma janela curta, usar floor de ruído adaptativo e manter limites de segurança; registrar valores brutos | Tocar faixas grave, acústica e silenciosa em volumes diferentes e comparar níveis |
| **Alta** | `index.tsx`, 393–460 | FFT, `Math.hypot`, typed arrays e redução de canais executados no JS em cada callback | Jank, perda de callbacks e baixa latência visual em Android de entrada | Reduzir alocações, reutilizar buffers, processar mono de forma eficiente, limitar frequência de análise ou mover FFT para nativo/worklet quando necessário | Profiling Android/Flipper/Systrace durante música; medir FPS e tempo de callback |
| **Alta** | `app.config.ts`, 118–124 e workflow | `expo-media-control` depende de plugin e patch de versão exata | Build pode falhar ou gerar serviço/notificação diferente após lockfile ou upgrade | Fixar e verificar versão, aplicar patch de forma determinística e adicionar teste de existência do serviço/patched symbol | Rodar prebuild limpo e workflow em commit novo; instalar APK e verificar uma só notificação |
| **Média** | `index.tsx`, 633–678 | Listener é configurado uma vez, mas `setAudioSamplingEnabled(true)` ocorre sem aguardar/confirmar sucesso | Corrida entre troca de source, permissão e ativação pode deixar sampling desligado | Ativar após player loaded/source válido, confirmar via estado/telemetria e reativar após `replace()` se necessário | Abrir app, tocar imediatamente, trocar várias faixas e observar eventos |
| **Média** | `index.tsx`, 726–742 | Efeito de fim de faixa chama funções recriadas (`playTrack`, `skip`) e recebe warnings de dependência | Pode ocorrer stale closure, avanço incorreto ou repetição com estado antigo | Encapsular callbacks com `useCallback` ou usar refs estáveis; manter uma máquina de estado de reprodução | Testar fim natural em modo off/auto/repeat/shuffle e troca rápida perto do fim |
| **Média** | `index.tsx`, 594–603 | Sync procura diferença a cada mudança de `status.currentTime`; vídeo troca source no mesmo fluxo | Seek excessivo, stutter e desalinhamento ao trocar faixa | Usar uma rotina de sincronização com tolerância dependente do estado, evitar seek enquanto source carrega e fazer seek único após `statusChange`/ready | Avançar repetidamente e arrastar seek em vídeo local longo |
| **Média** | `index.tsx`, 547–548, 582–592, 694–715 | Estado `backgroundPlayback` continua persistido após remoção do botão; vídeo começa `false` e efeito pode restaurar valor antigo | Usuário não controla mais a opção e o comportamento pode variar entre instalações | Remover estado/AsyncStorage se segundo plano não for mais requisito visível, ou expor configuração coerente; não deixar estado órfão | Instalação limpa e atualização sobre versão antiga, verificando áudio/vídeo em background |
| **Média** | `index.tsx`, 941–976 | Metadata é enviado por `expo-audio` e `expo-media-control` | Possível competição/duplicidade de sessão ou notificação | Escolher um proprietário da sessão Android; atualizar metadata por uma única integração e documentar fallback | APK instalado, tocar faixa, observar gaveta de notificações e dumpsys media_session |
| **Média** | `index.tsx`, 802–824 | Scanner faz `getAssetInfoAsync` e parsing de arquivo para até 100 faixas e 200 vídeos em sequência lógica no prepare | Inicialização lenta, pressão de I/O e memória, especialmente com capas grandes | Paginar scanner, fazer metadata sob demanda/concorrente limitada, cachear por asset modification time e não manter todas as URIs de vídeo | Biblioteca com 100+ mídias; medir tempo até primeiro player utilizável e memória |
| **Média** | `index.tsx`, 155–200 e 237–294 | Fallback lê arquivo inteiro como Base64 e procura ID3/artwork em JS | Pico de memória proporcional ao tamanho do arquivo; risco de travamento em músicas grandes | Preferir MediaMetadataRetriever/nativo; ler somente cabeçalho/frames necessários; liberar buffers após uso | Música grande com capa incorporada; monitorar heap e tempo de scan |
| **Média** | `index.tsx`, 1084 e 1117 | Dois `AmbientLights` montados: tela principal e Modal expandido | Duplicação de animações e custo de renderização enquanto modal pode coexistir | Suspender/remover o visualizador da tela inferior quando modal estiver aberto | Abrir/fechar player repetidamente e medir número de views/CPU |
| **Baixa** | `index.tsx`, 492–501 | Drift de 36 s continua por design, mesmo quando áudio está pausado | Movimento residual pode ser confundido com reação ao áudio | Manter somente se o drift ambiente fizer parte do design; caso contrário pausar drift sem tocar | Pausar música e confirmar que somente movimento ambiente esperado permanece |
| **Baixa** | `eslint.config.js` e `package.json` | Sintaxe ESM sem `type: module` causa reparsing do Node | Warning e pequeno custo de startup | Adicionar `"type": "module"` se compatível com scripts, ou converter config para CJS | `pnpm lint` sem warning Node |
| **Baixa** | `package.json` | `expo-notifications` permanece instalado sem uso direto | Bundle maior e confusão sobre origem das notificações | Remover após confirmar que nenhum plugin/template depende dele | `pnpm why expo-notifications`, prebuild limpo e teste da notificação MediaSession |
| **Baixa** | `index.tsx`, 1032–1039 | Shuffle usa `Math.random()` diretamente | Não determinístico e difícil de reproduzir, embora não seja o visualizador | Usar sequência embaralhada persistida se reprodutibilidade for necessária | Testar shuffle em sessões consecutivas |

## 13. Possíveis crashes e falhas de runtime

1. **`VideoView` com URI inválida ou asset não legível:** `getAssetInfoAsync()` pode retornar URI que não permanece acessível; o player pode falhar ao carregar. Testar permissões revogadas e mídia movida.
2. **Falha no módulo `OneAudioMetadata`:** o código possui fallback, mas o módulo só existe após prebuild correto. Testar Expo Go, development build e release APK separadamente.
3. **Arrays de FFT vazios ou canais inconsistentes:** há proteção para menos de 64 frames, mas não há proteção explícita para `sample.channels.length === 0` dentro de `analyzeAudioSpectrum`; o listener faz essa verificação antes. Testar evento malformado em mock.
4. **JSON corrompido em AsyncStorage:** alguns reads fazem `JSON.parse` sem try/catch, especialmente favoritos/settings nas linhas 706–712. Um valor corrompido pode rejeitar o `Promise.all` e impedir restauração; o `finally` ainda libera `settingsLoaded`, mas favoritos/settings permanecem padrão. Testar editando AsyncStorage com JSON inválido.
5. **Troca rápida de faixas:** `playTrack()` é async por causa da capa; duas chamadas podem completar fora de ordem e uma capa antiga pode atualizar `activeTrack` depois da faixa nova se os IDs coincidirem em fluxos futuros. Usar sequência de operação para robustez.
6. **Status sem duração válida:** parte do cálculo usa fallback para duração da faixa, mas o efeito de fim depende de `status.duration`. Testar assets com duration zero.

## 14. Listeners, cleanup e memória

O listener de orientação é removido em 575–579. O listener de MediaControl é removido em 863–868. O listener de `audioSampleUpdate` remove-se em 662–674 e desativa sampling. O loop de rotação e o drift são parados nos cleanups. A busca de capas usa `coverScanId` e flag `cancelled` para evitar commits de operações antigas.

Não foi encontrado um listener obviamente esquecido nas áreas examinadas. Os principais riscos são: `AsyncStorage` e `prepare()` continuam com promessas assíncronas depois que a tela poderia ser desmontada; o estado `backgroundPlayback` e player de vídeo permanecem vivos no componente; os buffers Base64/FFT são temporários mas podem gerar picos; e dois conjuntos de `AmbientLights` podem animar simultaneamente. A ausência de cancelamento real de `MediaLibrary.getAssetsAsync()` é uma limitação da API, mitigada parcialmente por não atualizar estado depois do unmount apenas no fluxo de prepare? O código atual não possui uma flag de cancelamento em `prepare()`, portanto esse ponto deve ser corrigido para robustez.

## 15. Problemas que não podem ser confirmados sem Android físico

| Item | Por que exige dispositivo/build nativa |
|---|---|
| `audioSampleUpdate` realmente emitindo frames | O preview Web não usa sampling; depende do `Visualizer` Android e áudioSession |
| Bolas pulsando em cada grave | Exige waveform real, volume, taxa de amostragem e frame timing reais |
| Permissão `RECORD_AUDIO` no manifesto e prompt | Depende do prebuild/APK instalado |
| Uma única notificação | Exige MediaSession/foreground service real e inspeção da gaveta |
| Botões anterior/próxima na notificação | Depende do serviço `expo-media-control` e patch aplicado |
| Persistência e comportamento de background | Exige minimizar/fechar app, áudio focus e serviço Android |
| Bluetooth/headset disconnect | Exige hardware e eventos de áudio focus reais |
| Fluidez próxima de 60 FPS do vídeo | Depende do decoder, resolução, armazenamento e aparelho |
| Vazamento de memória e ANR prolongado | Exige profiling em sessão longa |
| Recortes/notch e paisagem | Exige aparelhos com diferentes insets, inclusive câmera central |

## 16. Plano recomendado para outra IA investigar primeiro as bolas

1. Criar uma build de diagnóstico com contador visual/logcat para `audioSampleUpdate`, `sample.channels.length`, `frames.length`, timestamp, `bassRms`, `beatRms`, `bassStrength`, `beatStrength` e `bassEnvelope`.
2. Confirmar no Android que `RECORD_AUDIO` foi concedida e que `audioPlayer.isAudioSamplingSupported` é verdadeiro.
3. Tocar uma faixa com kick forte em volume alto e registrar 10 segundos de dados. Se o contador ficar zero, o problema é build/permissão/Visualizer/source. Se os valores chegam mas ficam abaixo dos thresholds, o problema é calibração.
4. Comparar waveform de silêncio, voz e grave; escolher limites adaptativos, não valores absolutos fixos.
5. Medir tempo do callback e FPS. Se a FFT bloquear o JS, reduzir alocações/reutilizar buffers ou mover análise para código nativo.
6. Só depois ajustar escala/movimento. O desenho das bolas não deve ser alterado; apenas `visualizerLevel` e `visualizerPhase` devem receber valores derivados dos dados reais.

## 17. Conteúdo sanitizado do pacote

O ZIP associado a este relatório deve excluir `node_modules`, `.git`, `.expo`, caches, `.env*`, arquivos de assinatura, certificados, tokens, chaves, músicas pessoais e outros arquivos binários não necessários. A capa e o áudio de teste bundled só devem ser incluídos se forem necessários para entender a tela; arquivos pessoais encontrados no diretório de upload não fazem parte do pacote.

## 18. Resumo para encaminhamento

O bug prioritário não é demonstrado como uma simples falha de animação: há uma cadeia de dependências nativas. O APK precisa conter o módulo `expo-audio` com Visualizer, declarar e obter `RECORD_AUDIO`, possuir uma fonte de áudio carregada e em reprodução, emitir `audioSampleUpdate`, produzir amplitudes na escala esperada e processá-las sem perder o thread JS. A implementação atual cobre nominalmente a cadeia, mas não oferece observabilidade nem calibração. A próxima IA deve começar comprovando cada elo com logs e uma faixa de kick conhecida antes de alterar o design ou adicionar outro timer.
