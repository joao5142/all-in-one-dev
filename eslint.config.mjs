import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import globals from 'globals'
import prettier from 'eslint-config-prettier'

/** Partes do app/ que só o próprio app/ usa (a casca); o resto pode usar a navegação. */
const SHELL_INTERNALS = [
  '@/app/*',
  '!@/app/nav-store',
  '!@/app/menu-store',
  '!@/app/menu-drag',
  '!@/app/MenuDropLine',
  '!@/app/settings-nav',
  '!@/app/tool-context',
  '!@/app/tools',
  '!@/app/tool-types',
]

/** Regras da interface: nada de Electron/Node/processo principal, mais as da camada. */
function rendererLayer(files, extra) {
  return [
    {
      files: [files],
      ignores: ['**/*.test.{ts,tsx}'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['electron', 'electron/*'],
                message: 'A interface fala com o sistema só por window.api (lib/api.ts).',
              },
              {
                group: ['node:*', 'fs', 'path', 'os', 'child_process'],
                message: 'A interface não usa Node: peça ao processo principal por window.api.',
              },
              {
                group: ['**/main/**', '**/preload/**', '**/mcp/**'],
                message: 'A interface não importa o processo principal.',
              },
              ...extra,
            ],
          },
        ],
      },
    },
  ]
}

export default tseslint.config(
  { ignores: ['out', 'dist', 'release', 'node_modules', '**/langkit.js'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.cjs'],
    languageOptions: { globals: globals.node, sourceType: 'commonjs' },
  },
  // Scripts de build e de CI (Node, módulos ES).
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  // Testes de ponta a ponta: Node que abre o app e roda trechos dentro da janela (page.evaluate).
  {
    files: ['e2e/**/*.cjs', 'scripts/screenshots.cjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  // Página do projeto (GitHub Pages): JavaScript puro que roda no navegador.
  {
    files: ['site/**/*.js'],
    languageOptions: { globals: globals.browser, sourceType: 'script' },
  },
  {
    files: ['src/main/**/*.ts', 'src/preload/**/*.ts', 'src/mcp/**/*.ts', '*.config.ts'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      // As duas regras clássicas dos hooks. As novas do plugin 7 (set-state-in-effect,
      // refs, purity…) são para quem usa o React Compiler, que este app não usa.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  // ---------- Fronteiras entre as camadas (docs/ARCHITECTURE.md) ----------
  // shared/: lógica pura, usada pelo processo principal, pela interface e pelo MCP.
  {
    files: ['src/shared/**/*.ts'],
    ignores: ['src/shared/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['electron', 'electron/*'], message: 'shared/ é puro: nada de Electron.' },
            {
              group: ['node:*', 'fs', 'path', 'os', 'child_process'],
              message: 'shared/ é puro: nada de Node.',
            },
            { group: ['react', 'react-dom', 'zustand'], message: 'shared/ não conhece a interface.' },
            {
              group: ['@/*', '@shared/*', '../main/*', '../renderer/*', '../preload/*', '../mcp/*'],
              message: 'shared/ só importa de shared/ (caminho relativo).',
            },
          ],
        },
      ],
    },
  },
  // main/: o processo principal não importa a interface.
  {
    files: ['src/main/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/*', '**/renderer/**', 'react', 'react-dom'],
              message: 'O processo principal não importa a interface.',
            },
          ],
        },
      ],
    },
  },
  // main/services/: regras de negócio testáveis sem abrir janela. Só quem
  // precisa mesmo de Electron (PDF pela janela oculta, caminhos do app) usa.
  {
    files: ['src/main/services/**/*.ts'],
    ignores: [
      'src/main/services/html-pdf.ts',
      'src/main/services/report-pdf.ts',
      'src/main/services/app-env.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['electron', 'electron/*'],
              message:
                'Serviços não dependem do Electron: receba o que precisar por parâmetro (veja ipc/register-*.ts).',
            },
            {
              group: ['@/*', '**/renderer/**', 'react', 'react-dom'],
              message: 'O processo principal não importa a interface.',
            },
            {
              group: ['../ipc/*', '../../ipc/*'],
              message: 'Serviços não conhecem o IPC; é o IPC que chama os serviços.',
            },
          ],
        },
      ],
    },
  },
  // mcp/: servidor separado, roda fora do Electron.
  {
    files: ['src/mcp/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['electron', 'electron/*', '@/*', '**/renderer/**', '../main/ipc/*'],
              message: 'O MCP roda fora do Electron e da interface.',
            },
          ],
        },
      ],
    },
  },
  // renderer/: tudo do sistema passa por window.api (lib/api.ts).
  ...rendererLayer('src/renderer/src/**/*.{ts,tsx}', []),
  // lib/ e components/: peças genéricas, sem saber de ferramenta nenhuma.
  ...rendererLayer('src/renderer/src/lib/**/*.{ts,tsx}', [
    {
      group: ['@/app/*', '@/features', '@/features/*', '@/platform/*', '@/components/*'],
      message: 'lib/ é a base: não importa telas, ferramentas nem componentes.',
    },
  ]),
  ...rendererLayer('src/renderer/src/components/**/*.{ts,tsx}', [
    {
      group: ['@/features', '@/features/*', '@/platform/*'],
      message: 'components/ é genérico: não conhece ferramentas nem a biblioteca.',
    },
    {
      group: SHELL_INTERNALS,
      message: 'Do app/ use só a navegação (nav-store, menu-*, settings-nav, tool-context, tools).',
    },
  ]),
  // platform/: serviços do app inteiro (biblioteca de arquivos, aparência).
  ...rendererLayer('src/renderer/src/platform/**/*.{ts,tsx}', [
    { group: ['@/features', '@/features/*'], message: 'platform/ não conhece as ferramentas.' },
    {
      group: SHELL_INTERNALS,
      message: 'Do app/ use só a navegação (nav-store, menu-*, settings-nav, tool-context, tools).',
    },
  ]),
  // features/: cada ferramenta só usa outra pelo index.ts dela (a API pública).
  ...rendererLayer('src/renderer/src/features/**/*.{ts,tsx}', [
    {
      group: ['@/features/*/*', '!@/features/*/manifest'],
      message:
        'Use a API pública da ferramenta: @/features/<nome> (index.ts). Dentro da própria pasta, use caminho relativo.',
    },
    {
      group: SHELL_INTERNALS,
      message: 'Do app/ use só a navegação (nav-store, menu-*, settings-nav, tool-context, tools).',
    },
  ]),
  ...rendererLayer('src/renderer/src/app/**/*.{ts,tsx}', [
    {
      // view.ts: a tela, carregada sob demanda só em app/views.tsx
      group: ['@/features/*/*', '!@/features/*/manifest', '!@/features/*/view'],
      message: 'Use a API pública da ferramenta: @/features/<nome> (index.ts).',
    },
  ]),
  prettier,
)
