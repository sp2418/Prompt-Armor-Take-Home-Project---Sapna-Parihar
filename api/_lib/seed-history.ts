// Demo history for the Impact page: about two months of finished submissions, loaded by Reset demo
// alongside the hand-written samples in seed.ts. Generated from a fixed seed, so every reset gives
// the same numbers. All of it is sample data, and the Impact page says so.
//
// The story it tells, which a real team would check against their own numbers:
// - Marketers fix most AI flags before sending, so compliance sees fewer problems.
// - Turnaround and send-backs drop over the first weeks as people get used to the pre-check.
// - A few issues are caught only by compliance, mostly under rules that aren't active yet.

import { OTHER_RULE_ID, type Channel, type Product } from '../../src/rules.js'

export interface HistoryVersion {
  /** Rules the AI flagged on each check before sending, in order. The last check is what compliance saw. */
  checks: string[][]
  /** AI flags left as is, with the marketer's reason, and whether compliance accepted it. */
  exceptions?: { rule_id: string; note: string; accepted: boolean }[]
  /** Issues compliance added that the AI didn't raise. */
  addedByReviewer?: { rule_id: string; explanation: string }[]
  createdHoursAgo: number
  submittedHoursAgo: number
  decision: { action: 'approved' | 'changes_requested'; hoursAgo: number; comment: string }
}

export interface HistoryItem {
  title: string
  product: Product
  channel: Channel
  submittedBy: string
  submitterRole: string
  partnerName?: string
  content: string
  versions: HistoryVersion[]
  publishedHoursAgo?: number
}

/** The "before this tool" numbers a team would type in from its old tracking spreadsheet. Sample values. */
// turnaroundHours = time from sent to approved; reviewsPerMonth = submissions approved a month.
export const DEMO_BASELINE = { turnaroundHours: 72, firstPassPct: 40, reviewsPerMonth: 11, demo: true }

/**
 * Issues the AI raised on the hand-written samples that the marketer fixed before sending,
 * keyed like SEED_FLAGS ("sampleIndex:versionNumber"). Logged as an earlier check.
 */
export const SEED_PRE_SEND_FIXES: Record<string, string[]> = {
  '0:1': ['UNSUBSTANTIATED_CLAIMS', 'GUARANTEED_APPROVAL'],
  '1:1': ['CLOSED_END_TRIGGER_TERMS'],
  '2:1': ['PREQUAL_LANGUAGE', 'EQUAL_HOUSING'],
  '3:2': ['UNSUBSTANTIATED_CLAIMS'],
  '4:1': ['INTRO_APR_TERMS'],
  '7:1': ['NO_CREDIT_CHECK'],
}

const REVIEWER = 'Alex Rivera'

const PEOPLE: Record<Channel, { name: string; role: string }> = {
  paid_ad: { name: 'Marcus Lee', role: 'Growth Marketer' },
  email: { name: 'Dana Ortiz', role: 'Email Marketer' },
  landing_page: { name: 'Jordan Kim', role: 'Content Marketer' },
  affiliate: { name: 'Priya Shah', role: 'Affiliate Manager' },
}

const COPY: Record<Product, string> = {
  credit_card:
    'Earn 1.5% cash back on every purchase with the ClearPath Cash Back Card. 0% intro APR on purchases for 15 months, then 19.24%–28.24% variable APR. No annual fee. Subject to credit approval. See rates and terms at clearpath.com/cards.',
  personal_loan:
    'Check your rate in minutes. Checking your rate uses a soft inquiry and won’t affect your credit score; a full application includes a hard inquiry. Loans from $2,000 to $40,000, APRs 8.99%–29.99%, terms of 24 to 60 months. Subject to credit approval.',
  mortgage:
    'Buying your first home? See what you may qualify for with ClearPath Home Loans. Prequalification is not a commitment to lend. ClearPath Home Loans, NMLS #000000. Equal Housing Lender.',
}

