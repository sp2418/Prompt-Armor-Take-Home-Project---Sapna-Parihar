// Create a draft, in a pop-up over the marketer's list. On save we go straight to the
// submission page and start the AI check.
// Content can be pasted, extracted from a PDF (in the browser), or imported from a public web page.

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import Modal from '../components/Modal'
import ContentInput, { MAX_CONTENT as MAX, type ContentSource } from '../components/ContentInput'
import { CHANNEL_LABELS, PRODUCT_LABELS, rulesFor, type Channel, type Product } from '../rules'
import { MARKETERS } from '../format'
import { useRules } from '../useRules'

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
  const [source, setSource] = useState<ContentSource | null>(null)
  const [importing, setImporting] = useState(false)

  const ruleCount = rulesFor(product, channel, allRules).length
  const dirty = Boolean(title.trim() || content.trim() || partnerName.trim())
  const close = () => navigate('/marketer')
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
        source: source ? { type: source.type, ref: source.ref } : undefined,
      })
      navigate(`/marketer/${id}?check=1`)
    } catch (e) {
      setError((e as Error).message)
      setSaving(false)
    }
  }

  return (
    <Modal
      title="New submission"
      subtitle="Paste the copy exactly as it will appear, or import it."
      onClose={close}
      dirty={dirty && !saving}
      footer={
        <>
          <button className="button" onClick={() => (!dirty || confirm('Discard what you\'ve entered?')) && close()}>
            Cancel
          </button>
          <button className="button primary" disabled={!canSave || saving || importing} onClick={save}>
            {saving ? 'Saving…' : 'Save and run AI check'}
          </button>
        </>
      }
    >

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

        <div className="content-field">
          <span className="field-label">Content</span>
          <ContentInput
            content={content}
            onContent={setContent}
            source={source}
            onSource={setSource}
            onSuggestTitle={(t) => !title.trim() && setTitle(t)}
            onBusy={setImporting}
            onSample={(x) => {
              setTitle(x.title)
              setProduct(x.product)
              setChannel(x.channel)
              setPartnerName(x.partner ?? '')
              setSubmitter(x.submitter)
            }}
            hint={<>{ruleCount} active rules apply to {PRODUCT_LABELS[product].toLowerCase()} {CHANNEL_LABELS[channel].toLowerCase()}</>}
          />
        </div>

        {error && <div className="alert error">{error}</div>}
      </div>
    </Modal>
  )
}
