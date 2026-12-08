// Samples offered on "New submission" so someone trying the demo has content to check without
// bringing their own. None of these are in the demo data, so each one is a fresh check.
// PDF sources are in scripts/sample-pdfs (printed with headless Chrome so the text extracts cleanly).
// "expect" is what a real check found (results can vary a little between runs), so people know what to look for.

import type { Channel, Product } from './rules'

interface SampleBase {
  id: string
  title: string
  product: Product
  channel: Channel
  partner?: string
  submitter: string
  expect: string
}
export type Sample = SampleBase & ({ kind: 'pdf'; file: string } | { kind: 'text'; text: string })

export const SAMPLES: Sample[] = [
  {
    id: 'balance-transfer', kind: 'pdf', file: 'clearpath-balance-transfer-email.pdf',
    title: 'Balance transfer email', product: 'credit_card', channel: 'email', submitter: 'Dana Ortiz',
    expect: '"Pre-approved", "approval is guaranteed", a 0% APR with no end date or rate after, and "No fees. No catch."',
  },
  {
    id: 'homebuyer-seminar', kind: 'pdf', file: 'clearpath-homebuyer-seminar-flyer.pdf',
    title: 'Homebuyer seminar flyer', product: 'mortgage', channel: 'paid_ad', submitter: 'Jordan Kim',
    expect: 'An approval promise ("minutes to get approved"), a rate without the full loan terms, and no Equal Housing notice.',
  },
  {
    id: 'credit-builder', kind: 'pdf', file: 'clearpath-credit-builder-postcard.pdf',
    title: 'Credit builder loan postcard', product: 'personal_loan', channel: 'paid_ad', submitter: 'Marcus Lee',
    expect: 'Approval for everyone, plus claims it can\'t back up: a 100-point score boost, a "national initiative", and "no fees" and "fixed rate" that the fine print contradicts.',
  },
  {
    id: 'campus-card', kind: 'text',
    title: 'Back-to-school card ad', product: 'credit_card', channel: 'paid_ad', submitter: 'Marcus Lee',
    expect: 'Implied approval and a 0% APR with no end date. The free gift for students isn\'t flagged: that rule is off by default. Turn on "No free gifts to sign up college students" in the Rulebook and check again.',
    text: `Students: your first credit card is waiting.

Stop by the ClearPath table on the quad this Friday, 11am to 3pm. Sign up for a ClearPath Student Card and get a free ClearPath hoodie and a $10 coffee card on the spot.

0% APR. No annual fee. Build credit while you study.

Apply in 5 minutes at our table or at clearpath.com/student.`,
  },
  {
    id: 'moneymentor', kind: 'text',
    title: 'MoneyMentor: best debt consolidation loans', product: 'personal_loan', channel: 'affiliate', partner: 'MoneyMentor', submitter: 'Priya Shah',
    expect: 'No affiliate disclosure, and "best overall" and "ahead on every single metric" with nothing to back them up.',
    text: `The 5 Best Debt Consolidation Loans of 2026

#1 ClearPath Financial: Best overall

Rates from 7.99%. Borrow up to $40,000 and get your money as soon as the next business day.

We compared ClearPath with SoFi, LendingClub and Upstart, and ClearPath came out ahead on every single metric. (Rates checked in March 2024.)

"I wiped out $30,000 of credit card debt in one year with ClearPath. Now I'm completely debt-free!" – Jessica R., MoneyMentor reader

Ready to take control? Check your rate with ClearPath today.`,
  },
  {
    id: 'loan-email-clean', kind: 'text',
    title: 'Personal loan options email', product: 'personal_loan', channel: 'email', submitter: 'Dana Ortiz',
    expect: 'Should come back clean: rates, an example payment and the required notices are all there. Good for seeing it go straight to compliance.',
    text: `Subject: Your personal loan options at ClearPath

Hi Sam,

Looking to combine higher-interest balances into one monthly payment? A ClearPath personal loan lets you borrow from $2,000 to $40,000, with a fixed rate and the same payment every month.

Check your rate in about two minutes. Checking uses a soft inquiry, which won't affect your credit score. Checking your rate isn't a commitment to lend or a guarantee of approval.

APRs range from 8.99% to 29.99%, based on your creditworthiness, loan amount and term. Example: a $10,000 loan over 36 months at 12.99% APR has 36 monthly payments of $337. ClearPath personal loans have no origination fee and no prepayment penalty. A late fee of up to $15 may apply.

Check your rate at clearpath.com/loans.

Subject to credit approval. Rates and terms may change. You're receiving this email because you're a ClearPath customer. Unsubscribe or update your preferences at clearpath.com/email. ClearPath Financial, 100 Market Street, Sacramento, CA 95814.`,
  },
]

/** Every sample PDF in public/samples, including the ones already in the demo data, so a
 *  submission imported from one can link to the file. */
export const SAMPLE_PDF_FILES = [
  ...SAMPLES.flatMap((s) => (s.kind === 'pdf' ? [s.file] : [])),
  'clearpath-personal-loan-flyer.pdf',
  'clearpath-mortgage-refi-mailer.pdf',
  'financefriend-partner-review.pdf',
  'clearpath-cashback-card-email.pdf',
]
