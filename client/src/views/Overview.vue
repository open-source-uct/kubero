<template>
  <v-container class="overview-page" fluid>
    <header class="overview-header">
      <div>
        <h1 class="uct-h1">{{ $t('overview.title') }}</h1>
        <p>{{ $t('overview.description') }}</p>
      </div>
      <v-btn color="primary" variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="loadOverview">
        {{ $t('overview.refresh') }}
      </v-btn>
    </header>

    <v-alert v-if="loadError" type="warning" variant="tonal" class="mb-6">
      {{ $t('overview.loadError') }}
    </v-alert>

    <section class="operations-band uct-card" :aria-label="$t('overview.summary')">
      <div class="operations-band__status">
        <span class="status-pulse" :class="{ 'status-pulse--error': !clusterHealthy }" aria-hidden="true"></span>
        <div>
          <span>{{ $t('overview.cluster.title') }}</span>
          <strong>{{ clusterHealthy ? $t('overview.cluster.connected') : $t('overview.cluster.disconnected') }}</strong>
        </div>
      </div>
      <div v-for="metric in metrics" :key="metric.label" class="operations-band__metric">
        <span>{{ metric.label }}</span>
        <v-skeleton-loader v-if="metric.loading" type="text" width="48" />
        <strong v-else>{{ metric.value }}</strong>
      </div>
      <div class="operations-band__updated">
        <span>{{ $t('overview.lastUpdated') }}</span>
        <strong>{{ lastUpdatedLabel }}</strong>
      </div>
    </section>

    <section v-if="kubero.metricsEnabled" class="dashboard-panel resource-usage uct-card">
      <div class="panel-heading">
        <div>
          <h2>{{ $t('overview.usage.title') }}</h2>
          <p>{{ $t('overview.usage.description') }}</p>
        </div>
      </div>
      <div class="resource-usage__tiles">
        <div class="resource-usage__tile">
          <v-progress-circular
            v-if="!usageLoading"
            :model-value="Math.min(cpuPercent, 100)"
            :size="72"
            :width="6"
            color="primary"
          >
            <span class="resource-usage__gauge-label">{{ cpuPercentLabel }}</span>
          </v-progress-circular>
          <v-skeleton-loader v-else type="avatar" width="72" height="72" />
          <div class="resource-usage__detail">
            <span>{{ $t('overview.metrics.cpuUsage') }}</span>
            <v-skeleton-loader v-if="usageLoading" type="text" width="80" />
            <template v-else>
              <strong>{{ cpuUsageLabel }} <small v-if="cpuCapacityCores > 0">/ {{ formatCores(cpuCapacityCores) }} cores</small></strong>
              <dl class="resource-usage__breakdown">
                <div v-for="part in usageParts" :key="part.key">
                  <dt>{{ $t(`overview.usage.parts.${part.key}`) }}</dt>
                  <dd>{{ formatCores(part.cpuCores) }} cores</dd>
                </div>
              </dl>
            </template>
          </div>
        </div>
        <div class="resource-usage__tile">
          <v-progress-circular
            v-if="!usageLoading"
            :model-value="Math.min(memoryPercent, 100)"
            :size="72"
            :width="6"
            color="primary"
          >
            <span class="resource-usage__gauge-label">{{ memoryPercentLabel }}</span>
          </v-progress-circular>
          <v-skeleton-loader v-else type="avatar" width="72" height="72" />
          <div class="resource-usage__detail">
            <span>{{ $t('overview.metrics.memoryUsage') }}</span>
            <v-skeleton-loader v-if="usageLoading" type="text" width="80" />
            <template v-else>
              <strong>{{ memoryUsageValue }} <small>{{ memoryUsageUnit }}<template v-if="memoryCapacityBytes > 0"> / {{ formatMemory(memoryCapacityBytes) }}</template></small></strong>
              <dl class="resource-usage__breakdown">
                <div v-for="part in usageParts" :key="part.key">
                  <dt>{{ $t(`overview.usage.parts.${part.key}`) }}</dt>
                  <dd>{{ formatMemory(part.memoryBytes) }}</dd>
                </div>
              </dl>
            </template>
          </div>
        </div>
      </div>
    </section>

    <section v-if="kubero.metricsEnabled" class="dashboard-panel pipeline-usage uct-card">
      <div class="panel-heading">
        <div>
          <h2>{{ $t('overview.pipelineUsage.title') }}</h2>
          <p>{{ $t('overview.pipelineUsage.description') }}</p>
        </div>
        <v-btn-toggle
          v-model="pipelineUsageMetric"
          mandatory
          divided
          density="compact"
          variant="outlined"
          color="primary"
          class="pipeline-usage__toggle"
          :aria-label="$t('overview.pipelineUsage.sortBy')"
        >
          <v-btn value="memoryBytes" prepend-icon="mdi-memory">{{ $t('overview.pipelineUsage.memory') }}</v-btn>
          <v-btn value="cpuCores" prepend-icon="mdi-chip">{{ $t('overview.pipelineUsage.cpu') }}</v-btn>
        </v-btn-toggle>
      </div>

      <div v-if="pipelineUsageLoading && pipelineUsage.length === 0">
        <v-skeleton-loader v-for="index in 4" :key="`usage-skeleton-${index}`" type="list-item-two-line" />
      </div>
      <div v-else-if="pipelineUsage.length === 0" class="pipeline-usage__empty">
        <v-icon icon="mdi-chart-box-outline" size="28" aria-hidden="true" />
        <span>{{ $t('overview.pipelineUsage.empty') }}</span>
      </div>
      <template v-else>
        <ol class="pipeline-usage__list">
          <li v-for="(item, index) in visiblePipelineUsage" :key="item.name" class="pipeline-usage__row">
            <span class="pipeline-usage__rank" aria-hidden="true">{{ index + 1 }}</span>
            <div class="pipeline-usage__main">
              <div class="pipeline-usage__line">
                <RouterLink
                  class="pipeline-usage__name"
                  :to="{ name: 'Pipeline Apps', params: { pipeline: item.name } }"
                  :title="$t('overview.pipelineUsage.openPipeline', { name: item.name })"
                >{{ item.name }}</RouterLink>
                <span class="pipeline-usage__values">
                  <strong>{{ formatUsage(item[pipelineUsageMetric]) }}</strong>
                  <small>{{ formatUsage(item[otherUsageMetric], otherUsageMetric) }}</small>
                </span>
              </div>
              <div class="pipeline-usage__bar" aria-hidden="true">
                <span :style="{ width: usageBarWidth(item[pipelineUsageMetric]) }"></span>
              </div>
              <div class="pipeline-usage__meta">
                <span>{{ $t('overview.pipelineUsage.share', { percent: usageShare(item[pipelineUsageMetric]) }) }}</span>
                <span v-if="item.phases.length > 1">
                  {{ item.phases.map((phase) => `${$t(`pipeline.phases.${phase.name}`)} ${formatUsage(phase[pipelineUsageMetric])}`).join(' · ') }}
                </span>
              </div>
            </div>
          </li>
        </ol>
        <v-btn
          v-if="pipelineUsage.length > PIPELINE_USAGE_TOP"
          variant="text"
          color="primary"
          class="pipeline-usage__more"
          :prepend-icon="showAllPipelineUsage ? 'mdi-chevron-up' : 'mdi-chevron-down'"
          @click="showAllPipelineUsage = !showAllPipelineUsage"
        >
          {{ showAllPipelineUsage
            ? $t('overview.pipelineUsage.showLess', { count: PIPELINE_USAGE_TOP })
            : $t('overview.pipelineUsage.showAll', { count: pipelineUsage.length }) }}
        </v-btn>
      </template>
    </section>

    <div class="chart-grid">
      <section class="dashboard-panel dashboard-panel--wide uct-card">
        <div class="panel-heading">
          <div>
            <h2>{{ $t('overview.charts.appsByPipeline') }}</h2>
            <p>{{ $t('overview.charts.appsByPipelineDescription') }}</p>
          </div>
          <v-chip size="small" variant="tonal" color="primary" label>
            {{ $t('overview.charts.topPipelines', { count: visiblePipelineRows.length }) }}
          </v-chip>
        </div>
        <div v-if="pipelinesLoading && !hasPipelineData" class="chart-loading"><v-progress-circular indeterminate color="primary" /></div>
        <div v-else-if="hasPipelineData" class="bar-chart" :style="barChartStyle">
          <Bar :data="appsByPipelineData" :options="barOptions" :aria-label="$t('overview.charts.appsByPipeline')" />
        </div>
        <div v-else class="chart-empty"><v-icon icon="mdi-chart-bar" size="30" /><span>{{ $t('overview.charts.noData') }}</span></div>
      </section>

      <section class="dashboard-panel uct-card">
        <div class="panel-heading">
          <div>
            <h2>{{ $t('overview.charts.appsByPhase') }}</h2>
            <p>{{ $t('overview.charts.appsByPhaseDescription') }}</p>
          </div>
        </div>
        <div v-if="pipelinesLoading && totalApps === 0" class="chart-loading"><v-progress-circular indeterminate color="primary" /></div>
        <div v-else-if="totalApps > 0" class="doughnut-chart">
          <Doughnut :data="appsByPhaseData" :options="doughnutOptions" :plugins="[doughnutCenterPlugin]" :aria-label="$t('overview.charts.appsByPhase')" />
          <div class="doughnut-total" :style="doughnutCenter" aria-hidden="true"><strong>{{ totalApps }}</strong><span>{{ $t('overview.metrics.apps') }}</span></div>
        </div>
        <div v-else class="chart-empty"><v-icon icon="mdi-chart-donut" size="30" /><span>{{ $t('overview.charts.noData') }}</span></div>
      </section>
    </div>

    <section class="dashboard-panel pipeline-inventory uct-card">
      <div class="panel-heading pipeline-inventory__heading">
        <div>
          <h2>{{ $t('overview.inventory.title') }}</h2>
          <p>{{ $t('overview.inventory.description') }}</p>
        </div>
        <v-btn to="/" variant="outlined" color="primary" prepend-icon="mdi-source-branch">
          {{ $t('overview.inventory.openPipelines') }}
        </v-btn>
      </div>

      <div class="pipeline-table-wrap">
        <v-table density="comfortable" class="pipeline-table">
          <thead>
            <tr>
              <th>{{ $t('overview.inventory.pipeline') }}</th>
              <th>{{ $t('overview.inventory.apps') }}</th>
              <th>{{ $t('overview.inventory.phases') }}</th>
              <th>{{ $t('overview.inventory.teams') }}</th>
              <th>{{ $t('overview.inventory.source') }}</th>
              <th><span class="sr-only">{{ $t('overview.inventory.open') }}</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="pipeline in pipelineRows" :key="pipeline.name">
              <td>
                <div class="pipeline-name"><v-icon icon="mdi-source-branch" color="primary" size="19" /><span><strong>{{ pipeline.name }}</strong><small>{{ pipeline.domain || $t('overview.unavailable') }}</small></span></div>
              </td>
              <td class="numeric-cell">{{ pipeline.appCount }}</td>
              <td>
                <div class="phase-list">
                  <v-chip v-for="phase in pipeline.phases" :key="phase.name" :color="phase.enabled ? 'success' : undefined" variant="tonal" size="x-small" label>
                    {{ $t(`pipeline.phases.${phase.name}`) }} · {{ phase.appCount }}
                  </v-chip>
                </div>
              </td>
              <td>
                <div class="team-list">
                  <v-chip v-for="team in pipeline.teams" :key="team" variant="outlined" color="primary" size="x-small" label>{{ team }}</v-chip>
                  <span v-if="pipeline.teams.length === 0">{{ $t('overview.inventory.adminOnly') }}</span>
                </div>
              </td>
              <td>
                <ul v-if="pipeline.images.length > 0" class="image-list">
                  <li v-for="image in pipeline.images.slice(0, MAX_IMAGES_SHOWN)" :key="image.key" class="image-source" :title="image.full">
                    <v-chip size="x-small" variant="tonal" color="primary" label>{{ image.registry }}</v-chip>
                    <span class="image-source__path">{{ image.path }}</span>
                  </li>
                  <li v-if="pipeline.images.length > MAX_IMAGES_SHOWN" class="image-source__more">
                    {{ $t('overview.inventory.moreImages', { count: pipeline.images.length - MAX_IMAGES_SHOWN }, pipeline.images.length - MAX_IMAGES_SHOWN) }}
                  </li>
                </ul>
                <span v-else class="image-source__empty">{{ $t('overview.inventory.noApps') }}</span>
              </td>
              <td class="text-end">
                <v-btn :to="`/pipeline/${encodeURIComponent(pipeline.name)}/apps`" icon="mdi-arrow-right" variant="text" color="primary" size="small" :aria-label="$t('overview.inventory.openPipeline', { name: pipeline.name })" />
              </td>
            </tr>
            <tr v-if="!pipelinesLoading && pipelineRows.length === 0"><td colspan="6"><div class="table-empty"><v-icon icon="mdi-source-branch" size="28" /><span>{{ $t('overview.inventory.empty') }}</span></div></td></tr>
            <template v-if="pipelinesLoading && pipelineRows.length === 0">
              <tr v-for="index in 3" :key="`skeleton-${index}`"><td colspan="6"><v-skeleton-loader type="list-item" /></td></tr>
            </template>
          </tbody>
        </v-table>
      </div>
    </section>

    <div class="system-grid">
      <section class="dashboard-panel uct-card">
        <div class="panel-heading"><div><h2>{{ $t('overview.cluster.title') }}</h2><p>{{ $t('overview.cluster.description') }}</p></div></div>
        <dl class="status-list">
          <div><dt>{{ $t('overview.cluster.kubernetes') }}</dt><dd>{{ kubero.kubernetesVersion || $t('overview.unavailable') }}</dd></div>
          <div><dt>{{ $t('overview.cluster.operator') }}</dt><dd>{{ kubero.operatorVersion || $t('overview.unavailable') }}</dd></div>
          <div><dt>{{ $t('overview.cluster.kubero') }}</dt><dd>{{ kubero.version || $t('overview.unavailable') }}</dd></div>
        </dl>
      </section>

      <section class="dashboard-panel uct-card">
        <div class="panel-heading"><div><h2>{{ $t('overview.capabilities.title') }}</h2><p>{{ $t('overview.capabilities.description') }}</p></div></div>
        <ul class="capability-list">
          <li v-for="capability in capabilities" :key="capability.label"><span><v-icon :icon="capability.icon" size="19" aria-hidden="true" />{{ capability.label }}</span><v-chip :color="capability.enabled ? 'success' : undefined" variant="tonal" size="small" label>{{ capability.enabled ? $t('overview.enabled') : $t('overview.disabled') }}</v-chip></li>
        </ul>
      </section>
    </div>
  </v-container>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useTheme } from 'vuetify'
