/**
 * Tipos de documento do Docs (vieram do app Tech Lead Docs).
 * Lista curta, usada pela interface e pelo PDF; os modelos e o guia de cada
 * tipo ficam em `features/docs/data/doc-guide.json` (carregado sob demanda).
 * As cores são as mesmas do PDF original: fundo do selo, texto do selo e destaque.
 */
export interface DocTypeMeta {
  id: string
  /** Sigla do selo (ADR, RFC, PM…). */
  label: string
  name: string
  category: DocCategory
  bg: string
  text: string
  accent: string
}

export const DOC_CATEGORIES = {
  architecture: 'Arquitetura e design',
  product: 'Produto e requisitos',
  operations: 'Operação e SRE',
  project: 'Projeto e engenharia',
  leadership: 'Liderança e estratégia',
  quality: 'Qualidade e processo',
  custom: 'Meus modelos',
} as const
export type DocCategory = keyof typeof DOC_CATEGORIES

// prettier-ignore
export const DOC_TYPES: DocTypeMeta[] = [
  { id: 'RFC', label: 'RFC', name: 'Request for Comments', category: 'architecture', bg: '#dbeafe', text: '#1e40af', accent: '#3b82f6' },
  { id: 'ADR', label: 'ADR', name: 'Architecture Decision Record', category: 'architecture', bg: '#cffafe', text: '#155e75', accent: '#06b6d4' },
  { id: 'TDD', label: 'TDD', name: 'Technical Design Document', category: 'architecture', bg: '#e0f2fe', text: '#075985', accent: '#0ea5e9' },
  { id: 'SPEC', label: 'SPEC', name: 'Tech Specification', category: 'architecture', bg: '#fef3c7', text: '#92400e', accent: '#f59e0b' },
  { id: 'APIDOC', label: 'API', name: 'API Documentation', category: 'architecture', bg: '#e0e7ff', text: '#312e81', accent: '#6366f1' },
  { id: 'REQ', label: 'REQ', name: 'Documento de Requisitos', category: 'product', bg: '#d1fae5', text: '#065f46', accent: '#10b981' },
  { id: 'PRD', label: 'PRD', name: 'Product Requirements Document', category: 'product', bg: '#fce7f3', text: '#9f1239', accent: '#ec4899' },
  { id: 'ONEPAGER', label: '1P', name: 'One-Pager', category: 'product', bg: '#f1f5f9', text: '#334155', accent: '#94a3b8' },
  { id: 'ROADMAP', label: 'RM', name: 'Roadmap Técnico', category: 'product', bg: '#ccfbf1', text: '#134e4a', accent: '#14b8a6' },
  { id: 'POSTMORTEM', label: 'PM', name: 'Postmortem', category: 'operations', bg: '#fee2e2', text: '#991b1b', accent: '#ef4444' },
  { id: 'RUNBOOK', label: 'RB', name: 'Runbook', category: 'operations', bg: '#ffedd5', text: '#9a3412', accent: '#f97316' },
  { id: 'SLA', label: 'SLA', name: 'SLA / SLO / SLI', category: 'operations', bg: '#ecfccb', text: '#3f6212', accent: '#84cc16' },
  { id: 'THREATMODEL', label: 'SEC', name: 'Threat Model', category: 'operations', bg: '#fee2e2', text: '#7f1d1d', accent: '#dc2626' },
  { id: 'MIGRATION', label: 'MIG', name: 'Plano de Migração', category: 'project', bg: '#f3e8ff', text: '#6b21a8', accent: '#a855f7' },
  { id: 'SOW', label: 'SOW', name: 'Statement of Work', category: 'project', bg: '#dcfce7', text: '#14532d', accent: '#22c55e' },
  { id: 'TECHDEBT', label: 'DEBT', name: 'Tech Debt Register', category: 'project', bg: '#fef9c3', text: '#713f12', accent: '#ca8a04' },
  { id: 'ONBOARDING', label: 'ONB', name: 'Onboarding Dev', category: 'project', bg: '#fae8ff', text: '#86198f', accent: '#d946ef' },
  { id: 'SECRETS', label: 'SEC', name: 'Secrets Inventory', category: 'operations', bg: '#ffe4e6', text: '#9f1239', accent: '#f43f5e' },
  { id: 'NOTE', label: 'NOTE', name: 'Nota Técnica', category: 'project', bg: '#ede9fe', text: '#5b21b6', accent: '#8b5cf6' },
  { id: 'BUG_INVESTIGATION', label: 'BUG', name: 'Bug Investigation / RCA', category: 'operations', bg: '#ffe4e6', text: '#9f1239', accent: '#9f1239' },
  { id: 'INCIDENT_REPORT', label: 'INC', name: 'Incident Report', category: 'operations', bg: '#ffedd5', text: '#9a3412', accent: '#c2410c' },
  { id: 'PRE_MORTEM', label: 'PRE', name: 'Pre-Mortem', category: 'operations', bg: '#fef9c3', text: '#854d0e', accent: '#facc15' },
  { id: 'DR_PLAN', label: 'DR', name: 'Disaster Recovery Plan', category: 'operations', bg: '#dbeafe', text: '#1e3a8a', accent: '#1d4ed8' },
  { id: 'TECH_STRATEGY', label: 'STRAT', name: 'Tech Strategy / Vision', category: 'leadership', bg: '#ede9fe', text: '#4c1d95', accent: '#6d28d9' },
  { id: 'TEAM_CHARTER', label: 'TEAM', name: 'Team Charter', category: 'leadership', bg: '#cffafe', text: '#155e75', accent: '#0e7490' },
  { id: 'OKR', label: 'OKR', name: 'Objectives & Key Results', category: 'leadership', bg: '#fef3c7', text: '#78350f', accent: '#b45309' },
  { id: 'ENG_PRINCIPLES', label: 'PRIN', name: 'Engineering Principles', category: 'leadership', bg: '#e2e8f0', text: '#334155', accent: '#475569' },
  { id: 'TEST_PLAN', label: 'TEST', name: 'Test Plan', category: 'quality', bg: '#dcfce7', text: '#14532d', accent: '#15803d' },
  { id: 'CODE_REVIEW_GUIDE', label: 'CR', name: 'Code Review Guide', category: 'quality', bg: '#ede9fe', text: '#5b21b6', accent: '#7c3aed' },
  { id: 'RELEASE_NOTES', label: 'REL', name: 'Release Notes', category: 'quality', bg: '#e0f2fe', text: '#0c4a6e', accent: '#0369a1' },
  { id: 'DEPRECATION_PLAN', label: 'DEP', name: 'Deprecation Plan', category: 'quality', bg: '#f5f5f4', text: '#44403c', accent: '#78716c' },
]
