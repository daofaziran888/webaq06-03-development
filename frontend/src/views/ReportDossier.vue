<template>
  <section class="page dossier">
    <header class="page-head">
      <div>
        <h2>报告证据包</h2>
        <p class="page-desc">从报告相关记录摘录证据，复核后签发公开副本。</p>
      </div>
      <RouterLink to="/dossier/intake">报告来件登记</RouterLink>
    </header>
    <label class="filter-item">报告编号
      <select v-model="report">
        <option v-for="row in reports" :key="row.id" :value="String(row['报告编号'])">{{ row['报告编号'] }} · {{ row['报告标题'] }}</option>
      </select>
    </label>
    <form v-if="report" class="evidence-form" @submit.prevent="addSection">
      <h3>选取业务记录</h3>
      <label>证据类型 <select v-model="kind"><option v-for="(item, name) in evidenceKinds" :key="name" :value="name">{{ item.label }}</option></select></label>
      <label>来源条目 <select v-model="source" required>
        <option value="">选择同报告条目</option>
        <option v-for="row in availableRows" :key="row.id" :value="String(row.id)">{{ row[evidenceKinds[kind].title] }} · {{ row[evidenceKinds[kind].detail] }}</option>
      </select></label>
      <label>使用范围 <select v-model="audience"><option value="review">内部复核</option><option value="public">公开副本</option></select></label>
      <label>证据说明 <textarea v-model="body" placeholder="支持段落和重点标记" required></textarea></label>
      <button class="btn primary" type="submit">加入复核材料</button>
    </form>
    <p role="status">{{ message }}</p>
    <section v-if="acceptanceCards.length" aria-label="验收材料对照" data-testid="dossier-acceptance">
      <h3>验收材料对照</h3>
      <article v-for="card in acceptanceCards" :key="card.measureNo" class="evidence-card">
        <h4>措施 {{ card.measureNo }} · {{ card.measureContent }}</h4>
        <p>{{ card.pathLabel }} · 可确认 {{ card.confirmable }} 项 · 回执 {{ card.receipts }} 份</p>
        <DossierContent :body="card.markup" audience="review" />
      </article>
    </section>
    <section aria-label="复核材料">
      <h3>复核材料</h3>
      <p v-if="!cardList.length">本报告还没有复核材料。</p>
      <article v-for="card in cardList" :key="card.key" class="evidence-card" :data-testid="`card-${card.key}`">
        <h4>{{ card.title }}</h4>
        <p>{{ card.audience === 'public' ? '公开副本' : '内部复核' }} · {{ decisions[card.decision] }}</p>
        <div v-for="item in card.items" :key="item.id" class="card-item">
          <h5>{{ evidenceKinds[item.kind].label }} · {{ item.title }}</h5>
          <DossierContent :body="item.body" audience="review" />
        </div>
        <button class="btn" type="button" @click="decide(card.key, 'accepted')">确认材料</button>
        <button class="btn" type="button" @click="decide(card.key, 'returned')">退回材料</button>
      </article>
    </section>
    <section aria-label="公开预览">
      <h3>公开预览</h3>
      <p v-if="!publicSections.length">暂无可签发的公开证据。</p>
      <article v-for="item in publicSections" :key="item.id" class="evidence-card">
        <h4>{{ item.title }}</h4>
        <DossierContent :body="item.body" audience="public" />
      </article>
      <button class="btn primary" type="button" :disabled="!publicSections.length" @click="issue">签发公开副本</button>
    </section>
    <section aria-label="签发记录">
      <h3>签发记录</h3>
      <p v-if="!dossier.editions.length">本报告尚未签发。</p>
      <article v-for="edition in dossier.editions" :key="edition.number" class="evidence-card">
        <h4>第 {{ edition.number }} 版 · {{ edition.state === 'issued' ? '已签发' : '已归档' }}</h4>
        <p>含 {{ edition.sections.length }} 条证据</p>
        <button class="btn" type="button" @click="download(edition)">下载公开副本</button>
        <button v-if="edition.state === 'issued'" class="btn" type="button" @click="archive(edition.number)">归档此版本</button>
      </article>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { listRows } from '@/data/local-store'
