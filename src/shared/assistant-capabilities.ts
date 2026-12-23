/**
 * O que o assistente faz, para o painel "O que ele faz". Cada grupo lista as
 * ferramentas que o modelo recebe; um teste confere que a lista e as
 * ferramentas reais andam juntas (nenhuma ferramenta sem grupo, nenhum grupo
 * com ferramenta que não existe).
 */

/** De que depende o grupo estar ligado. */
export type CapabilityNeed = 'always' | 'repos' | 'claudeCode' | 'projects'

export interface CapabilityGroup {
  id: string
  title: string
  /** O alcance em poucas palavras: "lê e altera", "só leitura"… */
  access: string
  needs: CapabilityNeed
  /** O que ele faz, em frases curtas. */
  items: string[]
  /** Perguntas prontas (um clique põe na caixa de texto). */
  examples: string[]
  tools: string[]
}

export const CAPABILITY_GROUPS: CapabilityGroup[] = [
  {
    id: 'biblioteca',
    access: 'lê, cria, edita e apaga',
    title: 'Arquivos da biblioteca',
    needs: 'always',
    items: [
      'Procura e lê notas, Wiki, Docs, código salvo, diagramas e XML.',
      'Propõe criar, editar, mover e apagar arquivos: cada mudança vira um cartão com o antes e depois, e só acontece no seu clique.',
      'Guarda a versão anterior antes de sobrescrever um arquivo, e dá para desfazer pelo cartão.',
    ],
    examples: [
      'Quais notas falam de deploy?',
      'Resuma o ADR mais recente da pasta Docs',
      'Crie uma nota com as pendências que aparecem nas minhas notas desta semana',
    ],
    tools: [
      'listar_pasta',
      'ler_arquivo',
      'buscar_texto',
      'criar_arquivo',
      'editar_trecho',
      'substituir_arquivo',
      'criar_pasta',
      'mover',
      'apagar',
    ],
  },
  {
    id: 'horas',
    access: 'lê e lança',
    title: 'Horas',
    needs: 'always',
    items: [
      'Mostra os projetos e os lançamentos de um mês.',
      'Acha os dias úteis do mês sem lançamento (pula feriados nacionais).',
      'Monta os lançamentos a partir dos seus commits e conversas do Claude Code, num cartão que você grava com um clique.',
      'Edita e exclui lançamentos quando você pede.',
    ],
    examples: [
      'Quais dias deste mês ainda estão sem lançamento?',
      'Monte os lançamentos deste mês do projeto Acme',
      'Quantas horas lancei no mês passado?',
    ],
    tools: [
      'horas_resumo',
      'horas_dias_sem_lancamento',
      'horas_levantar_atividade',
      'horas_adicionar',
      'horas_adicionar_dias',
      'horas_editar',
      'horas_excluir',
    ],
  },
  {
    id: 'propostas',
    access: 'lê e cria rascunho',
    title: 'Propostas',
    needs: 'always',
    items: [
      'Lista as propostas com valores e alertas (sem resposta, perto de vencer, vencida).',
      'Compara as horas estimadas de uma proposta aprovada com as lançadas nas Horas.',
      'Propõe um rascunho novo num cartão com título, cliente e etapas.',
    ],
    examples: [
      'Alguma proposta enviada está sem resposta ou vencendo?',
      'Como estão as horas das propostas aprovadas?',
      'Monte um rascunho de proposta a partir da nota Reunião com o cliente',
    ],
    tools: ['propostas_resumo', 'propostas_horas_realizadas', 'propostas_criar_rascunho'],
  },
  {
    id: 'snippets-tarefas',
    access: 'lê e propõe',
    title: 'Snippets e tarefas',
    needs: 'always',
    items: [
      'Lista, cria, edita e apaga os seus snippets (aba Snippets do Código).',
      'Lista, cria e conclui tarefas do Foco, com #tags e prioridade.',
    ],
    examples: [
      'Salve como snippet: git log --oneline --graph -20',
      'Crie uma tarefa para revisar o PR do SQL #trabalho !alta',
      'Quais tarefas abertas eu tenho?',
    ],
    tools: [
      'snippets_listar',
      'snippets_criar',
      'snippets_editar',
      'snippets_apagar',
      'tarefas_listar',
      'tarefas_criar',
      'tarefas_concluir',
    ],
  },
  {
    id: 'projetos',
    access: 'só leitura',
    title: 'Repositórios da tela de Projetos',
    needs: 'projects',
    items: [
      'Mostra o estado do git de todos: alterações sem commit, commits para enviar ou puxar, repositórios parados.',
      'Faz o standup: o que você fez desde o último dia útil e o que está em andamento.',
    ],
    examples: ['Faça meu standup de hoje', 'Algum repositório está com alteração sem commit?'],
    tools: ['projetos_estado', 'projetos_standup'],
  },
  {
    id: 'repos',
    access: 'só leitura',
    title: 'Repositórios autorizados (leitura)',
    needs: 'repos',
    items: [
      'Lê arquivos e busca texto nos repositórios que você autorizou nos Ajustes do assistente.',
      'Lista os seus commits num período.',
    ],
    examples: ['Onde o cálculo de glosa é feito no código?', 'Quais commits eu fiz na semana passada?'],
    tools: ['repo_listar_pasta', 'repo_ler_arquivo', 'repo_buscar_texto', 'repo_commits'],
  },
  {
    id: 'claude-code',
    access: 'só leitura',
    title: 'Histórico do Claude Code (leitura)',
    needs: 'claudeCode',
    items: ['Lista e lê as suas conversas com o Claude Code, para saber o que foi feito em cada dia.'],
    examples: ['O que eu pedi ao Claude Code ontem?'],
    tools: ['claude_code_sessoes', 'claude_code_ler_sessao'],
  },
]