import axios from 'axios'
import { Bar, Doughnut } from 'vue-chartjs'
import { ArcElement, BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, Tooltip, type ChartData, type ChartOptions, type Plugin } from 'chart.js'
import { useAuthStore } from '@/stores/auth'
import { useKuberoStore } from '@/stores/kubero'

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend)

interface ApiApp { image?: { repository?: string; tag?: string } }
interface ApiPhase { name: string; enabled: boolean; apps?: ApiApp[] }
interface ApiPipeline {
  name: string
  domain?: string
  phases?: ApiPhase[]
  access?: { teams?: string[] }
}
interface PipelinePhaseSummary { name: string; enabled: boolean; appCount: number }
// De dónde viene lo que se despliega: Kubero solo despliega imágenes ya
// construidas (#97), así que el origen es el registry y el repositorio de la
// imagen de cada app, no un repositorio git.
interface ImageSource { key: string; registry: string; path: string; full: string }
interface PipelineRow { name: string; domain: string; appCount: number; phases: PipelinePhaseSummary[]; teams: string[]; images: ImageSource[] }
const MAX_IMAGES_SHOWN = 3

const { t, locale } = useI18n()
const router = useRouter()
const theme = useTheme()
const authStore = useAuthStore()
const kuberoStore = useKuberoStore()
const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

