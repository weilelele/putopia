import { parallaxArrayName } from '@/lib/parallax-brand'
import { worldObservationHref } from '@/lib/worlds-navigation'

export function buildObservationRevisionEmail(input: { worldName: string; worldId: string; siteUrl: string }) {
  const subject = 'Your Observation Needs a Revision'
  const world = input.worldName.replace(/[\r\n]/g, ' ').slice(0, 120)
  const url = `${input.siteUrl.replace(/\/$/, '')}${worldObservationHref(input.worldId, '/worlds/revision')}`
  const introduction = `The Parallax Array paused its search for “${world}”.`
  const guidance = 'Review the reason, update your report, and send it back to the search queue.'
  return {
    subject,
    text: `${subject}\n\n${introduction}\n\n${guidance}\n\nReview your observation: ${url}\n\nMultiverse Collective`,
    html: renderDreamcatcherEmail({ siteUrl: input.siteUrl, headline: subject, paragraphs: [introduction, guidance], url, action: 'REVIEW OBSERVATION' }),
  }
}

/** One publication notification, addressed only to the original observer. */
export function buildDreamcatcherEmail(input: { worldName: string; worldId: string; arrayName?: string; roundNumber: number; closesAt: string | null; siteUrl: string; kind?: 'signals_ready' | 'owner_reminder' | 'search_paused'; taskId?: string }) {
  const name = input.worldName.replace(/[\r\n]/g, ' ').slice(0, 120)
  const array = parallaxArrayName(input.arrayName ?? 'Parallax Array')
  const root = input.siteUrl.replace(/\/$/, '')
  if (input.kind === 'search_paused') {
    const subject = 'An Update on Your Observation'
    const url = `${root}${worldObservationHref(input.worldId, '/worlds/revision')}`
    const introduction = `We paused the search for “${name}” while we review the signals.`
    const guidance = 'No action is needed. We’ll email you once voting opens.'
    return { subject, text: `${subject}\n\n${introduction}\n\n${guidance}\n\nView your observation: ${url}\n\nMultiverse Collective`,
      html: renderDreamcatcherEmail({ siteUrl: input.siteUrl, headline: subject, paragraphs: [introduction, guidance], url, action: 'VIEW OBSERVATION' }) }
  }
  const url = input.taskId ? `${root}/worlds?vote=${encodeURIComponent(input.taskId)}` : `${root}${worldObservationHref(input.worldId)}`
  const closes = input.closesAt ? new Date(input.closesAt).toISOString().replace('T', ' ').replace('.000Z', ' UTC') : undefined
  const reminder = input.kind === 'owner_reminder'
  const headline = reminder ? 'Your world is waiting for your vote' : 'Your Observation Has Returned a Signal'
  const laterRound = input.roundNumber > 1
  const subject = laterRound ? `${headline} — Round ${input.roundNumber}` : headline
  const introduction = reminder ? `Voting closed with no responses for “${name}”.` : `The ${array} has received a new set of signals linked to “${name}”.`
  const choice = 'Watch the captured clips and choose the one that feels closest to what you experienced.'
  const guidance = reminder ? `Your exploration is paused until you vote. ${choice}` : choice
  const text = `${headline}\n\n${introduction}\n\n${guidance}\n\n${!reminder && closes ? `Community feedback is open until ${closes}.\n\n` : ''}View the signals: ${url}\n\nMultiverse Collective`
  const html = renderDreamcatcherEmail({ siteUrl: input.siteUrl, headline, paragraphs: [introduction, guidance],
    closes: reminder ? undefined : closes, round: laterRound ? input.roundNumber : undefined, url, action: 'VIEW THE SIGNALS' })
  return { subject, text, html }
}

function renderDreamcatcherEmail(input: { siteUrl: string; headline: string; paragraphs: string[]; closes?: string; round?: number; url: string; action: string }) {
  const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const site = escape(input.siteUrl.replace(/\/$/, ''))
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><meta name="color-scheme" content="dark"/></head>
<body style="margin:0;padding:0;background-color:#080C20;color:#F5F5F5;font-family:'Courier Prime','Courier New',Courier,monospace;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#080C20" style="background-color:#080C20;"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;">
<tr><td align="center" style="padding:0 0 32px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td><img src="${site}/assets/vi-icon.png" width="44" alt="" style="display:block;width:44px;height:auto;"/></td>
<td style="padding-left:12px;"><img src="${site}/assets/vi-wordmark.png" width="184" alt="Multiverse Collective" style="display:block;width:184px;height:auto;"/></td>
</tr></table></td></tr>
<tr><td bgcolor="#10162D" style="background-color:#10162D;padding:28px 24px;">
<p style="margin:0 0 20px;font-size:12px;line-height:1.5;color:#E35205;">PARALLAX ARRAY${input.round ? ` · ROUND ${input.round}` : ''}</p>
<h1 style="margin:0 0 24px;font-size:28px;line-height:1.2;font-weight:700;color:#F5F5F5;">${escape(input.headline)}</h1>
${input.paragraphs.map(paragraph => `<p style="margin:0 0 24px;font-size:16px;line-height:1.6;overflow-wrap:anywhere;color:#F5F5F5;">${escape(paragraph)}</p>`).join('\n')}
${input.closes ? `<p style="margin:0 0 24px;font-size:13px;line-height:1.6;color:#F5F5F5;">Community feedback is open until<br/><strong>${escape(input.closes)}</strong>.</p>` : ''}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center" bgcolor="#E35205" style="background-color:#E35205;"><a href="${escape(input.url)}" style="display:block;padding:16px 12px;font-size:14px;line-height:1.4;font-weight:700;color:#10162D;text-decoration:none;">${escape(input.action)}</a></td></tr></table>
</td></tr>
<tr><td style="padding-top:24px;text-align:center;"><p style="margin:0;font-size:12px;line-height:1.8;color:#F5F5F5;">EXPLORING PARALLEL WORLDS, TOGETHER<br/><a href="${site}" style="color:#F5F5F5;text-decoration:none;">Multiverse Collective</a></p></td></tr>
</table></td></tr></table></body></html>`
}
