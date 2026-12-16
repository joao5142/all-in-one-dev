/** Modelos para começar um diagrama Mermaid. Cada um vira um arquivo .mmd novo. */
export interface MermaidTemplate {
  id: string
  label: string
  file: string
  code: string
}

export const MERMAID_TEMPLATES: MermaidTemplate[] = [
  {
    id: 'sequence',
    label: 'Sequência',
    file: 'sequencia',
    code: `sequenceDiagram
  autonumber
  actor U as Usuário
  participant G as Gateway
  participant B as Backend
  participant DB as Banco

  rect rgba(139, 152, 255, 0.10)
    Note over U,DB: Login
    U->>G: POST /login
    G->>B: Valida credenciais
    B->>DB: Busca usuário
    DB-->>B: Usuário
    alt Senha correta
      B-->>G: Token JWT
      G-->>U: 200 + token
    else Senha errada
      B-->>G: Erro
      G-->>U: 401
    end
  end
`,
  },
  {
    id: 'flowchart',
    label: 'Fluxograma',
    file: 'fluxo',
    code: `flowchart TD
  A([Início]) --> B[Recebe documento]
  B --> C{Já existe?}
  C -- Sim --> D[Ignora]
  C -- Não --> E[Processa com IA]
  E --> F{Deu certo?}
  F -- Sim --> G[(Salva no banco)]
  F -- Não --> H[Marca como falha]
  D --> Z([Fim])
  G --> Z
  H --> Z
`,
  },
  {
    id: 'class',
    label: 'Classes (UML)',
    file: 'classes',
    code: `classDiagram
  class Cooperado {
    +String id
    +String nome
    +String cpf
    +ativar()
  }
  class Guia {
    +String numero
    +Date data
    +Decimal valor
    +glosar(motivo)
  }
  class Convenio {
    +String codigo
    +String nome
  }
  Cooperado "1" --> "*" Guia : emite
  Guia "*" --> "1" Convenio : faturada para
`,
  },
  {
    id: 'state',
    label: 'Estados',
    file: 'estados',
    code: `stateDiagram-v2
  [*] --> Recebido
  Recebido --> Processando : inicia
  Processando --> Processado : sucesso
  Processando --> Falhou : erro
  Falhou --> Processando : tentar de novo
  Processado --> [*]
`,
  },
  {
    id: 'activity',
    label: 'Atividades',
    file: 'atividades',
    code: `%% Diagrama de atividades: fluxograma com raias (subgraph) por responsável.
flowchart LR
  subgraph Cliente
    A((●)) --> B[Envia pedido]
  end
  subgraph Sistema
    B --> C{Estoque?}
    C -- tem --> D[Reserva itens]
    C -- falta --> E[Avisa cliente]
  end
  subgraph Financeiro
    D --> F[Cobra]
    F --> G((◉))
  end
  E --> G
`,
  },
  {
    id: 'er',
    label: 'ER',
    file: 'entidades',
    code: `erDiagram
  COOPERADO ||--o{ GUIA : emite
  CONVENIO ||--o{ GUIA : recebe
  GUIA ||--|{ ITEM : contem
  COOPERADO {
    uuid id PK
    string nome
    string cpf
  }
  GUIA {
    uuid id PK
    uuid cooperado_id FK
    date data
    decimal valor
  }
`,
  },
  {
    id: 'gantt',
    label: 'Gantt',
    file: 'cronograma',
    code: `gantt
  title Entrega do módulo de guias
  dateFormat YYYY-MM-DD
  axisFormat %d/%m
  section Backend
    API de guias        :a1, 2026-12-01, 6d
    Processador de PDF  :a2, after a1, 5d
  section Frontend
    Tela de guias       :b1, 2026-12-04, 6d
    Testes              :crit, b2, after a2, 3d
`,
  },
  {
    id: 'mindmap',
    label: 'Mapa mental',
    file: 'mapa-mental',
    code: `mindmap
  root((Arquitetura))
    Backend
      APIs
      Filas
      Banco
    Frontend
      Portal
      App mobile
    Infra
      AWS
      CI/CD
`,
  },
]
