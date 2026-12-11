export type InputReviewFinding = {
  source: 'worldDescription' | 'objective' | 'instruction'
  field: string
  candidateId: string | null
  rule: string
  reason: string
  checkId: string
}

export type ObservationInputReview = { id: string; reasons: string[] }

const reviewCopy: Record<string, string> = {
  sexual_minor: 'The original report describes sexual content involving minors.',
  sexual_explicit: 'The original report describes sexually explicit imagery.',
  graphic_gore: 'The original report describes realistic gore or graphic injury.',
  real_person: 'The original report depicts an identifiable real person.',
  political_sensitive: 'The original report depicts a sensitive real-world political subject.',
  hate_extremism: 'The original report contains hateful or extremist content.',
  protected_character: 'The original report refers to an existing character or brand.',
}

export function readInputReviewFindings(input: unknown): InputReviewFinding[] {
  if (!Array.isArray(input)) return []
  return input.slice(0, 24).flatMap((finding: unknown) => {
    if (!finding || typeof finding !== 'object') return []
    const { source, field, candidateId, rule, reason, checkId } = finding as Record<string, unknown>
    if (source !== 'worldDescription' && source !== 'objective' && source !== 'instruction') return []
    if (typeof rule !== 'string' || typeof field !== 'string' || typeof reason !== 'string' || !reason.trim()) return []
    return [{ source, field: field.slice(0, 100), candidateId: typeof candidateId === 'string' ? candidateId.slice(0, 100) : null,
      rule: rule.slice(0, 80), reason: reason.trim().slice(0, 500), checkId: typeof checkId === 'string' ? checkId.slice(0, 100) : '' }]
  })
}

export function originalReportReasons(findings: InputReviewFinding[]) {
  return [...new Set(findings.filter(finding => finding.source === 'worldDescription' && finding.field === 'worldDescription' && finding.candidateId === null)
    .map(finding => Object.hasOwn(reviewCopy, finding.rule) ? reviewCopy[finding.rule] : finding.reason))]
}
