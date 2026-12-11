import type { EntryRow } from '@/data/types'

/**
 * 措施执行验收对照。
 *
 * 同一条处置措施可能同时存在两套主管核准的验收条件：
 *   - 原验收：北站已凭独立检测回执实收，南站可按原条件补足；
 *   - 调整后验收：南站同批记录已按新条件检测并实收，北站旧件只能作历史参考。
 *
 * 两条线各自按「条件 + 现场 + 回执」计数，不能只按措施号把两站加总，
 * 也不能在切换条件时清掉原验收已经计入的北站实收。
 */

export type ConditionKey = 'original' | 'adjusted'
export type SiteKey = 'north' | 'south'

export const SITE_LABELS: Record<SiteKey, string> = { north: '北站', south: '南站' }
export const CONDITION_LABELS: Record<ConditionKey, string> = {
  original: '原验收',
  adjusted: '调整后验收',
}

export interface AcceptanceCondition {
  key: ConditionKey
  label: string
  version: string
  approvedBy: string
  approvedAt: string
  /** 这套验收条件在本次交接中的适用范围。 */
  scope: string[]
  /** 验收依据核对项。 */
  basis: string[]
}

export interface ReceiptItem {
  item: string
  result: string
  /** 关键结论，界面上以粗体强调。 */
  emphasized?: boolean
}

export interface SiteReceipt {
  id: string
  /** 证据包里引用该回执时使用的稳定编号。 */
  sourceId: number
  site: SiteKey
  siteLabel: string
  receiptNo: string
  condition: ConditionKey
  receivedAt: string
  inspector: string
  independent: boolean
  accepted: boolean
  acceptedUnder?: ConditionKey
  /** 由另一条记录派生出的补足回执，不覆盖原回执。 */
  derivedFrom?: string
  items: ReceiptItem[]
  note: string
}

export interface AcceptanceClaim {
  receiptId: string
  site: SiteKey
  condition: ConditionKey
  claimedAt: string
  reviewId?: number
}

export interface AcceptanceCase {
  measureNo: string
  measureId: number
  measureContent: string
  report: string
  conditions: Record<ConditionKey, AcceptanceCondition>
  receipts: SiteReceipt[]
  claims: AcceptanceClaim[]
  reviewConclusion: string
  reviewId?: number
  path: ConditionKey | null
}

export type SiteState = '可确认' | '待补足' | '待复测' | '仅历史参考' | '待提交'

export interface SiteOutcome {
  site: SiteKey
  siteLabel: string
  condition: ConditionKey
  receipt: SiteReceipt | null
  receiptNo: string
  counted: boolean
  confirmable: boolean
  state: SiteState
  detail: string
}

export interface ConditionEvaluation {
  key: ConditionKey
  label: string
  condition: AcceptanceCondition
  outcomes: SiteOutcome[]
  confirmed: SiteOutcome[]
  pending: SiteOutcome[]
  confirmableCount: number
  ready: boolean
  blockers: string[]
}

export interface BasisCheck {
  item: string
  required: boolean
  passed: boolean
  detail: string
}

export interface BasisVerification {
  condition: ConditionKey
  checks: BasisCheck[]
  passed: boolean
  blockers: string[]
}

export interface SiteComparison {
  site: SiteKey
  siteLabel: string
  receipts: SiteReceipt[]
  claims: AcceptanceClaim[]
  statusText: string
}

export interface AcceptanceComparison {
  measureNo: string
  measureContent: string
  report: string
  path: ConditionKey | null
  conditions: ConditionEvaluation[]
  sites: SiteComparison[]
  reviewConclusion: string
}

export interface ClaimResult {
  case: AcceptanceCase
  claimed: boolean
  duplicate: boolean
  message: string
  receipt: SiteReceipt | null
}

function receiptFor(
  acceptanceCase: AcceptanceCase,
  site: SiteKey,
  condition: ConditionKey,
): SiteReceipt | undefined {
  return acceptanceCase.receipts.find(
    (receipt) =>
      receipt.site === site &&
      receipt.condition === condition &&
      receipt.accepted &&
      !receipt.derivedFrom,
  )
}

function supplementFor(
  acceptanceCase: AcceptanceCase,
  site: SiteKey,
  condition: ConditionKey,
): SiteReceipt | undefined {
  return acceptanceCase.receipts.find(
    (receipt) =>
      receipt.site === site &&
      receipt.condition === condition &&
      receipt.accepted &&
      Boolean(receipt.derivedFrom),
  )
}

