import { useState } from 'react'
import { navigateToUserRadar, showToast } from './discord'
import {
	activityStore,
	addUser,
	getPinned,
	getSettings,
	isWatched,
	removeUser,
	setNavTarget,
	togglePin,
} from './storage'
import { fetchNewUserBaseline, purgeUserCaches } from './tracker'
import { avatarUrl, displayName } from './utils'
import {
	Design,
	getActionSheetActions,
	getAlertActions,
	getVendetta,
	TableRowAssetIcon,
} from './vendetta'
import type { ReactElement, ReactNode } from 'react'

interface MessageAuthor {
	id: string
	username?: string
	global_name?: string
	globalName?: string
	avatar?: string
}

type Element = ReactElement<{ children?: ReactNode; label?: unknown }>

function findActionSheet(element: unknown): Element | undefined {
	if (!element || typeof element !== 'object') return
	if (Array.isArray(element)) {
		for (const child of element) {
			const found = findActionSheet(child)
			if (found) return found
		}
		return
	}
	const { type, props } = element as Element
	if (
		type === Design.ActionSheet ||
		(typeof type === 'function' &&
			(type.name === 'ActionSheet' ||
				(type as { displayName?: string }).displayName === 'ActionSheet'))
	) {
		return element as Element
	}
	return findActionSheet(props?.children)
}

function addToActionSheet(tree: unknown, group: ReactNode) {
	const sheet = findActionSheet(tree)
	if (!sheet?.props) return
	const children = [sheet.props.children].flat().filter(Boolean)
	children.push(group)
	sheet.props.children = children
}

function closeAndRun(action: () => void) {
	return () => {
		try {
			getActionSheetActions()?.hideActionSheet?.()
		} catch {}
		action()
	}
}

function MessageRadarActions({ author }: { author: MessageAuthor }) {
	const { ActionSheetRow } = Design
	if (!ActionSheetRow) return null
	const watched = isWatched(author.id)
	const name = displayName(author)
	const av = avatarUrl(author.id, author.avatar, 80)

	return (
		<ActionSheetRow.Group>
			<ActionSheetRow
				label={
					watched ? 'Unwatch Author (UserRadar)' : 'Watch Author (UserRadar)'
				}
				variant={watched ? 'danger' : 'default'}
				icon={
					<TableRowAssetIcon
						name={watched ? 'EyeSlashIcon' : 'EyeIcon'}
						variant={watched ? 'danger' : undefined}
					/>
				}
				onPress={closeAndRun(() => {
					if (watched) {
						void removeUser(author.id)
						purgeUserCaches(author.id)
						if (getSettings().autoCleanupLogs) {
							void activityStore.clearLogs(author.id)
						}
						if (getPinned().includes(author.id)) {
							void togglePin(author.id)
						}
						showToast(`Removed ${name} from watchlist`, 'info', av)
					} else {
						void addUser(author.id).then(added => {
							if (added) void fetchNewUserBaseline(author.id)
						})
						showToast(`Added ${name} to watchlist`, 'success', av)
					}
				})}
			/>
			{watched && (
				<ActionSheetRow
					label="View UserRadar Activity"
					icon={<TableRowAssetIcon name="ClockIcon" />}
					onPress={closeAndRun(() => {
						setNavTarget('activity', author.id)
						navigateToUserRadar()
					})}
				/>
			)}
			<ActionSheetRow
				label="Manage UserRadar Watchlist"
				icon={<TableRowAssetIcon name="SettingsIcon" />}
				onPress={closeAndRun(() => {
					setNavTarget('watchlist')
					navigateToUserRadar()
				})}
			/>
		</ActionSheetRow.Group>
	)
}

