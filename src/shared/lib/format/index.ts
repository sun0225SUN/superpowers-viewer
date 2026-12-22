export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—'
  if (ms < 1000) return `${Math.round(ms)}ms`
  const totalSeconds = Math.floor(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`
  if (minutes > 0) return `${minutes}m ${seconds}s`
  return `${seconds}s`
}

export function formatRelativeTime(
  iso: string | null | undefined,
  locale: string,
  nowMs = Date.now(),
): string {
  if (!iso) return '—'
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) return '—'
  const diffSec = Math.round((nowMs - ts) / 1000)
  const isZh = locale.startsWith('zh')

  if (diffSec < 10) return isZh ? '刚刚' : 'just now'
  if (diffSec < 60) return isZh ? `${diffSec} 秒前` : `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return isZh ? `${diffMin} 分钟前` : `${diffMin}m ago`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return isZh ? `${diffHour} 小时前` : `${diffHour}h ago`
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 30) return isZh ? `${diffDay} 天前` : `${diffDay}d ago`

  const date = new Date(ts)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function computeDurationMs(
  startedAt?: string | null,
  endedAt?: string | null,
  explicitMs?: number | null,
): number | null {
  if (
    typeof explicitMs === 'number' &&
    Number.isFinite(explicitMs) &&
    explicitMs >= 0
  ) {
    return explicitMs
  }
  if (!startedAt) return null
  const start = Date.parse(startedAt)
  if (Number.isNaN(start)) return null
  const end = endedAt ? Date.parse(endedAt) : Date.now()
  if (Number.isNaN(end)) return null
  return Math.max(0, end - start)
}
