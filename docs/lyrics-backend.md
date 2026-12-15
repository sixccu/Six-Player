# Letras: LRCLIB direto no app + cache local

## Como funciona agora

O app **fala direto com o LRCLIB** e guarda as letras no próprio dispositivo. O backend `GET /api/lyrics` deixou de ser o caminho principal e passou a ser apenas uma reserva opcional.

Ordem de resolução em `loadLyricsForTrack(track)` (`lib/lyrics.ts`):

1. **Memória** (`Map`): acerto imediato enquanto o processo do app estiver vivo.
2. **AsyncStorage** (`lib/lyrics-cache.ts`): entrada persistida e ainda dentro do TTL.
3. **LRCLIB direto** (`lib/lrclib.ts`).
4. **Proxy do app** (`GET /api/lyrics`), somente se a chamada direta falhar e `EXPO_PUBLIC_API_BASE_URL` estiver configurado.

Buscas simultâneas da mesma faixa são coalescidas (in-flight map), então abrir o player duas vezes seguidas gera uma única requisição.

## Cliente LRCLIB (`lib/lrclib.ts`)

- `GET https://lrclib.net/api/get?track_name=...&artist_name=...&album_name=...&duration=...`
  - `duration` vai em segundos inteiros (`Math.round`); álbum e duração só entram quando conhecidos.
  - Se não houver artista confiável, o passo é pulado e o app vai direto à busca.
- Se `/api/get` responder **404** (ou devolver metadados divergentes), tenta `GET https://lrclib.net/api/search?track_name=...&artist_name=...` e escolhe o melhor item:
  - descarta incompatibilidade explícita de título/artista, comparando sem acentos, caixa ou pontuação;
  - prefere título e artista exatos, depois letra sincronizada e menor diferença de duração;
  - itens com diferença acima de ~5 s são descartados; sem candidato adequado, o resultado é `null` ("não encontrado").
- Cabeçalhos obrigatórios em toda requisição:
  - `User-Agent: SixPlayer/1.1.0 (https://github.com/sixccu/Six-Player)`
  - `Lrclib-Client: SixPlayer/1.1.0`
  - `Accept: application/json`
- **Fila sequencial**: no máximo uma requisição ao LRCLIB por vez, com intervalo mínimo de 1000 ms entre chamadas, para respeitar o rate limit do serviço.
- **Timeout** de 12 s por requisição (`AbortController`).
- **Erros**: 429 (respeitando `Retry-After`) e 5xx viram `LrclibError` com mensagem amigável e **nunca** são gravados como "não encontrado". Se houver backend configurado, o app tenta o proxy; se não, a mensagem do erro aparece no player.

## Cache local (`lib/lyrics-cache.ts`)

- Memória + AsyncStorage, versão de formato `v6` e prefixo próprio (`one.lyrics.lrclib.v6.`).
- O cache antigo `one.lyrics.server.v5.` é removido na primeira manutenção.

| Conteúdo | TTL | Motivo |
| --- | --- | --- |
| Letra sincronizada (`synced: true`) | **30 dias** | LRC é estável; evita bater na API a cada abertura |
| Letra só simples (`plainLyrics`) | **7 dias** | Sem timestamps o conteúdo envelhece mais rápido |
| "Não encontrado" (`null`) | **12 horas** | Não repete buscas inúteis, mas reavalia em meio dia |

- Ao expirar, a entrada é apagada e a busca é refeita.
- O cache negativo é gravado no mesmo formato (`result: null`).
- Limite de **400 entradas**; ao ultrapassar, as mais antigas são podadas do AsyncStorage.
- Toda leitura revalida o formato (`isLyricsResult`) e refaz o parse do LRC (`parseLrc`), preservando os tempos de palavra do Enhanced LRC.

## API pública de `lib/lyrics.ts`

- `loadLyricsForTrack(track, { bypassCache?: boolean })` — o segundo parâmetro é opcional; `bypassCache: true` ignora memória e AsyncStorage e busca de novo (útil para um botão "Tentar novamente" que force nova consulta mesmo em cache negativo).
- `clearLyricsCache()` — limpa a memória, as buscas em andamento e a fila/cooldown do LRCLIB; o cache persistido continua válido.
- Reexporta `getActiveLyricIndex`, `getActiveLyricWordIndex`, `getLyricProgress`, `getNextLyricTimestamp`, `getLyricKaraokeSegments`, `parseLrc`, `parsePlainLyrics` e os tipos `LyricsResult`, `LyricsTrack`, `LyricsLine`, `LyricsWord`, `LyricKaraokeSegment` — nada muda para `app/(tabs)/index.tsx` e `components/player-lyrics.tsx`.

Formato de `LyricsResult` (igual ao de antes):

```json
{
  "lines": [{ "time": 1, "text": "..." }],
  "plainText": "...",
  "syncedText": "[00:01.00]...",
  "synced": true,
  "provider": "LRCLIB"
}
```

`lines` usa LRC quando existe sincronização; senão contém linhas com `time: -1`.

## Backend de reserva (opcional)

O endpoint `GET /api/lyrics?title=...&artist=...&album=...&duration=...` continua existindo em `server/lyrics.ts` e mantém o cache MySQL `lyrics_cache`:

- letras encontradas ficam no MySQL sem expiração automática, além do cache em memória do processo;
- faixas sem resultado são cacheadas por seis horas no servidor;
- sem `DATABASE_URL`, o endpoint responde `503`.

Ele só é chamado pelo app quando a consulta direta ao LRCLIB falha e `EXPO_PUBLIC_API_BASE_URL` está configurada. Sem essa variável, o app funciona normalmente falando direto com o LRCLIB.

## Testes

- `tests/lrclib.test.ts` — cliente direto: cabeçalhos, parâmetros, 404 → busca, tolerância de duração, 429/5xx, fila com 1 s entre chamadas.
- `tests/lrclib-cache.test.ts` — TTLs, cache negativo, entradas corrompidas/antigas, remoção do cache legado e poda em 400 entradas.
- `tests/lyrics-provider.test.ts` — fluxo completo com `fetch` mockado: busca direta, cache válido sem nova chamada, TTL por tipo, 429 não cacheado, reserva via proxy, deduplicação e `bypassCache`.
- `tests/lyrics-server.test.ts` — cache durável do backend (inalterado).