export function patchActionSheets(onError: (e: unknown) => void) {
	const v = getVendetta()
	const unpatches: Array<() => void> = []
	const patchedModules = new WeakSet<object>()

	const patchSheetModule = (mod: any) => {
		if (!mod || typeof mod !== 'object' || patchedModules.has(mod)) return
		if (typeof mod.default !== 'function') return
		patchedModules.add(mod)
		const unpatch = v.patcher.after('default', mod, (args, res) => {
			try {
				const props = args?.[0]
				const message = props?.message
				if (message?.author?.id) {
					addToActionSheet(res, <MessageRadarActions author={message.author} />)
				}
			} catch (e) {
				onError(e)
			}
			return res
		})
		unpatches.push(unpatch)
	}

	const sheetActions = getActionSheetActions()
	if (sheetActions?.openLazy) {
		const unpatchLazy = v.patcher.before(
			'openLazy',
			sheetActions,
			([component, key]) => {
				if (
					key === 'MessageLongPressActionSheet' ||
					key === 'LongPressMessageActionSheet'
				) {
					Promise.resolve(component)
						.then(mod => patchSheetModule(mod))
						.catch(onError)
				}
			},
		)
		unpatches.push(unpatchLazy)
	}

	for (const name of [
		'MessageLongPressActionSheet',
		'LongPressMessageActionSheet',
	]) {
		try {
			const mod = v.metro.findByName(name, false)
			if (mod) patchSheetModule(mod)
		} catch {}
	}

	return () => {
		for (const u of unpatches) {
			try {
				u()
			} catch {}
		}
	}
}

export function showConfirmAlert(opts: {
	key: string
	title: string
	message: string
	confirmText?: string
	destructive?: boolean
	onConfirm: () => void | Promise<void>
}) {
	const alertActions = getAlertActions()
	const { AlertModal, AlertActionButton, Text } = Design

	if (alertActions?.openAlert && AlertModal && AlertActionButton && Text) {
		alertActions.openAlert(
			opts.key,
			<AlertModal
				title={opts.title}
				content={<Text color="text-default">{opts.message}</Text>}
				actions={
					<>
						<AlertActionButton
							text={opts.confirmText ?? 'Confirm'}
							variant={opts.destructive ? 'destructive' : 'primary'}
							onPress={() => {
								void opts.onConfirm()
							}}
						/>
						<AlertActionButton text="Cancel" variant="secondary" />
					</>
				}
			/>,
		)
		return
	}

	getVendetta().ui.alerts.showConfirmationAlert({
		title: opts.title,
		content: opts.message,
		confirmText: opts.confirmText ?? 'Confirm',
		confirmColor: opts.destructive ? 'red' : undefined,
		cancelText: 'Cancel',
		onConfirm: () => {
			void opts.onConfirm()
		},
	})
}

interface JsonImportSheetProps {
	sheetKey: string
	title: string
	placeholder: string
	onSubmit: (json: string) => Promise<void>
}

function JsonImportSheet({
	sheetKey,
	title,
	placeholder,
	onSubmit,
}: JsonImportSheetProps) {
	const { ActionSheet, BottomSheetTitleHeader, Button, Stack, Text, TextArea } =
		Design
	const [text, setText] = useState('')
	const [busy, setBusy] = useState(false)

	if (!ActionSheet || !Button || !Stack || !Text || !TextArea) return null

	return (
		<ActionSheet scrollable>
			{BottomSheetTitleHeader && <BottomSheetTitleHeader title={title} />}
			<Stack spacing={12} style={{ paddingBottom: 24 }}>
				<Text variant="text-sm/normal" color="text-muted">
					Paste exported UserRadar JSON below, or paste directly from your
					clipboard.
				</Text>
				<TextArea
					label="JSON Data"
					placeholder={placeholder}
					value={text}
					onChange={setText}
					size="md"
				/>
				<Stack direction="horizontal" spacing={8}>
					<Button
						text="Paste Clipboard"
						variant="secondary"
						size="md"
						style={{ flex: 1 }}
						onPress={async () => {
							try {
								const clip =
									await getVendetta().metro.common.clipboard.getString()
								if (clip) setText(clip)
								else showToast('Clipboard is empty', 'critical')
							} catch {
								showToast('Could not read clipboard', 'critical')
							}
						}}
					/>
					<Button
						text="Import"
						variant="primary"
						size="md"
						loading={busy}
						disabled={!text.trim() || busy}
						style={{ flex: 1 }}
						onPress={async () => {
							setBusy(true)
							try {
								await onSubmit(text)
								getActionSheetActions()?.hideActionSheet?.(sheetKey)
							} finally {
								setBusy(false)
							}
						}}
					/>
				</Stack>
			</Stack>
		</ActionSheet>
	)
}

export function openJsonImportSheet(
	title: string,
	placeholder: string,
	onSubmit: (json: string) => Promise<void>,
) {
	const key = `ur-import-${Date.now()}`
	getActionSheetActions()?.openLazy?.(
		Promise.resolve({ default: JsonImportSheet }),
		key,
		{ sheetKey: key, title, placeholder, onSubmit },
	)
}