// Rules the AI tends to raise for each product (all in the default active set).
const LIKELY: Record<Product, string[]> = {
  credit_card: ['INTRO_APR_TERMS', 'UNSUBSTANTIATED_CLAIMS', 'GUARANTEED_APPROVAL', 'FAIR_LENDING'],
  personal_loan: ['CLOSED_END_TRIGGER_TERMS', 'NO_CREDIT_CHECK', 'PREQUAL_LANGUAGE', 'UNSUBSTANTIATED_CLAIMS', 'GUARANTEED_APPROVAL'],
  mortgage: ['EQUAL_HOUSING', 'PREQUAL_DISCLAIMER', 'PREQUAL_LANGUAGE', 'CLOSED_END_TRIGGER_TERMS'],
}

const ITEMS: [string, Product, Channel, string?][] = [
  ['Balance transfer promo email', 'credit_card', 'email'],
  ['Personal loan search ad: "Check your rate"', 'personal_loan', 'paid_ad'],
  ['Home loan rates landing page', 'mortgage', 'landing_page'],
  ['CardCompare: "Best no-fee cards"', 'credit_card', 'affiliate', 'CardCompare'],
  ['Wedding loan social ad', 'personal_loan', 'paid_ad'],
  ['Refinance reminder email', 'mortgage', 'email'],
  ['Cash Back Card display ad', 'credit_card', 'paid_ad'],
  ['Debt consolidation explainer page', 'personal_loan', 'landing_page'],
  ['LoanSavvy: "Top personal lenders"', 'personal_loan', 'affiliate', 'LoanSavvy'],
  ['Spring homebuying webinar email', 'mortgage', 'email'],
  ['Student card landing page', 'credit_card', 'landing_page'],
  ['Home improvement loan email', 'personal_loan', 'email'],
  ['Rewards Card video ad script', 'credit_card', 'paid_ad'],
  ['HomeFinder: first-time buyer guide', 'mortgage', 'affiliate', 'HomeFinder'],
  ['Medical expense loan landing page', 'personal_loan', 'landing_page'],
  ['Back-to-school card email', 'credit_card', 'email'],
  ['Rate-drop alert search ad', 'mortgage', 'paid_ad'],
  ['Moving costs loan ad', 'personal_loan', 'paid_ad'],
  ['Card benefits page refresh', 'credit_card', 'landing_page'],
  ['Pre-approved offer follow-up email', 'personal_loan', 'email'],
  ['BestCardsHub: travel cards roundup', 'credit_card', 'affiliate', 'BestCardsHub'],
  ['Mortgage calculator page copy', 'mortgage', 'landing_page'],
  ['Holiday spending card ad', 'credit_card', 'paid_ad'],
  ['Auto repair loan email', 'personal_loan', 'email'],
]

// Issues only compliance caught: two under rules that aren't active, one the AI should have raised.
const MISSES: Record<number, { rule_id: string; explanation: string }> = {
  4: { rule_id: 'TESTIMONIALS_TYPICAL', explanation: 'The customer quote implies typical results without saying so.' },
  8: { rule_id: 'PRESSURE_URGENCY', explanation: '"Offer ends tonight" isn\'t true; this offer has no end date.' },
  12: { rule_id: 'TESTIMONIALS_TYPICAL', explanation: 'Testimonial needs a "results vary" note.' },
  17: { rule_id: 'UNSUBSTANTIATED_CLAIMS', explanation: '"Fastest funding" needs a source.' },
}

// Issues compliance added under "Other (no specific rule)". They recur, and no active rule covers
// them, so the rule suggestions in "Add a custom rule" have patterns to find: rates without an
// "as of" date (x3) and the old brand name (x2) are new house rules; naming competitors (x2)
// matches a library rule that's turned off. All on items that were sent back anyway.
const OTHER_MISSES: Record<number, string[]> = {
  1: ['Shows "rates from 8.99% APR" with no "as of" date. Rates change, so we need the date the rate was valid.'],
  8: ['Names SoFi and LendingClub as having "higher rates" with no source for the comparison.'],
  9: ['Footer still says "ClearPath Bank". We rebranded to ClearPath Financial; use the current legal name.'],
  10: ['The APR range has no "as of" date next to it.'],
  11: ['Signature uses the old name "ClearPath Bank". It must say "ClearPath Financial".'],
  15: ['Rates are quoted without the date they apply. Add "Rates as of [date]".'],
  17: ['Says it "beats Upstart on funding speed". Naming a competitor needs a documented basis.'],
}

