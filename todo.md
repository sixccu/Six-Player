# Project TODO

- [x] Permissões iniciais para notificações e acesso a músicas/áudio
- [x] Identidade visual preta do one e logo configurado no app
- [x] Tela Biblioteca com lista de músicas locais
- [x] Tela Favoritas com estado vazio e lista filtrada
- [x] Player expandido inspirado nas referências
- [x] Capa circular com logo fallback e rotação suave durante reprodução
- [x] Fundo com círculos de brilho se movimentando lentamente
- [x] Controles: reproduzir, pausar, anterior, próxima, aleatório e favorito
- [x] Reprodução automática da próxima faixa
- [x] Persistência local dos favoritos e preferências
- [x] Barra inferior Biblioteca/Favoritas
- [x] Compatibilidade com Android e configuração para gerar AAB
- [x] Testes TypeScript, lint e validação visual (TypeScript/lint aprovados; captura visual indisponível no preview)
- [x] Gerar checkpoint final antes da entrega

- [x] Usar exatamente o logo padrão enviado pelo usuário na primeira imagem; não usar o ícone gerado

- [x] Remover os botões inferiores e navegar entre Biblioteca/Favoritas por arraste horizontal em qualquer área
- [x] Exibir artista real quando disponível e evitar usar somente “Arquivo local”
- [x] Reduzir a opacidade das bolas de luz do player
- [x] Encerrar o player anterior antes de iniciar outra faixa

- [x] Exibir o logo no tamanho do círculo, sem moldura/círculo extra ao redor
- [x] Restaurar os botões Biblioteca e Favoritas no topo
- [x] Remover o texto de aviso sobre deslizar, mantendo os gestos horizontais

- [x] Fazer o botão de pesquisa abrir e fechar um campo compacto de digitação
- [x] Filtrar músicas por título e artista enquanto o usuário pesquisa

- [x] Usar uma área de conteúdo estreita deslocada para a direita, mantendo logo e nome one visíveis no topo

- [x] Reverter a largura/alinhamento aplicados ao app e manter o one centralizado
- [x] Ajustar somente o painel do chat para ficar estreito e à direita (fora do código do app; o preview não controla o painel da interface)

- [x] Adicionar efeito sonoro curto para teste do app
- [x] Inserir controle para reproduzir o efeito sem interferir na música principal

- [x] Remover o botão de efeito sonoro do cabeçalho da Biblioteca
- [x] Exibir a faixa de teste na Biblioteca para abrir o player ao tocar

- [x] Ler a capa incorporada dos arquivos de música baixados
- [x] Exibir a capa no círculo do player e manter o logo como fallback

- [x] Usar o logo do one como artwork à esquerda na notificação de reprodução do Android
- [x] Manter título, artista e controles de mídia na notificação

- [x] Criar capa visual para a Faixa de teste e integrá-la ao círculo do player
- [x] Validar visualmente a capa no player circular

- [x] Corrigir a capa da Faixa de teste para ficar visível dentro do círculo
- [x] Adicionar apenas o ícone clicável do Instagram na área indicada, abrindo o perfil @onexxe
- [x] Corrigir a rotação visual da capa no player
- [x] Validar o toque no ícone e a apresentação da capa giratória

- [x] Substituir a Faixa de teste pelo MP3 SPACE (Slowed)
- [x] Usar a capa incorporada do MP3 SPACE no player circular
- [x] Remover a antiga faixa de teste da Biblioteca
- [x] Validar a reprodução e a capa do novo arquivo

- [x] Substituir SPACE (Slowed) pelo novo MP3 Funk Mi Camino menor
- [x] Verificar e exibir a capa incorporada do novo MP3 no player
- [x] Validar a nova faixa e salvar checkpoint sem bloqueio de tamanho

- [x] Corrigir a decodificação da capa incorporada do MP3 no Android
- [x] Garantir que a capa seja exibida e recortada corretamente no círculo
- [x] Validar a rotação da capa real durante a reprodução

- [x] Remover Funk Mi Camino da Biblioteca e dos assets do projeto
- [x] Validar que o player continua compilando sem a faixa removida

- [x] Corrigir carregamento lento da Biblioteca no Android
- [x] Corrigir fechamento do app ao tocar em uma música no Android
- [x] Validar inicialização, criação do player e reprodução sem crash

- [x] Corrigir anterior/próxima para iniciar a nova faixa sem pausar
- [x] Zerar e atualizar corretamente o tempo ao trocar de faixa
- [x] Restaurar controles de pausa e próxima/anterior nas notificações Android
- [x] Validar o player e a sessão de mídia após as correções

- [x] Adicionar bolas de brilho ambiente também na Biblioteca inicial
- [x] Exibir a capa da faixa no mini-player inferior
- [x] Manter a capa girando lentamente enquanto a faixa estiver ativa

- [x] Restaurar a capa real das músicas no player e no mini-player
- [x] Fazer a notificação de mídia Android aparecer com controles
- [x] Validar capa, sessão de mídia e compilação após a correção

- [x] Reintroduzir o MP3 Funk Mi Camino como faixa de teste
- [x] Preservar e validar a capa incorporada no player
- [x] Validar reprodução e notificações Android com a faixa adicionada

- [x] Corrigir a prévia Web presa no carregamento
- [x] Manter a faixa de teste sem bloquear o bundle da prévia
- [x] Validar prévia Web e preservar o fluxo Android

- [x] Corrigir a capa bundled do Funk Mi Camino no player circular
- [x] Exibir a mesma capa nas miniaturas da Biblioteca e do mini-player
- [x] Validar a URI da imagem no Web e no Android

- [x] Fazer qualquer música selecionada iniciar automaticamente sem permanecer pausada
- [x] Restaurar a capa real das músicas locais no círculo e nas miniaturas
- [x] Restaurar a notificação Android com artwork, pausa e anterior/próxima

- [x] Remover a música Funk Mi Camino bundled do app e dos assets
- [x] Confirmar que o scanner local continua exibindo capas reais
- [x] Validar player, miniaturas e compilação após a remoção

- [x] Pré-carregar e armazenar em cache as capas das músicas locais
- [x] Permitir arraste no progresso para alterar o tempo da música
- [x] Exibir voltar, avançar, pausa e progresso na notificação Android

- [x] Usar o logo do one como artwork da notificação Android
- [x] Trocar os controles de ±10 segundos por faixa anterior/próxima na notificação usando expo-media-control
- [x] Corrigir a aparência de capas repetidas na Biblioteca com cache v2 e chave hash por URI

- [x] Implementar ações nativas Android de faixa anterior e próxima na notificação via expo-media-control
- [x] Conectar as ações da notificação às funções skip(-1) e skip(1) do player

- [x] Corrigir referência inválida ao ícone runtime após integrar expo-media-control
- [ ] Validar configuração nativa Android e geração do AAB em ambiente com Android SDK

- [x] Adicionar a versão de teste de 30 segundos de STEREOLOVE2 ao app
- [x] Preservar o arquivo original fora do bundle e permitir remoção posterior da faixa de teste

- [x] Melhorar artwork, metadados e ordem dos controles da notificação Android conforme a referência
- [x] Adicionar ação de favorito (coração) na notificação via comando SET_RATING; a posição visual é definida pelo Android