// Cada bloque tiene su propio estado de carga: así lo que llega primero se
// muestra sin esperar al resto (antes todo esperaba a la petición más lenta).
const pipelinesLoading = ref(false)
const usersLoading = ref(false)
const teamsLoading = ref(false)
const usageLoading = ref(false)
const pipelineUsageLoading = ref(false)
const loading = computed(() => pipelinesLoading.value || usersLoading.value || teamsLoading.value || usageLoading.value || pipelineUsageLoading.value)
const loadError = ref(false)
const pipelines = ref<PipelineRow[]>([])
const userCount = ref(0)
const teamCount = ref(0)
const cpuCores = ref(0)
const memoryBytes = ref(0)
const cpuCapacityCores = ref(0)
const memoryCapacityBytes = ref(0)
type Usage = { cpuCores: number, memoryBytes: number }
type UsagePart = 'apps' | 'addons' | 'platform'
const emptyUsage = (): Usage => ({ cpuCores: 0, memoryBytes: 0 })
const usageBreakdown = ref<Record<UsagePart, Usage>>({
  apps: emptyUsage(),
  addons: emptyUsage(),
  platform: emptyUsage(),
})
const lastUpdated = ref<Date | null>(null)
const doughnutCenter = ref({ left: '50%', top: '50%' })
const doughnutCenterPlugin: Plugin<'doughnut'> = {
  id: 'overview-doughnut-center',
  afterLayout(chart) {
    // The legend changes the available plot area, especially when it wraps.
    const { left, right, top, bottom } = chart.chartArea
    doughnutCenter.value = { left: `${(left + right) / 2}px`, top: `${(top + bottom) / 2}px` }
  },
}

