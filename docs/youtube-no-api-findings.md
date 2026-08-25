# Decisões técnicas — vídeo sem YouTube Data API

## Fontes oficiais

- [YouTube IFrame Player API Reference](https://developers.google.com/youtube/iframe_api_reference)
- [YouTube Embedded Players and Player Parameters](https://developers.google.com/youtube/player_parameters)
- [YouTube Data API Search](https://developers.google.com/youtube/v3/docs/search)

## Constatações

A IFrame Player API controla um vídeo já identificado por `videoId`; ela oferece operações como play, pause, seek e controle de volume, além de eventos de estado. O parâmetro `enablejsapi=1` permite chamadas de controle no iframe, e a documentação recomenda informar `origin` quando o iframe é criado diretamente.

O parâmetro `mute=1` e a chamada `mute()` permitem silenciar o vídeo incorporado. A busca de conteúdo e a obtenção do `videoId` são responsabilidades distintas do player: a documentação oficial do embed exige um `videoId` para carregar um vídeo. A documentação da Data API confirma que `search.list` é o método oficial que retorna resultados com `videoId`, título, canal e thumbnails.

A documentação oficial também registra que o parâmetro de lista `listType=search` foi descontinuado desde 15 de novembro de 2020. Portanto, sem a Data API ou uma fonte de busca externa autorizada, não há um mecanismo oficial confiável para transformar automaticamente `artista - título` em um `videoId` dentro do aplicativo. Uma alternativa sem chave é exibir uma página de resultados do YouTube para seleção manual, mas a seleção automática do primeiro resultado por scraping seria frágil e pode quebrar.

A qualidade de reprodução é adaptativa no player incorporado; não há garantia oficial de forçar 60 FPS em todo dispositivo/rede. A implementação deve priorizar `playsinline`, mute, sincronização periódica por `seekTo` e uma renderização leve, tratando 60 FPS como alvo quando suportado, não como garantia.
