// Las plantillas piden una clase de almacenamiento fija (casi siempre
// "standard") que no existe en todos los clústeres: en la U solo hay
// csi-cephfs-sc, así que el disco nunca se creaba y la app (o su base de datos)
// quedaba en Pending para siempre. Esto cambia por la primera clase del clúster
// cada `storageClass`/`storageClassName` que no exista, en volúmenes y en la
// configuración de los addons, sin importar qué tan anidada esté.
//
// - Una clase vacía o "-" (en los charts de Bitnami: sin clase) se deja igual.
// - Si no se conocen las clases del clúster, no se cambia nada.
// - No modifica el valor recibido: devuelve una copia.

const STORAGE_CLASS_KEYS = ['storageClass', 'storageClassName']

export function useAvailableStorageClass<T>(value: T, available: string[]): T {
  if (available.length === 0) return value
  const fix = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(fix)
    if (node === null || typeof node !== 'object') return node
    const result: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(node)) {
      const unknownClass = STORAGE_CLASS_KEYS.includes(key) && typeof child === 'string' &&
        child !== '' && child !== '-' && !available.includes(child)
      result[key] = unknownClass ? available[0] : fix(child)
    }
    return result
  }
  return fix(value) as T
}
