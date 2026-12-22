const koreanDate = new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function hasMedicationEnded(endedOn: string | null, now = new Date()) {
  if (!endedOn) return false
  const parts = koreanDate.formatToParts(now)
  const year = parts.find(({ type }) => type === 'year')?.value
  const month = parts.find(({ type }) => type === 'month')?.value
  const day = parts.find(({ type }) => type === 'day')?.value
  return endedOn < `${year}-${month}-${day}`
}