- [x] Criar ciclo de modos: próxima automática → aleatório → repetir → próxima automática
- [x] Desativar próxima automática ao ativar aleatório e iniciar uma faixa aleatória
- [x] Mostrar ícones distintos para aleatório, repetir e próxima automática

- [x] Derivar a cor das luzes de fundo a partir da capa da faixa atual
- [x] Substituir os ícones de aleatório e repetir por versões próximas às referências
- [x] Deixar o botão de repetir visualmente mais arredondado

- [x] Manter o fundo preto puro sem artwork espalhada
- [x] Alterar somente a cor das bolas de brilho conforme a capa selecionada

- [x] Usar branco/cinza com 30% de opacidade quando não houver faixa selecionada
- [x] Trocar as bolas para a tonalidade da capa somente após selecionar uma música

- [x] Corrigir a paleta fixa das bolas para usar a cor real da capa da faixa selecionada
- [x] Manter branco/cinza a 30% quando não houver capa utilizável

- [x] Remover definitivamente a paleta fixa baseada na URI
- [x] Extrair e aplicar a cor real dos pixels da capa selecionada nas bolas

- [x] Mover o botão de aleatório para o lado esquerdo da fileira principal
- [x] Substituir favorito por repetir no lado direito dos controles
- [x] Remover o controle separado de reproduzir próxima automaticamente
- [x] Fazer repetir alternar entre próxima faixa automática e repetir música (1)

- [x] Parar a música ao chegar ao fim quando não houver próxima faixa disponível
- [x] Manter o modo repetir reiniciando somente a faixa atual quando estiver ativo

- [x] Fazer o primeiro clique ativar próxima faixa automaticamente (🔁)
- [x] Fazer o segundo clique ativar repetir a faixa atual (🔂)
- [x] Remover qualquer terceiro estado de reprodução ou comportamento de aleatório desse botão; o terceiro toque apenas desativa o modo

- [x] Iniciar o botão de repetir desligado para o primeiro clique ativar próxima faixa automática
- [x] Fazer o segundo clique mudar para repetir a faixa atual (1)
- [x] Permitir desligar os modos no terceiro clique sem afetar aleatório

- [x] Aplicar a cor da capa aos botões de aleatório, próxima automática e repetir
- [x] Remover a borda circular desses três botões mantendo a área de toque

- [x] Aproximar o ícone de aleatório do desenho fino mostrado na referência
- [x] Aproximar os estados 🔁/🔂 do desenho arredondado mostrado na referência
- [x] Manter a cor dinâmica da capa e a área de toque sem borda externa

- [x] Manter aleatório e repetir brancos quando estiverem desligados
- [x] Aplicar a cor da capa somente ao modo ativo
- [x] Deixar o ícone 🔁 ativo levemente mais claro que o 🔂

- [x] Deixar o aleatório branco desligado e colorido pela capa somente quando ativado

- [x] Redesenhar 🔁 e 🔂 com contorno mais arredondado conforme a referência
- [x] Preservar a alternância de repetir e as cores condicionais dos estados

- [x] Deixar o contorno de 🔁/🔂 mais circular e suave
- [x] Reduzir a espessura do aleatório para igualar ao 🔁

- [x] Desenhar o aleatório com linhas cruzadas e setas triangulares clássicas
- [x] Desenhar o repetir como duas setas circulares interrompidas
- [x] Preservar estados, cores e funcionamento dos controles

- [x] Aumentar o repetir para ocupar melhor o espaço do controle
- [x] Usar duas setas circulares grossas e interrompidas como na referência (versão intermediária, posteriormente refinada para traço fino)

- [x] Reduzir o traço e as pontas das setas do repetir circular

- [x] Afastar as duas setas do repetir para não ficarem juntas
- [x] Alinhar os arcos e pontas do repetir de forma simétrica

- [x] Reproduzir o repetir com duas setas curvas largas e pontas grandes separadas na diagonal
- [x] Preservar os estados 🔁/🔂, indicador 1 e cores condicionais

- [x] Substituir o repetir por uma única seta circular com arco quase completo
- [x] Preservar o estado 🔂, o indicador 1, as cores e a lógica do botão

- [x] Substituir o repetir por um contorno arredondado em forma de balão
- [x] Adicionar a seta curta inferior apontando para a esquerda e preservar 🔂

- [x] Fechar o contorno do repetir para que o balão arredondado apareça completo no preview
- [x] Integrar a seta inferior ao contorno sem cortes ou desalinhamentos

- [x] Reduzir a opacidade das bolas de brilho do fundo
- [x] Manter o fundo preto e a cor das bolas derivada da capa

- [x] Ajustar a opacidade das bolas de brilho de 16% para 20%

- [x] Fazer a capa circular girar continuamente enquanto a música estiver tocando e parar ao pausar

- [x] Remover pesquisa do cabeçalho e adicionar chat pequeno, clicável e sem texto no lado direito

- [x] Fazer o ícone de chat abrir um campo compacto de pesquisa digitável e filtrar músicas por título ou artista

- [x] Corrigir o fundo e o layout da pesquisa quando o teclado do celular estiver aberto

- [x] Exibir o campo de pesquisa automaticamente ao abrir a Biblioteca, sem exigir toque no ícone

- [x] Impedir que o teclado desloque, corte ou altere a largura da interface durante a digitação da pesquisa

- [x] Fixar a largura da pesquisa e impedir que textos longos expandam o campo ou desloquem o app

- [x] Pausar quando outro player assumir o áudio ou quando fone/Bluetooth/dispositivo de saída for desconectado

- [x] Manter a capa girando após tocar no botão de faixa anterior

- [x] Diagnosticar e corrigir novamente a capa que continua parando ao usar faixa anterior

- [x] Permitir modo paisagem quando a rotação automática do celular estiver ativada

- [x] Fazer as bolas de fundo emitirem círculos animados quando os graves da música forem detectados

- [x] Adaptar a animação do vídeo de referência para o fundo, usando a mesma cor das bolas

- [x] Criar a animação de fundo diretamente no código, sem inserir o vídeo, com loop infinito e cor igual às bolas

- [x] Remover os sinais de mais animados e manter somente as bolas de fundo originais

- [x] Fazer as bolas agitarem 20% durante graves, usando 50% da velocidade atual
- [x] Remover completamente os sinais de mais animados do fundo

- [x] Analisar graves e batidas em tempo real pela amostragem de áudio/FFT
- [x] Fazer as bolas reagirem proporcionalmente com escala, vibração e movimento suaves
- [x] Validar sincronização, estabilidade e preservação do visual atual

- [x] Configurar o remoto GitHub phhonko-ui/one.git sem publicar alterações
- [x] Confirmar e enviar o branch principal para o GitHub
- [x] Verificar a sincronização final com o repositório remoto

- [x] Criar workflow GitHub Actions para gerar APK Android de teste
- [x] Enviar o workflow ao repositório GitHub e iniciar a execução
- [x] Disponibilizar o artefato APK gerado para download e teste

- [x] Ajustar a GitHub Action para gerar APK standalone com bundle JavaScript incluído
- [x] Executar e validar o novo APK sem depender do Metro local
- [x] Entregar o APK corrigido para instalação no celular

- [x] Ler artista e título reais dos metadados das músicas locais
- [x] Aplicar fallback seguro quando o arquivo não tiver metadados completos
- [x] Validar a exibição no Android sem alterar player, capas ou layout

