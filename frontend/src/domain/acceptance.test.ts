// @ts-nocheck
import { describe, it, expect, beforeEach } from 'vitest'

import { cloneSeedAcceptanceCases } from '@/data/acceptance-seed'
import {
  buildAcceptanceComparison,
  claimSouthRecord,
  confirmationLedger,
  confirmedSites,
  setAcceptancePath,
  submitShiftReview,
  verifyAcceptanceBasis,
} from '@/domain/acceptance'
import { reportContent } from '@/dossier/content'
import {
  addEvidence,
  decideCard,
  groupSections,
  groupKeyFor,
  readDossier,
  saveDossier,
} from '@/dossier/records'
import {
  comparisonMarkup,
  receiptBody,
  receiptChecklistMarkup,
  receiptRow,
  submitFullCard,
  submitReceiptToDossier,
} from '@/dossier/acceptance-record'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
    configurable: true,
  })
})

function freshCase() {
  return cloneSeedAcceptanceCases()[0]
}

describe('双站验收条件对照', () => {
  it('原验收下北站既有实收可计入，南站需补足', () => {
    const ledger = confirmationLedger(freshCase())
    expect(ledger.original.confirmed.map(item => item.siteLabel)).toEqual(['北站'])
    expect(ledger.original.outcomes.find(item => item.site === 'south').state).toBe('待补足')
  })

  it('调整后验收下只认南站，北站旧件仅作历史参考', () => {
    const ledger = confirmationLedger(freshCase())
    expect(ledger.adjusted.confirmed.map(item => item.siteLabel)).toEqual(['南站'])
    const north = ledger.adjusted.outcomes.find(item => item.site === 'north')
    expect(north.state).toBe('仅历史参考')
    expect(north.counted).toBe(false)
    expect(north.receipt.receiptNo).toBe('RC-N-0731')
  })

  it('只按措施号累计两站会错结，按条件分别计数不会', () => {
    const acceptanceCase = freshCase()
    const naiveTotal = acceptanceCase.receipts.filter(receipt => receipt.accepted).length
    expect(naiveTotal).toBe(2)
    expect(confirmedSites(acceptanceCase, 'adjusted')).toEqual(['南站'])
    expect(confirmedSites(acceptanceCase, 'adjusted')).not.toContain('北站')
  })

  it('对照视图展示两站回执与两套条件适用范围', () => {
    const comparison = buildAcceptanceComparison(freshCase())
    expect(comparison.sites.map(site => site.siteLabel)).toEqual(['北站', '南站'])
    expect(comparison.sites[0].receipts.map(r => r.receiptNo)).toContain('RC-N-0731')
    expect(comparison.sites[1].receipts.map(r => r.receiptNo)).toContain('RC-S-0812')
    expect(comparison.conditions.map(item => item.key)).toEqual(['original', 'adjusted'])
    expect(comparison.conditions[1].condition.scope.join('')).toContain('补收')
  })

  it('切换办理路径不清空已认领的北站实收', () => {
    let acceptanceCase = claimSouthRecord(freshCase(), 'adjusted', '2026-12-11').case
    acceptanceCase = setAcceptancePath(acceptanceCase, 'original')
    const ledger = confirmationLedger(acceptanceCase)
    expect(ledger.original.confirmed.map(item => item.siteLabel)).toEqual(['北站'])
    expect(acceptanceCase.claims.length).toBe(1)
    expect(acceptanceCase.claims[0].condition).toBe('adjusted')
  })
})

describe('南站记录认领与续办', () => {
  it('同一南站记录重复提交只认领一次', () => {
    const first = claimSouthRecord(freshCase(), 'adjusted', '2026-12-11')
    expect(first.claimed).toBe(true)
    const second = claimSouthRecord(first.case, 'adjusted', '2026-12-12')
    expect(second.claimed).toBe(false)
    expect(second.duplicate).toBe(true)
    expect(second.case.claims.length).toBe(1)
  })

  it('原验收续办生成补足回执，不改写北站原回执', () => {
    const before = freshCase()
    const northBefore = before.receipts.find(receipt => receipt.site === 'north')
    const result = claimSouthRecord(before, 'original', '2026-12-11')
    expect(result.claimed).toBe(true)
    const northAfter = result.case.receipts.find(receipt => receipt.site === 'north')
    expect(northAfter).toEqual(northBefore)
    const supplement = result.case.receipts.find(receipt => receipt.site === 'south' && receipt.derivedFrom)
    expect(supplement.receiptNo).toBe('RC-S-0812-补')
    expect(confirmationLedger(result.case).original.confirmed.map(item => item.siteLabel)).toEqual(['北站', '南站'])
  })

  it('原验收补足后两站正式材料都可确认，调整后验收只可确认南站', () => {
    const original = claimSouthRecord(freshCase(), 'original', '2026-12-11').case
    expect(verifyAcceptanceBasis(original, 'original').blockers).toHaveLength(1)
    expect(verifyAcceptanceBasis(original, 'original').blockers[0]).toContain('复核结论')
    expect(confirmationLedger(original).original.confirmableCount).toBe(2)

    const adjusted = claimSouthRecord(freshCase(), 'adjusted', '2026-12-11').case
    expect(confirmationLedger(adjusted).adjusted.confirmableCount).toBe(1)
    expect(confirmationLedger(adjusted).adjusted.pending[0].site).toBe('north')
  })

  it('复核结论回写到处置措施待办并生成复核意见', () => {
    const acceptanceCase = claimSouthRecord(freshCase(), 'original', '2026-12-11').case
    const measures = [{ id: 901, status: '已核准', pending: true, abnormal: false, 措施编号: 'MEAS-0901', 复核结论: '' }]
    const result = submitShiftReview(acceptanceCase, measures, [], { reviewer: '下一班', reviewDate: '2026-12-12' })
    expect(result.expression).toBeUndefined()
    expect(result.measureRows[0].复核结论).toContain('南站')
    expect(result.measureRows[0].pending).toBe(false)
    expect(result.reviewRows).toHaveLength(1)
    expect(result.case.reviewConclusion).toBe(result.opinion)
    expect(result.case.claims[0].reviewId).toBe(result.review.id)
  })
})

