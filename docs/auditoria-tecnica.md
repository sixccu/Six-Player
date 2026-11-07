# Auditoria técnica do ONE — 7 de novembro de 2026

## Escopo e critério

A revisão cobriu player e estados de reprodução, cache de metadados/capas, parser e cache LRCLIB, geometria responsiva, configuração Android e pipeline de build. Foram alterados apenas pontos com causa reproduzível ou regressão coberta por teste. A geometria, o tamanho, a arte e a animação da capa não foram redesenhados.

## Problemas encontrados e correções

1. **Cues LRC com timestamps idênticos podiam se comportar como linhas concorrentes.** O parser agora agrupa textos simples que compartilham exatamente o mesmo timestamp em um cue; entradas Enhanced LRC com timestamps por palavra continuam separadas. Regressão em `tests/lyrics.test.ts`.
2. **A subida em cascata das letras era pouco perceptível.** O deslocamento de entrada foi aumentado e continua escalonado: cada linha futura tem atraso maior, a linha ativa fica próxima ao topo e as anteriores não retornam junto com cada novo cue. Testes em `tests/lyrics-cascade.test.ts`, `tests/lyrics-motion.test.ts` e `tests/visual-player.test.ts`.
3. **Chaves e validade do cache LRCLIB permitiam resultados antigos ou colisões entre versões da mesma faixa.** A chave inclui artista, título, álbum e duração agrupada em intervalos de cinco segundos; o cache positivo expira após 30 dias e o negativo após seis horas. O resultado só é colocado no cache em memória depois da persistência. Testes em `tests/lyrics-server.test.ts`.
4. **O fim da faixa confundia modo “off” com fila unitária.** A regra agora distingue `stop`, `next` e `repeat`: “off” para no fim, “auto” avança apenas havendo próxima faixa e “repeat” reinicia a faixa atual. Testes em `tests/play-mode-controls.test.ts`.
5. **Metadados e capas podiam ser reutilizados apenas pelo ID, mesmo quando a URI do arquivo mudava.** Os caches verificam a URI de origem e o cache de capas migrou de `v2` (sem URI) para `v3` (URI + capa), impedindo arte antiga de outro arquivo. Isso corrige a associação da arte; não muda apresentação, geometria nem transição da capa. Testes em `tests/audio-metadata.test.ts`.
6. **Janelas verticais muito baixas podiam comprimir metadados, seek e transporte.** O layout reflowa e aplica escala vertical moderada apenas aos controles em janelas baixas. As coordenadas e dimensões da capa permanecem as mesmas. Testes em `tests/player-layout.test.ts` e `tests/responsive-layout.test.ts`.
7. **A pipeline Android não validava lint/testes antes do APK nem as permissões do artefato.** O workflow agora roda check, lint e testes, gera o projeto nativo, valida o manifesto, compila e inspeciona as permissões extraídas do APK; também roda em pull requests.
8. **`RECORD_AUDIO` era acrescentada pelo pacote de áudio sem uso de captura no renderer ativo.** Não há `Visualizer` nem chamada ativa de amostragem no player/fundo Android usado; o fundo ativo recebe estado de reprodução/capa. A permissão foi removida do manifesto e o workflow falha se reaparecer no APK. O componente legado `AmbientLights` contém suporte opcional a amostragem, mas não está na árvore ativa. As permissões de reprodução e mídia existentes foram preservadas.

## Backend e configuração

A build usa variáveis GitHub para `EXPO_PUBLIC_API_BASE_URL` quando fornecidas e mantém o endpoint público existente como fallback. No workflow concluído, o fallback selecionado foi `https://onelyrics-a5hzyfew.manus.space`; o endpoint `/api/health` respondeu `200` com `{ "ok": true }`. A rota `/api/lyrics` não foi chamada durante a validação porque pode gravar cache.

**Atenção: `DATABASE_URL` não estava disponível como secret do GitHub Actions.** O workflow registrou um aviso sem revelar qualquer valor. A rota de saúde confirma que o serviço responde, mas não verifica MySQL. O código do backend exige `DATABASE_URL` para a persistência do cache LRCLIB e pode responder `503` em consultas de letras se ela também estiver ausente no ambiente do servidor. Não consegui verificar as variáveis do host de produção nesta sessão. Configure `DATABASE_URL` no ambiente que executa o backend; não é necessário colocá-la no APK nem compartilhá-la em conversa.

## Validações e artefato

- `pnpm check`: aprovado.
- `pnpm test`: **122 testes aprovados; 1 teste de logout ignorado; 0 falhas**.
- `pnpm lint`: aprovado.
- `git diff --check`: aprovado.
- `npx expo prebuild --platform android --no-install`: concluído.
- `node scripts/verify-android-manifest.cjs`: aprovado; orientação retrato, Activity redimensionável e `RECORD_AUDIO` marcado para remoção.
- `npx expo config --type public --json`: confirmou orientação retrato, permissão bloqueada e plugin de Activity redimensionável.
- Workflow GitHub Actions: **concluído com sucesso** para o commit `3b2f90d`; executou testes e build release.
- Verificação com `aapt` no APK final: confirmou ausência de `android.permission.RECORD_AUDIO`.
- APK: `one-release-apk`, **95.057.999 bytes**; ZIP íntegro e contém `AndroidManifest.xml`, `classes.dex` e `resources.arsc`.
- SHA-256: `ddc0c47401415b1835f3050dea239f4f2b3db4925d5b035b1bf1f3682b2368cb`.
- [Execução do GitHub Actions](https://github.com/ivanilsonpe029-tech/one/actions/runs/42413830416).

## Arquivos modificados

- Aplicativo/configuração: `app/(tabs)/index.tsx`, `app.config.ts`, `lib/audio-metadata.ts`, `lib/lyrics-cascade.ts`, `lib/lyrics-parser.ts`, `lib/playback-modes.ts`, `lib/player-layout.ts` e `server/lyrics.ts`.
- Android/CI: `.github/workflows/build-android.yml` e `scripts/verify-android-manifest.cjs`.
- Testes: `tests/audio-metadata.test.ts`, `tests/lyrics-cascade.test.ts`, `tests/lyrics-server.test.ts`, `tests/lyrics.test.ts`, `tests/play-mode-controls.test.ts`, `tests/player-layout.test.ts` e `tests/responsive-layout.test.ts`.
- Documentação: `docs/auditoria-tecnica.md`.

## Limitações e próximo teste

O sandbox não tinha Android SDK nem emulador (`ANDROID_HOME`/`ANDROID_SDK_ROOT` e `adb` ausentes), então não foi possível instalar o APK nem simular DPI/janelas em dispositivo local. O release foi compilado no GitHub Actions. Ainda é necessário testar em aparelho Android real com escalas de DPI/fonte diferentes, reprodução, Bluetooth/Audio Focus, notificação de mídia, fundo animado e transição da capa. Também permanece por confirmar a conectividade MySQL no host de produção, pois o health endpoint não testa banco e as variáveis desse host não estavam acessíveis nesta sessão.
