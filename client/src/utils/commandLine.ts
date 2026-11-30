// Comando de un cronjob: el formulario lo muestra como una línea de texto y
// Kubernetes lo recibe como lista de argumentos. Antes las comillas quedaban
// pegadas a cada argumento (sh -c "a | b" llegaba como '"a', '|', 'b"'), así
// que no se podía encadenar comandos con sh -c.

// Separa por espacios respetando "comillas dobles" y 'simples', que se quitan.
export function splitCommand(text: string): string[] {
  const args: string[] = []
  let current = ''
  let quote: '"' | "'" | null = null
  let inArg = false
  for (const char of text ?? '') {
    if (quote) {
      if (char === quote) quote = null
      else current += char
    } else if (char === '"' || char === "'") {
      quote = char
      inArg = true
    } else if (/\s/.test(char)) {
      if (inArg) args.push(current)
      current = ''
      inArg = false
    } else {
      current += char
      inArg = true
    }
  }
  if (inArg) args.push(current)
  return args
}

// Vuelve a armar la línea: un argumento con espacios o comillas se encierra
// en comillas para que splitCommand lo lea igual al guardar.
export function joinCommand(args: string[]): string {
  return (args ?? [])
    .map((arg) => {
      if (arg !== '' && !/[\s"']/.test(arg)) return arg
      return arg.includes('"') ? `'${arg}'` : `"${arg}"`
    })
    .join(' ')
}
