# Rodada 5 — painel da direita junto ao tracinho central

Pedido: na paisagem, mover o painel da direita (cabeçalho + letras/playlist) quase até a borda
direita do tracinho de arraste, sem encostar nele.

## Medidas da captura enviada (2400 x 1080 px, densidade ≈ 2,105 → janela ≈ 1140 x 513 dp)

| Elemento | Pixels | dp |
| --- | --- | --- |
| Borda esquerda da tela | 0 | 0 |
| Borda esquerda do tracinho | 1160 | ≈ 551 |
| Centro do tracinho (centro da tela) | 1200 | ≈ 570 |
| Borda direita do tracinho | 1239 | ≈ 589 |
| Distância do centro do tracinho à borda esquerda | 1200 | ≈ 570 |
| Distância da borda esquerda do tracinho à borda esquerda | 1160 | ≈ 551 |
| Capa (largura) | 142 – 589 | ≈ 67 – 280 (213 dp) |
| Barra de progresso | 154 – 595 | ≈ 73 – 283 |
| Painel da direita (antes) | começa em ≈ 1142 | ≈ 543 |

## O que mudou

- `lib/player-layout.ts`
  - Nova constante `PLAYER_DRAG_HANDLE_WIDTH = 38` (largura do tracinho).
  - `MIN_LANDSCAPE_PANEL_WIDTH = 250` e `panelGap = 10 * scale`.
  - `panelLeft = round(max(contentLeft + 150, min(panelRight - 250, width / 2 + 19 + panelGap)))`.
  - `panelWidth = panelRight - panelLeft` (o painel ocupa o resto da metade direita).
- `app/(tabs)/index.tsx`
  - O tracinho passa a usar `PLAYER_DRAG_HANDLE_WIDTH`.
  - `landscapePanelWidth` = largura real do painel; as barras dos 3 pontinhos ganham
    `marginRight: desktopPanelRight` para terminar exatamente em `panelRight`.
  - `FolderSelectionSheet` agora recebe `landscape={isLandscape}` (faltava) e a largura do painel.
- `components/folder-selection-sheet.tsx`
  - Nova prop `landscapePanelWidth`; na paisagem a barra usa a mesma largura e o mesmo recuo
    direito do painel de letras/playlist.
- `app.config.ts`: versão 1.1.7 / versionCode 11.
- `tests/player-layout.test.ts`: novo teste “starts the landscape panel right beside the centre
  drag handle” e asserção de respiro ≤ 16 dp nos três tamanhos de janela.

## Resultado

Em 1140 x 513 dp o painel começa em ≈ 600 dp (tracinho termina em 589 dp → respiro de ≈ 11 dp) e
termina em ≈ 1115 dp. Em janelas estreitas o painel recua só o necessário para manter 250 dp úteis.