function outcomeFor(acceptanceCase: AcceptanceCase, condition: ConditionKey, site: SiteKey): SiteOutcome {
  const direct = receiptFor(acceptanceCase, site, condition)
  const supplement = supplementFor(acceptanceCase, site, condition)
  const receipt = direct ?? supplement ?? null
  const other = acceptanceCase.receipts.find(
    (item) => item.site === site && item.condition !== condition && item.accepted,
  )

  if (receipt) {
    return {
      site,
      siteLabel: SITE_LABELS[site],
      condition,
      receipt,
      receiptNo: receipt.receiptNo,
      counted: true,
      confirmable: true,
      state: '可确认',
      detail:
        supplement && site === 'south'
          ? '南站已补足原验收，正式验收材料可确认。'
          : condition === 'original' && site === 'north'
            ? '既有北站实收可计入原验收续办。'
            : condition === 'adjusted' && site === 'south'
              ? '南站同批记录已按调整后条件检测并实收，可直接确认。'
              : '验收材料齐全，可确认。',
    }
  }

  if (condition === 'adjusted' && site === 'north' && other) {
    return {
      site,
      siteLabel: SITE_LABELS[site],
      condition,
      receipt: other,
      receiptNo: other.receiptNo,
      counted: false,
      confirmable: false,
      state: '仅历史参考',
      detail: '北站旧回执只证明原条件下的真实完成，补收复测前不能确认成新验收。',
    }
  }

  if (condition === 'original' && site === 'south' && other) {
    return {
      site,
      siteLabel: SITE_LABELS[site],
      condition,
      receipt: other,
      receiptNo: other.receiptNo,
      counted: false,
      confirmable: false,
      state: '待补足',
      detail: '南站记录按调整后条件检测，可补足原验收后再确认。',
    }
  }

  if (condition === 'adjusted' && site === 'north') {
    return {
      site,
      siteLabel: SITE_LABELS[site],
      condition,
      receipt: null,
      receiptNo: '',
      counted: false,
      confirmable: false,
      state: '待复测',
      detail: '按调整后验收办理时，北站需补收并复测后才能确认。',
    }
  }

  if (condition === 'original' && site === 'south') {
    return {
      site,
      siteLabel: SITE_LABELS[site],
      condition,
      receipt: null,
      receiptNo: '',
      counted: false,
      confirmable: false,
      state: '待补足',
      detail: '南站尚未提交原验收记录，可在对照视图补足。',
    }
  }

  return {
    site,
    siteLabel: SITE_LABELS[site],
    condition,
    receipt: null,
    receiptNo: '',
    counted: false,
    confirmable: false,
    state: '待提交',
    detail: '现场尚未提交该条件下的验收记录。',
  }
}

export function evaluateCondition(
  acceptanceCase: AcceptanceCase,
  condition: ConditionKey,
): ConditionEvaluation {
  const outcomes = (['north', 'south'] as SiteKey[]).map((site) =>
    outcomeFor(acceptanceCase, condition, site),
  )
  const confirmed = outcomes.filter((item) => item.counted)
  const pending = outcomes.filter((item) => !item.counted)
  const blockers = pending.map((item) => `${item.siteLabel}：${item.detail}`)
  return {
    key: condition,
    label: CONDITION_LABELS[condition],
    condition: acceptanceCase.conditions[condition],
    outcomes,
    confirmed,
    pending,
    confirmableCount: confirmed.length,
    // 南站可先确认、北站待复测也属于「本次可交」的一部分，
    // 因此 ready 表示已有可确认材料，而不是两站都已确认。
    ready: confirmed.length > 0,
    blockers,
  }
}

/**
 * 按「条件 + 现场」分别计数。只按措施号累计会把北站旧验收算进调整后验收，
 * 在「南站先实收、北站待复测」的情形下错结为两站都完成。
 */
export function confirmedSites(
  acceptanceCase: AcceptanceCase,
  condition: ConditionKey,
): string[] {
  return evaluateCondition(acceptanceCase, condition).confirmed.map((item) => item.siteLabel)
}

export function confirmationLedger(
  acceptanceCase: AcceptanceCase,
): Record<ConditionKey, ConditionEvaluation> {
  return {
    original: evaluateCondition(acceptanceCase, 'original'),
    adjusted: evaluateCondition(acceptanceCase, 'adjusted'),
  }
}

/**
 * 复核员在对照视图提交南站记录。
 *
 * - 同一份南站记录无论重复提交多少次，只认领一次；
 * - 走原验收时生成一条补足回执，原回执保持不变；
 * - 走调整后验收时只登记认领，不改写北站旧回执。
 */
