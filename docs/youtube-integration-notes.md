# Notas da integração com YouTube

Fontes oficiais consultadas em 25 de agosto de 2026:

- https://developers.google.com/youtube/v3/docs/search/list — o método Search: list usa `GET https://www.googleapis.com/youtube/v3/search`; exige `part=snippet`, aceita `q` e permite restringir o resultado com `type=video`. A documentação informa impacto de cota de 100 chamadas por solicitação do método.
- https://developers.google.com/youtube/iframe_api_reference — a IFrame Player API permite incorporar e controlar vídeos do YouTube; o vídeo é identificado pelo `videoId` retornado pela Data API. Players incorporados precisam de uma área mínima de 200 px por 200 px.
- https://developers.google.com/youtube/player_parameters — o player oficial pode ser incorporado em `https://www.youtube.com/embed/VIDEO_ID`; parâmetros como `playsinline`, `controls` e `origin` podem ser usados conforme a plataforma. A documentação recomenda incluir `origin` quando o iframe é criado diretamente.
- https://developers.google.com/youtube/android — para Android, o caminho oficial indicado pelo Google é a YouTube IFrame Player API.

Decisão técnica inicial: manter a chave da YouTube Data API somente no servidor; o APK envia título/artista, o servidor busca e devolve o `videoId` e o app persiste o resultado localmente por uma chave normalizada da faixa. A reprodução será feita pelo player oficial incorporado, não por download ou extração do áudio/vídeo.