import { listAcceptanceCases } from '@/data/acceptance-store'
import { comparisonMarkup } from '@/dossier/acceptance-record'
import { CONDITION_LABELS, confirmationLedger } from '@/domain/acceptance'
import DossierContent from './DossierContent.vue'
import { publicEditionDocument } from '@/dossier/edition'
import { addEvidence, archiveEdition, cardKey, decideCard, eligibleSections, evidenceKinds, groupSections, issueEdition, readDossier, saveDossier } from '@/dossier/records'
import type { Edition, EvidenceKind, Section } from '@/dossier/records'

const reports = listRows('report')
const report = ref(String(reports[0]?.['报告编号'] ?? ''))
const kind = ref<EvidenceKind>('indicator')
const source = ref('')
const body = ref('')
const audience = ref<Section['audience']>('review')
const dossier = ref(readDossier(report.value))
const message = ref('')
const decisions = { pending: '待复核', accepted: '已确认', returned: '已退回' }
const availableRows = computed(() => listRows(kind.value).filter(row => String(row['报告编号'] ?? '') === report.value))
const publicSections = computed(() => eligibleSections(dossier.value))
// 报告证据包也展示措施验收对照，列出两站回执与两套条件适用范围。
const acceptanceCards = computed(() =>
  listAcceptanceCases()
    .filter(item => item.report === report.value)
    .map(item => {
      const path = item.path ?? 'original'
      const evaluation = confirmationLedger(item)[path]
      return {
        measureNo: item.measureNo,
        measureContent: item.measureContent,
        pathLabel: CONDITION_LABELS[path],
        confirmable: evaluation.confirmableCount,
        receipts: item.receipts.length,
        markup: comparisonMarkup(item),
      }
    }),
)
// 同一措施及它的复核意见归入一张卡；确认只改这张卡内的条目。
const cardList = computed(() =>
  groupSections(dossier.value.sectionList).map(items => ({
    key: cardKey(items[0]),
    title: items.map(item => item.title).join(' · '),
    items,
    audience: items.every(item => item.audience === 'public') ? 'public' : 'review',
    decision: items.some(item => item.decision === 'pending') ? 'pending' : items[0].decision,
  })),
)

watch(kind, () => { source.value = '' })
watch(report, value => {
  dossier.value = readDossier(value)
  source.value = ''
  body.value = ''
  message.value = ''
})

function persist(next: typeof dossier.value, status: string) {
  saveDossier(report.value, next)
  dossier.value = next
  message.value = status
}

function addSection() {
  const row = availableRows.value.find(item => String(item.id) === source.value)
  if (!row) return
  try {
    persist(addEvidence(dossier.value, kind.value, row, body.value, audience.value), '材料已加入复核。')
    body.value = ''
  } catch (error) {
    message.value = error instanceof Error ? error.message : '材料未保存。'
  }
}

function decide(key: string, decision: Section['decision']) {
  persist(decideCard(dossier.value, key, decision), decisions[decision])
}

function issue() {
  const next = issueEdition(dossier.value)
  persist(next, `第 ${next.sequence} 版已签发。`)
}

function archive(number: number) {
  persist(archiveEdition(dossier.value, number), `第 ${number} 版已归档。`)
}

function download(edition: Edition) {
  const blob = new Blob([publicEditionDocument(report.value, edition)], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `公开证据包-第${edition.number}版.html`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
</script>

<style scoped>
.dossier { display: grid; gap: 1rem; }
.evidence-form { display: grid; gap: .6rem; justify-items: start; }
.evidence-form label { display: flex; gap: .6rem; align-items: start; }
.evidence-form textarea { width: min(38rem, 65vw); min-height: 5rem; }
.evidence-card { border: 1px solid #c3c8d2; padding: .8rem; margin: .5rem 0; }
.evidence-card .btn { margin-right: .4rem; }
</style>
