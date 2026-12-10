import { useEffect, useMemo, useState } from 'react'
import {
	Image,
	Pressable,
	ScrollView,
	Share,
	StyleSheet,
	View,
} from 'react-native'
import { openJsonImportSheet, showConfirmAlert } from '../actionsheets'
import { jumpTo, showToast, UserStore } from '../discord'
import {
	activityStore,
	onActivityRemove,
	onActivityUpdate,
	setNavTarget,
	updateSettings,
	useNavState,
	useSettings,
} from '../storage'
import {
	fetchAppIcon,
	getCachedAppIcon,
	isLogLive,
	onSessionsChange,
} from '../tracker'
import {
	ACTIVITY_CATEGORIES,
	avatarUrl,
	CLIENT_EMOJI,
	CLIENT_LABEL_MAP,
	displayName,
	FIELD_NAME,
	formatDuration,
	getActivityAccent,
	getActivityIconName,
	MUSIC_APP_ICONS,
	matchesCategory,
	STATUS_COLOR,
	timeAgo,
	trunc,
} from '../utils'
import {
	AssetIcon,
	Design,
	getActionSheetActions,
	getAssetIdByName,
	getVendetta,
	SearchInput,
} from '../vendetta'
import type { ComponentType } from 'react'
import type { ActivityEntry, ActivityType } from '../types'

const {
	ActionSheet,
	ActionSheetRow,
	BottomSheetTitleHeader,
	Button,
	Card,
	Stack,
	Text,
} = Design

const Clipboard = {
	setString(val: string) {
		try {
			getVendetta().metro.common.clipboard.setString(val)
		} catch {}
	},
}

const ActionSheetActionCreators = {
	openLazy(
		component: Promise<{ default: ComponentType<any> }>,
		key: string,
		props?: Record<string, any>,
	) {
		getActionSheetActions()?.openLazy?.(component, key, props ?? {})
	},
	hideActionSheet(key?: string) {
		getActionSheetActions()?.hideActionSheet?.(key)
	},
}

function CardIcon({ log }: { log: ActivityEntry }) {
	const [failed, setFailed] = useState(false)
	const isListening =
		log.metadata?.type === 2 ||
		String(log.metadata?.action || '').includes('listening')
	const appLogo = isListening
		? MUSIC_APP_ICONS[String(log.metadata?.appName || '').toLowerCase()]
		: ''
	const storedUrl =
		log.metadata?.iconUrl ||
		log.metadata?.gameIconUrl ||
		(isListening ? '' : log.metadata?.albumArtUrl) ||
		''
	const appId = log.metadata?.applicationId || ''
	const [healedUrl, setHealedUrl] = useState(() =>
		appId ? getCachedAppIcon(appId) || '' : '',
	)

	useEffect(() => {
		if (
			storedUrl ||
			!appId ||
			healedUrl ||
			getCachedAppIcon(appId) !== undefined
		)
			return
		let live = true
		fetchAppIcon(appId)
			.then(url => {
				if (live && url) setHealedUrl(url)
			})
			.catch(() => {})
		return () => {
			live = false
		}
	}, [storedUrl, appId, healedUrl])

	const realUrl = appLogo || storedUrl || healedUrl
	const accent = getActivityAccent(log)
	const iconName = getActivityIconName(log)
	const hasAssetIcon = Boolean(
		getAssetIdByName(iconName) ?? getAssetIdByName('CircleInformationIcon'),
	)

	return (
		<View
			style={[
				styles.cardIconBox,
				{
					backgroundColor: realUrl && !failed ? '#1e1f22' : `${accent}20`,
					borderColor:
						realUrl && !failed ? 'rgba(255,255,255,0.1)' : `${accent}50`,
					borderRadius: appLogo ? 20 : 12,
				},
			]}
		>
			{realUrl && !failed ? (
				<Image
					source={{ uri: realUrl }}
					onError={() => setFailed(true)}
					style={{
						width: appLogo ? 28 : 38,
						height: appLogo ? 28 : 38,
						borderRadius: appLogo ? 14 : 10,
					}}
				/>
			) : hasAssetIcon ? (
				<AssetIcon name={iconName} size={20} color={accent} />
			) : (
				<Text variant="text-md/bold" style={{ color: accent }}>
					{log.icon || '•'}
				</Text>
			)}
		</View>
	)
}