- [x] Manter a correção de metadados somente local até o usuário autorizar envio ao GitHub

- [x] Iniciar músicas novas sem bloquear a interface com leitura pesada de metadados/capas
- [x] Colocar metadados, artwork e cor das bolas em carregamento assíncrono com cache
- [x] Validar troca rápida de faixas e resposta visual imediata sem enviar ao GitHub

- [ ] Trocar a conexão do projeto para a outra conta GitHub do usuário
- [ ] Confirmar o repositório de destino da nova conta sem publicar alterações

- [x] Verificar repositórios GitHub acessíveis com nome one sem modificar ou publicar nada

- [x] Inspecionar o código e as configurações de `nilendz-ship-it/one`
- [x] Revisar as Actions e os artefatos do repositório de referência
- [x] Aplicar localmente as configurações necessárias sem enviar ao GitHub
- [x] Validar e preparar a versão atualizada para publicação

- [x] Reproduzir a moldura e a área externa da referência visual
- [x] Alinhar cabeçalho, abas, lista e mini-player aos espaçamentos da referência
- [x] Ajustar bolas de fundo e estados visuais sem alterar a lógica do player
- [x] Validar a aparência final e manter a versão somente local
- [x] Reduzir o botão de repetir 🔁 para o mesmo tamanho visual dos demais controles do player
- [x] Adicionar ponto arrastável ao final da barra branca para alterar o tempo ao soltar
- [x] Fazer o seek real ocorrer somente ao soltar o ponto arrastável
- [x] Adicionar botão circular de informações no topo direito do player
- [x] Exibir informações da música atual ao tocar no botão de informações
- [x] Mostrar informações da música abaixo dos controles do player
- [x] Remover a listagem de faixas abaixo dos controles do player
- [x] Ocultar a fila de músicas enquanto as informações da faixa estiverem ativas
- [x] Manter título e artista visíveis no topo do player com informações abertas

- [x] Configurar a chave protegida da YouTube Data API no servidor
- [x] Buscar e salvar localmente o videoId por música, evitando chamadas repetidas
- [x] Exibir o player oficial do YouTube somente no bloco de informações
- [x] Substituir a música de teste pelo MP3 enviado sem publicar no GitHub
- [x] Validar metadados, capa e reprodução da nova música de teste
- [x] Corrigir a exibição do artista hahapoison na nova faixa de teste
- [x] Comprimir a faixa de teste para menos de 1 MB sem publicar no GitHub
- [x] Validar metadados e compilação após a compressão
- [x] Corrigir a exibição do vídeo correspondente à faixa no player oficial do YouTube
- [x] Adicionar fallback compatível para visualizar o resultado no preview Web
- [x] Melhorar a correspondência do vídeo com título, artista e capa da música
- [x] Permitir assistir ao vídeo do YouTube dentro do app no Android e no preview Web

- [x] Remover a integração e o player de vídeo do YouTube
- [x] Integrar informações do artista via Spotify com cache local por artista
- [x] Exibir imagem, nome, seguidores, gêneros e popularidade do artista nas informações da faixa

- [ ] Remover novamente a integração Spotify e o painel de artista
- [ ] Buscar vídeo do YouTube pelo nome completo da faixa, sem usar o artista como termo principal
- [ ] Restaurar o player do YouTube no bloco de informações
- [ ] Preservar cache persistente e evitar chamadas repetidas à API

- [x] Migrar o Track Info de Spotify para YouTube, usando a busca completa “artista - título”
- [x] Persistir o resultado da busca YouTube em cache local por faixa e renderizar player oficial no Android/Web
- [x] Validar TypeScript, lint, Vitest e build do backend sem publicar no GitHub
- [ ] Gerar e testar o AAB standalone após autorização explícita do usuário

- [x] Corrigir o título incorreto exibido na faixa e usado na busca do YouTube
- [x] Invalidar o cache YouTube quando o título ou artista real da faixa mudar

- [x] Usar “hahapoison - I Love_Hate Myself [Lyrics x AMV]” como título completo da faixa bundled e da busca YouTube

- [x] Aplicar títulos limpos a todas as faixas, preservando metadados completos e removendo extensões como .mp3 da interface e da busca YouTube

- [x] Remover o título textual duplicado acima do player no bloco VÍDEO DA MÚSICA, mantendo apenas canal e vídeo

- [x] Exibir no painel o artista retornado pelo vídeo do YouTube
- [x] Pausar a faixa do app ao iniciar o vídeo e manter pausada ao fechar as informações

- [x] Manter a capa girando enquanto status.playing estiver ativo e parar somente quando a música estiver pausada

- [x] Manter hahapoison como artista da faixa e exibir IDLEGLANCE somente como artista/canal do vídeo na posição marcada

- [x] Substituir visualmente hahapoison por IDLEGLANCE abaixo do título no player principal, usando o canal/artista do vídeo YouTube

- [ ] Pausar a música local somente ao tocar no player YouTube e parar o vídeo ao tocar no player local
- [ ] Não pausar a música apenas ao abrir o painel de informações

- [x] Exibir o artista/canal do YouTube também na Biblioteca e no mini-player inferior

- [x] Mostrar somente o título original ao iniciar e revelar/persistir o artista do YouTube apenas após visualizar o vídeo
- [x] Manter título e capa originais independentemente do resultado do YouTube

- [x] Ocultar também o artista original nos componentes Biblioteca e mini-player antes de o vídeo ser visualizado

- [x] Remover a chamada e a configuração da YouTube Data API
- [x] Localizar vídeo correspondente usando título e artista originais do dispositivo sem credencial da API
- [x] Reproduzir o vídeo sem áudio e sincronizá-lo ao tempo da música local
- [ ] Validar no Android a fluidez do vídeo local e o desempenho próximo de 60 FPS

- [x] Remover a integração YouTube do fluxo de informações da música
- [x] Solicitar acesso a arquivos e mídias e varrer vídeos locais no Android
- [x] Associar automaticamente vídeo local por nome igual ou semelhante ao título/artista da música
- [x] Exibir somente “VÍDEO DA MÚSICA” quando não houver correspondência local
- [x] Reproduzir vídeo local sem áudio e sincronizado ao tempo da música

- [x] Enviar o checkpoint local aprovado para o repositório GitHub conectado, conforme autorização do usuário

- [x] Ajustar layout em paisagem para player à esquerda e lista à direita, com vídeo substituindo a lista ao abrir informações
- [x] Remover a notificação duplicada e manter somente a notificação correta do player
- [x] Corrigir a proporção do vídeo local e preservar o enquadramento sem deformação
- [x] Melhorar a sincronização de tempo entre música e vídeo, inclusive durante seek
- [x] Adicionar opção visível para ativar reprodução em segundo plano de música e vídeo
- [ ] Validar fluidez do vídeo e comportamento em Android físico

- [x] Remover do painel de vídeo o botão visível “Tocar em segundo plano”
- [x] Aumentar o espaçamento superior seguro do player para evitar câmeras e recortes centrais
- [ ] Validar retrato e paisagem em telas com notch/câmera frontal

- [x] Substituir a animação não determinística das bolas por análise real do áudio reproduzido
- [x] Detectar graves/kick e volume com baixa latência e pulso proporcional
- [x] Aplicar suavização e movimento reativo sem alterar o design visual
- [ ] Validar a reação em Android com faixa de graves fortes

