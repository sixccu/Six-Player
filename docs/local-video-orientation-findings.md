# Decisões técnicas para layout e mídia local

## Orientação

O projeto deve usar `expo-screen-orientation` para ouvir mudanças de orientação e adaptar o layout. A aplicação não deve bloquear o modo paisagem; o Android deve poder seguir a preferência de rotação automática do usuário. Listeners devem ser removidos no cleanup. Fonte: documentação local `/home/ubuntu/one-music-player_helper/docs/system/screen-orientation/DOCS.md`.

## Vídeo local

O vídeo deve ser reproduzido com `expo-video`, sem áudio, usando uma fonte local encontrada pela MediaLibrary. O enquadramento deve preservar a proporção original, evitando esticar a imagem. A sincronização deve seguir o tempo do áudio local e aplicar seek apenas quando houver diferença relevante, reduzindo trabalho desnecessário e evitando oscilações.

## Biblioteca de mídia

A permissão de mídia deve incluir áudio e vídeo no Android. A varredura deve ocorrer em segundo plano, guardar somente URI e nome necessários para a associação e usar correspondência normalizada entre título/artista da faixa e nome do vídeo. Quando não houver correspondência, o painel deve manter apenas o cabeçalho `VÍDEO DA MÚSICA`.

## Segundo plano e notificações

A reprodução em segundo plano deve ser uma opção explícita ao abrir o painel de vídeo. O áudio local permanece a fonte sonora; o vídeo fica mudo. A integração deve evitar registrar mais de um listener ou mais de um fluxo de notificação para a mesma sessão do player, pois isso pode gerar notificações duplicadas.
