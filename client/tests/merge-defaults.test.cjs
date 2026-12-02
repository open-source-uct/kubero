const { test } = require('node:test')
const assert = require('node:assert/strict')
const { mergeDefaults } = require('./helpers/load-source.cjs')('src/utils/mergeDefaults.ts')

test('completes missing sections without overwriting what was loaded', () => {
  const defaults = { kubero: { auth: { github: { enabled: false, id: '' } }, config: { templates: { enabled: false, catalogs: [] }, podSizeList: [] } } }
  // como la configuración de la U: sin `auth`, con plantillas y tamaños propios
  const loaded = { kubero: { config: { templates: { enabled: true, catalogs: [{ name: 'Kubero' }] }, podSizeList: [{ name: 'small' }], clusterissuer: 'x' } } }
  const merged = mergeDefaults(defaults, loaded)
  assert.deepEqual(merged.kubero.auth, { github: { enabled: false, id: '' } })
  assert.equal(merged.kubero.config.templates.enabled, true)
  assert.deepEqual(merged.kubero.config.templates.catalogs, [{ name: 'Kubero' }])
  assert.deepEqual(merged.kubero.config.podSizeList, [{ name: 'small' }])
  assert.equal(merged.kubero.config.clusterissuer, 'x')
})

test('keeps loaded falsy values and does not mutate its inputs', () => {
  const defaults = { enabled: true, path: '/', startupSeconds: 90, list: [1, 2] }
  const loaded = { enabled: false, path: '', list: [] }
  const merged = mergeDefaults(defaults, loaded)
  assert.deepEqual(merged, { enabled: false, path: '', startupSeconds: 90, list: [] })
  assert.deepEqual(defaults, { enabled: true, path: '/', startupSeconds: 90, list: [1, 2] })
  merged.list.push(9)
  assert.deepEqual(loaded.list, [])
})

test('a missing loaded value (template without healthcheck) keeps the defaults', () => {
  const healthcheck = { enabled: true, path: '/', startupSeconds: 90, timeoutSeconds: 3, periodSeconds: 10 }
  assert.deepEqual(mergeDefaults(healthcheck, undefined), healthcheck)
  assert.deepEqual(mergeDefaults(healthcheck, null), healthcheck)
  assert.deepEqual(mergeDefaults(healthcheck, { path: '/health' }).path, '/health')
})
