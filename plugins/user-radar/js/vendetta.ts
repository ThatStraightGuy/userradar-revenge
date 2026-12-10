import React from 'react'
import * as RN from 'react-native'
import type { ComponentType, ReactNode } from 'react'

export interface VendettaAuthor {
	name: string
	id?: string
}

export interface VendettaManifest {
	name: string
	description: string
	authors: VendettaAuthor[]
	main: string
	hash: string
	vendetta?: {
		icon?: string
	}
}

export interface VendettaRuntime {
	patcher: {
		before(
			funcName: string,
			parent: any,
			callback: (args: any[]) => any,
		): () => void
		after(
			funcName: string,
			parent: any,
			callback: (args: any[], res: any) => any,
		): () => void
		instead(
			funcName: string,
			parent: any,
			callback: (args: any[], orig: (...args: any[]) => any) => any,
		): () => void
	}
	metro: {
		find(filter: (m: any) => boolean): any
		findAll(filter: (m: any) => boolean): any[]
		findByProps(...props: string[]): any
		findByPropsAll(...props: string[]): any[]
		findByName(name: string, defaultExp?: boolean): any
		findByDisplayName(displayName: string, defaultExp?: boolean): any
		findByStoreName(name: string): any
		common: {
			constants: any
			channels: any
			i18n: any
			url: any
			toasts: any
			clipboard: {
				getString(): Promise<string>
				setString(content: string): void
			}
			assets: any
			invites: any
			commands: any
			navigation: any
			navigationStack: any
			NavigationNative: any
			Flux: any
			FluxDispatcher: {
				subscribe(type: string, callback: (event: any) => void): void
				unsubscribe(type: string, callback: (event: any) => void): void
				dispatch(event: any): void
			}
			React: typeof import('react')
			ReactNative: typeof import('react-native')
		}
	}
	utils: {
		findInReactTree(tree: any, filter: (node: any) => boolean): any
		findInTree(tree: any, filter: (node: any) => boolean, options?: any): any
		safeFetch(
			input: RequestInfo | URL,
			options?: RequestInit,
			timeout?: number,
		): Promise<Response>
		unfreeze<T extends object>(obj: T): T
		without(object: any, ...keys: any[]): any
	}
	ui: {
		components: {
			Forms: any
			General: any
			Alert: any
			Button: any
			HelpMessage: any
			SafeAreaView: any
			Summary: any
			ErrorBoundary: any
			Codeblock: any
			Search: any
		}
		toasts: {
			showToast(content: string, asset?: number): void
		}
		alerts: {
			showConfirmationAlert(options: any): void
			showCustomAlert(component: React.ComponentType<any>, props: any): void
			showInputAlert(options: any): void
		}
		assets: {
			getAssetByName(name: string): any
			getAssetIDByName(name: string): number | undefined
			getAssetByID(id: number): any
			find(filter: (a: any) => boolean): any
		}
		semanticColors: any
		rawColors: any
	}
	storage: {
		createProxy(target?: any): { proxy: any; emitter: any }
		useProxy<T>(storage: T): T
		createStorage<T>(backend: any): Promise<T>
		wrapSync<T extends Promise<any>>(store: T): Awaited<T>
		awaitSyncWrapper(store: any): Promise<void>
		createMMKVBackend(store: string, defaultData?: any): any
		createFileBackend(file: string, defaultData?: any): any
	}
	plugin: {
		id: string
		manifest: VendettaManifest
		storage: Record<string, any>
	}
	logger: {
		log(...message: any[]): void
		info(...message: any[]): void
		warn(...message: any[]): void
		error(...message: any[]): void
	}
}

declare global {
	const vendetta: VendettaRuntime
}

export function getVendetta(): VendettaRuntime {
	return vendetta
}

const cache = new Map<string, any>()

function memo<T>(key: string, loader: () => T): T {
	if (cache.has(key)) return cache.get(key) as T
	const val = loader()
	if (val !== undefined && val !== null) cache.set(key, val)
	return val
}

function findSingular(prop: string): any {
	return memo(`singular:${prop}`, () => {
		const exact = vendetta.metro.find(
			(m: any) => m?.[prop] && Object.keys(m).length === 1,
		)?.[prop]
		if (exact) return exact
		return vendetta.metro.findByProps(prop)?.[prop]
	})
}

function findProp(prop: string, ...extraProps: string[]): any {
	return memo(`prop:${prop}`, () => {
		return vendetta.metro.findByProps(prop, ...extraProps)?.[prop]
	})
}

export function getAssetIdByName(name: string): number | undefined {
	try {
		return vendetta.ui.assets.getAssetIDByName(name)
	} catch {
		return undefined
	}
}

export type DesignComponent<P = Record<string, any>> = ComponentType<P>

