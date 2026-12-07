// Small display helpers and the sample team.

import type { Status } from './types'

export const STATUS_LABELS: Record<Status, string> = {
  draft: 'Draft',
  in_review: 'In review',
  changes_requested: 'Changes requested',
  approved: 'Approved',
}

export const MARKETERS = [
  { name: 'Priya Shah', role: 'Affiliate Manager' },
  { name: 'Marcus Lee', role: 'Growth Marketer' },
  { name: 'Dana Ortiz', role: 'Email Marketer' },
  { name: 'Jordan Kim', role: 'Content Marketer' },
]

export const REVIEWER = { name: 'Alex Rivera', role: 'Compliance Analyst' }

export function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} hr ago`
  const days = Math.round(hours / 24)
  return `${days} day${days > 1 ? 's' : ''} ago`
}