function LogCard({
	log,
	expanded,
	compact,
	onToggle,
	onDelete,
}: {
	log: ActivityEntry
	expanded: boolean
	compact: boolean
	onToggle: () => void
	onDelete: (id: string) => void
}) {
	const live = isLogLive(log.id)
	const titleText =
		live && log.type === 'voice' && log.metadata?.action === 'joined'
			? `In #${log.metadata.channel || 'voice'}`
			: log.title

	const isProfileDiffType = (
		[
			'username',
			'displayname',
			'bio',
			'banner',
			'pronouns',
			'custom_status',
			'avatar',
		] as ActivityType[]
	).includes(log.type)

	const hasProfileDiff =
		isProfileDiffType &&
		log.metadata &&
		(log.metadata.before !== undefined ||
			log.metadata.after !== undefined ||
			log.metadata.oldAvatar !== undefined ||
			log.metadata.newAvatar !== undefined)

	const excludedMetaKeys = new Set([
		'duration',
		'startTime',
		'endTime',
		'members',
		'metadata',
		'type',
		'action',
		'name',
		'song',
		'artist',
		'allArtists',
		'album',
		'trackId',
		'albumId',
		'artistIds',
		'contextUri',
		'trackType',
		'albumArtUrl',
		'largeImage',
		'smallImage',
		'smallText',
		'statusDisplayType',
		'createdAt',
		'sessionId',
		'partyId',
		'partySize',
		'appName',
		'appLogo',
		'gameIconUrl',
		'applicationId',
		'parentApplicationId',
		'platform',
		'platformKey',
		'flags',
		'buttons',
		'secrets',
		'url',
		'startTimestamp',
		'endTimestamp',
		'timestamps',
		'party',
		'assets',
		'statusTimeline',
		'platformTimeline',
		'startStatus',
		'endStatus',
		'changeCount',
		'before',
		'after',
		'field',
		'oldAvatar',
		'newAvatar',
	])

	const extraMetaEntries = log.metadata
		? Object.entries(log.metadata).filter(
				([key, val]) =>
					!excludedMetaKeys.has(key) &&
					val !== undefined &&
					val !== null &&
					val !== '' &&
					!(typeof val === 'object' && Object.keys(val).length === 0),
			)
		: []

	return (
		<Card
			variant="secondary"
			border={expanded ? 'strong' : 'subtle'}
			style={[styles.logCard, compact && styles.logCardCompact]}
		>
			<Pressable onPress={onToggle}>
				<Stack
					direction="horizontal"
					spacing={compact ? 8 : 12}
					align="flex-start"
				>
					{!compact && <CardIcon log={log} />}
					<View style={{ flex: 1 }}>
						{live && (
							<View style={styles.liveBadge}>
								<View style={styles.liveDot} />
								<Text variant="text-xxs/bold" style={{ color: '#23a55a' }}>
									LIVE
								</Text>
							</View>
						)}

						<Stack
							direction="horizontal"
							justify="space-between"
							align="center"
							spacing={6}
						>
							<Text
								variant={compact ? 'text-sm/bold' : 'text-md/bold'}
								color="text-strong"
								style={{ flex: 1 }}
							>
								{compact ? `${log.icon} ${titleText}` : titleText}
							</Text>
							<Text variant="text-xxs/semibold" color="text-muted">
								{new Date(log.ts).toLocaleTimeString([], {
									hour: 'numeric',
									minute: '2-digit',
									hour12: true,
								})}{' '}
								· {timeAgo(log.ts)}
							</Text>
						</Stack>

						{log.body &&
						log.body !== log.title &&
						log.type !== 'activity' &&
						log.type !== 'session' &&
						log.type !== 'edit' &&
						log.metadata?.action !== 'status_session' ? (
							<Text
								variant={compact ? 'text-xs/normal' : 'text-sm/medium'}
								color="text-default"
								lineClamp={compact ? 1 : undefined}
								style={{ marginTop: 3 }}
							>
								{log.body}
							</Text>
						) : null}

						{!compact &&
						(log.type === 'msg' ||
							log.type === 'edit' ||
							log.type === 'delete' ||
							log.type === 'voice' ||
							log.type === 'activity' ||
							(log.type === 'session' &&
								[
									'listening_session',
									'activity_session',
									'voice_session',
									'camera_session',
									'stream_session',
								].includes(log.metadata?.action))) ? (
							<Text
								variant="text-xs/normal"
								color="text-muted"
								style={{ marginTop: 4 }}
							>
								📍{' '}
								{(log.type === 'activity' || log.type === 'session') &&
								log.metadata?.appName
									? log.metadata.appName
									: log.metadata?.server || 'Unknown'}
								{log.metadata?.channel ? ` · #${log.metadata.channel}` : ''}
							</Text>
						) : null}

						{!compact &&
						log.type === 'session' &&
						log.metadata?.action === 'status_session' ? (
							<Text
								variant="text-xs/normal"
								color="text-muted"
								style={{ marginTop: 4 }}
							>
								{log.metadata?.platform
									? `${CLIENT_EMOJI[String(log.metadata.platform).toLowerCase()] || '📡'} ${log.metadata.platform}`
									: 'Status session'}
								{log.metadata?.duration ? ` · ${log.metadata.duration}` : ''}
							</Text>
						) : null}

						{log.type === 'edit' && log.metadata?.before ? (
							<View style={styles.diffBox}>
								<View style={styles.diffBefore}>
									<Text variant="eyebrow" color="text-muted">
										BEFORE
									</Text>
									<Text
										variant="text-xs/normal"
										color="text-default"
										style={{
											textDecorationLine: 'line-through',
											opacity: 0.75,
										}}
									>
										{trunc(String(log.metadata.before), 300)}
									</Text>
								</View>
								{log.metadata?.after ? (
									<View style={styles.diffAfter}>
										<Text variant="eyebrow" color="text-muted">
											AFTER
										</Text>
										<Text variant="text-xs/normal" color="text-default">
											{trunc(String(log.metadata.after), 300)}
										</Text>
									</View>
								) : null}
							</View>
						) : null}
					</View>
				</Stack>
			</Pressable>

			{expanded && (
				<View style={styles.expandedCard}>
					<Stack spacing={10}>
						{(log.channelId || log.guildId) && (
							<Button
								size="sm"
								variant="primary"
								text="Jump to Discord"
								onPress={() => {
									const ok = jumpTo(log.guildId, log.channelId, log.msgId)
									if (!ok) showToast('Could not open channel', 'critical')
								}}
							/>
						)}

						{hasProfileDiff && (
							<View style={styles.diffBox}>
								<View style={styles.diffHeader}>
									<Text variant="eyebrow" style={{ color: '#ff6b6b' }}>
										{(
											FIELD_NAME[log.metadata?.field ?? ''] ??
											log.type.replace('_', ' ')
										).toUpperCase()}{' '}
										CHANGE
									</Text>
								</View>
								{log.type === 'avatar' ? (
									<Stack
										direction="horizontal"
										spacing={16}
										align="center"
										justify="center"
										style={{ padding: 12 }}
									>
										<Stack align="center" spacing={4}>
											<Text variant="eyebrow" color="text-muted">
												BEFORE
											</Text>
											{log.metadata?.oldAvatar ? (
												<Image
													source={{ uri: log.metadata.oldAvatar }}
													style={styles.diffAvatar}
												/>
											) : (
												<View style={styles.diffAvatarEmpty}>
													<Text variant="text-md/bold">🚫</Text>
												</View>
											)}
										</Stack>
										<Text variant="heading-lg/bold" color="text-muted">
											→
										</Text>
										<Stack align="center" spacing={4}>
											<Text variant="eyebrow" color="text-muted">
												AFTER
											</Text>
											{log.metadata?.newAvatar ? (
												<Image
													source={{ uri: log.metadata.newAvatar }}
													style={[
														styles.diffAvatar,
														{ borderColor: 'rgba(255,107,107,0.6)' },
													]}
												/>
											) : (
												<View style={styles.diffAvatarEmpty}>
													<Text variant="text-md/bold">🚫</Text>
												</View>
											)}
										</Stack>
									</Stack>
								) : (
									<View>
										{log.metadata?.before != null && (
											<View style={styles.diffBefore}>
												<Text variant="eyebrow" color="text-muted">
													BEFORE
												</Text>
												<Text
													variant="text-xs/normal"
													color="text-default"
													style={{
														textDecorationLine: 'line-through',
														opacity: 0.8,
													}}
												>
													{String(log.metadata.before)}
												</Text>
											</View>
										)}
										<View style={styles.diffAfter}>
											<Text variant="eyebrow" color="text-muted">
												AFTER
											</Text>
											<Text
												variant="text-xs/normal"
												color={
													log.metadata?.after != null
														? 'text-default'
														: 'text-muted'
												}
											>
												{log.metadata?.after != null
													? String(log.metadata.after)
													: '(removed)'}
											</Text>
										</View>
									</View>
								)}
							</View>
						)}

						{log.metadata?.song ? (
							<View style={styles.mediaBox}>
								<Stack direction="horizontal" spacing={10} align="center">
									{log.metadata.albumArtUrl ? (
										<Image
											source={{ uri: log.metadata.albumArtUrl }}
											style={styles.albumArt}
										/>
									) : null}
									<View style={{ flex: 1 }}>
										<Text variant="text-sm/bold" color="text-strong">
											{log.metadata.song}
										</Text>
										{log.metadata.artist ? (
											<Text variant="text-xs/medium" color="text-default">
												{log.metadata.artist}
											</Text>
										) : null}
										{log.metadata.album ? (
											<Text variant="text-xs/normal" color="text-muted">
												{log.metadata.album}
											</Text>
										) : null}
									</View>
								</Stack>
								{(() => {
									const hasDiscordRange =
										log.metadata.startTimestamp && log.metadata.endTimestamp
									const startTs = hasDiscordRange
										? log.metadata.startTimestamp
										: log.metadata.startTime
									const endTs = hasDiscordRange
										? log.metadata.endTimestamp
										: log.metadata.endTime || Date.now()
									if (!startTs || endTs <= startTs) return null
									const total = endTs - startTs
									const elapsed =
										log.type === 'session' && log.metadata.endTime
											? log.metadata.endTime - startTs
											: Date.now() - startTs
									const pct = Math.min(
										100,
										Math.max(0, (elapsed / total) * 100),
									)
									return (
										<View style={{ marginTop: 8 }}>
											<View style={styles.progressTrack}>
												<View
													style={[styles.progressFill, { width: `${pct}%` }]}
												/>
											</View>
											<Stack
												direction="horizontal"
												justify="space-between"
												style={{ marginTop: 4 }}
											>
												<Text variant="text-xxs/medium" color="text-muted">
													{formatDuration(Math.min(elapsed, total))}
												</Text>
												<Text variant="text-xxs/medium" color="text-muted">
													{formatDuration(total)}
												</Text>
											</Stack>
										</View>
									)
								})()}
							</View>
						) : null}

						{log.metadata?.gameIconUrl && !log.metadata?.song ? (
							<View style={styles.mediaBox}>
								<Stack direction="horizontal" spacing={10} align="center">
									<Image
										source={{ uri: log.metadata.gameIconUrl }}
										style={styles.albumArt}
									/>
									<View style={{ flex: 1 }}>
										{log.metadata.appName ? (
											<Text variant="eyebrow" style={{ color: '#949cf4' }}>
												{log.metadata.appName}
											</Text>
										) : null}
										{log.metadata.details ? (
											<Text variant="text-sm/bold" color="text-strong">
												{log.metadata.details}
											</Text>
										) : null}
										{log.metadata.state ? (
											<Text variant="text-xs/normal" color="text-muted">
												{log.metadata.state}
											</Text>
										) : null}
									</View>
								</Stack>
							</View>
						) : null}

						{log.metadata?.duration &&
						log.metadata?.action !== 'listening_session' ? (
							<View style={styles.innerBox}>
								<Text variant="text-sm/bold" style={{ color: '#949cf4' }}>
									⏱️ {log.metadata.duration}
								</Text>
								{log.metadata.startTime && (
									<Stack spacing={4} style={{ marginTop: 6 }}>
										<Text variant="text-xs/medium" color="text-default">
											🟢{' '}
											{log.metadata.action === 'status_session'
												? 'Online'
												: log.metadata.action === 'activity_session'
													? 'Started'
													: 'Joined'}
											:{' '}
											{new Date(log.metadata.startTime).toLocaleTimeString([], {
												hour: 'numeric',
												minute: '2-digit',
												second: '2-digit',
												hour12: true,
											})}
										</Text>
										{log.metadata.endTime ? (
											<Text variant="text-xs/medium" color="text-default">
												🔴{' '}
												{log.metadata.action === 'status_session'
													? 'Offline'
													: log.metadata.action === 'activity_session'
														? 'Stopped'
														: 'Left'}
												:{' '}
												{new Date(log.metadata.endTime).toLocaleTimeString([], {
													hour: 'numeric',
													minute: '2-digit',
													second: '2-digit',
													hour12: true,
												})}
											</Text>
										) : (
											<Text variant="text-xs/bold" style={{ color: '#949cf4' }}>
												🔵 Still active…
											</Text>
										)}
									</Stack>
								)}
							</View>
						) : null}

						{log.metadata?.action === 'status_session' &&
						Array.isArray(log.metadata?.statusTimeline) &&
						log.metadata.statusTimeline.length > 0 ? (
							<View style={styles.innerBox}>
								<Text variant="eyebrow" color="text-muted">
									STATUS TIMELINE
								</Text>
								<Stack spacing={4} style={{ marginTop: 6 }}>
									{log.metadata.statusTimeline.map((ch: any, idx: number) => (
										<Stack
											key={`${ch.ts ?? idx}`}
											direction="horizontal"
											justify="space-between"
											align="center"
										>
											<Stack direction="horizontal" spacing={6} align="center">
												<View
													style={[
														styles.timelineDot,
														{
															backgroundColor:
																STATUS_COLOR[ch.status] || '#80848e',
														},
													]}
												/>
												<Text variant="text-xs/semibold" color="text-default">
													{ch.emoji} {ch.label}
												</Text>
											</Stack>
											<Text variant="text-xxs/normal" color="text-muted">
												{ch.time}
											</Text>
										</Stack>
									))}
								</Stack>
								{Array.isArray(log.metadata?.platformTimeline) &&
									log.metadata.platformTimeline.length > 0 && (
										<Stack spacing={4} style={{ marginTop: 10 }}>
											<Text variant="eyebrow" color="text-muted">
												PLATFORM CHANGES
											</Text>
											{log.metadata.platformTimeline.map(
												(pt: any, idx: number) => (
													<Stack
														key={`${pt.ts ?? idx}`}
														direction="horizontal"
														justify="space-between"
														align="center"
													>
														<Text
															variant="text-xs/semibold"
															color="text-default"
														>
															{CLIENT_EMOJI[
																String(pt.platform).toLowerCase()
															] || '📡'}{' '}
															{CLIENT_LABEL_MAP[pt.platform] || pt.platform}
														</Text>
														<Text variant="text-xxs/normal" color="text-muted">
															{pt.time}
														</Text>
													</Stack>
												),
											)}
										</Stack>
									)}
							</View>
						) : null}

						{log.metadata?.platform ? (
							<View style={styles.metaRow}>
								<Text variant="eyebrow" style={{ color: '#949cf4' }}>
									PLATFORM
								</Text>
								<Text variant="text-xs/semibold" color="text-default">
									{CLIENT_EMOJI[
										log.metadata.platformKey ||
											String(log.metadata.platform).toLowerCase()
									] || '📡'}{' '}
									{CLIENT_LABEL_MAP[log.metadata.platform] ||
										log.metadata.platform}
								</Text>
							</View>
						) : null}

						{Array.isArray(log.metadata?.members) &&
							log.metadata.members.length > 0 && (
								<View style={styles.metaRow}>
									<Text variant="eyebrow" style={{ color: '#949cf4' }}>
										WITH
									</Text>
									<Text
										variant="text-xs/normal"
										color="text-default"
										style={{ flex: 1 }}
									>
										{(log.metadata.members as string[]).join(', ')}
									</Text>
								</View>
							)}

						{extraMetaEntries.map(([key, val]) => (
							<View key={key} style={styles.metaRow}>
								<Text variant="eyebrow" style={{ color: '#949cf4' }}>
									{key.toUpperCase()}
								</Text>
								<Text
									variant="text-xs/normal"
									color="text-default"
									style={{ flex: 1 }}
								>
									{typeof val === 'object' ? JSON.stringify(val) : String(val)}
								</Text>
							</View>
						))}

						<Button
							size="sm"
							variant="destructive"
							text="Delete Entry"
							icon={getAssetIdByName('TrashIcon')}
							onPress={() => onDelete(log.id)}
						/>
					</Stack>
				</View>
			)}
		</Card>
	)
}

