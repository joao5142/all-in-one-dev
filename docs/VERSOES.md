# Versões e atualização automática

O app instalado procura versões novas nas [Releases do GitHub](https://github.com/joao5142/all-in-one-dev/releases), baixa em segundo plano e troca o programa quando você reinicia. Seus dados e a biblioteca não mudam: eles ficam fora da pasta do programa (veja "Onde ficam os seus dados" no README).

## Quem se atualiza sozinho

| Instalação                    | Atualiza sozinho?                                     |
| ----------------------------- | ----------------------------------------------------- |
| Windows, instalador (`Setup`) | Sim                                                   |
| Windows, versão portátil      | Não: baixe o `.exe` novo                              |
| Linux, AppImage               | Sim                                                   |
| Linux, `.deb`                 | Não: instale o `.deb` novo                            |
| macOS                         | Só depois de o app ser assinado e notarizado (abaixo) |
| Rodando do código             | Não: `git pull` e `npm ci`                            |

Em **Ajustes → Atualizações** aparece a versão instalada e o que está acontecendo. Dá para desligar a busca automática; com ela desligada, o app só fala com o GitHub quando você clica em **Procurar agora**.

## Publicar uma versão

1. Num PR, suba o `version` do `package.json` (ex.: `1.0.0` → `1.1.0`) e rode `npm install --package-lock-only` para o lock acompanhar. Título do PR: `chore(release): 1.1.0`.
2. Depois do merge, crie a tag no commit da `main`:

   ```bash
   git checkout main
   git pull
   git tag v1.1.0
   git push origin v1.1.0
   ```

3. O workflow **Release** (`.github/workflows/release.yml`) confere que a tag está na `main` e bate com o `package.json`, cria uma Release **em rascunho** com as notas montadas a partir dos títulos dos PRs e, em Windows, Linux e macOS, roda o `npm audit`, gera os instaladores e anexa ao rascunho. Leva uns 15 minutos; acompanhe na aba **Actions**.
4. No GitHub, em **Releases**, abra o rascunho, revise as notas e os arquivos e clique em **Publish release**. Só a partir daí o app instalado enxerga a versão nova.

Se algo der errado no meio, apague o rascunho e a tag (`git push --delete origin v1.1.0`), corrija por PR e comece de novo.

Regra de numeração ([SemVer](https://semver.org/lang/pt-BR/)): correção sobe o último número (`1.1.1`), função nova sobe o do meio (`1.2.0`), mudança que quebra algo sobe o primeiro (`2.0.0`). Os títulos dos PRs (`fix:`, `feat:`, `feat!:`) já dizem qual.

## Segurança das atualizações

- **De onde vem:** só da Release deste repositório, por HTTPS. O endereço está no `electron-builder.yml` e vai junto do app; a tela não consegue trocá-lo.
- **Arquivo conferido:** cada Release traz um `latest.yml` com o SHA-512 do instalador. Arquivo diferente é descartado.
- **Nada de voltar versão nem de pré-lançamento:** o app nunca instala uma versão mais velha nem uma marcada como pré-lançamento.
- **Rascunho primeiro:** o workflow nunca publica sozinho. Uma tag criada por engano não chega a ninguém.
- **Só código da `main`:** o workflow recusa tag fora da `main` (que só recebe PRs com o CI verde).
- **Permissão mínima:** só o job de release pode escrever, e só nas Releases. O CI dos PRs continua só com leitura.

O que falta para fechar a última porta: **assinatura de código**. Sem ela, o SHA-512 prova que o arquivo chegou inteiro, mas não que foi você quem publicou. Quem tomasse a sua conta do GitHub conseguiria publicar uma "versão". Por isso vale proteger a conta com chave de segurança ou app autenticador, e criar uma regra para tags em **Settings → Rules → Rulesets** (alvo: tags `v*`, só você pode criar).

## Ligar a assinatura (quando houver certificado)

### Windows

1. Compre um certificado de assinatura de código (OV ou EV) ou use o Azure Trusted Signing.
2. Exporte o certificado como `.pfx`, converta para base64 e crie os segredos do repositório em **Settings → Secrets and variables → Actions**:
   - `WIN_CSC_LINK`: o conteúdo base64 do `.pfx`
   - `WIN_CSC_KEY_PASSWORD`: a senha do `.pfx`
3. No `electron-builder.yml`, descomente `signtoolOptions.publisherName` com o nome exato do certificado. A partir dessa versão, o app só aceita atualização assinada pelo mesmo publicador, e o SmartScreen para de avisar com o tempo.

### macOS

1. Entre no Apple Developer Program e gere um certificado **Developer ID Application**.
2. Crie os segredos `MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` e `APPLE_TEAM_ID`.
3. Em `src/main/updater.ts`, troque `macSigned: false` por `true`.

O workflow já passa esses segredos ao electron-builder; enquanto eles não existem, os instaladores saem sem assinatura, como hoje.
