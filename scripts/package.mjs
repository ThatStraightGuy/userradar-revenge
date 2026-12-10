import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { zipSync } from 'fflate'

const pluginDir = 'plugins/user-radar'
const manifest = readFileSync(join(pluginDir, 'manifest.json'))
const meta = JSON.parse(manifest.toString('utf8'))
const script = readFileSync(join(pluginDir, 'build/js/index.js'))

const zipped = zipSync({
	'manifest.json': manifest,
	[meta.dist.script]: script,
})

mkdirSync('build/dist', { recursive: true })
const outPath = join('build/dist', `${meta.id}@${meta.version}.zip`)
writeFileSync(outPath, zipped)
console.log(`Packaged ${outPath} (${zipped.length} bytes)`)
