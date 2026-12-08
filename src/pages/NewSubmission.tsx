// Create a draft. On save we go straight to the submission page and start the AI check.

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { CHANNEL_LABELS, PRODUCT_LABELS, rulesFor, type Channel, type Product } from '../rules'
import { MARKETERS } from '../format'
import { useRules } from '../useRules'

const MAX = 8000

export default function NewSubmission() {
  const { rules: allRules } = useRules()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [product, setProduct] = useState<Product>('personal_loan')
  const [channel, setChannel] = useState<Channel>('paid_ad')
  const [partnerName, setPartnerName] = useState('')
  const [submitter, setSubmitter] = useState(MARKETERS[0].name)
  const [content, setContent] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const ruleCount = rulesFor(product, channel, allRules).length
  const canSave = title.trim() && content.trim() && content.length <= MAX && (channel !== 'affiliate' || partnerName.trim())

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const person = MARKETERS.find((m) => m.name === submitter)!
      const { id } = await api.createSubmission({
        title,
        product,
        channel,
        content,
        submittedBy: person.name,
        submitterRole: person.role,
        partnerName: channel === 'affiliate' ? partnerName : undefined,
      })
      navigate(`/marketer/${id}?check=1`)
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }

  return (
    <div className="narrow">
      <h1>New submission</h1>
      <p className="muted">Paste the copy exactly as it will appear. The AI checks it against the rules for its product and channel.</p>

      <div className="form">
        <label>
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Summer balance transfer email" />
        </label>

        <div className="form-row">
          <label>
            Product
            <select value={product} onChange={(e) => setProduct(e.target.value as Product)}>
              {Object.entries(PRODUCT_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Channel
            <select value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>
              {Object.entries(CHANNEL_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="form-row">
          {channel === 'affiliate' && (
            <label>
              Affiliate partner
              <input value={partnerName} onChange={(e) => setPartnerName(e.target.value)} placeholder="e.g. BestCardsHub" />
            </label>
          )}
          <label>
            Submitted by
            <select value={submitter} onChange={(e) => setSubmitter(e.target.value)}>
              {MARKETERS.map((m) => (
                <option key={m.name} value={m.name}>{m.name} ({m.role})</option>
              ))}
            </select>
          </label>
        </div>

        <label>
          Content
          <textarea rows={12} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Paste the ad, email, landing page or affiliate copy here." />
          <span className={`hint ${content.length > MAX ? 'error-text' : ''}`}>
            {content.length.toLocaleString()} / {MAX.toLocaleString()} characters · {ruleCount} rules apply to {PRODUCT_LABELS[product].toLowerCase()} {CHANNEL_LABELS[channel].toLowerCase()}
          </span>
        </label>

        {error && <div className="alert error">{error}</div>}

        <div className="form-actions">
          <button className="button" onClick={() => navigate('/marketer')}>Cancel</button>
          <button className="button primary" disabled={!canSave || saving} onClick={save}>
            {saving ? 'Saving…' : 'Save and run AI check'}
          </button>
        </div>
      </div>
    </div>
  )
}