function ExportCategorySheet({
	sheetKey,
	userId,
	logs,
}: {
	sheetKey: string
	userId: string
	logs: ActivityEntry[]
}) {
	const doExport = async (cat: ActivityType | 'all') => {
		const scoped =
			cat === 'all' ? logs : logs.filter(l => matchesCategory(l, cat))
		if (scoped.length === 0) {
			showToast(
				cat === 'all' ? 'No activity to export' : `No ${cat} logs to export`,
				'critical',
			)
			return
		}
		const json = activityStore.exportUser(userId, scoped)
		Clipboard.setString(json)
		ActionSheetActionCreators.hideActionSheet(sheetKey)
		showToast(`Copied ${scoped.length} events to clipboard`, 'success')
		try {
			await Share.share({ title: `UserRadar ${userId}`, message: json })
		} catch {}
	}

	return (
		<ActionSheet scrollable>
			<BottomSheetTitleHeader title="Export Activity Log" />
			<ActionSheetRow.Group>
				<ActionSheetRow
					label={`All Categories (${logs.length})`}
					onPress={() => void doExport('all')}
				/>
				{ACTIVITY_CATEGORIES.map(cat => {
					const cnt = logs.filter(l => matchesCategory(l, cat.key)).length
					return (
						<ActionSheetRow
							key={cat.key}
							label={`${cat.label} Only (${cnt})`}
							disabled={cnt === 0}
							onPress={() => void doExport(cat.key)}
						/>
					)
				})}
			</ActionSheetRow.Group>
		</ActionSheet>
	)
}

