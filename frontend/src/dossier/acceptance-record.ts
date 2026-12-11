import type { EntryRow } from '@/data/types'
import type { AcceptanceCase, ConditionKey } from '@/domain/acceptance'
import { CONDITION_LABELS, SITE_LABELS, evaluateCondition } from '@/domain/acceptance'
import { addEvidence, hasOpenCard, groupKeyFor, readDossier, saveDossier } from './records'
import type { Dossier, Section } from './records'

/**
 * 把对照视图的两站回执与本次可交材料写入报告证据包。
 *
 * 规则：
 *   - 同一措施及其复核意见共用一个卡片分组，确认一条复核意见只影响它所在的卡；
 *   - 同一回执重复提交只保留一次，不会被后一次内容覆盖；
 *   - 回执清单按分项保留强调，普通附注只是去掉外层包裹，字句仍留在原栏；
 *   - 已有未决卡时不重复追加，避免同一材料堆成多张卡。
 */

export const RECEIPT_KIND_FIELD = '措施执行对照'
export const RECEIPT_ROW_PREFIX = 9600

export function receiptGroupKey(measureNo: string): string {
  return `measure:${measureNo}`
}

export function receiptRowId(measureNo: string, receiptId: string): number {
  let hash = 0
  for (const char of `${measureNo}:${receiptId}`) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  }
  return RECEIPT_ROW_PREFIX + (hash % 300)
}