export function claimSouthRecord(
  acceptanceCase: AcceptanceCase,
  condition: ConditionKey = 'adjusted',
  claimedAt = '',
): ClaimResult {
  const south = acceptanceCase.receipts.find(
    (receipt) => receipt.site === 'south' && receipt.condition === 'adjusted' && !receipt.derivedFrom,
  )
  if (!south) {
    return {
      case: acceptanceCase,
      claimed: false,
      duplicate: false,
      message: '没有可认领的南站现场记录。',
      receipt: null,
    }
  }
  const alreadyClaimed = acceptanceCase.claims.some((claim) => claim.receiptId === south.id)
  let receipts = acceptanceCase.receipts
  let claimedReceipt: SiteReceipt = south
  let supplementCreated = false
  if (condition === 'original') {
    const supplementId = `${south.id}:original`
    const existing = receipts.find((receipt) => receipt.id === supplementId)
    if (!existing) {
      claimedReceipt = {
        ...south,
        id: supplementId,
        sourceId: south.sourceId + 100,
        receiptNo: `${south.receiptNo}-补`,
        condition: 'original',
        accepted: true,
        acceptedUnder: 'original',
        derivedFrom: south.id,
        receivedAt: claimedAt || south.receivedAt,
        note: '按原验收条件补足南站记录，引用同批检测结果，未改写北站回执。',
      }
      receipts = [...receipts, claimedReceipt]
      supplementCreated = true
    } else {
      claimedReceipt = existing
    }
  }

  // 同一份南站记录只认领一次：已认领后再次提交不再新增认领，
  // 只允许在原验收下补出尚缺的补足回执，不改写既有北站回执。
  if (alreadyClaimed) {
    return {
      case:
        supplementCreated
          ? { ...acceptanceCase, receipts, path: condition }
          : { ...acceptanceCase, path: condition },
      claimed: false,
      duplicate: true,
      message: supplementCreated
        ? '南站记录已认领，本次只补足原验收，不重复计量。'
        : '南站记录已认领，本次不重复计量。',
      receipt: claimedReceipt,
    }
  }

  const claim: AcceptanceClaim = {
    receiptId: south.id,
    site: 'south',
    condition,
    claimedAt,
  }
  return {
    case: {
      ...acceptanceCase,
      receipts,
      claims: [...acceptanceCase.claims, claim],
      path: condition,
    },
    claimed: true,
    duplicate: false,
    message:
      condition === 'original'
        ? '南站记录已认领并补足原验收，本次只记一次。'
        : '南站记录已认领，本次只记一次。',
    receipt: claimedReceipt,
  }
}

/** 续办 / 转办只切换办理路径，不清空已认领回执和原验收计数。 */
export function setAcceptancePath(
  acceptanceCase: AcceptanceCase,
  path: ConditionKey,
): AcceptanceCase {
  return { ...acceptanceCase, path }
}

export function verifyAcceptanceBasis(
  acceptanceCase: AcceptanceCase,
  condition: ConditionKey,
): BasisVerification {
  const evaluation = evaluateCondition(acceptanceCase, condition)
  const outcomes = evaluation.outcomes
  const checks: BasisCheck[] = [
    {
      item: '措施编号与主管核准的验收条件对应',
      required: true,
      passed: Boolean(acceptanceCase.measureNo) && acceptanceCase.conditions[condition].approvedAt !== '',
      detail: `${acceptanceCase.measureNo} · ${acceptanceCase.conditions[condition].version}`,
    },
  ]

  for (const outcome of outcomes) {
    checks.push({
      item:
        condition === 'adjusted' && outcome.site === 'north'
          ? '北站补收复测回执'
          : `${outcome.siteLabel}${CONDITION_LABELS[condition]}回执`,
      required: true,
      passed: outcome.counted,
      detail: outcome.counted
        ? `${outcome.receiptNo} · ${outcome.detail}`
        : outcome.detail,
    })
  }

  const independent = acceptanceCase.receipts.some(
    (receipt) => receipt.independent && receipt.condition === condition && receipt.accepted,
  )
  checks.push({
    item: '独立检测回执',
    required: condition === 'original',
    passed: independent,
    detail: independent ? '存在独立检测回执，可核对真实完成。' : '尚无该条件下的独立检测回执。',
  })

  const written = acceptanceCase.reviewConclusion.trim() !== ''
  checks.push({
    item: '复核结论已回写处置措施待办',
    required: true,
    passed: written,
    detail: written ? '复核结论已回写。' : '尚未从原措施点提交复核。',
  })

  const blockers = checks.filter((check) => check.required && !check.passed).map((check) => check.item)
  return { condition, checks, passed: blockers.length === 0, blockers }
}

