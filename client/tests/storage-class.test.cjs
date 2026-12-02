const { test } = require('node:test')
const assert = require('node:assert/strict')
const { useAvailableStorageClass } = require('./helpers/load-source.cjs')('src/utils/storageClass.ts')

const cluster = ['csi-cephfs-sc']

test('replaces a class the cluster does not have, in volumes and nested addon config', () => {
  const volumes = [{ name: 'data', storageClass: 'standard', accessModes: ['ReadWriteMany'] }]
  assert.deepEqual(useAvailableStorageClass(volumes, cluster), [{ name: 'data', storageClass: 'csi-cephfs-sc', accessModes: ['ReadWriteMany'] }])
  // como el addon MySQL de la plantilla de WordPress
  const addon = { kind: 'KuberoMysql', resourceDefinitions: { KuberoMysql: { spec: { mysql: { global: { storageClass: 'standard' }, primary: { persistence: { storageClassName: 'standard', size: '1Gi' } } } } } } }
  const fixed = useAvailableStorageClass(addon, cluster)
  assert.equal(fixed.resourceDefinitions.KuberoMysql.spec.mysql.global.storageClass, 'csi-cephfs-sc')
  assert.equal(fixed.resourceDefinitions.KuberoMysql.spec.mysql.primary.persistence.storageClassName, 'csi-cephfs-sc')
  assert.equal(fixed.resourceDefinitions.KuberoMysql.spec.mysql.primary.persistence.size, '1Gi')
  assert.equal(addon.resourceDefinitions.KuberoMysql.spec.mysql.global.storageClass, 'standard')
})

test('keeps existing, empty and "-" classes, and changes nothing without cluster classes', () => {
  const value = { a: { storageClass: 'csi-cephfs-sc' }, b: { storageClass: '' }, c: { storageClass: '-' } }
  assert.deepEqual(useAvailableStorageClass(value, cluster), value)
  const template = { storageClass: 'standard' }
  assert.equal(useAvailableStorageClass(template, []), template)
})