function inlineMarkup(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function receiptRow(acceptanceCase: AcceptanceCase, receiptId: string): EntryRow | null {
  const receipt = acceptanceCase.receipts.find((item) => item.id === receiptId)
  if (!receipt) return null
  return {
    id: receiptRowId(acceptanceCase.measureNo, receipt.id),
    status: receipt.accepted ? '已实收' : '待收',
    pending: !receipt.accepted,
    abnormal: false,
    措施编号: acceptanceCase.measureNo,
    现场: receipt.siteLabel,
    回执编号: receipt.receiptNo,
    验收条件: CONDITION_LABELS[receipt.condition],
    检测单位: receipt.inspector,
    实收日期: receipt.receivedAt,
    独立检测: receipt.independent ? '是' : '否',
    验收结论: receipt.accepted ? '实收' : '待复测',
    备注: receipt.derivedFrom ? '由同批南站记录补足，原回执未改写' : '',
  }
}

export function receiptBody(
  acceptanceCase: AcceptanceCase,
  receiptId: string,
  condition: ConditionKey,
): string {
  const receipt = acceptanceCase.receipts.find((item) => item.id === receiptId)
  if (!receipt) throw new Error('没有这份现场回执。')
  const items = receipt.items
    .map((item) =>
      `<li><strong>${inlineMarkup(item.item)}</strong>：${inlineMarkup(item.result)}${
        item.emphasized ? '（<strong>强调</strong>）' : ''
      }</li>`,
    )
    .join('')
  // 普通附注只去掉外层包裹：公开副本中去掉 <aside> 后字句仍留在原栏。
  return [
    `<p><strong>${inlineMarkup(receipt.siteLabel)} · ${inlineMarkup(receipt.receiptNo)}</strong>（${inlineMarkup(
      CONDITION_LABELS[receipt.condition],
    )}）</p>`,
    `<ul>${items}</ul>`,
    `<aside>${inlineMarkup(receipt.note.replace(/<[^>]+>/g, ''))}</aside>`,
    `<p>本次提交对照：${inlineMarkup(CONDITION_LABELS[condition])}。<aside>${inlineMarkup(
      acceptanceCase.conditions[condition].scope.join('；'),
    )}</aside></p>`,
  ].join('')
}

export function submitReceiptToDossier(
  report: string,
  acceptanceCase: AcceptanceCase,
  receiptId: string,
  condition: ConditionKey,
  audience: Section['audience'] = 'review',
): { dossier: Dossier; added: boolean; message: string } {
  const row = receiptRow(acceptanceCase, receiptId)
  if (!row) throw new Error('没有这份现场回执。')
  const dossier = readDossier(report)
  const groupKey = groupKeyFor('measure', acceptanceCase.measureId)
  if (hasOpenCard(dossier, groupKey)) {
    return { dossier, added: false, message: '这次可交的验收材料已在复核队列中，未重复加入。' }
  }
  const next = addEvidence(dossier, 'measure', row, receiptBody(acceptanceCase, receiptId, condition), audience, groupKey)
  saveDossier(report, next)
  return { dossier: next, added: true, message: '两站回执已加入报告证据包。' }
}

/**
 * 把本次可交的正式验收材料一起放进同一张卡：
 * 已实收且在当前路径下可确认的现场回执逐条加入，每张卡只在首次加入时创建。
 */
export function submitAcceptedMaterials(
  report: string,
  acceptanceCase: AcceptanceCase,
  condition: ConditionKey,
  audience: Section['audience'] = 'review',
): { dossier: Dossier; added: string[]; message: string } {
  const evaluation = evaluateCondition(acceptanceCase, condition)
  const added: string[] = []
  let dossier = readDossier(report)
  for (const outcome of evaluation.confirmed) {
    if (!outcome.receipt) continue
    const row = receiptRow(acceptanceCase, outcome.receipt.id)
    if (!row) continue
    const key = groupKeyFor('measure', acceptanceCase.measureId)
    // 同一来源条目只加入一次；同组已存在的其它现场材料仍可补入同一张卡。
    const existing = dossier.sectionList.some(
      (section) => section.groupKey === key && section.source === Number(row.id),
    )
    if (existing) continue
    dossier = addEvidence(
      dossier,
      'measure',
      row,
      receiptBody(acceptanceCase, outcome.receipt.id, condition),
      audience,
      key,
    )
    added.push(outcome.siteLabel)
  }
  if (added.length) saveDossier(report, dossier)
  return {
    dossier,
    added,
    message: added.length
      ? `${added.join('、')}的验收材料已加入证据包。`
      : '没有新的可交验收材料。',
  }
}

export function measureEvidenceRow(acceptanceCase: AcceptanceCase): EntryRow {
  return {
    id: acceptanceCase.measureId,
    status: '已核准',
    pending: acceptanceCase.reviewConclusion.trim() === '',
    abnormal: false,
    措施编号: acceptanceCase.measureNo,
    措施内容: acceptanceCase.measureContent,
    验收条件: `${acceptanceCase.conditions.original.version} / ${acceptanceCase.conditions.adjusted.version}`,
    复核结论: acceptanceCase.reviewConclusion,
  }
}

export function reviewEvidenceRow(acceptanceCase: AcceptanceCase): EntryRow | null {
  if (!acceptanceCase.reviewConclusion.trim()) return null
  return {
    id: acceptanceCase.reviewId ?? acceptanceCase.measureId,
    status: '已核准',
    pending: false,
    abnormal: false,
    报告编号: acceptanceCase.report,
    复核意见: acceptanceCase.reviewConclusion,
    复核标识: `验收-${acceptanceCase.measureNo}`,
    备注: `措施 ${acceptanceCase.measureNo}`,
  }
}

/**
 * 一次性把措施、复核意见和本次可交的两站回执放进同一张卡。
 * 同一张卡只建一次，确认卡内任何一条复核意见都只改这张卡。
 */
export function submitFullCard(
  report: string,
  acceptanceCase: AcceptanceCase,
  condition: ConditionKey,
  audience: Section['audience'] = 'review',
): { dossier: Dossier; added: string[]; message: string } {
  const key = groupKeyFor('measure', acceptanceCase.measureId)
  let dossier = readDossier(report)
  const added: string[] = []

  function push(kind: 'measure' | 'review', row: EntryRow, body: string, label: string) {
    const exists = dossier.sectionList.some(
      (section) => section.groupKey === key && section.kind === kind && section.source === Number(row.id),
    )
    if (exists) return
    dossier = addEvidence(dossier, kind, row, body, audience, key)
    added.push(label)
  }

  push(
    'measure',
    measureEvidenceRow(acceptanceCase),
    `<p><strong>措施 ${inlineMarkup(acceptanceCase.measureNo)}</strong>：${inlineMarkup(acceptanceCase.measureContent)}</p>${comparisonMarkup(
      acceptanceCase,
    )}${receiptChecklistMarkup(acceptanceCase, condition)}`,
    '措施',
  )

  const review = reviewEvidenceRow(acceptanceCase)
  if (review) {
    push('review', review, `<p>${inlineMarkup(acceptanceCase.reviewConclusion)}</p>`, '复核意见')
  }

  for (const outcome of evaluateCondition(acceptanceCase, condition).confirmed) {
    if (!outcome.receipt) continue
    const row = receiptRow(acceptanceCase, outcome.receipt.id)
    if (!row) continue
    push('measure', row, receiptBody(acceptanceCase, outcome.receipt.id, condition), outcome.siteLabel)
  }

  if (added.length) saveDossier(report, dossier)
  return {
    dossier,
    added,
    message: added.length ? `已加入同一张复核卡：${added.join('、')}。` : '本次可交材料已在卡中。',
  }
}

export function receiptChecklist(acceptanceCase: AcceptanceCase, condition: ConditionKey) {
  return evaluateCondition(acceptanceCase, condition).outcomes.map((outcome) => ({
    site: SITE_LABELS[outcome.site],
    receiptNo: outcome.receiptNo || '—',
    state: outcome.state,
    counted: outcome.counted,
    note: outcome.detail,
  }))
}

export function receiptChecklistMarkup(acceptanceCase: AcceptanceCase, condition: ConditionKey): string {
  const rows = receiptChecklist(acceptanceCase, condition)
    .map(
      (item) =>
        `<li><strong>${inlineMarkup(item.site)}</strong>：${inlineMarkup(item.receiptNo)} · <strong>${inlineMarkup(
          item.state,
        )}</strong><aside>${inlineMarkup(item.note)}</aside></li>`,
    )
    .join('')
  return `<ul>${rows}</ul>`
}

/**
 * 验收对照视图正文：上半展示两个现场的回执清单，下半列出两套验收条件的适用范围。
 * 分项与强调用 <strong>，普通附注用 <aside>；这两种标记进入公开副本时
 * 会去掉外层包裹，但字句仍留在原栏。
 */
export function comparisonMarkup(acceptanceCase: AcceptanceCase): string {
  const sites = (['north', 'south'] as const)
    .map((site) => {
      const receipts = acceptanceCase.receipts.filter((receipt) => receipt.site === site)
      const items = receipts
        .map(
          (receipt) =>
            `<li><strong>${inlineMarkup(receipt.receiptNo)}</strong>（${inlineMarkup(
              CONDITION_LABELS[receipt.condition],
            )}）· <strong>${inlineMarkup(receipt.accepted ? '已实收' : '待复测')}</strong><aside>${inlineMarkup(
              receipt.note,
            )}</aside></li>`,
        )
        .join('')
      return `<p><strong>${inlineMarkup(SITE_LABELS[site])}</strong></p><ul>${items || '<li>暂无回执</li>'}</ul>`
    })
    .join('')

  const conditions = (['original', 'adjusted'] as const)
    .map((key) => {
      const condition = acceptanceCase.conditions[key]
      const scope = condition.scope.map((item) => `<li>${inlineMarkup(item)}</li>`).join('')
      return `<p><strong>${inlineMarkup(condition.label)}（${inlineMarkup(condition.version)}）</strong><aside>${inlineMarkup(
        `${condition.approvedBy} · ${condition.approvedAt}`,
      )}</aside></p><ul>${scope}</ul>`
    })
    .join('')

  return `<p><strong>措施 ${inlineMarkup(acceptanceCase.measureNo)}</strong>：${inlineMarkup(
    acceptanceCase.measureContent,
  )}</p>${sites}<p><strong>验收条件适用范围</strong></p>${conditions}`
}