export function ActivityLogTab() {
	const settings = useSettings()
	const nav = useNavState()
	const users = settings.watchlist || []

	const activeUid = useMemo(() => {
		if (nav.selectedUid && users.some(u => u.id === nav.selectedUid)) {
			return nav.selectedUid
		}
		return users[0]?.id ?? null
	}, [nav.selectedUid, users])

	const [logs, setLogs] = useState<ActivityEntry[]>([])
	const [loading, setLoading] = useState(true)
	const [activeFilters, setActiveFilters] = useState<Set<ActivityType>>(
		() => new Set(),
	)
	const [expandedId, setExpandedId] = useState<string | null>(null)
	const [searchQuery, setSearchQuery] = useState('')
	const [sortMode, setSortMode] = useState<'newest' | 'oldest'>('newest')
	const [visibleCount, setVisibleCount] = useState(60)
	const [, setSessionTick] = useState(0)

	const compact = Boolean(settings.compactLogView)

	useEffect(() => {
		setVisibleCount(60)
		setExpandedId(null)
	}, [activeUid, activeFilters, searchQuery, sortMode])

	useEffect(() => {
		return onSessionsChange(() => setSessionTick(t => t + 1))
	}, [])

	useEffect(() => {
		if (!activeUid) {
			setLogs([])
			setLoading(false)
			return
		}
		let mounted = true
		setLoading(true)
		activityStore.load().then(() => {
			if (mounted) {
				setLogs(activityStore.getLogs(activeUid))
				setLoading(false)
			}
		})
		const unsub = onActivityUpdate((uid, entry) => {
			if (uid !== activeUid || !mounted) return
			setLogs(prev => {
				const idx = prev.findIndex(l => l.id === entry.id)
				if (idx === -1) return [entry, ...prev]
				const next = [...prev]
				next.splice(idx, 1)
				return [entry, ...next]
			})
		})
		const unsubRemove = onActivityRemove((uid, logId) => {
			if (uid !== activeUid || !mounted) return
			setLogs(prev => prev.filter(l => l.id !== logId))
		})
		return () => {
			mounted = false
			unsub()
			unsubRemove()
		}
	}, [activeUid])

	const filtered = useMemo(() => {
		let result = logs
		if (activeFilters.size > 0) {
			result = result.filter(l => {
				for (const f of activeFilters) {
					if (matchesCategory(l, f)) return true
				}
				return false
			})
		}
		if (searchQuery.trim()) {
			const q = searchQuery.toLowerCase()
			result = result.filter(
				l =>
					l.title.toLowerCase().includes(q) ||
					l.body.toLowerCase().includes(q) ||
					l.type.toLowerCase().includes(q) ||
					String(l.metadata?.appName || '')
						.toLowerCase()
						.includes(q) ||
					String(l.metadata?.song || '')
						.toLowerCase()
						.includes(q) ||
					String(l.metadata?.artist || '')
						.toLowerCase()
						.includes(q),
			)
		}
		const sorted = [...result]
		if (sortMode === 'oldest') sorted.sort((a, b) => a.ts - b.ts)
		return sorted
	}, [logs, activeFilters, searchQuery, sortMode])

	const visibleFiltered = useMemo(
		() => filtered.slice(0, visibleCount),
		[filtered, visibleCount],
	)

	const grouped = useMemo(() => {
		const map: Record<string, ActivityEntry[]> = {}
		for (const log of visibleFiltered) {
			const d = new Date(log.ts).toLocaleDateString()
			if (!map[d]) map[d] = []
			map[d].push(log)
		}
		return map
	}, [visibleFiltered])

	const categoryCounts = useMemo(() => {
		const counts: Record<string, number> = {}
		for (const cat of ACTIVITY_CATEGORIES) {
			counts[cat.key] = logs.filter(l => matchesCategory(l, cat.key)).length
		}
		return counts
	}, [logs])

	const todayStats = useMemo(() => {
		const startOfDay = new Date()
		startOfDay.setHours(0, 0, 0, 0)
		const dayStartMs = startOfDay.getTime()
		const todayLogs = logs.filter(l => l.ts >= dayStartMs)
		const msgCount = todayLogs.filter(l => l.type === 'msg').length
		let voiceMs = 0
		for (const l of todayLogs) {
			if (
				l.type === 'session' &&
				typeof l.metadata?.startTime === 'number' &&
				typeof l.metadata?.endTime === 'number'
			) {
				const start = Math.max(l.metadata.startTime, dayStartMs)
				voiceMs += Math.max(0, l.metadata.endTime - start)
			}
		}
		const statusChanges = todayLogs.filter(l =>
			matchesCategory(l, 'status'),
		).length
		return { msgCount, voiceMs, statusChanges, total: todayLogs.length }
	}, [logs])

	if (users.length === 0 || !activeUid) {
		return (
			<Card variant="secondary" border="subtle" style={{ padding: 28 }}>
				<Stack spacing={6} align="center">
					<Text variant="heading-md/bold" color="text-strong">
						No watched users
					</Text>
					<Text variant="text-sm/normal" color="text-muted">
						Add someone in the Watchlist tab to view their activity log.
					</Text>
				</Stack>
			</Card>
		)
	}

	const toggleFilter = (key: ActivityType) => {
		setActiveFilters(prev => {
			const next = new Set(prev)
			if (next.has(key)) next.delete(key)
			else next.add(key)
			return next
		})
	}

	return (
		<ScrollView
			style={{ flex: 1 }}
			contentContainerStyle={{ paddingBottom: 32 }}
			showsVerticalScrollIndicator={false}
		>
			<Stack spacing={14}>
				{/* User Selector */}
				<ScrollView horizontal showsHorizontalScrollIndicator={false}>
					<Stack direction="horizontal" spacing={8}>
						{users.map(u => {
							const du = UserStore().getUser(u.id)
							const name = u.nick || displayName(du) || u.id
							const av = avatarUrl(u.id, du?.avatar, 48)
							const selected = u.id === activeUid
							return (
								<Pressable
									key={u.id}
									onPress={() => setNavTarget('activity', u.id)}
									style={[styles.userChip, selected && styles.userChipSelected]}
								>
									<Image source={{ uri: av }} style={styles.chipAvatar} />
									<Text
										variant="text-xs/bold"
										style={{ color: selected ? '#ffffff' : '#b5bac1' }}
									>
										{name}
									</Text>
								</Pressable>
							)
						})}
					</Stack>
				</ScrollView>

				{/* Today's Stats */}
				{logs.length > 0 && (
					<View style={styles.statsGrid}>
						<View style={styles.statCard}>
							<Text variant="heading-md/bold" color="text-strong">
								{todayStats.msgCount}
							</Text>
							<Text variant="text-xxs/semibold" color="text-muted">
								MESSAGES TODAY
							</Text>
						</View>
						<View style={styles.statCard}>
							<Text variant="heading-md/bold" color="text-strong">
								{todayStats.voiceMs > 0
									? formatDuration(todayStats.voiceMs)
									: '0m'}
							</Text>
							<Text variant="text-xxs/semibold" color="text-muted">
								SESSION TIME
							</Text>
						</View>
						<View style={styles.statCard}>
							<Text variant="heading-md/bold" color="text-strong">
								{todayStats.statusChanges}
							</Text>
							<Text variant="text-xxs/semibold" color="text-muted">
								STATUS CHANGES
							</Text>
						</View>
						<View style={styles.statCard}>
							<Text variant="heading-md/bold" color="text-strong">
								{todayStats.total}
							</Text>
							<Text variant="text-xxs/semibold" color="text-muted">
								EVENTS TODAY
							</Text>
						</View>
					</View>
				)}

				{/* Search & View Controls */}
				<Stack direction="horizontal" spacing={8} align="center">
					<View style={{ flex: 1 }}>
						<SearchInput
							size="md"
							placeholder="Search activity..."
							value={searchQuery}
							onChange={setSearchQuery}
							isClearable
						/>
					</View>
					<Pressable
						onPress={() =>
							setSortMode(s => (s === 'newest' ? 'oldest' : 'newest'))
						}
						style={styles.controlChip}
					>
						<Text variant="text-xs/semibold" color="text-default">
							{sortMode === 'newest' ? 'Newest' : 'Oldest'}
						</Text>
					</Pressable>
					<Pressable
						onPress={() => void updateSettings({ compactLogView: !compact })}
						style={[
							styles.controlChip,
							compact && {
								borderColor: '#5865f2',
								backgroundColor: 'rgba(88,101,242,0.2)',
							},
						]}
					>
						<Text variant="text-xs/semibold" color="text-default">
							Compact
						</Text>
					</Pressable>
				</Stack>

				{/* Category Filter Chips */}
				<ScrollView horizontal showsHorizontalScrollIndicator={false}>
					<Stack direction="horizontal" spacing={6}>
						{ACTIVITY_CATEGORIES.map(cat => {
							const active = activeFilters.has(cat.key)
							const count = categoryCounts[cat.key] || 0
							return (
								<Pressable
									key={cat.key}
									onPress={() => toggleFilter(cat.key)}
									onLongPress={() => {
										if (count === 0) return
										showConfirmAlert({
											key: `ur-del-cat-${cat.key}`,
											title: `Delete ${cat.label}?`,
											message: `Delete all ${count} ${cat.label.toLowerCase()} cards for this user?`,
											confirmText: 'Delete',
											destructive: true,
											onConfirm: async () => {
												await activityStore.removeLogsWhere(activeUid, l =>
													matchesCategory(l, cat.key),
												)
												setActiveFilters(prev => {
													const next = new Set(prev)
													next.delete(cat.key)
													return next
												})
											},
										})
									}}
									style={[
										styles.catChip,
										active && {
											backgroundColor: `${cat.color}25`,
											borderColor: `${cat.color}70`,
										},
										count === 0 && { opacity: 0.5 },
									]}
								>
									<Text
										variant="text-xs/bold"
										style={{ color: active ? cat.color : '#949ba4' }}
									>
										{cat.label} ({count})
									</Text>
								</Pressable>
							)
						})}
						{activeFilters.size > 0 && (
							<Pressable
								onPress={() => setActiveFilters(new Set())}
								style={styles.catChip}
							>
								<Text variant="text-xs/bold" color="text-feedback-critical">
									Clear
								</Text>
							</Pressable>
						)}
					</Stack>
				</ScrollView>

				{/* Logs List */}
				{loading ? (
					<Card variant="secondary" border="subtle" style={{ padding: 24 }}>
						<Text
							variant="text-sm/medium"
							color="text-muted"
							style={{ textAlign: 'center' }}
						>
							Loading activity log…
						</Text>
					</Card>
				) : logs.length === 0 ? (
					<Card variant="secondary" border="subtle" style={{ padding: 28 }}>
						<Stack spacing={6} align="center">
							<Text variant="heading-md/bold" color="text-strong">
								No activity tracked yet
							</Text>
							<Text variant="text-sm/normal" color="text-muted">
								Events will appear here once this user does something.
							</Text>
						</Stack>
					</Card>
				) : filtered.length === 0 ? (
					<Card variant="secondary" border="subtle" style={{ padding: 24 }}>
						<Text
							variant="text-sm/medium"
							color="text-muted"
							style={{ textAlign: 'center' }}
						>
							No matching events. Try adjusting your search or filters.
						</Text>
					</Card>
				) : (
					<Stack spacing={14}>
						{Object.entries(grouped).map(([date, dayLogs]) => (
							<Stack key={date} spacing={8}>
								<Stack
									direction="horizontal"
									justify="space-between"
									align="center"
								>
									<Text variant="eyebrow" color="text-muted">
										{date === new Date().toLocaleDateString() ? 'TODAY' : date}
									</Text>
									<Text variant="text-xxs/semibold" color="text-muted">
										{dayLogs.length} events
									</Text>
								</Stack>
								<Stack spacing={compact ? 4 : 8}>
									{dayLogs.map(log => (
										<LogCard
											key={log.id}
											log={log}
											compact={compact}
											expanded={expandedId === log.id}
											onToggle={() =>
												setExpandedId(prev => (prev === log.id ? null : log.id))
											}
											onDelete={id => {
												showConfirmAlert({
													key: `ur-del-log-${id}`,
													title: 'Delete entry?',
													message: 'Delete this activity entry?',
													confirmText: 'Delete',
													destructive: true,
													onConfirm: async () => {
														await activityStore.removeLog(activeUid, id)
													},
												})
											}}
										/>
									))}
								</Stack>
							</Stack>
						))}

						{filtered.length > visibleCount && (
							<Button
								size="md"
								variant="secondary"
								text={`Load more · ${filtered.length - visibleCount} left`}
								onPress={() => setVisibleCount(v => v + 60)}
							/>
						)}
					</Stack>
				)}

				{/* Footer Actions */}
				<Stack spacing={8} style={{ paddingTop: 6 }}>
					<Text variant="text-xs/normal" color="text-muted">
						{logs.length} total events logged (long-press a category chip to
						delete that category)
					</Text>
					<Stack direction="horizontal" spacing={8}>
						<Button
							size="sm"
							variant="secondary"
							text="Import"
							style={{ flex: 1 }}
							onPress={() => {
								openJsonImportSheet(
									'Import Activity Log JSON',
									'{"userId":[{"id":"...","uid":"...","ts":...}]}',
									async text => {
										const ok = await activityStore.importAll(text)
										if (ok) {
											setLogs(activityStore.getLogs(activeUid))
											showToast('Imported activity log', 'success')
										} else {
											showToast('Invalid activity log JSON', 'critical')
										}
									},
								)
							}}
						/>
						<Button
							size="sm"
							variant="secondary"
							text="Export"
							style={{ flex: 1 }}
							onPress={() => {
								const key = `ur-export-${Date.now()}`
								ActionSheetActionCreators.openLazy(
									Promise.resolve({ default: ExportCategorySheet }),
									key,
									{ sheetKey: key, userId: activeUid, logs },
								)
							}}
						/>
						<Button
							size="sm"
							variant="destructive"
							text="Clear"
							onPress={() => {
								if (logs.length === 0) {
									showToast('No activity to clear', 'critical')
									return
								}
								showConfirmAlert({
									key: `ur-clear-user-${activeUid}`,
									title: 'Clear user history?',
									message:
										'Clear all activity history for this user? This cannot be undone.',
									confirmText: 'Clear',
									destructive: true,
									onConfirm: async () => {
										await activityStore.clearLogs(activeUid)
										showToast('User activity cleared', 'success')
									},
								})
							}}
						/>
					</Stack>
				</Stack>
			</Stack>
		</ScrollView>
	)
}

