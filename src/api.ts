// Every call the browser makes to our server functions. The browser never
// talks to the database or to Claude directly.

import type { SubmissionDetail, SubmissionListItem } from './types'
import type { Channel, Product, Severity } from './rules'

export class ApiError extends Error {
  status: number
  body: Record<string, unknown>
  constructor(status: number, body: Record<string, unknown>) {
    super(typeof body.error === 'string' ? body.error : `Request failed (${status})`)
    this.status = status
    this.body = body
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, body)
  return body as T
}

export const api = {
  listSubmissions: () => request<SubmissionListItem[]>('/api/submissions'),

  getSubmission: (id: string) => request<SubmissionDetail>(`/api/submissions/${id}`),

  createSubmission: (input: {
    title: string
    product: Product
    channel: Channel
    content: string
    submittedBy: string
    submitterRole: string
    partnerName?: string
    source?: { type: 'pdf' | 'url'; ref: string }
  }) => request<{ id: string }>('/api/submissions', { method: 'POST', body: JSON.stringify(input) }),

  /** "Fix with AI": a rewrite of the current version that addresses its open issues. Saves nothing. */
  rewriteSubmission: (id: string) =>
    request<AiRewrite>(`/api/submissions/${id}/check`, { method: 'POST', body: JSON.stringify({ action: 'rewrite' }) }),

  /** Saves the edit and runs the AI check. If the AI fails, the edit is still saved. */
  checkSubmission: async (
    id: string,
    content: string,
    opts: { title?: string; source?: { type: 'pdf' | 'url'; ref: string }; autoSend?: boolean } = {},
  ) => {
    const res = await fetch(`/api/submissions/${id}/check`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content, ...opts }),
    })
    const body = await res.json().catch(() => ({}))
    if (body.submission) {
      return { submission: body.submission as SubmissionDetail, aiError: body.error as string | null, autoSent: body.autoSent === true }
    }
    throw new ApiError(res.status, body)
  },

  publishSubmission: (id: string, note: string) =>
    request<{ submission: SubmissionDetail }>(`/api/submissions/${id}/publish`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),

  submitSubmission: (id: string, notes: Record<string, string>) =>
    request<{ submission: SubmissionDetail }>(`/api/submissions/${id}/submit`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),

  resetDemo: () => request<Record<string, number>>('/api/reset-demo', { method: 'POST' }),
}

export const reviewApi = {
  setFlag: (id: string, flagId: string, status: 'confirmed' | 'dismissed' | 'open', note?: string) =>
    request<{ submission: SubmissionDetail }>(`/api/submissions/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ action: 'flag', flagId, status, note }),
    }),

  addFlag: (id: string, ruleId: string, quote: string | null, note: string) =>
    request<{ submission: SubmissionDetail }>(`/api/submissions/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ action: 'add_flag', ruleId, quote, note }),
    }),

  decide: (id: string, decision: 'approved' | 'changes_requested', comment: string) =>
    request<{ submission: SubmissionDetail }>(`/api/submissions/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ action: 'decide', decision, comment }),
    }),
}

/** A suggested rule: turn on a library rule, or a new house rule to review in the form. */
export interface RuleSuggestion {
  kind: 'turn_on' | 'new'
  libraryRuleId: string | null
  title: string
  description: string
  exampleViolation: string
  whyItMatters: string
  severity: Severity
  detects: 'quote' | 'missing' | 'either'
  productScope: string[]
  channels: string[]
  evidence: { explanation: string; title: string; at: string }[]
}

export interface NewRule {
  title: string
  authority: string
  productScope: string[]
  channels: string[]
  severity: Severity
  description: string
  exampleViolation: string
  whyItMatters: string
  detects: 'quote' | 'missing' | 'either'
  isActive: boolean
}

type RuleSet = import('./useRules').RuleSet
const patchRules = (body: object) => request<RuleSet>('/api/rules', { method: 'PATCH', body: JSON.stringify(body) })

export const rulesApi = {
  create: (rule: NewRule) => request<RuleSet>('/api/rules', { method: 'POST', body: JSON.stringify(rule) }),
  toggle: (id: string, isActive: boolean) => patchRules({ action: 'toggle', id, isActive }),
  /** Suggested rules from issues compliance keeps catching by hand. One AI call; saves nothing. */
  suggest: () =>
    request<{ suggestions: RuleSuggestion[]; issuesLookedAt: number; windowDays: number }>('/api/rules', {
      method: 'POST',
      body: JSON.stringify({ action: 'suggest' }),
    }),
}

/** "Before this tool" numbers the team typed in. Any can be blank. */
export interface Baseline {
  turnaroundHours: number | null
  firstPassPct: number | null
  reviewsPerMonth: number | null
  /** True for the sample numbers Reset demo loads. */
  demo?: boolean
}

/** Team-level numbers from /api/impact, over the last `windowDays`. */
export interface Impact {
  windowDays: number
  setupNeeded: boolean
  baseline: Baseline | null
  /** Submissions approved in the window: finished work, each counted once. */
  approved: number
  /** Items that reached compliance for the first time in the window. */
  arrived: number
  /** Approve and send-back decisions in the window (rework counts more than once). */
  decisions: number
  /** Median time from first sent to approved, send-back rounds included. */
  medianHours: number | null
  /** Average hours per approved item spent with compliance vs. back with marketing. */
  timeSplit: { complianceHours: number; marketingHours: number } | null
  firstPassPct: number | null
  sentVersions: number
  sentClean: number
  issuesFixed: number
  topRules: { id: string; title: string; flagged: number; fixed: number }[]
  aiMisses: { id: string; title: string; count: number; active: boolean }[]
  weekly: { weekStart: string; arrived: number; approved: number; medianHours: number | null }[]
  waiting: number
}

export const impactApi = {
  get: () => request<Impact>('/api/impact'),
}

/** "5 hrs", "1.5 days". */
export function formatHours(h: number | null): string {
  if (h == null) return '–'
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`
  if (h < 36) return `${Math.round(h)} hr${Math.round(h) === 1 ? '' : 's'}`
  return `${(h / 24).toFixed(1).replace(/\.0$/, '')} days`
}

/** What "Fix with AI" returns. Blanks look like [FILL IN: APR after the intro period]. */
export interface AiRewrite {
  content: string
  changes: string[]
  blanks: string[]
  /** Numbers in the rewrite that weren't in the original: possible invented facts to check. */
  newNumbers: string[]
}