const EXCEPTIONS: Record<number, { rule_id: string; note: string; accepted: boolean }> = {
  3: { rule_id: 'UNSUBSTANTIATED_CLAIMS', note: '"Top pick" is the partner\'s own editorial rating, labelled as such.', accepted: true },
  10: { rule_id: 'INTRO_APR_TERMS', note: 'Intro terms are in the rates table directly below this line.', accepted: true },
  15: { rule_id: 'UNSUBSTANTIATED_CLAIMS', note: 'Survey source is on the linked page.', accepted: false },
  19: { rule_id: 'PREQUAL_LANGUAGE', note: 'These customers really are pre-approved (prescreened list).', accepted: true },
}

/** Small deterministic random number generator, so every reset gives the same history. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function build(): HistoryItem[] {
  const rand = rng(20261207)
  const pick = <T,>(xs: T[], n: number) => [...xs].sort(() => rand() - 0.5).slice(0, n)
  const newest = 4 * 24 // newest item sent ~4 days ago
  const oldest = 54 * 24 // oldest ~8 weeks ago
  return ITEMS.map(([title, product, channel, partner], i) => {
    const progress = i / (ITEMS.length - 1) // 0 = oldest, 1 = newest
    const sentAt = Math.round(oldest - progress * (oldest - newest) + rand() * 18)
    // Early on, reviews take longer and more get sent back. Both improve as the team adapts.
    const turnaround = Math.max(2, Math.round((30 - 24 * progress) * (0.5 + rand())))
    const sentBack = MISSES[i] !== undefined || (EXCEPTIONS[i] && !EXCEPTIONS[i].accepted) || rand() < 0.35 - 0.25 * progress
    const raised = pick(LIKELY[product], Math.floor(rand() * 3.4))
    if (channel === 'affiliate' && rand() < 0.6) raised.push('AFFILIATE_DISCLOSURE')

    const exception = EXCEPTIONS[i]
    const first: HistoryVersion = {
      checks: [raised, exception ? [exception.rule_id] : []],
      exceptions: exception ? [exception] : undefined,
      addedByReviewer: MISSES[i] || OTHER_MISSES[i]
        ? [...(MISSES[i] ? [MISSES[i]] : []), ...(OTHER_MISSES[i] ?? []).map((explanation) => ({ rule_id: OTHER_RULE_ID, explanation }))]
        : undefined,
      createdHoursAgo: sentAt + 1 + Math.round(rand() * 3),
      submittedHoursAgo: sentAt,
      decision: sentBack
        ? { action: 'changes_requested', hoursAgo: sentAt - turnaround, comment: 'One change needed; see notes.' }
        : { action: 'approved', hoursAgo: sentAt - turnaround, comment: 'Approved.' },
    }
    const versions = [first]
    if (sentBack) {
      const resent = sentAt - turnaround - 2 - Math.round(rand() * 6)
      versions.push({
        checks: [[]],
        createdHoursAgo: resent + 1,
        submittedHoursAgo: resent,
        decision: { action: 'approved', hoursAgo: resent - Math.max(1, Math.round(turnaround / 2)), comment: 'Fixed. Approved.' },
      })
    }
    const approvedAt = versions[versions.length - 1].decision.hoursAgo
    return {
      title,
      product,
      channel,
      submittedBy: PEOPLE[channel].name,
      submitterRole: PEOPLE[channel].role,
      partnerName: partner,
      content: (partner ? `Advertiser disclosure: ${partner} may be paid when you apply through links on this page. ` : '') + COPY[product],
      versions,
      publishedHoursAgo: approvedAt > 30 ? approvedAt - 6 : undefined,
    }
  })
}

export const HISTORY = build()
export { REVIEWER as HISTORY_REVIEWER }