- [x] Auditar tecnicamente o projeto one sem modificar o código
- [x] Produzir relatório completo para revisão por outra IA
- [x] Gerar ZIP sanitizado sem segredos, tokens, certificados ou chaves privadas

- [x] Comparar o arquivo de auditoria reenviado com o relatório existente
- [x] Verificar se existem informações novas que exijam atualização do pacote sanitizado

- [x] Etapa 1: instrumentar audioSampleUpdate e confirmar recebimento de dados reais
- [x] Etapa 1: calibrar bassRms/beatRms com normalização dinâmica e thresholds adaptativos
- [x] Etapa 1: fazer o pulso das bolas reagir ao grave/batida real com suavização e baixo custo
- [ ] Etapa 1: validar troca de faixa, reprodução contínua e ausência de regressões

- [x] Manter a lista de músicas abaixo do player sem exibir botões de favorito nas linhas
- [x] Validar a lista abaixo do player antes de iniciar a Etapa 2

- [x] Fazer a agitação e a velocidade das bolas dependerem da intensidade real da batida
- [x] Reduzir temporariamente o tamanho das bolas conforme a força do grave, com retorno suave
- [x] Validar que a alteração não muda o design nem usa animação aleatória

- [x] Corrigir o preview Web para analisar o áudio real reproduzido, sem timer ou aleatoriedade
- [x] Unificar o pulso visual Web com o envelope FFT nativo do Android
- [ ] Validar a reação das bolas no preview e preservar o caminho Android

- [x] Diagnosticar por que as bolas continuam sem pulso no preview
- [x] Corrigir a fonte real de análise disponível no preview sem animação artificial
- [ ] Confirmar que o caminho Android continua usando audioSampleUpdate real

- [x] Remover o botão circular de informações do topo do player
- [x] Corrigir definitivamente a entrega/processamento de áudio real para pulsos visíveis nas bolas
- [ ] Validar graves, troca de faixa e ausência de animação aleatória

- [ ] Analisar estaticamente o APK AveePlayer enviado, sem executá-lo
- [ ] Comparar técnicas de áudio/visualizador do APK com o one
- [ ] Aplicar somente uma melhoria compatível ao visualizador, se houver evidência técnica
- [ ] Validar o one após a investigação do APK
- [x] Reforçar a reação das bolas com energia PCM auxiliar, FFT de graves e ataques adaptativos, sem alterar o design visual.
- [ ] Corrigir bolas estáticas no Android após teste físico: confirmar entrega de audioSampleUpdate e resposta visual aos graves.
- [x] Recriar o Visualizer somente quando há faixa carregada e reprodução ativa, evitando sessão de áudio inválida.
- [x] Executar Etapa 2: corrigir warnings e dependências dos efeitos React sem desativar o ESLint.
- [x] Executar Etapa 3: otimizar FFT, buffers e processamento de audioSampleUpdate sem alterar o comportamento visual.
- [ ] Executar Etapa 4: estabilizar a sincronização do vídeo usando o áudio como referência.
- [x] Executar Etapa 5: otimizar o scanner de músicas e vídeos com carregamento progressivo no áudio; vídeo não foi alterado.
- [x] Executar Etapa 6: reduzir custo de metadados e capas sem carregar arquivos inteiros desnecessariamente.
- [x] Executar Etapa 7: revisar MediaSession, player, notificações e listeners sem remover suporte existente.
- [x] Executar Etapa 8: proteger storage, remover estados sem uso e revisar dependências não utilizadas; nenhuma remoção arriscada foi feita.
- [x] Executar Etapa 9: avaliar compatibilidade do Expo e dependências sem migrar automaticamente.
- [x] Executar verificação final das etapas aplicadas, incluindo TypeScript, ESLint, testes, Expo config e diff check; build Android físico permanece para o fluxo Publish.
- [x] Registrar a Etapa 4 de vídeo como ignorada por solicitação do usuário; não alterar sincronização nem reprodução de vídeo.
- [x] Corrigir bloqueio que impede iniciar a reprodução de músicas após as otimizações recentes.
- [x] Adicionar exclusão rápida: segurar uma música e arrastar para a direita para removê-la da biblioteca local.
- [x] Adicionar indicador discreto e acionado por evento para Bluetooth/fone conectado e nível da bateria, sem GIF ou loop contínuo; validação nativa no APK permanece pendente.
- [x] Tornar a exclusão por arraste à direita invisível, sem fundo de confirmação, ícone, texto ou animação na linha.
- [x] Corrigir visualizador invertido: pouca batida não deve agitar mais que batida forte; reação deve aumentar com bass/kick real; teste físico permanece pendente.
- [x] Gerar pacote ZIP sanitizado com a estrutura e o código necessário para auditoria externa, sem segredos.
- [x] Enviar a versão atual do projeto one para o repositório GitHub conectado e confirmar o commit publicado.
- [x] Corrigir overflow no modo paisagem, afastando player e conteúdo do topo/notch e mantendo tudo dentro da área segura; preview validado.
- [x] Consolidar notificações de mídia em uma única notificação do one, evitando notificações duplicadas ou de progresso aparecendo separadamente.
- [x] Adicionar seek/progresso arrastável na notificação de mídia, sincronizado com a posição real da faixa.
- [ ] Validar ações de reprodução, pausa, faixa anterior/próxima e seek no Android físico; preview web não reproduz fielmente a notificação nativa.
- [x] Ajustar a margem lateral esquerda da lista de músicas no modo paisagem para evitar que ela fique encostada na borda e manter espaçamento seguro igual ao player.
- [x] Subir o botão de fechar/voltar do player expandido no modo paisagem, mantendo distância segura do topo/notch.
- [x] Revisar a notificação/indicador de reprodução do sistema para evitar exibição indesejada, sem remover os controles de mídia necessários quando a reprodução estiver ativa.
- [ ] Validar o posicionamento e o comportamento das notificações em APK Android físico.
- [x] Restaurar a lista de músicas abaixo dos controles do player no modo retrato, mantendo o rail lateral no modo paisagem.
- [x] Desativar a reação de Bass/batidas das bolas e mantê-las estáveis no comportamento normal anterior.
- [ ] Validar retrato, paisagem, reprodução e lista após a alteração.
- [x] Adicionar ações de modo aleatório e curtida na notificação de mídia, posicionadas após o controle de próxima faixa.
- [x] Manter o player expandido em tela cheia e ocultar a barra superior do sistema enquanto estiver aberto.
- [ ] Validar as ações da notificação e o modo de tela cheia em APK Android físico.
- [x] Corrigir o arquivo de patch do expo-media-control que está inválido e causa `Only garbage was found in the patch input` no GitHub Actions.
- [x] Validar a etapa de verificação do patch e permitir que o workflow avance para gerar o projeto Android e o APK.
- [ ] Executar novo build do GitHub Actions após a correção e confirmar o resultado.
- [ ] Ocultar globalmente a barra superior do sistema no one, incluindo hora, bateria, Wi‑Fi e ícones, em retrato e paisagem.
- [ ] Preservar a notificação de mídia e os controles de reprodução enquanto a barra superior estiver oculta.
- [ ] Validar a tela cheia real em APK Android físico.
- [ ] Manter tela cheia sem reservar espaço lateral/superior para câmera ou notch, mantendo a capa visualmente afastada do topo.
- [ ] Elevar os controles da tela inicial no modo retrato sem aproximar a capa da câmera.
- [ ] Reorganizar os controles no modo paisagem para ficarem próximos ao fim da tela, alinhados e sem overflow.
- [ ] Validar retrato e paisagem em preview e APK Android físico.