export const Design = {
	get ActionSheet(): DesignComponent<any> & Record<string, any> {
		return findProp('ActionSheet')
	},
	get ActionSheetRow(): DesignComponent<any> & {
		Group: DesignComponent<any>
		Icon: DesignComponent<any>
	} {
		return findProp('ActionSheetRow')
	},
	get AlertActionButton(): DesignComponent<any> {
		return findProp('AlertActionButton')
	},
	get AlertModal(): DesignComponent<any> {
		return findProp('AlertModal')
	},
	get BottomSheetTitleHeader(): DesignComponent<any> {
		return findProp('BottomSheetTitleHeader')
	},
	get Button(): DesignComponent<any> {
		return findSingular('Button')
	},
	get Card(): DesignComponent<any> {
		return findProp('Card')
	},
	get FormSwitch(): DesignComponent<{
		value?: boolean
		onValueChange?: (value: boolean) => void
		disabled?: boolean
	}> {
		return findSingular('FormSwitch')
	},
	get Stack(): DesignComponent<any> {
		return findProp('Stack')
	},
	get TableRow(): DesignComponent<any> & { Icon?: DesignComponent<any> } {
		return findProp('TableRow')
	},
	get TableRowIcon(): DesignComponent<any> {
		return findProp('TableRowIcon')
	},
	get TableRowGroup(): DesignComponent<any> {
		return findProp('TableRowGroup')
	},
	get TableSwitchRow(): DesignComponent<{
		icon?: ReactNode
		label: string
		subLabel?: string
		value: boolean
		onValueChange: (value: boolean) => void
		disabled?: boolean
	}> {
		return findProp('TableSwitchRow')
	},
	get Text(): DesignComponent<any> {
		return memo(
			'comp:Text',
			() => vendetta.metro.findByProps('Text', 'LegacyText')?.Text,
		)
	},
	get TextArea(): DesignComponent<{
		label?: string
		placeholder?: string
		value?: string
		onChange?: (value: string) => void
		size?: string
	}> {
		return findSingular('TextArea')
	},
	get TextInput(): DesignComponent<{
		value?: string
		onChange?: (value: string) => void
		placeholder?: string
		label?: string
		size?: string
		isClearable?: boolean
		grow?: boolean
		[key: string]: any
	}> {
		return findSingular('TextInput')
	},
}

export function getActionSheetActions() {
	return memo('ActionSheetActions', () =>
		vendetta.metro.findByProps('openLazy', 'hideActionSheet'),
	)
}

export function getAlertActions() {
	return memo('AlertActions', () =>
		vendetta.metro.findByProps('openAlert', 'dismissAlert'),
	)
}

export function getTabsNavigationRef() {
	return memo('TabsNavigationRef', () =>
		vendetta.metro.findByProps('getRootNavigationRef'),
	)
}

export function TableRowAssetIcon({
	name,
	variant,
}: {
	name: string
	variant?: string
}) {
	const src = getAssetIdByName(name)
	const TableRow = Design.TableRow
	const TableRowIcon = Design.TableRowIcon ?? TableRow?.Icon
	if (TableRowIcon && src) {
		return React.createElement(TableRowIcon, { source: src, variant })
	}
	if (!src) return null
	return React.createElement(RN.Image, {
		source: src,
		style: {
			width: 20,
			height: 20,
			tintColor: variant === 'danger' ? '#fa777c' : '#b5bac1',
		},
	})
}

export function AssetIcon({
	name,
	size = 20,
	color = '#ffffff',
}: {
	name: string
	size?: number
	color?: string
}) {
	const src =
		getAssetIdByName(name) ?? getAssetIdByName('CircleInformationIcon')
	if (!src) return null
	return React.createElement(RN.Image, {
		source: src,
		style: {
			width: size,
			height: size,
			tintColor: color,
		},
	})
}

export function SearchInput(props: {
	value: string
	onChange: (value: string) => void
	placeholder?: string
	size?: string
	isClearable?: boolean
}) {
	const TI = Design.TextInput
	const iconId = getAssetIdByName('MagnifyingGlassIcon')
	if (TI) {
		return React.createElement(TI, {
			grow: true,
			isClearable: props.isClearable ?? true,
			leadingIcon: iconId
				? () =>
						React.createElement(RN.Image, {
							source: iconId,
							style: { width: 16, height: 16, tintColor: '#949ba4' },
						})
				: undefined,
			placeholder: props.placeholder ?? 'Search...',
			onChange: props.onChange,
			returnKeyType: 'search',
			size: props.size ?? 'md',
			autoCapitalize: 'none',
			autoCorrect: false,
			value: props.value,
		})
	}
	return React.createElement(RN.TextInput, {
		value: props.value,
		onChangeText: props.onChange,
		placeholder: props.placeholder ?? 'Search...',
		placeholderTextColor: '#949ba4',
		style: {
			color: '#ffffff',
			backgroundColor: 'rgba(0,0,0,0.25)',
			borderRadius: 10,
			paddingHorizontal: 12,
			paddingVertical: 8,
		},
	})
}

export function Page({
	children,
	spacing = 12,
}: {
	children: ReactNode
	spacing?: number
}) {
	return React.createElement(
		RN.View,
		{
			style: {
				flex: 1,
				paddingHorizontal: 14,
				paddingTop: 12,
				gap: spacing,
			},
		},
		children,
	)
}