export function buildAcceptanceComparison(acceptanceCase: AcceptanceCase): AcceptanceComparison {
  const original = evaluateCondition(acceptanceCase, 'original')
  const adjusted = evaluateCondition(acceptanceCase, 'adjusted')
  const sites: SiteComparison[] = (['north', 'south'] as SiteKey[]).map((site) => {
    const receipts = acceptanceCase.receipts.filter((receipt) => receipt.site === site)
    const claims = acceptanceCase.claims.filter((claim) => claim.site === site)
    const northOriginal = site === 'north' && receipts.some((receipt) => receipt.condition === 'original')
    const southAdjusted = site === 'south' && receipts.some((receipt) => receipt.condition === 'adjusted')
    const southOriginal = site === 'south' && receipts.some((receipt) => receipt.condition === 'original')
    const statusText =
      site === 'north'
        ? northOriginal
          ? '原验收已实收；调整后验收下旧件仅作历史参考'
          : '待复测'
        : southAdjusted
          ? southOriginal
            ? '调整后验收已实收；原验收已补足'
            : '调整后验收已实收；原验收待补足'
          : '待提交'
    return { site, siteLabel: SITE_LABELS[site], receipts, claims, statusText }
  })

  return {
    measureNo: acceptanceCase.measureNo,
    measureContent: acceptanceCase.measureContent,
    report: acceptanceCase.report,
    path: acceptanceCase.path,
    conditions: [original, adjusted],
    sites,
    reviewConclusion: acceptanceCase.reviewConclusion,
  }
}

/** 复核结论回写到处置措施待办，不改动现场回执。 */
export function writebackReviewToMeasure(
  measureRows: EntryRow[],
  measureNo: string,
  conclusion: string,
): EntryRow[] {
  return measureRows.map((row) =>
    String(row['措施编号'] ?? '') === measureNo
      ? { ...row, 复核结论: conclusion, status: '已核准', pending: false }
      : row,
  )
}

export interface ShiftReviewOptions {
  reviewer: string
  reviewDate: string
}

export interface ShiftReviewResult {
  case: AcceptanceCase
  measureRows: EntryRow[]
  reviewRows: EntryRow[]
  review: EntryRow
  opinion: string
}

/**
 * 下一班从原措施点提交复核：生成复核意见、回写措施待办，
 * 并把本次可交的验收结论写入复核文本。
 */
export function submitShiftReview(
  acceptanceCase: AcceptanceCase,
  measureRows: EntryRow[],
  reviewRows: EntryRow[],
  options: ShiftReviewOptions,
): ShiftReviewResult {
  const path = acceptanceCase.path ?? 'original'
  const evaluation = evaluateCondition(acceptanceCase, path)
  const parts = evaluation.outcomes.map(
    (outcome) => `${outcome.siteLabel}${outcome.state}${outcome.receiptNo ? `（${outcome.receiptNo}）` : ''}`,
  )
  const opinion = `双站验收按${CONDITION_LABELS[path]}续办：${parts.join('；')}。${
    evaluation.pending.length ? `待办：${evaluation.pending.map((item) => item.siteLabel).join('、')}。` : '两站材料齐全。'
  }`
  const id = Math.max(0, ...reviewRows.map((row) => Number(row.id) || 0)) + 1
  const review: EntryRow = {
    id,
    status: '已核准',
    pending: false,
    abnormal: false,
    报告编号: acceptanceCase.report,
    复核意见: opinion,
    复核日期: options.reviewDate,
    复核标识: `验收-${acceptanceCase.measureNo}`,
    经手分析师: options.reviewer,
    登记日期: options.reviewDate,
    备注: `措施 ${acceptanceCase.measureNo}`,
  }
  const nextCase: AcceptanceCase = {
    ...acceptanceCase,
    path,
    reviewConclusion: opinion,
    reviewId: id,
    claims: acceptanceCase.claims.map((claim) =>
      claim.reviewId === undefined ? { ...claim, reviewId: id } : claim,
    ),
  }
  return {
    case: nextCase,
    measureRows: writebackReviewToMeasure(measureRows, acceptanceCase.measureNo, opinion),
    reviewRows: [...reviewRows, review],
    review,
    opinion,
  }
}

export function acceptanceSnapshot(acceptanceCase: AcceptanceCase) {
  const ledger = confirmationLedger(acceptanceCase)
  const claims = new Set(acceptanceCase.claims.map((claim) => claim.receiptId))
  return {
    measureNo: acceptanceCase.measureNo,
    path: acceptanceCase.path,
    originalConfirmed: ledger.original.confirmableCount,
    adjustedConfirmed: ledger.adjusted.confirmableCount,
    claims: claims.size,
    reviewWritten: acceptanceCase.reviewConclusion.trim() !== '',
  }
}