const styles = StyleSheet.create({
	userChip: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 6,
		paddingHorizontal: 10,
		paddingVertical: 6,
		borderRadius: 20,
		borderWidth: 1,
		borderColor: 'rgba(255,255,255,0.08)',
		backgroundColor: 'rgba(255,255,255,0.04)',
	},
	userChipSelected: {
		backgroundColor: '#5865f2',
		borderColor: '#949cf4',
	},
	chipAvatar: {
		width: 20,
		height: 20,
		borderRadius: 10,
	},
	statsGrid: {
		flexDirection: 'row',
		flexWrap: 'wrap',
		gap: 8,
	},
	statCard: {
		width: '48.5%',
		borderRadius: 14,
		padding: 10,
		borderWidth: 1,
		borderColor: 'rgba(255,255,255,0.08)',
		backgroundColor: 'rgba(255,255,255,0.03)',
		gap: 2,
	},
	controlChip: {
		paddingHorizontal: 10,
		paddingVertical: 8,
		borderRadius: 16,
		borderWidth: 1,
		borderColor: 'rgba(255,255,255,0.08)',
		backgroundColor: 'rgba(255,255,255,0.04)',
	},
	catChip: {
		paddingHorizontal: 10,
		paddingVertical: 6,
		borderRadius: 14,
		borderWidth: 1,
		borderColor: 'rgba(255,255,255,0.08)',
		backgroundColor: 'rgba(255,255,255,0.04)',
	},
	logCard: {
		padding: 12,
		borderRadius: 16,
	},
	logCardCompact: {
		padding: 8,
		borderRadius: 10,
	},
	cardIconBox: {
		width: 40,
		height: 40,
		alignItems: 'center',
		justifyContent: 'center',
		borderWidth: 1,
		overflow: 'hidden',
	},
	liveBadge: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 5,
		alignSelf: 'flex-start',
		backgroundColor: 'rgba(35,165,90,0.14)',
		borderColor: 'rgba(35,165,90,0.35)',
		borderWidth: 1,
		borderRadius: 8,
		paddingHorizontal: 7,
		paddingVertical: 2,
		marginBottom: 4,
	},
	liveDot: {
		width: 6,
		height: 6,
		borderRadius: 3,
		backgroundColor: '#23a55a',
	},
	diffBox: {
		marginTop: 8,
		borderRadius: 12,
		overflow: 'hidden',
		borderWidth: 1,
		borderColor: 'rgba(255,255,255,0.08)',
	},
	diffHeader: {
		paddingHorizontal: 10,
		paddingVertical: 6,
		backgroundColor: 'rgba(255,107,107,0.12)',
	},
	diffBefore: {
		padding: 10,
		backgroundColor: 'rgba(218,55,60,0.08)',
		gap: 4,
	},
	diffAfter: {
		padding: 10,
		backgroundColor: 'rgba(36,128,70,0.08)',
		gap: 4,
	},
	diffAvatar: {
		width: 56,
		height: 56,
		borderRadius: 28,
		borderWidth: 2,
		borderColor: 'rgba(255,255,255,0.15)',
	},
	diffAvatarEmpty: {
		width: 56,
		height: 56,
		borderRadius: 28,
		backgroundColor: 'rgba(0,0,0,0.3)',
		alignItems: 'center',
		justifyContent: 'center',
	},
	expandedCard: {
		marginTop: 10,
		paddingTop: 10,
		borderTopWidth: 1,
		borderTopColor: 'rgba(255,255,255,0.06)',
	},
	mediaBox: {
		padding: 10,
		borderRadius: 12,
		backgroundColor: 'rgba(88,101,242,0.08)',
		borderWidth: 1,
		borderColor: 'rgba(88,101,242,0.22)',
	},
	albumArt: {
		width: 52,
		height: 52,
		borderRadius: 10,
	},
	progressTrack: {
		height: 4,
		borderRadius: 2,
		backgroundColor: 'rgba(0,0,0,0.3)',
		overflow: 'hidden',
	},
	progressFill: {
		height: '100%',
		backgroundColor: '#949cf4',
	},
	innerBox: {
		padding: 10,
		borderRadius: 10,
		backgroundColor: 'rgba(0,0,0,0.2)',
	},
	timelineDot: {
		width: 8,
		height: 8,
		borderRadius: 4,
	},
	metaRow: {
		flexDirection: 'row',
		gap: 8,
		alignItems: 'center',
		padding: 8,
		borderRadius: 8,
		backgroundColor: 'rgba(0,0,0,0.2)',
	},
})
