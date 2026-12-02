// Completa un objeto cargado (de la API o de una plantilla) con los valores por
// defecto que la vista da por hechos. Antes se reemplazaba el objeto entero:
// si al cargado le faltaba una sección (p. ej. `auth` en la configuración de
// la U), la vista leía `undefined.github` y se quedaba congelada.
//
// - Los objetos se combinan clave por clave, recursivamente.
// - Una lista, un texto, un número o un booleano cargado reemplaza al de por
//   defecto tal cual (no se mezclan listas).
// - null o undefined en lo cargado deja el valor por defecto.
// - Las claves que trae lo cargado y no están en los valores por defecto se
//   conservan.
// No modifica ninguno de los dos objetos. Copia con JSON (y no con
// structuredClone) porque los valores por defecto suelen ser datos reactivos de
// Vue, que structuredClone no puede copiar; todo esto son datos JSON.

type Plain = Record<string, unknown>

function isPlainObject(value: unknown): value is Plain {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function copy<T>(value: T): T {
  return value === undefined ? value : JSON.parse(JSON.stringify(value))
}

export function mergeDefaults<T>(defaults: T, loaded: unknown): T {
  if (loaded === undefined || loaded === null) return copy(defaults)
  if (!isPlainObject(defaults) || !isPlainObject(loaded)) return copy(loaded) as T
  const result: Plain = copy(defaults) as Plain
  for (const [key, value] of Object.entries(loaded)) {
    result[key] = key in result ? mergeDefaults(result[key], value) : copy(value)
  }
  return result as T
}
