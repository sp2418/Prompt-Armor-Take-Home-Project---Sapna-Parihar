// The shapes of the data the API returns (mirrors supabase/schema.sql).

import type { Channel, Product, Severity } from './rules'

export type Status = 'draft' | 'in_review' | 'changes_requested' | 'approved'

export interface Flag {
  id: string
  version_id: string
  rule_id: string
  /** The rule's title and authority at the time of the flag (null on very old flags). */
  rule_title: string | null
  rule_authority: string | null
  kind: 'quote' | 'missing'
  quote: string | null
  severity: Severity
  explanation: string
  suggested_fix: string | null
  source: 'ai' | 'reviewer'
  marketer_note: string | null
  review_status: 'open' | 'confirmed' | 'dismissed'
  review_note: string | null
  created_at: string
}

export interface Version {
  id: string
  submission_id: string
  version_number: number
  content: string
  checked_at: string | null
  check_model: string | null
  rules_version: string | null
  /** Where the content came from: typed/pasted, or imported from a PDF or a web page. */
  source_type?: 'typed' | 'pdf' | 'url'
  source_ref?: string | null
  submitted_at: string | null
  created_at: string
  flags: Flag[]
}

export interface Decision {
  id: string
  submission_id: string
  version_number: number
  action: 'submitted' | 'approved' | 'changes_requested' | 'published'
  actor_name: string
  comment: string | null
  created_at: string
}

export interface Submission {
  id: string
  title: string
  product: Product
  channel: Channel
  submitted_by: string
  submitter_role: string
  partner_name: string | null
  status: Status
  current_version: number
  approved_version: number | null
  /** When the marketer marked it live, and which approved version that was. */
  published_at: string | null
  published_version: number | null
  published_by: string | null
  risk_score: number
  risk_reasons: string[]
  created_at: string
  updated_at: string
}

/** A row in list views: the submission plus a summary of its current version. */
export interface SubmissionListItem extends Submission {
  ai_checked: boolean
  current_submitted_at: string | null
  flag_counts: Record<Severity, number>
}

export interface SubmissionDetail extends Submission {
  versions: Version[]
  decisions: Decision[]
}
