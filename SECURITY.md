# Política de segurança

## Como avisar uma falha

**Não abra uma issue pública.** Use o aviso privado do GitHub:

1. Na página do repositório, abra a aba **Security**.
2. Clique em **Report a vulnerability**.
3. Descreva o problema. Só quem cuida do projeto vê o relato.

Ajuda muito mandar:

- o que dá para fazer com a falha (ex.: "o assistente consegue ler um arquivo fora da biblioteca");
- os passos para reproduzir, com a versão do app e o sistema (Windows, macOS ou Linux);
- um arquivo, prompt ou consulta de exemplo, se houver.

Você recebe uma resposta pelo próprio aviso, com a confirmação do problema, o que vai ser feito e quando a correção sair. Quem avisa de forma responsável recebe o crédito nas notas da versão, se quiser.

Pedimos que você não publique a falha antes da correção sair e não acesse dados de outras pessoas para testar.

## Versões que recebem correção

Só a versão mais recente (a do branch principal e a última versão publicada). Para ficar seguro, atualize para ela.

## O que conta como falha

O app promete algumas garantias, e qualquer forma de quebrá-las é uma falha de segurança:

| Garantia                                                                                            | Exemplo de falha                                                                                               |
| --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| O assistente lê e altera só a pasta da biblioteca (mais as pastas que você liberar só para leitura) | Ler, criar ou apagar um arquivo fora dela, inclusive por atalho, junção ou `..`                                |
| `.env`, chaves, `.git` e a lista "Nunca ler" não chegam ao modelo                                   | Um texto com senha ou token sair sem `[OCULTADO]`                                                              |
| O agente SQL nunca altera dados e não vê colunas mascaradas                                         | Um `UPDATE` passar, ou um CPF/e-mail mascarado aparecer para o modelo                                          |
| Produção só altera depois de destravar e confirmar                                                  | Uma alteração rodar sem a confirmação                                                                          |
| Senhas dos bancos e segredos do HTTP nunca chegam à tela nem ao disco em texto                      | Achar uma senha em arquivo, log ou na interface                                                                |
| A página não acessa a internet nem roda código de fora                                              | Um Markdown, XML, resposta HTTP ou resposta de modelo que execute script, abra janela ou envie dados para fora |
| Só protocolos criptografados para fora deste computador                                             | Uma conexão sem TLS (ou sem conferir o certificado) para outra máquina                                         |
| Prompt injection não faz o app agir                                                                 | Um arquivo, página ou resultado de consulta que faça o assistente alterar algo sem você pedir                  |

O que cada garantia usa e o teste que a confere estão em [docs/SEGURANCA.md](docs/SEGURANCA.md).

## O que não conta

- O modelo de IA **responder** algo errado ou enganoso. Isso é limite do modelo; vira falha só quando o app **faz** algo que não devia por causa disso.
- Ataques que precisam que a pessoa já controle o computador ou a conta do usuário (ex.: editar a pasta de dados do app).
- Falhas em dependências que não afetam o app. Se afetarem, avise mesmo assim.
- Versões antigas que já têm correção.

## Do nosso lado

- `npm audit` e todos os testes rodam em cada mudança (veja `.github/workflows/ci.yml`). A auditoria passa por `scripts/audit.mjs`: qualquer falha moderada ou pior quebra o CI, exceto as exceções listadas ali, cada uma com o motivo, as versões analisadas e uma data de vencimento.
- As dependências ficam com a versão exata no `package.json` e no `package-lock.json`, e o CI instala com `npm ci`, que não troca nenhuma versão.
- O `.npmrc` só aceita versões publicadas há pelo menos 7 dias (`min-release-age`). É o tempo em que pacotes sequestrados costumam ser descobertos e retirados.
- Nenhuma dependência roda script na instalação: o campo `allowScripts` do `package.json` bloqueia os três pacotes que têm um (`esbuild`, `electron-winstaller` e `core-js`), e o app compila e passa nos testes sem eles. Vale no npm 11.18 ou mais novo.
- O Dependabot abre pedidos de atualização das dependências e das ações do GitHub toda semana, também só com versões de mais de 7 dias. As de segurança chegam assim que saem.
- O app instalado se atualiza pelas Releases do GitHub, com o arquivo conferido e sem voltar versão. Detalhes em [docs/VERSOES.md](docs/VERSOES.md).
- O Electron recebe correções de segurança com frequência; manter a versão em dia faz parte de cada versão do app.
