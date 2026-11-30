const { test } = require('node:test')
const assert = require('node:assert/strict')
const { splitCommand, joinCommand } = require('./helpers/load-source.cjs')('src/utils/commandLine.ts')

test('a cronjob command keeps quoted arguments together, without the quotes', () => {
  assert.deepEqual(splitCommand('node clean.js --days 30'), ['node', 'clean.js', '--days', '30'])
  assert.deepEqual(
    splitCommand('sh -c "pg_dump -U \\"$POSTGRES_USER\\" | gzip"'.replace(/\\"/g, "'")),
    ['sh', '-c', "pg_dump -U '$POSTGRES_USER' | gzip"],
  )
  assert.deepEqual(splitCommand("sh -c 'echo \"hola\" > /tmp/x'"), ['sh', '-c', 'echo "hola" > /tmp/x'])
  assert.deepEqual(splitCommand('  python   -m  seeders.seed  '), ['python', '-m', 'seeders.seed'])
  assert.deepEqual(splitCommand('echo ""'), ['echo', ''])
  assert.deepEqual(splitCommand(''), [])
})

test('the command shown in the form is read back exactly the same', () => {
  for (const args of [
    ['node', 'clean.js'],
    ['sh', '-c', 'pg_dump | gzip > /tmp/backup.sql.gz'],
    ['sh', '-c', 'echo "hola"'],
    ['echo', ''],
  ]) {
    assert.deepEqual(splitCommand(joinCommand(args)), args)
  }
  assert.equal(joinCommand(['sh', '-c', 'a | b']), 'sh -c "a | b"')
})
