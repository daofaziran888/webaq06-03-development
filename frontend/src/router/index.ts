import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import ReportDossier from '@/views/ReportDossier.vue'
import DossierIntake from '@/views/DossierIntake.vue'
import AcceptanceComparison from '@/views/AcceptanceComparison.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/dossier/intake', name: 'dossier-intake', component: DossierIntake },
    { path: '/dossier', name: 'dossier', component: ReportDossier },
    { path: '/acceptance', name: 'acceptance', component: AcceptanceComparison },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
