import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import { transform as swcTransform } from '@swc/core'
import { rolldown } from 'rolldown'

const ROOT = process.cwd()
const PLUGIN_DIR = resolve(ROOT, 'plugins/user-radar')
const ENTRY = resolve(PLUGIN_DIR, 'js/index.ts')
const MANIFEST_SRC = resolve(PLUGIN_DIR, 'manifest.json')
const OUT_DIR = resolve(ROOT, 'build/dist')

const SWC_ENV = {
	targets: 'fully supports es6',
	include: [
		'transform-arrow-functions',
		'transform-async-generator-functions',
		'transform-block-scoping',
		'transform-classes',
		'transform-duplicate-named-capturing-groups-regex',
		'transform-named-capturing-groups-regex',
	],
	exclude: [
		'transform-async-to-generator',
		'transform-exponentiation-operator',
		'transform-logical-assignment-operators',
		'transform-nullish-coalescing-operator',
		'transform-numeric-separator',
		'transform-object-rest-spread',
		'transform-optional-catch-binding',
		'transform-optional-chaining',
		'transform-parameters',
		'transform-template-literals',
	],
}

const VIRTUAL_REACT = '\0vendetta-react'
const VIRTUAL_JSX_RUNTIME = '\0vendetta-jsx-runtime'
const VIRTUAL_RN = '\0vendetta-react-native'

const vendettaShimsPlugin = {
	name: 'vendetta-shims',
	resolveId(source) {
		if (source === 'react') return VIRTUAL_REACT
		if (source === 'react/jsx-runtime' || source === 'react/jsx-dev-runtime') {
			return VIRTUAL_JSX_RUNTIME
		}
		if (source === 'react-native') return VIRTUAL_RN
		return null
	},
	load(id) {
		if (id === VIRTUAL_REACT) {
			return 'module.exports = vendetta.metro.common.React;'
		}
		if (id === VIRTUAL_RN) {
			return 'module.exports = vendetta.metro.common.ReactNative;'
		}
		if (id === VIRTUAL_JSX_RUNTIME) {
			return `
const React = vendetta.metro.common.React;
export const Fragment = React.Fragment;
export function jsx(type, props, key) {
	if (key !== undefined) {
		return React.createElement(type, Object.assign({}, props, { key: key }));
	}
	return React.createElement(type, props);
}
export const jsxs = jsx;
export const jsxDEV = jsx;
`
		}
		return null
	},
}

const hermesSwcPlugin = {
	name: 'hermes-swc',
	async transform(code, id) {
		if (id.startsWith('\0')) return null
		if (!/\.[jt]sx?$/.test(id) || id.includes('node_modules')) return null

		const ext = extname(id)
		const ts = ext.includes('ts')
		const tsx = ts ? ext.endsWith('x') : false
		const jsx = !ts ? ext.endsWith('x') : false

		const result = await swcTransform(code, {
			filename: id,
			jsc: {
				transform: {
					react: {
						runtime: 'automatic',
					},
				},
				parser: {
					syntax: ts ? 'typescript' : 'ecmascript',
					tsx,
					jsx,
				},
			},
			env: SWC_ENV,
		})

		return {
			code: result.code,
			map: result.map ?? null,
		}
	},
}

async function build() {
	await rm(OUT_DIR, { recursive: true, force: true })
	await mkdir(OUT_DIR, { recursive: true })

	const bundle = await rolldown({
		input: ENTRY,
		plugins: [vendettaShimsPlugin, hermesSwcPlugin],
		onwarn(warning, defaultHandler) {
			if (warning.code === 'UNRESOLVED_IMPORT') {
				throw new Error(`Unresolved import in bundle: ${warning.message}`)
			}
			defaultHandler(warning)
		},
	})

	const { output } = await bundle.generate({
		format: 'cjs',
		exports: 'named',
		minify: false,
	})
	await bundle.close()

	const chunk = output.find(o => o.type === 'chunk')
	if (!chunk) throw new Error('Rolldown did not emit an entry chunk')

	// Lower any wrapper arrow functions / block scoping emitted by bundler helpers
	const transpiled = await swcTransform(chunk.code, {
		filename: 'bundle.cjs',
		jsc: {
			parser: { syntax: 'ecmascript' },
			minify: {
				compress: true,
				mangle: true,
			},
		},
		minify: true,
		env: SWC_ENV,
	})

	const cjsCode = transpiled.code.trim()
	const vendettaBundle = `(function(vendetta){var module={exports:{}};var exports=module.exports;\n${cjsCode}\nreturn module.exports;})(vendetta)`

	// Verify syntax matches evalPlugin wrapper: vendetta=>{return ${plugin.js}}
	new Function('vendetta', `return ${vendettaBundle}`)

	const srcManifest = JSON.parse(await readFile(MANIFEST_SRC, 'utf8'))
	const hash = createHash('sha256').update(vendettaBundle, 'utf8').digest('hex')

	const vendettaManifest = {
		name: srcManifest.name || 'UserRadar',
		description:
			srcManifest.description ||
			'Track watched users and get notified on messages, edits, deletes, typing, profile/avatar changes, voice, status, activity, and server joins.',
		authors: [
			{
				name: 'k1ng_op',
				id: '641266820187160576',
			},
		],
		main: 'index.js',
		hash,
		vendetta: {
			icon: srcManifest.icon || 'EyeIcon',
		},
	}

	await writeFile(resolve(OUT_DIR, 'index.js'), vendettaBundle, 'utf8')
	await writeFile(
		resolve(OUT_DIR, 'manifest.json'),
		JSON.stringify(vendettaManifest, null, 2),
		'utf8',
	)

	console.log(
		`Built Vendetta plugin -> ${OUT_DIR} (${(vendettaBundle.length / 1024).toFixed(1)} KB, sha256=${hash.slice(0, 12)}...)`,
	)
}

build().catch(err => {
	console.error(err)
	process.exit(1)
})
