// Risk score for the compliance queue. Deliberately simple and explainable:
// every point comes with a reason a reviewer can read.

import { SEVERITY_LABELS, type Channel, type Product, type Severity } from '../../src/rules.js'

const SEVERITY_POINTS: Record<Severity, number> = { hard_blocker: 10, human_review: 4 }

export interface RiskInput {
  product: Product
  channel: Channel
  /** Flags that still count: open or confirmed (dismissed flags don't add risk). */
  flags: { severity: Severity; rule_id: string }[]
}

export function riskScore({ product, channel, flags }: RiskInput): { score: number; reasons: string[] } {
  let score = 0
  const reasons: string[] = []

  const count = (s: Severity) => flags.filter((f) => f.severity === s).length
  for (const s of ['hard_blocker', 'human_review'] as Severity[]) {
    const n = count(s)
    if (n > 0) {
      score += n * SEVERITY_POINTS[s]
      reasons.push(`${n} ${SEVERITY_LABELS[s].toLowerCase()} flag${n > 1 ? 's' : ''}`)
    }
  }
  if (flags.some((f) => f.rule_id === 'AI_INSTRUCTION')) {
    score += 15
    reasons.unshift('Tries to instruct the AI reviewer')
  }
  if (channel === 'affiliate') {
    score += 5
    reasons.push('Affiliate (written by an outside partner)')
  }
  if (product === 'mortgage') {
    score += 3
    reasons.push('Mortgage (more required disclosures)')
  }
  return { score, reasons }
}