- [x] Ajustar o player expandido para fundo true edge-to-edge, ignorando a área da câmera/notch
- [x] Manter a capa afastada do topo com espaçamento manual e elevar os controles no retrato
- [x] Organizar os controles do player próximos ao rodapé no modo paisagem sem overflow
- [x] Validar layout retrato/paisagem, TypeScript, lint e preview; deixar a confirmação final do APK físico para teste posterior

- [x] Fazer as bolas atravessarem a tela horizontalmente em loop infinito
- [x] Fazer cada bola reaparecer pelo lado oposto ao sair da tela, preservando o visual atual
- [x] Validar o loop em retrato e paisagem sem overflow nem impacto no player

- [x] Fazer a bola superior atravessar da esquerda para a direita subindo levemente
- [x] Fazer a bola inferior atravessar da direita para a esquerda descendo levemente
- [x] Reaparecer cada bola pelo mesmo lado de origem em loop contínuo e validar retrato/paisagem

- [x] Mover a bola superior um pouco mais para cima sem alterar sua direção ou a bola inferior

- [x] Deixar a bola superior mais próxima do topo
- [x] Reduzir o tamanho das duas bolas de fundo
- [x] Ajustar a entrada e saída pelas bordas para um efeito contínuo de portal e validar retrato/paisagem

- [x] Igualar o tamanho aparente das bolas superior e inferior
- [x] Adicionar uma segunda bola em cada trajetória com espaçamento contínuo no loop
- [x] Validar que as quatro bolas atravessam a tela em sequência no efeito de portal

- [x] Exibir somente uma bola por vez no visualizador
- [x] Alternar para a próxima bola apenas depois que a anterior sair da tela
- [x] Validar o ciclo único em retrato e paisagem sem alterar o player

- [x] Remover o ciclo de uma única bola e restaurar duas bolas, uma superior e uma inferior
- [x] Fazer as duas bolas moverem-se horizontalmente em sentidos opostos e reagirem às batidas reais
- [x] Aplicar distorção, deslocamento e agitação proporcionais à intensidade dos graves
- [x] Validar a reação visual em retrato e paisagem sem alterar o player

- [x] Adicionar rastro luminoso atrás das duas bolas do visualizador
- [x] Intensificar o rastro conforme graves e batidas reais, sem alterar o movimento principal
- [x] Validar o rastro em retrato e paisagem sem impacto perceptível no desempenho

- [x] Corrigir a inversão de intensidade entre batidas leves e fortes
- [x] Garantir que a reação visual seja proporcional ao grave/batida real após suavização e calibração
- [x] Garantir que as duas bolas atravessem lateralmente a tela em loop infinito contínuo
- [x] Validar a correção em retrato e paisagem sem alterar o player

- [x] Remover as bolas e os rastros luminosos do fundo
- [x] Remover o loop e a animação do visualizador sem alterar o player
- [x] Validar o fundo preto limpo em retrato e paisagem

- [x] Restaurar duas bolas de brilho ambiente como no estado inicial do app
- [x] Remover rastros, duplicação, portal e reação de graves somente do visualizador
- [x] Validar as bolas restauradas em retrato e paisagem sem alterar o player

- [x] Restaurar duas bolas grandes cinza parcialmente cortadas, uma no alto à esquerda e outra embaixo à direita
- [x] Manter o visual sem rastros, sem duplicação adicional e sem reação de graves
- [x] Validar a composição restaurada em retrato e paisagem sem afetar o player

- [x] Remover novamente as duas bolas de fundo da Biblioteca
- [x] Remover novamente o loop de drift ambiente sem alterar o player
- [x] Validar o fundo preto limpo em retrato e paisagem

- [ ] Corrigir título e artista “Unknown” na interface de mídia do sistema
- [ ] Sincronizar os metadados reais da faixa com o MediaSession ao iniciar e trocar música
- [ ] Validar a notificação Android sem alterar o player visual

- [x] Adicionar botão de modo aleatório à notificação Android
- [x] Adicionar botão de favorito à notificação Android
- [x] Conectar os dois botões ao estado real do player e validar a ordem dos controles

- [x] Restaurar as duas bolas de fundo conforme a versão do commit 97ebfe7
- [x] Manter as bolas sem reação de Bass, sem rastros e sem duplicação
- [x] Validar retrato e paisagem sem alterar o player

- [x] Excluir a faixa imediatamente ao arrastar a linha para a direita
- [x] Remover a ação visual extra de exclusão e preservar o toque normal da faixa
- [x] Validar o gesto em retrato e paisagem sem afetar a reprodução

- [x] Adicionar três pontos no final de cada faixa da Biblioteca
- [x] Exibir a ação “Apagar” ao tocar nos três pontos
- [x] Preservar o toque para reproduzir e o arraste para a direita
- [x] Validar o menu e a exclusão em retrato e paisagem

- [x] Remover a exclusão por arraste para a direita
- [x] Manter a exclusão somente no botão Apagar dos três pontos
- [x] Preservar o toque da faixa para reproduzir e validar o layout

- [x] Remover o botão de favorita da interface principal
- [x] Renomear a seção Biblioteca para Faixas
- [x] Validar lista, reprodução e menu de apagar após a alteração

- [x] Fazer o botão 🔍 abrir o chat/campo de pesquisa
- [x] Adicionar o botão ⚙️ à direita do botão de pesquisa
- [x] Validar abertura do chat e alinhamento do cabeçalho

- [x] Fechar o chat de pesquisa ao tocar em uma área vazia do aplicativo
- [x] Restaurar o botão de lupa quando a pesquisa for fechada
- [x] Preservar os toques na lista, no player e nos controles

- [x] Cortar a música enviada para 30 segundos
- [x] Adicionar temporariamente a faixa cortada ao app para teste
- [x] Validar a duração e o carregamento da faixa no player

- [x] Adicionar a opção Wallpaper dentro da engrenagem
- [x] Exibir opções de wallpaper abaixo ao tocar em Wallpaper
- [x] Ocultar e restaurar as demais opções ao abrir e fechar a seção
- [x] Validar o comportamento de expansão e fechamento do painel

- [x] Fazer a engrenagem abrir uma tela separada de Definições
- [x] Mover a opção Wallpaper para a tela dedicada de Definições
- [x] Manter a tela principal do player sem painel inline da engrenagem
- [x] Validar navegação de ida e volta e o layout em retrato/paisagem

