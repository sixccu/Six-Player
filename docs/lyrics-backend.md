# Cache de letras no servidor

## Como funciona

O app envia os metadados da faixa para `GET /api/lyrics`. O backend consulta o cache MySQL `lyrics_cache`; só em um miss chama o LRCLIB. A linha guarda, separadamente, `plainLyrics` e `syncedLyrics` para que o app possa mostrar qualquer variante sem outra chamada externa.

- Letras encontradas são guardadas no MySQL sem expiração automática e mantidas também em memória do processo.
- Faixas sem resultado são cacheadas por seis horas para evitar consultas repetidas ao catálogo.
- A busca considera título, artista, álbum e duração (quando disponíveis); uma diferença pequena de duração entre a biblioteca e a resposta do SO não divide o cache.
- O app mantém ainda seu cache local, mas consulta apenas o backend, nunca o LRCLIB diretamente.
- Se `DATABASE_URL` não estiver configurada, `/api/lyrics` retorna `503`: o servidor não finge que o cache é durável.

## Ativar no ambiente do servidor

1. Configure `DATABASE_URL` no servidor para o MySQL já usado pelo app.
2. Com a variável disponível no ambiente de desenvolvimento/deploy, rode `pnpm db:push` para gerar e aplicar a migration `lyrics_cache`.
3. Configure `EXPO_PUBLIC_API_BASE_URL` no ambiente de build do app com a URL HTTPS pública desse mesmo backend (por exemplo, `https://api.seudominio.com`). O loader mapeia `API_BASE_URL`, e se necessário o cliente usa `OAUTH_SERVER_URL` já configurado como fallback. No Web preview hospedado ao lado do servidor, a URL pode ser derivada automaticamente.
4. Reinicie/republique o backend e gere um novo build nativo do app para incluir a URL pública.

O sandbox deste checkpoint não tinha `DATABASE_URL` nem uma URL pública de backend configuradas; por isso a migration é entregue pronta e o código pode ser validado, mas não foi aplicada a um banco nem publicado em um host externo.

## Formato

`GET /api/lyrics?title=...&artist=...&album=...&duration=...`

Retorno com letras:

```json
{
  "lines": [{ "time": 1, "text": "..." }],
  "plainText": "...",
  "syncedText": "[00:01.00]...",
  "synced": true,
  "provider": "LRCLIB"
}
```

`lines` usa LRC se existe sincronização; senão contém linhas com `time: -1` para a versão simples.
