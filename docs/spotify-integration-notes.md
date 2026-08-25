# Notas da integração Spotify

A integração usará o fluxo Client Credentials do Spotify no servidor. Esse fluxo é server-to-server e permite acessar endpoints que não exigem dados do usuário. A aplicação envia `grant_type=client_credentials` para `https://accounts.spotify.com/api/token`, usando autenticação Basic com `client_id:client_secret`; o token retornado inclui `access_token` e `expires_in`.

A busca de catálogo será feita pelo endpoint `GET https://api.spotify.com/v1/search`, com `type=artist` e/ou `type=track`, usando título e artista da faixa. O endpoint de artista `GET https://api.spotify.com/v1/artists/{id}` fornece nome, imagem, seguidores, gêneros, popularidade, URI e URL pública do Spotify. O app exibirá apenas informações do artista, sem vídeo.

A documentação oficial marca seguidores, gêneros e popularidade como campos depreciados, portanto a implementação deve tratá-los como opcionais. A API Web oficial não fornece uma biografia textual no objeto de artista; o painel deve usar os campos disponíveis e não inventar biografia. As imagens devem ser exibidas em sua forma original, com atribuição/ligação ao Spotify quando aplicável.

Fontes oficiais:

1. https://developer.spotify.com/documentation/web-api/tutorials/client-credentials-flow — fluxo Client Credentials.
2. https://developer.spotify.com/documentation/web-api/reference/search — busca de catálogo.
3. https://developer.spotify.com/documentation/web-api/reference/get-an-artist — dados do artista.
