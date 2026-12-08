// The short labeled line under each title in the submission lists:
// "Product Personal loan · Channel Affiliate content · Partner LoanSavvy · By Priya Shah (Affiliate Manager)"

import { CHANNEL_LABELS, PRODUCT_LABELS, type Channel, type Product } from '../rules'

export default function RowFacts({ s, showRole }: {
  s: { product: Product; channel: Channel; partner_name: string | null; submitted_by: string; submitter_role?: string }
  showRole?: boolean
}) {
  const facts: [string, string][] = [
    ['Product', PRODUCT_LABELS[s.product]],
    ['Channel', CHANNEL_LABELS[s.channel]],
    ...(s.partner_name ? [['Partner', s.partner_name] as [string, string]] : []),
    ['By', showRole && s.submitter_role ? `${s.submitted_by} (${s.submitter_role})` : s.submitted_by],
  ]
  return (
    <div className="row-meta row-facts">
      {facts.map(([label, value]) => (
        <span key={label}><span className="fact-label">{label}</span> {value}</span>
      ))}
    </div>
  )
}
