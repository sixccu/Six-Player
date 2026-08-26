# Pesquisa sobre patches do pnpm

A documentação consultada em 26/08/2026 confirma que `pnpm patch-commit <path>` gera um arquivo de patch e registra `patchedDependencies`. A documentação também informa que, desde pnpm v11, configurações do campo `pnpm` em `package.json` não são lidas; elas devem ficar em `pnpm-workspace.yaml`. Fontes: https://pnpm.io/9.x/cli/patch-commit, https://pnpm.io/9.x/cli/patch e https://pnpm.io/9.x/package_json.

No ambiente do projeto, o lockfile reconheceu temporariamente `patchedDependencies`, mas a reinstalação não deixou `Command.SHUFFLE` na cópia instalada. Por isso, a implementação deve usar um config plugin persistente para aplicar a alteração nativa durante o prebuild e um fallback JavaScript tipado para o comando `shuffle`, sem depender de `node_modules` modificado manualmente.
