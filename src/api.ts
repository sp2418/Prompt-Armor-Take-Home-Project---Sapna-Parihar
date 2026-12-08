// Every call the browser makes to our server functions. The browser never
// talks to the database or to Claude directly.

import type { SubmissionDetail, SubmissionListItem } from './types'
import type { Channel, Product } from './rules'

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

export interface NewRule {
  title: string
  authority: string
  productScope: string[]
  channels: string[]
  severity: 'hard_blocker' | 'human_review'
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
  move: (id: string, direction: 'up' | 'down') => patchRules({ action: 'move', id, direction }),
  pin: (id: string) => patchRules({ action: 'pin', id }),
}
