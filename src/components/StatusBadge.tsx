import { STATUS_LABELS } from '../format'
import type { Status } from '../types'

export default function StatusBadge({ status }: { status: Status }) {
  return <span className={`badge status-${status}`}>{STATUS_LABELS[status]}</span>
}