/** Ferramenta interna, sem grupo: o modelo avisa que o pedido está fora do alcance. */
export const OUT_OF_SCOPE_TOOL = 'fora_do_alcance'

/** Ferramenta interna, sem grupo: pergunta com opções (botões). */
export const ASK_TOOL = 'perguntar'

export interface CapabilityLimit {
  text: string
  /** Onde no app o usuário faz isso, se der: nome da tela e id da ferramenta. */
  where?: string
  tool?: string
}

/** O que ele não faz, de propósito. */
export const CAPABILITY_LIMITS: CapabilityLimit[] = [
  { text: 'Alterar qualquer coisa fora da biblioteca (repositórios e Claude Code são só leitura).' },
  { text: 'Rodar comandos, fazer commit, pull ou push.', where: 'Projetos', tool: 'projects' },
  {
    text: 'Enviar requisições ou ler os ambientes do HTTP (os arquivos .http ele lê e propõe).',
    where: 'HTTP',
    tool: 'http',
  },
  { text: 'Consultar bancos de dados (o agente SQL faz isso, na tela SQL).', where: 'SQL', tool: 'sql' },
  { text: 'Ler os seus e-mails.', where: 'E-mail', tool: 'email' },
  { text: 'Ler o mapa de Acessos.', where: 'Projetos → Acessos', tool: 'projects' },
  { text: 'Alterar, enviar ou aprovar uma proposta existente.', where: 'Propostas', tool: 'proposals' },
  { text: 'Ler .env, chaves, senhas ou o que estiver na lista "Nunca ler".' },
  { text: 'Acessar a internet.' },
  { text: 'Gerar PDF, mexer no timer do Foco ou nos Ajustes.' },
]

export interface CapabilityContext {
  repos: number
  claudeCode: boolean
  projects: number
}

/** O grupo está ligado agora? Se não, o que falta para ligar. */
export function capabilityState(
  group: CapabilityGroup,
  ctx: CapabilityContext,
): { on: boolean; hint: string } {
  switch (group.needs) {
    case 'repos':
      return { on: ctx.repos > 0, hint: 'Autorize um repositório em Ajustes → Assistente.' }
    case 'claudeCode':
      return { on: ctx.claudeCode, hint: 'Ligue "Histórico do Claude Code" em Ajustes → Assistente.' }
    case 'projects':
      return { on: ctx.projects > 0, hint: 'Adicione uma pasta na tela de Projetos.' }
    default:
      return { on: true, hint: '' }
  }
}
