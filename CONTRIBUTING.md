# Como contribuir

Toda ajuda vale: contar um erro, sugerir uma melhoria, corrigir um texto ou mandar código. Este guia leva do zero até o pull request aceito, mesmo que seja a sua primeira contribuição em um projeto aberto.

- **Achou um erro ou tem uma ideia?** [Abra uma issue](https://github.com/joao5142/all-in-one-dev/issues/new/choose) no repositório original, não no seu fork. Basta uma conta no GitHub: não precisa de fork nem de saber programar.
- **Tem uma dúvida?** Pergunte nas [Discussions](https://github.com/joao5142/all-in-one-dev/discussions).
- **Achou uma falha de segurança?** Não abra issue: siga o [SECURITY.md](SECURITY.md).
- **Quer mandar código?** Siga os passos abaixo.

## Resumo para quem já conhece o caminho

```bash
# 1. faça o fork no GitHub e clone o SEU fork
git clone https://github.com/SEU-USUARIO/all-in-one-dev.git
cd all-in-one-dev
npm ci
git checkout -b fix/nome-curto

# 2. mude o código, depois confira
npm run format
npm run check:ci
npm run e2e            # só se mexeu em tela

# 3. envie e abra o pull request
git commit -am "fix(wiki): nota abrindo vazia"
git push -u origin fix/nome-curto
```

## 1. O que instalar

| O quê                         | Versão                                 | Como conferir   |
| ----------------------------- | -------------------------------------- | --------------- |
| [Git](https://git-scm.com)    | qualquer recente                       | `git --version` |
| [Node.js](https://nodejs.org) | 24 (recomendado) ou 22.13 em diante    | `node -v`       |
| npm                           | 11.10 em diante (vem junto com o Node) | `npm -v`        |

Se o `npm -v` mostrar menos que 11.10, atualize com `npm install -g npm@11`. Versões mais antigas ignoram uma regra de segurança do projeto (veja [Dependências](#dependências)).

Não é preciso Python, Visual Studio Build Tools nem Xcode: o projeto não tem módulo nativo para compilar. Você também precisa de uma conta no [GitHub](https://github.com).

## 2. Faça o fork e clone

Só o mantenedor grava no repositório original, e a `main` é protegida. Por isso você trabalha numa cópia sua, o **fork**, e manda a mudança de volta por pull request.

1. Abra [github.com/joao5142/all-in-one-dev](https://github.com/joao5142/all-in-one-dev) e clique em **Fork**, no alto à direita. O GitHub cria `SEU-USUARIO/all-in-one-dev`.
2. Clone o **seu** fork (troque `SEU-USUARIO`) e ligue o repositório original com o nome `upstream`, para buscar as novidades depois:

```bash
git clone https://github.com/SEU-USUARIO/all-in-one-dev.git
cd all-in-one-dev
git remote add upstream https://github.com/joao5142/all-in-one-dev.git
```

## 3. Rode o app

```bash
npm ci                    # instala exatamente as versões do package-lock.json
cp .env.example .env      # no Windows (PowerShell): Copy-Item .env.example .env
npm run dev               # abre o app e recarrega a cada mudança no código
```

Na primeira vez, o app pergunta qual pasta usar como biblioteca. A chave do OpenRouter no `.env` é opcional: sem ela, só o Assistente e o agente SQL ficam desligados.

Se o app abriu, o ambiente está pronto.

## 4. Crie um branch

Um branch por assunto, saindo da `main` atualizada. O nome segue `tipo/descricao-curta`:

```bash
git checkout main
git pull upstream main
git checkout -b fix/nota-abrindo-vazia
```

| Tipo       | Quando usar                                |
| ---------- | ------------------------------------------ |
| `feat`     | função nova                                |
| `fix`      | correção de erro                           |
| `docs`     | só documentação                            |
| `refactor` | reorganizar código sem mudar o que ele faz |
| `test`     | só testes                                  |
| `chore`    | manutenção (dependências, configuração)    |

## 5. Faça a mudança

- **Onde fica cada coisa:** veja [Estrutura do código](README.md#estrutura-do-código) no README. Cada ferramenta tem a sua pasta em `src/renderer/src/features/`.
- **Ferramenta nova:** o passo a passo está em [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#como-adicionar-uma-ferramenta).
- **Testes:** todo comportamento novo ganha um teste de unidade ao lado do arquivo (`horas.ts` → `horas.test.ts`). Uma tela nova ganha também um teste em `e2e/` (veja [e2e/README.md](e2e/README.md)).
- **Textos da interface:** em português, diretos e sem jargão.
- **Mudança pequena:** um pull request resolve um assunto. Se a ideia for grande, abra antes uma issue no repositório original (`joao5142/all-in-one-dev`) para combinar o caminho e não perder trabalho.

## 6. Confira antes de enviar

```bash
npm run format        # arruma a formatação (Prettier)
npm run check:ci      # o mesmo que o GitHub confere: auditoria, tipos, lint, testes, formatação e build
npm run e2e           # só se mexeu em tela: abre o app de verdade e testa (Linux sem tela: xvfb-run -a npm run e2e)
```

O `npm run check:ci` leva cerca de dois minutos. Enquanto trabalha, use o `npm run check` (tipos, lint e testes), que é mais rápido, ou o `npm run test:watch`, que roda de novo os testes a cada arquivo salvo.

### Se algo falhar

| O que aparece                                 | O que fazer                                                                                                                                                                                |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Code style issues found` (formatação)        | Rode `npm run format` e inclua o resultado no commit. No Windows, se ele acusar quase todos os arquivos, são as quebras de linha: o mesmo comando resolve.                                 |
| Erro de lint `no-restricted-imports`          | Você atravessou uma fronteira, por exemplo a interface usando Node ou uma ferramenta importando arquivo interno de outra. As regras estão em [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). |
| `npm install <pacote>` com `ETARGET`          | O pacote foi publicado há menos de 7 dias. Use a versão anterior ou espere; não desligue a regra.                                                                                          |
| `npm run audit` aponta vulnerabilidade        | Se veio de um pacote que você adicionou, troque a versão. Se já existia, avise no pull request.                                                                                            |
| `npm run e2e` imprime `PULADO` no teste `sql` | É esperado: ele só roda com MySQL e PostgreSQL configurados.                                                                                                                               |
| `npm run e2e` falha num teste                 | As capturas de tela do momento da falha ficam em `e2e/out/<teste>/`.                                                                                                                       |

## 7. Faça o commit e envie

A mensagem segue o [Conventional Commits](https://www.conventionalcommits.org/pt-br/): `tipo(escopo): o que muda`, em português e no imperativo. O escopo é a ferramenta ou a área (`sql`, `wiki`, `horas`, `deps`).

```bash
git add -A
git commit -m "fix(wiki): nota abrindo vazia"
git push -u origin fix/nota-abrindo-vazia
```

Outros exemplos: `feat(sql): exportar resultado em Excel`, `docs: explicar o backup`, `chore(deps): atualizar o Electron`.

Confira com `git status` antes do commit. O `.env` já fica fora do git; nunca inclua chave, senha nem dado real de cliente em código, teste ou captura de tela.

## 8. Abra o pull request

1. Depois do `git push`, abra o seu fork no GitHub. Aparece um aviso amarelo com o botão **Compare & pull request**: clique nele.
2. Confira o destino: **base** `joao5142/all-in-one-dev`, branch `main`; **compare** o seu branch.
3. **Título:** no mesmo formato do commit, por exemplo `fix(wiki): nota abrindo vazia`.
4. **Descrição:** já abre com um modelo. Preencha o que muda, por quê e como testou, e marque os itens de segurança. Se mudou alguma tela, cole capturas de antes e depois. Se o pull request resolve uma issue, escreva `Fecha #123` (o número dela) para o GitHub ligar os dois e fechá-la no merge.
5. Deixe marcado **Allow edits by maintainers** e clique em **Create pull request**.

## 9. O que acontece depois

- **O GitHub confere sozinho.** Rodam "Tipos, lint, testes e auditoria", "Testes de ponta a ponta" e a análise de segurança (CodeQL). Na sua primeira contribuição, o GitHub pode esperar o mantenedor liberar essa execução: é normal ficar um tempo em "aguardando".
- **Algo ficou vermelho?** Clique em **Details** ao lado do item para ler o erro, corrija no seu computador, faça outro commit e outro `git push` no mesmo branch. O pull request se atualiza sozinho; não abra outro.
- **Revisão.** O pull request precisa de uma aprovação do mantenedor. Se ele pedir mudanças, o caminho é o mesmo: novo commit no mesmo branch.
- **Merge.** Quem faz é o mantenedor. Depois disso, pode apagar o branch.

## 10. Mantenha o seu fork em dia

Antes de começar outra mudança, ou se o GitHub avisar que o seu branch está desatualizado:

```bash
git checkout main
git pull upstream main        # traz o que entrou no projeto
git push origin main          # atualiza o seu fork

git checkout fix/nota-abrindo-vazia
git merge main                # leva as novidades para o branch em que você está trabalhando
```

Se o `git merge` acusar conflito, o Git marca os trechos nos arquivos. Escolha o que fica, salve, e termine com `git add -A` e `git commit`.

## Regras do projeto

### Dependências

As versões ficam exatas no `package.json` (sem `^` nem `~`), e o `.npmrc` só deixa instalar o que foi publicado há pelo menos 7 dias, para dar tempo de um pacote malicioso ser descoberto. Com `npm install <pacote>` ele já entra assim. Explique no pull request por que o pacote novo é necessário.

### Segurança

O app mexe em arquivos, bancos e chaves de quem usa. Uma mudança que dê acesso novo a arquivos, rede, banco ou ao modelo de IA precisa ser explicada no pull request e vir com teste. O que já é protegido, e como, está em [docs/SEGURANCA.md](docs/SEGURANCA.md).

### Licença

O projeto usa a licença [MIT](LICENSE). Ao mandar um pull request, você concorda que a sua contribuição entre sob a mesma licença.