- [x] Deixar a tela de Definições somente com o título Geral
- [x] Remover as opções de configuração atualmente exibidas
- [x] Fazer o fundo usar cores derivadas da capa da música selecionada
- [x] Substituir as bolas brancas pelo wallpaper gradiente escuro da referência
- [x] Simplificar a tela de Definições para exibir apenas o título da seção Geral
- [x] Aplicar fundo escuro dinâmico com cor derivada da capa da faixa ativa
- [x] Remover as bolas do fundo do app e usar o wallpaper fornecido como base
- [x] Adaptar a tonalidade do wallpaper à cor da capa da faixa ativa
- [x] Fazer o wallpaper usar a cor real da capa, substituindo a cor roxa original em vez de apenas aplicar tonalidade
- [x] Validar a troca de cor do wallpaper ao selecionar faixas diferentes
- [x] Manter o fundo escuro do wallpaper e colorir somente a iluminação com a cor da capa
- [x] Validar que as áreas escuras não sejam tingidas ao trocar de faixa
- [x] Adicionar movimento lento e suave somente à iluminação colorida do wallpaper
- [x] Validar que a animação não mova o fundo escuro nem cause tremulação visual
- [x] Criar catálogo público de wallpapers servido pelo backend
- [x] Adicionar o primeiro wallpaper azul fornecido ao catálogo e ao fundo do app
- [x] Exibir a opção Wallpaper na engrenagem com seleção e nome original sobre a prévia
- [x] Persistir o wallpaper escolhido e atualizar o fundo do player
- [x] Deixar o fundo do wallpaper permanentemente um pouco mais escuro sem apagar a iluminação
- [x] Validar o contraste do wallpaper escurecido em retrato e paisagem
- [x] Escurecer mais um pouco o fundo do wallpaper sem prejudicar a iluminação
- [x] Validar o novo contraste do wallpaper no app
- [x] Substituir o mini-player inferior por uma barra preta arredondada com capa circular e controles anterior, pausa/reprodução e próxima
- [x] Fixar a nova barra compacta junto ao rodapé sem cobrir a navegação
- [x] Validar os controles da barra inferior em retrato e paisagem
- [x] Reduzir o mini-player para o tamanho compacto da segunda referência
- [x] Aproximar o mini-player do limite inferior respeitando a área segura do aparelho
- [x] Centralizar visualmente os controles anterior, pausa/reprodução e próxima
- [x] Deixar arredondados somente os cantos superiores do mini-player
- [x] Remover o arredondamento inferior e encostar a barra no limite da tela
- [x] Validar o novo formato e a área segura em retrato e paisagem
- [x] Aplicar 90% de opacidade ao mini-player inferior mantendo os controles legíveis
- [x] Validar o contraste da barra transparente em retrato e paisagem
- [x] Reduzir a opacidade do mini-player inferior para 30%
- [x] Puxar levemente a área inferior da barra até o limite da tela sem criar espaço
- [x] Validar contraste e posição da barra após o ajuste
- [x] Corrigir o wallpaper para não transbordar pelas bordas da área do app
- [x] Ajustar o recorte para preencher a área disponível sem deformar a imagem
- [x] Validar o enquadramento em retrato e paisagem
- [x] Aplicar somente zoom interno no wallpaper em movimento, preservando o enquadramento e sem alterar o design
- [x] Escurecer um pouco mais o wallpaper sem remover sua iluminação dinâmica
- [x] Puxar levemente a barra inferior para baixo, mantendo cantos superiores arredondados e base reta
- [x] Validar o contraste e a posição da barra em retrato e paisagem
- [x] Recriar a cápsula inferior com laterais inclinadas/recortadas conforme a nova referência
- [x] Manter a cápsula encostada ao limite inferior sem alterar os controles
- [x] Validar o novo formato em retrato e paisagem
- [x] Reduzir bastante a altura da cápsula inferior para ficar como uma faixa baixa
- [x] Diminuir levemente a largura e manter os controles centralizados
- [x] Validar a nova proporção em retrato e paisagem
- [x] Esticar levemente a largura da cápsula inferior sem aumentar sua altura
- [x] Validar a nova largura em retrato e paisagem
- [x] Ajustar a cápsula inferior para altura de 45 e largura de 200
- [x] Validar as novas dimensões em retrato e paisagem
- [x] Ajustar o círculo giratório da capa no mini-player
- [x] Deixar somente o botão de pausa/reprodução na cápsula inferior
- [x] Validar a rotação e o botão único em retrato e paisagem
- [x] Deslocar levemente a capa giratória para a direita dentro da cápsula
- [x] Deslocar o botão de pausa para a direita sem alterar a altura e a largura
- [x] Validar o alinhamento em retrato e paisagem
- [x] Ajustar a opacidade do wallpaper de fundo para 40%
- [x] Preservar o movimento e a camada escura do wallpaper
- [x] Validar a opacidade em retrato e paisagem
- [x] Restaurar o botão de faixa anterior no mini-player
- [x] Restaurar o botão de faixa próxima no mini-player
- [x] Manter o botão de pausa e a cápsula em 200×45
- [x] Validar os três controles em retrato e paisagem
- [ ] Remover o mini-player inferior da tela inicial
- [ ] Abrir diretamente o player completo ao tocar em uma faixa
- [ ] Adicionar efeito visual de grave acima da capa na tela inicial
- [ ] Vincular o efeito ao estado real de reprodução sem animação aleatória
- [ ] Validar toque, reprodução e layout em retrato e paisagem
- [x] Abrir painel inferior ao tocar nos três pontinhos da faixa
- [x] Exibir somente a ação de excluir música no painel
- [x] Remover ou ocultar as demais ações do menu
- [x] Validar abertura, fechamento e exclusão da faixa
- [ ] Remover completamente o mini-player inferior da tela inicial
- [ ] Restaurar o espaço visual da tela inicial sem a barra fixa inferior
- [ ] Validar o layout restaurado em retrato e paisagem
- [x] Restaurar o mini-player como barra horizontal baixa e reta
- [x] Exibir capa, título e artista no mini-player antigo
- [x] Manter somente o botão de pausa à direita
- [x] Validar o formato antigo em retrato e paisagem
- [x] Encostar totalmente o mini-player horizontal no limite inferior da tela
- [x] Remover qualquer espaço inferior causado pela área segura ou pelo container
- [x] Validar o encaixe inferior em retrato e paisagem
- [x] Subir levemente o mini-player horizontal
- [x] Deixar um pequeno espaço inferior controlado abaixo da barra
- [x] Validar a nova posição em retrato e paisagem
- [x] Subir mais um pouco o mini-player horizontal sem alterar suas dimensões
- [x] Aumentar discretamente o espaço inferior abaixo da barra
- [x] Validar a nova posição em retrato e paisagem
- [x] Fazer a bandeja dos três pontinhos subir sem escurecer indevidamente o conteúdo
- [x] Aplicar o wallpaper e a cor temática aos controles da tela principal
- [x] Aplicar o wallpaper e a cor temática à tela de definições
- [x] Validar bandeja, definições, retrato e paisagem
- [x] Deixar as definições mostrando somente Geral e Wallpaper inicialmente
- [x] Manter o tema do wallpaper na seção Wallpaper das definições
- [x] Tornar o botão de aleatório circular, sem aparência quadrada
- [x] Validar os ajustes em retrato e paisagem
- [x] Aumentar sutilmente a bolinha do progresso durante o toque
- [x] Aplicar a cor temática do wallpaper ao botão Excluir da bandeja
- [x] Validar o feedback do progresso e a exclusão temática em retrato e paisagem
- [x] Fazer o mini-player descer ao abrir a bandeja dos três pontinhos
- [x] Fazer o mini-player retornar à posição normal ao fechar a bandeja
- [x] Validar a animação em retrato e paisagem
- [x] Esconder totalmente o mini-player enquanto a bandeja dos três pontinhos estiver aberta
- [x] Reduzir a opacidade visual do wallpaper para 30%
- [x] Deslocar o wallpaper levemente para a direita sem sair do enquadramento
- [x] Validar bandeja, wallpaper e orientações em retrato e paisagem
- [x] Fazer o wallpaper preencher toda a tela em qualquer orientação
- [x] Garantir margem de cobertura durante o zoom e o deslocamento animado
- [x] Validar ausência de bordas e áreas vazias em retrato e paisagem
- [x] Adicionar botão de velocidade ao lado de Excluir na bandeja
- [x] Exibir opções de velocidade de 1,5x a 5x abaixo da bandeja (Android limita a 2x)
- [x] Aplicar destaque temático à velocidade selecionada
- [x] Aplicar a velocidade escolhida às próximas faixas
- [x] Persistir faixa, posição e velocidade para retomar a reprodução
- [x] Atualizar a biblioteca ao deslizar para baixo
- [x] Validar velocidade, retomada e atualização das faixas
- [x] Manter o wallpaper na mesma posição ao abrir a pesquisa
- [x] Manter posição e opacidade de 30% do wallpaper na tela de definições
- [x] Garantir consistência do wallpaper entre a tela inicial, pesquisa e engrenagem
- [x] Manter o wallpaper na mesma posição ao abrir a pesquisa
- [x] Manter posição e opacidade de 30% do wallpaper na tela de definições
- [x] Garantir consistência do wallpaper entre a tela inicial, pesquisa e engrenagem
- [x] Manter o wallpaper na mesma posição ao abrir a pesquisa
- [x] Manter posição e opacidade de 30% do wallpaper na tela de definições
- [x] Garantir consistência do wallpaper entre a tela inicial, pesquisa e engrenagem
- [x] Manter o wallpaper na mesma posição ao abrir a pesquisa
- [x] Manter posição e opacidade de 30% do wallpaper na tela de definições
- [x] Garantir consistência do wallpaper entre a tela inicial, pesquisa e engrenagem