describe('证据包按卡确认与回执保留', () => {
  it('同一措施的现场回执与复核意见归入同一张卡，确认不影响另一张卡', () => {
    let dossier = { sectionList: [], editions: [], sequence: 0 }
    const key = groupKeyFor('measure', 901)
    dossier = addEvidence(dossier, 'measure', { id: 901, status: '已核准', pending: false, abnormal: false, 措施内容: '增加移动供电车' }, '<p>措施</p>', 'review', key)
    dossier = addEvidence(dossier, 'review', { id: 902, status: '已核准', pending: false, abnormal: false, 复核意见: '复核意见' }, '<p>复核</p>', 'review', key)
    dossier = addEvidence(dossier, 'measure', { id: 903, status: '已核准', pending: false, abnormal: false, 措施内容: '另一措施' }, '<p>另一措施</p>', 'review', groupKeyFor('measure', 903))

    expect(groupSections(dossier.sectionList)).toHaveLength(2)
    const decided = decideCard(dossier, key, 'accepted')
    expect(decided.sectionList.filter(section => section.groupKey === key).every(section => section.decision === 'accepted')).toBe(true)
    expect(decided.sectionList.find(section => section.source === 903).decision).toBe('pending')
  })

  it('重复提交同一南站记录只加入一次，北站回执不被改写', () => {
    const acceptanceCase = claimSouthRecord(freshCase(), 'adjusted', '2026-12-11').case
    const south = acceptanceCase.receipts.find(receipt => receipt.site === 'south' && receipt.condition === 'adjusted')
    const northBefore = acceptanceCase.receipts.find(receipt => receipt.site === 'north')

    const first = submitReceiptToDossier('REPO-0001', acceptanceCase, south.id, 'adjusted')
    expect(first.added).toBe(true)
    const second = submitReceiptToDossier('REPO-0001', acceptanceCase, south.id, 'adjusted')
    expect(second.added).toBe(false)
    expect(readDossier('REPO-0001').sectionList).toHaveLength(1)

    const northAfter = acceptanceCase.receipts.find(receipt => receipt.site === 'north')
    expect(northAfter).toEqual(northBefore)
  })

  it('再次进入后同时核对北站原回执，可交材料仍只计一次', () => {
    const acceptanceCase = claimSouthRecord(freshCase(), 'original', '2026-12-11').case
    const north = acceptanceCase.receipts.find(receipt => receipt.site === 'north')
    const row = receiptRow(acceptanceCase, north.id)
    expect(row?.现场).toBe('北站')
    expect(row?.回执编号).toBe('RC-N-0731')

    const first = submitFullCard('REPO-0001', acceptanceCase, 'original')
    expect(first.added).toContain('措施')
    expect(first.added).toContain('北站')
    expect(first.added).toContain('南站')
    const before = readDossier('REPO-0001').sectionList
    expect(before).toHaveLength(3)

    // 再次进入：不重复加入，同一张卡仍只有三条。
    const second = submitFullCard('REPO-0001', acceptanceCase, 'original')
    expect(second.added).toHaveLength(0)
    expect(readDossier('REPO-0001').sectionList).toHaveLength(3)
    // 北站原回执只被登记一次（按来源条目计，不按正文引用计）。
    const northSource = receiptRow(acceptanceCase, north.id).id
    expect(before.filter(section => section.source === northSource)).toHaveLength(1)
  })

  it('回执清单分项保留强调，普通附注去掉外层后字句仍留在原栏', () => {
    const acceptanceCase = freshCase()
    const north = acceptanceCase.receipts.find(receipt => receipt.site === 'north')
    const markup = receiptBody(acceptanceCase, north.id, 'original')
    const review = reportContent(markup, 'review')
    expect(review.querySelectorAll('strong').length).toBeGreaterThan(0)

    const publicFrag = reportContent(markup, 'public')
    expect(publicFrag.querySelector('aside')).toBeNull()
    expect(publicFrag.textContent).toContain('北站回执由独立检测机构出具')
    expect(publicFrag.textContent).toContain('移动供电车到位')

    const checklist = receiptChecklistMarkup(acceptanceCase, 'adjusted')
    const checklistPublic = reportContent(checklist, 'public')
    expect(checklistPublic.textContent).toContain('仅历史参考')
    expect(checklistPublic.textContent).toContain('南站')

    const comparisonPublic = reportContent(comparisonMarkup(acceptanceCase), 'public')
    expect(comparisonPublic.textContent).toContain('验收条件适用范围')
    expect(comparisonPublic.textContent).toContain('补收并复测')
    expect(comparisonPublic.querySelector('aside')).toBeNull()
  })

  it('对照视图的每张回执都有稳定来源编号', () => {
    const acceptanceCase = freshCase()
    const first = receiptRow(acceptanceCase, 'receipt-north-original')
    const again = receiptRow(acceptanceCase, 'receipt-north-original')
    expect(first.id).toBe(again.id)
    expect(first.id).not.toBe(receiptRow(acceptanceCase, 'receipt-south-adjusted').id)
  })
})
