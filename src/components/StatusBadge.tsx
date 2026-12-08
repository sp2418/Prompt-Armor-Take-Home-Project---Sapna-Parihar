import { STATUS_LABELS, type DisplayStatus } from '../format'

export default function StatusBadge({ status }: { status: DisplayStatus }) {
  return <span className={`badge status-${status}`}>{STATUS_LABELS[status]}</span>
}