const kubero = computed(() => kuberoStore.kubero)
const clusterHealthy = computed(() => Boolean(kubero.value.kubernetesVersion && kubero.value.kubernetesVersion !== 'unknown'))
const pipelineRows = computed(() => [...pipelines.value].sort((a, b) => b.appCount - a.appCount || a.name.localeCompare(b.name)))
const visiblePipelineRows = computed(() => pipelineRows.value.slice(0, 10))
const totalApps = computed(() => pipelines.value.reduce((sum, pipeline) => sum + pipeline.appCount, 0))
const enabledPhaseCount = computed(() => pipelines.value.reduce((sum, pipeline) => sum + pipeline.phases.filter((phase) => phase.enabled).length, 0))
const hasPipelineData = computed(() => visiblePipelineRows.value.length > 0)
const lastUpdatedLabel = computed(() => lastUpdated.value ? new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit' }).format(lastUpdated.value) : '—')
const barChartStyle = computed(() => ({ height: `${Math.max(260, visiblePipelineRows.value.length * 42)}px` }))

// 4 decimales: con apps en reposo el uso real (ej. 0.002 cores) redondeaba a
// 0.00 con 2 decimales y parecía que no había actividad.
const cpuUsageLabel = computed(() => `${cpuCores.value.toFixed(4)}`)
// GiB es una unidad demasiado grande para un cluster chico (de prueba): un
// total de unas pocas decenas de MB redondeaba a 0.02 GiB, dando la misma
// sensación de "no hay actividad" que tenía la CPU. Se muestra en MiB
// mientras el total no llegue a 1 GiB, y en GiB una vez que sí lo supera.
const memoryParts = (bytes: number) => (
  bytes >= 1024 ** 3
    ? { value: (bytes / 1024 ** 3).toFixed(2), unit: 'GiB' }
    : { value: (bytes / 1024 ** 2).toFixed(2), unit: 'MiB' }
)
const memoryUsageValue = computed(() => memoryParts(memoryBytes.value).value)
const memoryUsageUnit = computed(() => memoryParts(memoryBytes.value).unit)
const formatMemory = (bytes: number) => {
  const { value, unit } = memoryParts(bytes)
  return `${value} ${unit}`
}
// un núcleo entero con 2 decimales; menos de uno, con 3 para que el uso en
// reposo de las apps (milésimas) no se vea como cero
const formatCores = (cores: number) => cores.toFixed(cores >= 1 ? 2 : 3)
const usageParts = computed(() => (['apps', 'addons', 'platform'] as UsagePart[]).map((key) => ({
  key,
  ...usageBreakdown.value[key],
})))
// % contra la capacidad real del cluster (kube_node_status_allocatable), no
// un total inventado — así el número significa algo aunque el cluster sea
// chico (de prueba) o grande (producción)
const cpuPercent = computed(() => (cpuCapacityCores.value > 0 ? (cpuCores.value / cpuCapacityCores.value) * 100 : 0))
const memoryPercent = computed(() => (memoryCapacityBytes.value > 0 ? (memoryBytes.value / memoryCapacityBytes.value) * 100 : 0))
// sin la capacidad del cluster no hay porcentaje que mostrar: "—" y no un 0%
// que parece una medición
// Consumo real de cada pipeline (todas sus fases), para ver quién usa más del
// cluster. Por defecto se ordena por memoria: es lo que hace que Kubernetes
// desaloje pods cuando falta.
interface PipelineUsage extends Usage { name: string; phases: (Usage & { name: string })[] }
type UsageMetric = 'memoryBytes' | 'cpuCores'
const PIPELINE_USAGE_TOP = 10
const pipelineUsage = ref<PipelineUsage[]>([])
const pipelineUsageMetric = ref<UsageMetric>('memoryBytes')
const showAllPipelineUsage = ref(false)
const otherUsageMetric = computed<UsageMetric>(() => (pipelineUsageMetric.value === 'memoryBytes' ? 'cpuCores' : 'memoryBytes'))
const sortedPipelineUsage = computed(() => {
  const metric = pipelineUsageMetric.value
  return [...pipelineUsage.value].sort((a, b) => b[metric] - a[metric] || a.name.localeCompare(b.name))
})
const visiblePipelineUsage = computed(() => (
  showAllPipelineUsage.value ? sortedPipelineUsage.value : sortedPipelineUsage.value.slice(0, PIPELINE_USAGE_TOP)
))
const pipelineUsageTotal = computed(() => pipelineUsage.value.reduce((sum, item) => sum + item[pipelineUsageMetric.value], 0))
const pipelineUsageMax = computed(() => sortedPipelineUsage.value[0]?.[pipelineUsageMetric.value] ?? 0)
const formatUsage = (value: number, metric: UsageMetric = pipelineUsageMetric.value) => (
  metric === 'cpuCores' ? `${formatCores(value)} cores` : formatMemory(value)
)
const usageShare = (value: number) => (
  pipelineUsageTotal.value > 0 ? `${((value / pipelineUsageTotal.value) * 100).toFixed(1)}%` : '—'
)
// la barra es relativa al que más consume; un consumo mínimo igual se ve
const usageBarWidth = (value: number) => {
  if (pipelineUsageMax.value <= 0 || value <= 0) return '0%'
  return `${Math.max((value / pipelineUsageMax.value) * 100, 1.5)}%`
}

const cpuPercentLabel = computed(() => (cpuCapacityCores.value > 0 ? `${cpuPercent.value.toFixed(1)}%` : '—'))
const memoryPercentLabel = computed(() => (memoryCapacityBytes.value > 0 ? `${memoryPercent.value.toFixed(1)}%` : '—'))

const metrics = computed(() => [
  // al refrescar se dejan los números anteriores en vez de volver al esqueleto
  { label: t('overview.metrics.pipelines'), value: pipelines.value.length, loading: pipelinesLoading.value && pipelines.value.length === 0 },
  { label: t('overview.metrics.apps'), value: totalApps.value, loading: pipelinesLoading.value && pipelines.value.length === 0 },
  { label: t('overview.metrics.activePhases'), value: enabledPhaseCount.value, loading: pipelinesLoading.value && pipelines.value.length === 0 },
  { label: t('overview.metrics.teams'), value: teamCount.value, loading: teamsLoading.value },
  { label: t('overview.metrics.users'), value: userCount.value, loading: usersLoading.value },
])

const capabilities = computed(() => [
  { label: t('overview.capabilities.templates'), enabled: kubero.value.templatesEnabled, icon: 'mdi-view-grid-outline' },
  { label: t('overview.capabilities.buildPipeline'), enabled: kubero.value.buildPipeline, icon: 'mdi-hammer-wrench' },
  { label: t('overview.capabilities.metrics'), enabled: kubero.value.metricsEnabled, icon: 'mdi-chart-line' },
  { label: t('overview.capabilities.audit'), enabled: kubero.value.auditEnabled, icon: 'mdi-shield-search-outline' },
])

const phaseTotals = computed(() => {
  const totals = new Map<string, number>()
  for (const pipeline of pipelines.value) {
    for (const phase of pipeline.phases) totals.set(phase.name, (totals.get(phase.name) ?? 0) + phase.appCount)
  }
  return [...totals.entries()].filter(([, count]) => count > 0)
})

const appsByPipelineData = computed<ChartData<'bar'>>(() => ({
  labels: visiblePipelineRows.value.map((pipeline) => pipeline.name),
  datasets: [{ label: t('overview.metrics.apps'), data: visiblePipelineRows.value.map((pipeline) => pipeline.appCount), backgroundColor: withAlpha(theme.current.value.colors.primary, .82), borderColor: theme.current.value.colors.primary, borderWidth: 1, borderRadius: 4, barThickness: 20 }],
}))

const appsByPhaseData = computed<ChartData<'doughnut'>>(() => {
  const colors = [theme.current.value.colors.primary, theme.current.value.colors.success, theme.current.value.colors.accent, theme.current.value.colors.info, theme.current.value.colors.warning]
  return { labels: phaseTotals.value.map(([phase]) => t(`pipeline.phases.${phase}`)), datasets: [{ data: phaseTotals.value.map(([, count]) => count), backgroundColor: phaseTotals.value.map((_, index) => withAlpha(colors[index % colors.length], .88)), borderColor: theme.current.value.colors.cardBackground, borderWidth: 3, hoverOffset: 4 }] }
})

const chartTextColor = computed(() => theme.current.value.colors['on-cardBackground'])
const gridColor = computed(() => withAlpha(chartTextColor.value, .11))
const barOptions = computed<ChartOptions<'bar'>>(() => ({
  responsive: true,
  maintainAspectRatio: false,
  indexAxis: 'y',
  animation: { duration: reduceMotion ? 0 : 280 },
  plugins: { legend: { display: false }, tooltip: { displayColors: false } },
  scales: {
    x: { beginAtZero: true, ticks: { color: chartTextColor.value, precision: 0 }, grid: { color: gridColor.value } },
    y: { ticks: { color: chartTextColor.value, font: { family: 'Vista Sans, Roboto, sans-serif', weight: 500 } }, grid: { display: false } },
  },
}))
const doughnutOptions = computed<ChartOptions<'doughnut'>>(() => ({
  responsive: true,
  maintainAspectRatio: false,
  cutout: '68%',
  animation: { duration: reduceMotion ? 0 : 280 },
  plugins: { legend: { position: 'bottom', labels: { color: chartTextColor.value, usePointStyle: true, pointStyle: 'rectRounded', padding: 16 } } },
}))

function withAlpha(color: string, alpha: number) {
  const value = color.replace('#', '')
  if (value.length !== 6) return color
  const number = Number.parseInt(value, 16)
  return `rgba(${(number >> 16) & 255}, ${(number >> 8) & 255}, ${number & 255}, ${alpha})`
}

function summarizePipeline(pipeline: ApiPipeline): PipelineRow {
  // review (apps por PR) necesitaba un repo git; el formulario ya no deja
  // activarla (#97): se oculta salvo en un pipeline antiguo que la tenga activa
  const phases = (pipeline.phases ?? [])
    .filter((phase) => phase.name !== 'review' || phase.enabled)
    .map((phase) => ({ name: phase.name, enabled: phase.enabled, appCount: phase.apps?.length ?? 0 }))
  return {
    name: pipeline.name,
    domain: pipeline.domain ?? '',
    phases,
    appCount: phases.reduce((sum, phase) => sum + phase.appCount, 0),
    teams: pipeline.access?.teams ?? [],
    images: pipelineImages(pipeline),
  }
}

// Separa "ghcr.io/org/app" en registry y ruta, con las mismas reglas que
// Docker: si el primer tramo no parece un host (sin punto ni puerto, y no es
// localhost), la imagen es de Docker Hub ("nginx" o "usuario/app").
function parseImage(repository: string): { registry: string; path: string } {
  const [first, ...rest] = repository.split('/')
  const isHost = rest.length > 0 && (first.includes('.') || first.includes(':') || first === 'localhost')
  return isHost ? { registry: first, path: rest.join('/') } : { registry: 'docker.io', path: repository }
}

// Una entrada por imagen distinta (sin el tag): las apps de un mismo
// repositorio con distinto tag, como client-latest y server-latest, se juntan.
function pipelineImages(pipeline: ApiPipeline): ImageSource[] {
  const images = new Map<string, ImageSource & { tags: Set<string> }>()
  for (const phase of pipeline.phases ?? []) {
    for (const app of phase.apps ?? []) {
      const repository = app.image?.repository?.trim()
      if (!repository) continue
      const { registry, path } = parseImage(repository)
      const key = `${registry}/${path}`
      const image = images.get(key) ?? { key, registry, path, full: key, tags: new Set<string>() }
      if (app.image?.tag) image.tags.add(app.image.tag)
      images.set(key, image)
    }
  }
  return [...images.values()].map(({ tags, ...image }) => ({
    ...image,
    full: tags.size ? `${image.key} (${[...tags].join(', ')})` : image.key,
  }))
}

// Una sola petición trae los pipelines con el resumen de sus apps (nombre e
// imagen). Antes se pedía cada pipeline por separado (31 peticiones en la U,
// de a 4) y los gráficos se volvían a dibujar con cada respuesta: la página
// tardaba y se llenaba "en cascada". Al refrescar se mantienen los datos
// anteriores hasta que llegan los nuevos.
async function loadPipelines() {
  pipelinesLoading.value = true
  try {
    const response = await axios.get('/api/pipelines', { params: { apps: 'summary' } })
    pipelines.value = ((response.data?.items ?? []) as ApiPipeline[]).map(summarizePipeline)
  } catch {
    pipelines.value = []
    loadError.value = true
  } finally {
    pipelinesLoading.value = false
  }
}

async function loadUserCount() {
  usersLoading.value = true
  try {
    userCount.value = Number((await axios.get('/api/users/count')).data) || 0
  } catch {
    loadError.value = true
  } finally {
    usersLoading.value = false
  }
}

async function loadTeamCount() {
  teamsLoading.value = true
  try {
    const { data } = await axios.get('/api/groups')
    teamCount.value = Array.isArray(data) ? data.length : 0
  } catch {
    loadError.value = true
  } finally {
    teamsLoading.value = false
  }
}

async function loadUsage() {
  usageLoading.value = true
  try {
    const { data } = await axios.get('/api/metrics/cluster-usage')
    cpuCores.value = Number(data?.cpuCores) || 0
    memoryBytes.value = Number(data?.memoryBytes) || 0
    cpuCapacityCores.value = Number(data?.cpuCapacityCores) || 0
    memoryCapacityBytes.value = Number(data?.memoryCapacityBytes) || 0
    const breakdown = data?.breakdown ?? {}
    const toUsage = (part: Partial<Usage> | undefined): Usage => ({
      cpuCores: Number(part?.cpuCores) || 0,
      memoryBytes: Number(part?.memoryBytes) || 0,
    })
    usageBreakdown.value = {
      apps: toUsage(breakdown.apps),
      addons: toUsage(breakdown.addons),
      platform: toUsage(breakdown.platform),
    }
  } catch {
    // sin loadError acá: a diferencia de pipelines/usuarios/equipos, las
    // métricas son opcionales (Prometheus puede no estar configurado) y no
    // deben mostrar el aviso de carga incompleta si solo falta esto
  } finally {
    usageLoading.value = false
  }
}

async function loadPipelineUsage() {
  pipelineUsageLoading.value = true
  try {
    const { data } = await axios.get('/api/metrics/pipeline-usage')
    const toUsage = (item: any) => ({
      cpuCores: Number(item?.cpuCores) || 0,
      memoryBytes: Number(item?.memoryBytes) || 0,
    })
    pipelineUsage.value = (Array.isArray(data) ? data : [])
      .filter((item: any) => typeof item?.name === 'string')
      .map((item: any) => ({
        name: item.name,
        ...toUsage(item),
        phases: (Array.isArray(item.phases) ? item.phases : []).map((phase: any) => ({
          name: String(phase?.name ?? ''),
          ...toUsage(phase),
        })),
      }))
  } catch {
    // opcional, igual que el uso total: sin Prometheus el panel queda vacío
    // sin mostrar el aviso de carga incompleta
  } finally {
    pipelineUsageLoading.value = false
  }
}

async function loadOverview() {
  if (loading.value) return
  loadError.value = false
  // en paralelo y sin depender entre sí: la vista ya no espera a las
  // métricas para empezar a pedir los pipelines
  await Promise.all([loadPipelines(), loadUserCount(), loadTeamCount(), loadUsage(), loadPipelineUsage()])
  lastUpdated.value = new Date()
}

onMounted(() => {
  if (authStore.role !== 'admin') {
    router.replace('/')
    return
  }
  loadOverview()
})
</script>

<style scoped>
.overview-page { max-width: 1440px; padding: 32px 28px 48px; }
.pipeline-usage { margin-bottom: 24px; }
.pipeline-usage__toggle { flex: 0 0 auto; }
.pipeline-usage__list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 32px; padding: 0; margin: 0; list-style: none; }
.pipeline-usage__row { display: flex; min-width: 0; gap: 12px; align-items: flex-start; padding: 10px 0; border-bottom: 1px solid var(--uct-corp-gray-border); }
.pipeline-usage__rank { flex: 0 0 22px; color: rgb(var(--v-theme-on-cardBackground)); font-family: var(--uct-font-mono); font-size: .75rem; font-weight: 600; line-height: 1.6; opacity: .55; text-align: right; }
.pipeline-usage__main { min-width: 0; flex: 1; }
.pipeline-usage__line { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; }
.pipeline-usage__name { min-width: 0; overflow: hidden; color: rgb(var(--v-theme-on-cardBackground)); font-size: .875rem; font-weight: 600; text-decoration-color: rgba(var(--v-theme-primary), .45); text-decoration-thickness: 1px; text-overflow: ellipsis; text-underline-offset: 3px; white-space: nowrap; }
.pipeline-usage__name:hover { color: rgb(var(--v-theme-primary)); text-decoration-color: currentColor; }
.pipeline-usage__name:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; border-radius: 2px; }
.pipeline-usage__values { display: flex; flex: 0 0 auto; gap: 8px; align-items: baseline; color: rgb(var(--v-theme-on-cardBackground)); font-variant-numeric: tabular-nums; white-space: nowrap; }
.pipeline-usage__values strong { font-size: .875rem; font-weight: 600; }
.pipeline-usage__values small { font-size: .75rem; opacity: .6; }
.pipeline-usage__bar { height: 6px; margin: 6px 0 5px; overflow: hidden; border-radius: 9999px; background: rgba(var(--v-theme-primary), .1); }
.pipeline-usage__bar span { display: block; height: 100%; border-radius: inherit; background: rgb(var(--v-theme-primary)); transition: width .28s ease; }
.pipeline-usage__meta { display: flex; flex-wrap: wrap; gap: 4px 14px; color: rgb(var(--v-theme-on-cardBackground)); font-size: .75rem; opacity: .62; }
.pipeline-usage__empty { display: flex; min-height: 120px; flex-direction: column; gap: 8px; align-items: center; justify-content: center; color: rgb(var(--v-theme-on-cardBackground)); font-size: .875rem; opacity: .62; text-align: center; }
.pipeline-usage__more { margin-top: 12px; }
@media (max-width: 959px) {
  .pipeline-usage__list { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .pipeline-usage__bar span { transition: none; }
}
.overview-header { display: flex; justify-content: space-between; gap: 24px; align-items: flex-start; margin-bottom: 24px; }
.overview-header h1 { margin: 0; }
.overview-header p, .panel-heading p { max-width: 68ch; margin: 6px 0 0; color: rgb(var(--v-theme-on-background)); font-size: .875rem; line-height: 1.55; opacity: .68; }
.operations-band { display: grid; grid-template-columns: minmax(180px, 1.25fr) repeat(5, minmax(100px, .75fr)) minmax(120px, .85fr); margin-bottom: 24px; background: rgb(var(--v-theme-cardBackground)); }
.operations-band > div { min-width: 0; padding: 18px 20px; border-right: 1px solid var(--uct-corp-gray-border); }
.operations-band > div:last-child { border-right: 0; }
.operations-band span { display: block; color: rgb(var(--v-theme-on-cardBackground)); font-size: .6875rem; font-weight: 600; letter-spacing: .045em; text-transform: uppercase; opacity: .58; }
.operations-band strong { display: block; margin-top: 4px; color: rgb(var(--v-theme-on-cardBackground)); font-size: 1.25rem; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.2; }
.operations-band__status { display: flex; gap: 12px; align-items: center; }
.operations-band__status strong, .operations-band__updated strong { font-size: .875rem; }
.status-pulse { width: 10px; height: 10px; flex: 0 0 10px; border-radius: 50%; background: rgb(var(--v-theme-success)); box-shadow: 0 0 0 4px rgba(var(--v-theme-success), .12); }
.status-pulse--error { background: rgb(var(--v-theme-error)); box-shadow: 0 0 0 4px rgba(var(--v-theme-error), .12); }
.resource-usage { margin-bottom: 24px; }
.resource-usage__tiles { display: flex; flex-wrap: wrap; gap: 20px; }
.resource-usage__tile { display: flex; min-width: 220px; flex: 1; gap: 18px; align-items: center; padding: 16px 20px; background: rgba(var(--v-theme-primary), .06); border-radius: 8px; }
.resource-usage__tile > div > span { display: block; color: rgb(var(--v-theme-on-cardBackground)); font-size: .6875rem; font-weight: 600; letter-spacing: .045em; text-transform: uppercase; opacity: .58; }
.resource-usage__tile strong { display: block; margin-top: 2px; color: rgb(var(--v-theme-on-cardBackground)); font-size: 1.5rem; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.2; }
.resource-usage__tile strong small { font-size: .75rem; font-weight: 500; opacity: .6; }
.resource-usage__gauge-label { color: rgb(var(--v-theme-on-cardBackground)); font-size: .8125rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.resource-usage__detail { min-width: 0; flex: 1; }
.resource-usage__breakdown { display: grid; gap: 2px; margin: 8px 0 0; padding-top: 8px; border-top: 1px solid rgba(var(--v-theme-on-cardBackground), .1); }
.resource-usage__breakdown > div { display: flex; justify-content: space-between; gap: 12px; font-size: .75rem; line-height: 1.5; }
.resource-usage__breakdown dt { color: rgb(var(--v-theme-on-cardBackground)); opacity: .62; }
.resource-usage__breakdown dd { margin: 0; color: rgb(var(--v-theme-on-cardBackground)); font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; }
.chart-grid { display: grid; grid-template-columns: minmax(0, 1.65fr) minmax(320px, .85fr); gap: 24px; margin-bottom: 24px; }
.dashboard-panel { min-width: 0; padding: 24px; background: rgb(var(--v-theme-cardBackground)); }
.panel-heading { display: flex; justify-content: space-between; gap: 20px; align-items: flex-start; margin-bottom: 20px; }
.panel-heading h2 { margin: 0; color: rgb(var(--v-theme-on-cardBackground)); font-size: 1rem; font-weight: 600; line-height: 1.4; }
.bar-chart { min-height: 260px; }
.doughnut-chart { position: relative; height: 320px; }
.doughnut-total { position: absolute; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; pointer-events: none; }
.doughnut-total strong { color: rgb(var(--v-theme-on-cardBackground)); font-size: 1.5rem; line-height: 1.1; }
.doughnut-total span { color: rgb(var(--v-theme-on-cardBackground)); font-size: .6875rem; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; opacity: .58; }
.chart-loading, .chart-empty { display: flex; min-height: 280px; flex-direction: column; gap: 10px; align-items: center; justify-content: center; color: rgb(var(--v-theme-on-cardBackground)); opacity: .62; }
.pipeline-inventory { margin-bottom: 24px; }
.pipeline-inventory__heading { align-items: center; }
/* relative: el .sr-only del encabezado no escapa del scroll (ver resource-list.css) */
.pipeline-table-wrap { position: relative; overflow-x: auto; border: 1px solid var(--uct-corp-gray-border); border-radius: 8px; }
.pipeline-table { min-width: 880px; background: transparent; }
.pipeline-table :deep(th) { color: rgb(var(--v-theme-on-cardBackground)); font-size: .6875rem; font-weight: 600 !important; letter-spacing: .05em; text-transform: uppercase; opacity: .6; }
.pipeline-table :deep(tbody tr:last-child td) { border-bottom: 0; }
.pipeline-name { display: flex; min-width: 180px; gap: 10px; align-items: center; }
.pipeline-name span { display: flex; min-width: 0; flex-direction: column; }
.pipeline-name strong { color: rgb(var(--v-theme-on-cardBackground)); font-size: .875rem; font-weight: 600; }
.pipeline-name small { max-width: 260px; overflow: hidden; color: rgb(var(--v-theme-on-cardBackground)); font-size: .75rem; text-overflow: ellipsis; white-space: nowrap; opacity: .58; }
.numeric-cell { font-family: var(--uct-font-mono); font-weight: 600; font-variant-numeric: tabular-nums; }
.phase-list, .team-list { display: flex; min-width: 180px; flex-wrap: wrap; gap: 6px; }
.team-list > span { color: rgb(var(--v-theme-on-cardBackground)); font-size: .75rem; opacity: .62; }
.image-list { display: flex; min-width: 200px; max-width: 300px; flex-direction: column; gap: 6px; padding: 10px 0; margin: 0; list-style: none; }
.image-source { display: flex; min-width: 0; gap: 8px; align-items: center; }
.image-source :deep(.v-chip) { flex: 0 0 auto; font-weight: 600; }
.image-source__path { min-width: 0; overflow: hidden; color: rgb(var(--v-theme-on-cardBackground)); font-family: var(--uct-font-mono); font-size: .75rem; text-overflow: ellipsis; white-space: nowrap; }
.image-source__more, .image-source__empty { color: rgb(var(--v-theme-on-cardBackground)); font-size: .75rem; opacity: .62; }
.table-empty { display: flex; min-height: 120px; flex-direction: column; gap: 8px; align-items: center; justify-content: center; color: rgb(var(--v-theme-on-cardBackground)); opacity: .6; }
.system-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; }
.status-list { margin: 0; border-top: 1px solid var(--uct-corp-gray-border); }
.status-list > div { display: flex; justify-content: space-between; gap: 20px; padding: 15px 0; border-bottom: 1px solid var(--uct-corp-gray-border); }
.status-list dt { color: rgb(var(--v-theme-on-cardBackground)); font-size: .8125rem; opacity: .65; }
.status-list dd { margin: 0; color: rgb(var(--v-theme-on-cardBackground)); font-family: var(--uct-font-mono); font-size: .8125rem; font-weight: 500; text-align: right; overflow-wrap: anywhere; }
.capability-list { padding: 0; margin: 0; list-style: none; border-top: 1px solid var(--uct-corp-gray-border); }
.capability-list li { display: flex; justify-content: space-between; gap: 20px; align-items: center; min-height: 52px; border-bottom: 1px solid var(--uct-corp-gray-border); }
.capability-list li > span { display: flex; gap: 10px; align-items: center; color: rgb(var(--v-theme-on-cardBackground)); font-size: .875rem; font-weight: 500; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }

@media (max-width: 1100px) {
  .operations-band { grid-template-columns: repeat(4, 1fr); }
  .operations-band > div { border-bottom: 1px solid var(--uct-corp-gray-border); }
  .operations-band > div:nth-child(4n) { border-right: 0; }
  .operations-band > div:nth-last-child(-n+3) { border-bottom: 0; }
  .chart-grid { grid-template-columns: 1fr; }
}

@media (max-width: 759px) {
  .overview-page { padding: 24px 16px 40px; }
  .overview-header { display: block; }
  .overview-header .v-btn { width: 100%; margin-top: 18px; }
  .operations-band { grid-template-columns: repeat(2, 1fr); }
  .operations-band > div:nth-child(2n) { border-right: 0; }
  .operations-band > div:nth-last-child(-n+3) { border-bottom: 1px solid var(--uct-corp-gray-border); }
  .operations-band > div:last-child { border-bottom: 0; }
  .operations-band__status { grid-column: 1 / -1; }
  .dashboard-panel { padding: 20px 16px; }
  .panel-heading { display: block; }
  .panel-heading > .v-chip, .pipeline-inventory__heading > .v-btn { width: 100%; margin-top: 16px; }
  .system-grid { grid-template-columns: 1fr; }
  .doughnut-chart { height: 300px; }
}

@media (prefers-reduced-motion: reduce) {
  .status-pulse { box-shadow: none; }
}
</style>
