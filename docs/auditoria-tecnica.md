# Auditoria técnica do ONE — 7 de novembro de 2026

## Escopo e critério

A revisão cobriu o player e seus estados de reprodução, cache de metadados/capas, parser e cache LRCLIB, geometria responsiva, configuração Android e pipeline de build. Foram alterados apenas pontos com uma causa reproduzível ou uma regressão coberta por teste. A geometria, o tamanho, a arte e a animação da capa não foram redesenhados.

## Problemas encontrados e correções

1. **Frases LRC com timestamps idênticos podiam se comportar como linhas concorrentes.** O parser agora agrupa textos simples que compartilham exatamente o mesmo timestamp em um único cue; entradas Enhanced LRC com timestamps por palavra continuam separadas. Teste de regressão em `tests/lyrics.test.ts`.
2. **A animação de subida das letras era pouco perceptível.** O deslocamento de entrada da cascata foi aumentado e continua escalonado: cada linha futura tem atraso maior, a linha ativa fica próxima ao topo e as linhas anteriores não retornam junto com cada novo cue. O estado e os helpers não reiniciam a entrada a cada atualização do relógio. Testes em `tests/lyrics-cascade.test.ts`, `tests/lyrics-motion.test.ts` e `tests/visual-player.test.ts`.
3. **Chaves e validade do cache LRCLIB permitiam resultados antigos ou colisões entre versões da mesma faixa.** A chave agora inclui artista, título, álbum e duração agrupada em intervalos de cinco segundos; cache positivo expira após 30 dias e negativo após seis horas. Resultados só são declarados cacheados depois da persistência. Testes em `tests/lyrics-server.test.ts`.
4. **A decisão no fim da faixa confundia modo “off” com filas unitárias.** A regra agora distingue `stop`, `next` e `repeat`: “off” para sempre no fim, “auto” avança somente quando existe próxima faixa e “repeat” reinicia a faixa atual. Testes em `tests/play-mode-controls.test.ts`.
5. **Metadados e capas podiam ser reaproveitados apenas pelo ID do item, mesmo depois de a URI do arquivo mudar.** Os caches agora verificam a URI de origem. O cache de capas migrou de `v2` (string sem origem) para `v3` (URI + capa), para que uma arte antiga não seja aplicada a outro arquivo com o mesmo ID. Isso corrige a associação da arte; não muda a apresentação, a geometria ou a transição da capa. Testes em `tests/audio-metadata.test.ts`.
6. **Janelas verticais muito baixas podiam comprimir o espaço entre metadados, seek e transporte.** O layout calcula um reflow e uma escala vertical moderada apenas para esses controles em janelas baixas. As coordenadas e dimensões da capa foram mantidas; os testes verificam viewports compactos e a geometria da capa em `tests/player-layout.test.ts` e `tests/responsive-layout.test.ts`.
7. **A build Android não executava lint/testes antes do APK e não verificava permissões do artefato.** O workflow agora executa `pnpm check`, `pnpm lint`, `pnpm test`, prebuild, validação do manifesto e, após Gradle, examina as permissões do APK com `aapt`. Também roda em pull requests.
8. **`RECORD_AUDIO` era acrescentada pelo pacote de áudio, embora o player ativo não use captura/amostragem.** Não foi encontrada chamada ativa a `setAudioSamplingEnabled` nem um `Visualizer` no renderer Android em uso; o fundo nativo ativo recebe estado de reprodução/capa. A permissão é removida pelo manifesto e a pipeline falha se reaparecer no APK final. O componente legado `AmbientLights` contém suporte opcional a amostragem, mas não é usado na árvore ativa. O manifesto conserva as permissões de reprodução e mídia já existentes.

## Backend e configuração

A variável `EXPO_PUBLIC_API_BASE_URL` da build usa os valores configurados no GitHub, quando fornecidos, e mantém o endpoint público existente como fallback. A pipeline agora consulta `/api/health` antes de compilar; a verificação do endpoint público respondeu `200` com JSON `{"ok":true}`. O teste não consultou `/api/lyrics`, porque essa rota pode gravar cache.

`DATABASE_URL` não está disponível no ambiente local desta sandbox. A listagem de secrets do GitHub retornou `403 Resource not accessible by integration`, então não foi possível confirmar a presença do secret no repositório nem ler a configuração do host de produção. A pipeline verifica sua presença sem imprimir o valor e emite um aviso se estiver ausente. O código do backend exige `DATABASE_URL` para persistência MySQL do cache LRCLIB; sem ela, consultas de letras podem retornar `503`. A saúde HTTP da aplicação, por si só, não prova conectividade com o banco.

## Validações executadas nesta revisão

- `pnpm check`: aprovado.
- `pnpm test`: **122 testes aprovados; 1 teste de logout ignorado; 0 falhas**.
- `pnpm lint`: aprovado.
- `git diff --check`: aprovado.
- `npx expo prebuild --platform android --no-install`: concluído.
- `node scripts/verify-android-manifest.cjs`: aprovado; retrato mantido, Activity redimensionável e `RECORD_AUDIO` marcado para remoção.
- `npx expo config --type public --json`: confirmou orientação retrato, permissão bloqueada e plugin de Activity redimensionável.
- Health endpoint público: `200` com resposta `{ "ok": true }`.

## Limitações e próximo teste

O sandbox não tem Android SDK nem emulador (`ANDROID_HOME`/`ANDROID_SDK_ROOT` e `adb` ausentes), portanto não foi possível compilar ou instalar o APK localmente, nem simular DPI/janelas em um dispositivo. O workflow GitHub foi atualizado para gerar o APK release, verificar as permissões extraídas do artefato e publicá-lo como `one-release-apk`; a entrega do APK depende da conclusão desse workflow. Ainda é necessário testar em aparelho Android real com escalas de DPI/fonte diferentes, incluindo a reprodução, Bluetooth/Audio Focus, notificação de mídia, fundo animado e transição da capa. A conectividade do MySQL no ambiente de produção também permanece por confirmar, pois as credenciais não são acessíveis nesta sessão.
