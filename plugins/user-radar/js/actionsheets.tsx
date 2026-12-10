import {
	ActionSheetActionCreators,
	AlertActionCreators,
} from '@revenge-mod/discord/actions'
import { Design } from '@revenge-mod/discord/design'
import { Clipboard } from '@revenge-mod/externals/react-native-clipboard'
import { getModules } from '@revenge-mod/modules/finders'
import { withName } from '@revenge-mod/modules/finders/filters'
import { instead } from '@revenge-mod/patcher'
import { lookupGeneratedIconComponent } from '@revenge-mod/utils/discord'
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
import type { FC, ReactElement, ReactNode } from 'react'

const {
	ActionSheet,
	ActionSheetRow,
	AlertActionButton,
	AlertModal,
	BottomSheetTitleHeader,
	Button,
	Stack,
	Text,
	TextArea,
} = Design

interface MessageAuthor {
	id: string
	username?: string
	global_name?: string
	globalName?: string
	avatar?: string
}

type LongPressMessageActionSheet = FC<{
	message: {
		id: string
		author?: MessageAuthor
	}
	channel: {
		id: string
		guild_id?: string | null
	}
}>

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
	if (type === ActionSheet) return element as Element
	return findActionSheet(props?.children)
}

function addToActionSheet(tree: unknown, group: ReactNode) {
	const sheet = findActionSheet(tree)
	if (!sheet) return
	const children = [sheet.props.children].flat().filter(Boolean)
	children.push(group)
	sheet.props.children = children
}

function closeAndRun(action: () => void) {
	return () => {
		ActionSheetActionCreators.hideActionSheet()
		action()
	}
}

function MessageRadarActions({ author }: { author: MessageAuthor }) {
	const watched = isWatched(author.id)
	const name = displayName(author)
	const av = avatarUrl(author.id, author.avatar, 80)

	const EyeIcon = lookupGeneratedIconComponent('EyeIcon')
	const EyeSlashIcon = lookupGeneratedIconComponent('EyeSlashIcon') ?? EyeIcon
	const ClockIcon =
		lookupGeneratedIconComponent('ClockIcon') ??
		lookupGeneratedIconComponent('CircleInformationIcon')
	const SettingsIcon = lookupGeneratedIconComponent('SettingsIcon')

	return (
		<ActionSheetRow.Group>
			<ActionSheetRow
				label={
					watched ? 'Unwatch Author (UserRadar)' : 'Watch Author (UserRadar)'
				}
				variant={watched ? 'danger' : 'default'}
				icon={
					(watched ? EyeSlashIcon : EyeIcon) ? (
						<ActionSheetRow.Icon
							IconComponent={watched ? EyeSlashIcon : EyeIcon}
						/>
					) : undefined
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
					icon={
						ClockIcon ? (
							<ActionSheetRow.Icon IconComponent={ClockIcon} />
						) : undefined
					}
					onPress={closeAndRun(() => {
						setNavTarget('activity', author.id)
						navigateToUserRadar()
					})}
				/>
			)}
			<ActionSheetRow
				label="Manage UserRadar Watchlist"
				icon={
					SettingsIcon ? (
						<ActionSheetRow.Icon IconComponent={SettingsIcon} />
					) : undefined
				}
				onPress={closeAndRun(() => {
					setNavTarget('watchlist')
					navigateToUserRadar()
				})}
			/>
		</ActionSheetRow.Group>
	)
}

export function patchActionSheets(onError: (e: unknown) => void) {
	let unpatch: (() => void) | undefined

	const unsubscribe = getModules(
		withName<LongPressMessageActionSheet>('LongPressMessageActionSheet'),
		mod => {
			const module = mod as { default: LongPressMessageActionSheet }
			unpatch = instead(module, 'default', (args, Sheet) => {
				const tree = Reflect.apply(Sheet, undefined, args) as Element
				try {
					const [{ message }] = args
					if (message?.author?.id) {
						addToActionSheet(
							tree,
							<MessageRadarActions author={message.author} />,
						)
					}
				} catch (e) {
					onError(e)
				}
				return tree
			})
		},
		{ returnNamespace: true },
	)

	return () => {
		unsubscribe()
		unpatch?.()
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
	AlertActionCreators.openAlert(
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
	const [text, setText] = useState('')
	const [busy, setBusy] = useState(false)

	return (
		<ActionSheet scrollable>
			<BottomSheetTitleHeader title={title} />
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
								const clip = await Clipboard.getString()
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
								ActionSheetActionCreators.hideActionSheet(sheetKey)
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
	ActionSheetActionCreators.openLazy(
		Promise.resolve({ default: JsonImportSheet }),
		key,
		{ sheetKey: key, title, placeholder, onSubmit },
	)
}