- [x] Substituir as opções fixas de velocidade por slider manual de 0,5x a 2x
- [x] Atualizar velocidade durante o arraste e manter persistência entre faixas
- [x] Validar slider, limites, tema e reprodução no Android (validação automatizada; teste físico recomendado)

- [x] Refinar a barra de velocidade com visual semelhante ao controle de brilho do celular
- [x] Manter preenchimento progressivo, indicador circular e bordas arredondadas
- [x] Validar o novo acabamento visual sem alterar o intervalo de 0,5x a 2x

- [x] Ajustar o slider para usar trilho na cor do wallpaper e preenchimento branco progressivo
- [x] Manter o círculo branco acompanhando o valor e exibir 0,5x, valor atual e 2x
- [x] Validar o visual do slider conforme a referência enviada

- [x] Reproduzir o formato do slider mostrado no vídeo de referência
- [x] Remover qualquer ícone de sol e exibir somente os valores de velocidade
- [x] Validar o slider temático, o preenchimento branco e o arraste após o ajuste

- [x] Fazer o preenchimento branco avançar continuamente até o indicador
- [x] Fazer o branco cobrir toda a cápsula ao atingir 2x
- [x] Validar o comportamento visual exatamente conforme a imagem enviada

- [x] Reorganizar a bandeja com Excluir e velocidade atual na mesma linha
- [x] Colocar a cápsula ampla do slider abaixo dos botões
- [x] Validar o layout conforme a referência vertical enviada

- [x] Remover o indicador circular do slider de velocidade
- [x] Aplicar aproximadamente 30% de opacidade ao preenchimento branco
- [x] Validar o arraste e a leitura visual do valor sem o pontinho

- [x] Impedir reprodução automática ao abrir o app
- [x] Restaurar faixa, posição e velocidade mantendo o player pausado
- [x] Validar que tocar em reproduzir continua iniciando a música normalmente

- [x] Fazer a capa da música girar também no mini-player durante a reprodução
- [x] Adicionar indicador de Bass animado na faixa selecionada da lista
- [x] Aplicar o mesmo tema do wallpaper ao indicador Bass e validar estados pausado/tocando

- [x] Elevar discretamente o mini-player sem alterar seu formato ou controles

- [x] Exibir a taxa de bits da música somente em numeração Mbps
- [x] Alinhar a numeração Mbps à direita do artista nas faixas
- [x] Validar fallback quando a taxa não estiver disponível nos metadados

- [x] Formatar a taxa de bits como `320K` em vez de Mbps
- [x] Manter o bitrate alinhado à direita do artista
- [x] Aplicar 30% de opacidade ao texto do bitrate

- [x] Reposicionar o bitrate na linha do artista conforme a marcação vermelha
- [x] Adicionar botão de compartilhar no lado direito conforme a marcação verde
- [x] Validar compartilhamento, alinhamento e opacidade do bitrate

- [ ] Adicionar botão de informações abaixo de Excluir na bandeja
- [ ] Exibir todos os metadados disponíveis abaixo ao abrir informações
- [ ] Fechar as informações ao tocar novamente no mesmo botão

- [ ] Adicionar botão de informações abaixo de Excluir na bandeja
- [ ] Exibir todos os metadados disponíveis abaixo ao abrir informações
- [ ] Fechar as informações ao tocar novamente no mesmo botão

- [ ] Adicionar botão de informações abaixo de Excluir na bandeja
- [ ] Exibir todos os metadados disponíveis abaixo ao abrir informações
- [ ] Fechar as informações ao tocar novamente no mesmo botão

- [x] Substituir o ícone de compartilhar pelo avião de papel enviado, sem borda azul

- [x] Substituir a imagem colorida do compartilhar por um ícone vetorial de avião de papel em traço preto

- [x] Substituir o avião de papel pelo ícone vetorial de compartilhamento externo da referência

- [x] Substituir o wallpaper padrão servido pelo backend pelo wallpaper roxo enviado
- [x] Remover o wallpaper anterior do catálogo remoto sem apagar dados não relacionados
- [x] Confirmar que o APK continua consultando o catálogo remoto e armazenando a seleção localmente

- [x] Remover as músicas de teste embutidas no APK e suas referências no código
- [x] Manter a biblioteca alimentada somente por músicas do armazenamento local do dispositivo
- [x] Validar que o player continua funcionando sem faixas bundled
- [x] Enviar ao GitHub a versão validada sem as músicas embutidas

- [x] Corrigir a tela inicial para ocupar toda a área da tela sem o corte preto superior
- [x] Validar tela inicial em retrato e paisagem sem alterar player, wallpaper e controles

- [ ] Diagnosticar por que o APK instalado não alcança o servidor remoto
- [ ] Corrigir a URL/configuração remota usada pela build Android
- [ ] Restaurar o wallpaper escuro da referência como padrão visual
- [ ] Validar catálogo remoto, fallback local e carregamento no APK

- [ ] Aplicar a cor predominante da capa da música aos controles e opções da interface
- [ ] Manter o tema escuro e as duas bolas lentas sem reativar a opção Wallpaper
- [ ] Validar troca de faixa, controles, Definições e player com o tema da capa

- [x] Restaurar o fundo preto ambiente com duas bolas lentas e remover o wallpaper remoto
- [x] Aplicar o tema dos controles usando a cor dominante da capa da faixa ativa
- [x] Remover a opção/tela de Wallpaper e limpar utilitários, teste e rota remotos
- [x] Validar TypeScript, lint, testes, build e prévia visual da restauração
- [x] Salvar checkpoint da restauração do fundo ambiente e do tema por capa

- [x] Aumentar as duas bolas ambientes para igualar a escala visual anterior
- [x] Validar o novo tamanho e posicionamento em retrato e paisagem

- [x] Remover as bolas de fundo e restaurar o visual associado ao commit cd3ba847
- [x] Validar que reprodução, notificações, tema e telas continuam funcionando sem as bolas
- [x] Salvar checkpoint da remoção das bolas

- [x] Restaurar as bolas de fundo no estilo exato do commit cd3ba847
- [x] Validar o movimento ambiente escuro sem reação de Bass ou alterações no player
- [x] Salvar checkpoint da restauração das bolas de referência

- [x] Remover a engrenagem e deixar somente o botão de pesquisa no cabeçalho
- [x] Aplicar a cor da capa à pesquisa, aleatório, repetir, três pontinhos, Bass e barra de tempo
- [x] Remover bordas arredondadas dos controles solicitados e definir a bandeja em 50% de opacidade
- [x] Validar o cabeçalho, player, bandeja e layout responsivo
- [x] Salvar checkpoint dos ajustes de controles e tema

- [x] Restaurar os cantos arredondados do botão de pesquisa
- [x] Evitar o flash branco usando a cor da capa desde a seleção da faixa
- [x] Validar tema inicial e troca de faixa sem regressão
- [x] Salvar checkpoint da correção do tema inicial

- [x] Iniciar todos os controles temáticos em cinza escuro consistente
- [x] Transicionar suavemente do cinza escuro para a cor dominante da capa
- [x] Validar ausência de branco no estado inicial e troca de faixa
- [x] Salvar checkpoint da transição de tema

- [x] Preservar o pitch original ao alterar a velocidade de reprodução
- [x] Validar velocidades de 0.5x a 2x, troca de faixa e retomada persistida
- [x] Salvar checkpoint da correção de pitch

- [ ] Auditar estrutura, dependências, configurações e histórico recente
- [ ] Auditar aplicação, navegação, interface e gerenciamento de estado
- [ ] Auditar áudio, visualizador, notificações, segundo plano e Android
- [ ] Auditar APIs, modo offline, login, armazenamento, permissões e segurança
- [ ] Executar validações estáticas, testes, build e revisar riscos futuros
- [ ] Entregar relatório técnico completo sem alterações de código

- [ ] Analisar o conteúdo anexado e classificar seus achados
- [ ] Comparar o conteúdo anexado com o estado atual do projeto
- [ ] Consolidar divergências e próximos passos sem corrigir código

- [x] Sanitizar logs de autenticação e API sem tokens, cookies, headers ou corpos de resposta completos
- [x] Tornar o parsing de usuário persistido resiliente e remover dados corrompidos
- [x] Validar a sessão nativa no servidor antes de aceitar usuário em cache
- [x] Limpar token e cache local quando a sessão nativa estiver ausente ou inválida
- [x] Implementar tokens de geração para evitar corridas em playTrack e prepare
- [x] Reestruturar pipeline do visualizador para reação real ao áudio
- [ ] Validar configuração MediaSession, permissões Android e pipeline AAB

- [x] Reorganizar a tela do player em modo paisagem com composição horizontal semelhante a desktop
- [x] Distribuir player, controles e fila de faixas sem sobreposição ou corte em paisagem
- [x] Validar que o modo retrato permaneça visualmente inalterado

- [x] Restaurar bolas sem reação ao áudio, apenas com movimento ambiente lento
- [x] Exibir as bolas também no player expandido
- [x] Adicionar ação de aleatório e ação de remoção nas notificações de mídia

- [x] Criar abertura personalizada com ícone musical central em fundo preto
- [x] Adicionar zoom curto e suave ao ícone durante a abertura
- [x] Adicionar efeito sonoro discreto de inicialização, sem iniciar música automaticamente
- [x] Validar que a abertura nativa e a abertura personalizada não fiquem duplicadas ou longas demais

- [x] Remover completamente o efeito sonoro da abertura e o arquivo de áudio associado
- [x] Exibir somente o ícone musical do logo, sem fundo, com mini zoom
- [x] Revalidar a abertura e salvar um checkpoint sem mídia grande

- [x] Corrigir o recorte lateral da Home em modo paisagem e usar toda a largura disponível
- [x] Fazer a alteração de velocidade modificar também o tom da voz, sem preservar pitch
- [x] Restaurar a taxa do áudio ao lado do artista e nas informações da música
- [x] Remover a ação de favorito associada ao arrasto para a esquerda

- [x] Colocar o botão de aleatório à direita do botão de avançar na notificação Android
- [x] Colocar o botão × à direita do botão de aleatório na notificação Android
- [x] Validar a ordem dos controles da notificação e preservar pausa, anterior, avançar e seek

- [x] Auditar possíveis bugs no botão de pausa e no fluxo principal do player
- [x] Verificar troca de faixa, estado playing/paused, seek, fim da faixa e notificações
- [x] Consolidar testes necessários em Android físico para pausa e player

- [x] Deixar os botões de aleatório e repetir com bordas arredondadas quando ativos
- [x] Desativar repetir automaticamente ao ativar aleatório
- [x] Desativar aleatório automaticamente ao ativar repetir
- [x] Validar que os dois modos nunca permaneçam ativos ao mesmo tempo

- [x] Diagnosticar a falha da execução Build release APK no GitHub Actions
- [x] Corrigir a causa raiz do erro Gradle sem regressões no app
- [x] Validar novamente a build Android e confirmar o artefato APK

- [x] Publicar a versão atual no GitHub e iniciar o Build release APK
- [x] Acompanhar a execução da Action e verificar os logs de erro
- [x] Corrigir e validar qualquer falha encontrada na nova execução

- [ ] Subir um pouco o mini-player na tela de faixas
- [ ] Ajustar a opacidade da barra dos três pontinhos para 90%
- [ ] Exibir um ícone de headphones somente com fone ou Bluetooth conectado
- [ ] Impedir pausa ao tocar Home e pausar apenas ao fechar/desconectar a saída de áudio

- [x] Elevar levemente o mini-player na tela Faixas
- [x] Ajustar a bandeja dos três pontinhos para 90% de opacidade
- [x] Exibir headphones no título somente com saída wired/Bluetooth/USB conectada
- [x] Manter áudio ativo ao pressionar Home e pausar em desconexão real de saída
- [x] Expor rota de áudio Android pelo módulo OneAudioMetadata e emitir mudanças ao JS

- [x] Enviar a versão refinada atual ao GitHub e acompanhar o workflow Android

- [x] Diagnosticar e corrigir a falha do build release APK no GitHub Actions

- [x] Deixar o mini-player e a barra dos três pontinhos com 100% de opacidade

- [x] Publicar no GitHub a versão com mini-player e bandeja totalmente opacos e acompanhar o workflow Android

- [x] Posicionar o bitrate à direita do artista e o ícone de fone à direita do título no player

- [x] Remover toda transparência do mini-player e deixar o fundo sólido

- [ ] Publicar no GitHub a versão com mini-player totalmente opaco e confirmar a sincronização
