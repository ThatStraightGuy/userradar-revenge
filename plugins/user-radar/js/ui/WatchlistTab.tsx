import { getAssetIdByName } from '@revenge-mod/assets'
import SearchInput from '@revenge-mod/components/SearchInput'
import { Design, FormSwitch } from '@revenge-mod/discord/design'
import { Clipboard } from '@revenge-mod/externals/react-native-clipboard'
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
import { getHTTP, openUserProfile, showToast, UserStore } from '../discord'
import {
	activityStore,
	addUser,
	getPinned,
	getWatchedUser,
	isFeatureOn,
	isWatched,
	onActivityRemove,
	onActivityUpdate,
	patchUser,
	removeUser,
	saveWatchlist,
	setNavTarget,
	togglePin,
	updateSettings,
	useSettings,
} from '../storage'
import {
	fetchNewUserBaseline,
	getLiveStatus,
	previewNotification,
	purgeUserCaches,
} from '../tracker'
import {
	avatarUrl,
	camelize,
	decodeSnowflake,
	displayName,
	exactTime,
	OV_GROUPS,
	OV_TAB_LABELS,
	STATUS_COLOR,
	timeAgo,
} from '../utils'
import type { OverrideKey, PresetMode, WatchedUser } from '../types'
import type { OvTab } from '../utils'

const { Button, Card, Stack, Text, TextInput } = Design

type LookupStage =
	| { s: 'idle' }
	| { s: 'loading' }
	| { s: 'done'; user: any; av: string }
	| { s: 'err'; msg: string; allowForce?: boolean }

type SortMode = 'az' | 'date'

const PRESET_CARDS: Array<{
	key: PresetMode
	label: string
	desc: string
	color: string
}> = [
	{
		key: 'custom',
		label: 'Custom',
		desc: 'Per-user control',
		color: '#5865f2',
	},
	{
		key: 'stalker',
		label: 'Stalker',
		desc: 'Everything tracked',
		color: '#fa777c',
	},
	{ key: 'lite', label: 'Lite', desc: 'Essentials only', color: '#949cf4' },
	{ key: 'silent', label: 'Silent', desc: 'Log silently', color: '#b5bac1' },
]

function detectUserPreset(user: WatchedUser): PresetMode {
	const allKeys: OverrideKey[] = []
	for (const group of Object.values(OV_GROUPS)) {
		for (const row of group) allKeys.push(row.key)
	}
	const ov = user.overrides
	if (allKeys.every(k => ov[k] === false)) return 'silent'
	if (allKeys.every(k => ov[k] === true)) return 'stalker'
	const liteKeys: OverrideKey[] = [
		'msgs',
		'deletes',
		'typing',
		'avatar',
		'voice',
		'status',
	]
	if (
		liteKeys.every(k => ov[k] === true) &&
		allKeys.filter(k => !liteKeys.includes(k)).every(k => ov[k] === false)
	) {
		return 'lite'
	}
	return 'custom'
}

function ActivityBadge({ userId }: { userId: string }) {
	const [count, setCount] = useState(0)

	useEffect(() => {
		let mounted = true
		activityStore.load().then(() => {
			if (mounted) setCount(activityStore.getCount(userId))
		})
		const u1 = onActivityUpdate(uid => {
			if (uid === userId && mounted) setCount(activityStore.getCount(userId))
		})
		const u2 = onActivityRemove(uid => {
			if (uid === userId && mounted) setCount(activityStore.getCount(userId))
		})
		return () => {
			mounted = false
			u1()
			u2()
		}
	}, [userId])

	return (
		<View
			style={{
				backgroundColor: count > 0 ? '#5865f2' : 'rgba(255,255,255,0.08)',
				paddingHorizontal: 6,
				paddingVertical: 2,
				borderRadius: 6,
				minWidth: 20,
				alignItems: 'center',
			}}
		>
			<Text variant="text-xxs/bold" style={{ color: '#ffffff' }}>
				{count}
			</Text>
		</View>
	)
}

function AddUserSection() {
	const [rawId, setRawId] = useState('')
	const [label, setLabel] = useState('')
	const [lk, setLk] = useState<LookupStage>({ s: 'idle' })

	const cleanId = rawId.trim().replace(/\D/g, '')

	const doLookup = async () => {
		if (!cleanId) return setLk({ s: 'err', msg: 'Enter a user ID first' })
		if (cleanId.length < 17 || cleanId.length > 20) {
			return setLk({ s: 'err', msg: 'Discord IDs are 17-20 digits' })
		}
		if (isWatched(cleanId)) {
			return setLk({ s: 'err', msg: 'Already on your watchlist' })
		}

		const http = getHTTP()
		if (!http) {
			return setLk({
				s: 'err',
				msg: 'HTTP client unavailable — you can still add by ID',
				allowForce: true,
			})
		}

		setLk({ s: 'loading' })
		try {
			const res = await http.get({
				url: `/users/${cleanId}/profile`,
				query: { with_mutual_guilds: false, with_mutual_friends_count: false },
			})
			const d = camelize(res.body)
			setLk({
				s: 'done',
				user: d.user,
				av: avatarUrl(d.user.id, d.user.avatar, 128),
			})
		} catch (e: any) {
			const code = e?.status ?? e?.response?.status
			const msg =
				code === 404
					? 'User not found'
					: code === 403
						? 'Profile is private (no shared server) — you can still add by ID'
						: `Request failed${code ? ` (${code})` : ''}`
			setLk({ s: 'err', msg, allowForce: code !== 404 })
		}
	}

	const doAdd = async (uid: string) => {
		const added = await addUser(uid, label.trim().slice(0, 50))
		if (added) {
			void fetchNewUserBaseline(uid)
			showToast('Added to UserRadar watchlist', 'success')
		}
		setRawId('')
		setLabel('')
		setLk({ s: 'idle' })
	}

	const sf = lk.s === 'done' ? decodeSnowflake(lk.user.id) : null

	return (
		<Card variant="secondary" border="subtle" style={styles.sectionCard}>
			<Stack spacing={10}>
				<Text variant="eyebrow" color="text-muted">
					ADD USER
				</Text>
				{lk.s !== 'done' ? (
					<Stack spacing={8}>
						<Stack direction="horizontal" spacing={8} align="center">
							<View style={{ flex: 1 }}>
								<TextInput
									size="md"
									placeholder="Paste Discord User ID"
									value={rawId}
									onChange={v => {
										setRawId(v)
										if (lk.s === 'err') setLk({ s: 'idle' })
									}}
									isClearable
								/>
							</View>
							<Button
								size="md"
								text={lk.s === 'loading' ? '...' : 'Look up'}
								variant="primary"
								loading={lk.s === 'loading'}
								disabled={cleanId.length < 17 || lk.s === 'loading'}
								onPress={() => void doLookup()}
							/>
						</Stack>
						<Text
							variant="text-xs/normal"
							color={lk.s === 'err' ? 'text-feedback-critical' : 'text-muted'}
						>
							{lk.s === 'err'
								? lk.msg
								: 'Developer Mode → User Profile / Message → Copy User ID'}
						</Text>
						{lk.s === 'err' && lk.allowForce && (
							<Button
								size="sm"
								variant="secondary"
								text={`Add ${cleanId} anyway`}
								onPress={() => void doAdd(cleanId)}
							/>
						)}
					</Stack>
				) : (
					<Stack spacing={12}>
						<Stack direction="horizontal" spacing={12} align="center">
							<Image source={{ uri: lk.av }} style={styles.lookupAvatar} />
							<View style={{ flex: 1 }}>
								<Text variant="heading-md/bold" color="text-strong">
									{lk.user.globalName || lk.user.username}
								</Text>
								{lk.user.globalName && (
									<Text variant="text-xs/medium" color="text-muted">
										@{lk.user.username}
									</Text>
								)}
								{lk.user.pronouns ? (
									<Text variant="text-xs/medium" style={{ color: '#949cf4' }}>
										{lk.user.pronouns}
									</Text>
								) : null}
							</View>
						</Stack>

						{lk.user.bio ? (
							<View style={styles.innerBox}>
								<Text variant="eyebrow" color="text-muted">
									ABOUT ME
								</Text>
								<Text
									variant="text-sm/normal"
									color="text-default"
									style={{ marginTop: 4 }}
								>
									{lk.user.bio}
								</Text>
							</View>
						) : null}

						{sf && (
							<View style={styles.infoGrid}>
								<Pressable
									style={styles.infoTile}
									onPress={() => {
										Clipboard.setString(lk.user.id)
										showToast('Copied User ID', 'success')
									}}
								>
									<Text variant="eyebrow" color="text-muted">
										USER ID (TAP TO COPY)
									</Text>
									<Text variant="text-xs/semibold" color="text-default">
										{lk.user.id}
									</Text>
								</Pressable>
								<View style={styles.infoTile}>
									<Text variant="eyebrow" color="text-muted">
										CREATED
									</Text>
									<Text variant="text-xs/semibold" color="text-default">
										{sf.date.toLocaleDateString(undefined, {
											month: 'short',
											day: 'numeric',
											year: 'numeric',
										})}
									</Text>
								</View>
								<View style={styles.infoTile}>
									<Text variant="eyebrow" color="text-muted">
										ACCOUNT AGE
									</Text>
									<Text variant="text-xs/semibold" color="text-default">
										{(() => {
											const diff = Date.now() - sf.timestamp
											const years = Math.floor(diff / 31536000000)
											const months = Math.floor(
												(diff % 31536000000) / 2592000000,
											)
											const days = Math.floor((diff % 2592000000) / 86400000)
											if (years > 0) return `${years}y ${months}mo`
											if (months > 0) return `${months}mo ${days}d`
											return `${days}d`
										})()}
									</Text>
								</View>
								<View style={styles.infoTile}>
									<Text variant="eyebrow" color="text-muted">
										SNOWFLAKE
									</Text>
									<Text variant="text-xs/semibold" style={{ color: '#949cf4' }}>
										w{sf.workerId} · p{sf.processId} · inc {sf.increment}
									</Text>
								</View>
							</View>
						)}

						<TextInput
							size="md"
							label="Custom Label (optional)"
							placeholder='e.g. "bestie", "work", "alt"'
							maxLength={50}
							value={label}
							onChange={v => setLabel(v.slice(0, 50))}
						/>

						<Stack direction="horizontal" spacing={8}>
							<Button
								size="md"
								variant="primary"
								text="Add to Watchlist"
								style={{ flex: 1 }}
								onPress={() => void doAdd(cleanId)}
							/>
							<Button
								size="md"
								variant="secondary"
								text="Cancel"
								onPress={() => {
									setLk({ s: 'idle' })
									setLabel('')
								}}
							/>
						</Stack>
					</Stack>
				)}
			</Stack>
		</Card>
	)
}

function GlobalPresetControl() {
	const s = useSettings()
	const mode = s.globalPresetMode || 'custom'
	const activePreset = PRESET_CARDS.find(p => p.key === mode) ?? PRESET_CARDS[0]

	return (
		<Stack spacing={8}>
			<Text variant="eyebrow" color="text-muted">
				GLOBAL PRESET MODE
			</Text>
			<View style={styles.presetGrid}>
				{PRESET_CARDS.map(p => {
					const active = mode === p.key
					return (
						<Pressable
							key={p.key}
							onPress={() => void updateSettings({ globalPresetMode: p.key })}
							style={[
								styles.presetCard,
								active && {
									borderColor: p.color,
									backgroundColor: `${p.color}20`,
								},
							]}
						>
							<Stack direction="horizontal" spacing={6} align="center">
								<View style={[styles.dot, { backgroundColor: p.color }]} />
								<Text
									variant="text-sm/bold"
									style={{ color: active ? p.color : '#dbdee1' }}
								>
									{p.label}
								</Text>
							</Stack>
							<Text variant="text-xxs/medium" color="text-muted">
								{p.desc}
							</Text>
						</Pressable>
					)
				})}
			</View>
			{mode !== 'custom' && (
				<Card variant="secondary" border="subtle" style={{ padding: 10 }}>
					<Text variant="text-xs/normal" color="text-muted">
						All users follow the{' '}
						<Text variant="text-xs/bold" style={{ color: activePreset.color }}>
							{activePreset.label}
						</Text>{' '}
						preset. Switch back to Custom to configure per-user overrides.
					</Text>
				</Card>
			)}
		</Stack>
	)
}

function WatchedUserRow({
	user,
	expanded,
	onToggleExpand,
	isPinned,
	onTogglePin,
	onRemove,
}: {
	user: WatchedUser
	expanded: boolean
	onToggleExpand: () => void
	isPinned: boolean
	onTogglePin: () => void
	onRemove: () => void
}) {
	const settings = useSettings()
	const [nick, setNick] = useState(user.nick || '')
	const [ovTab, setOvTab] = useState<OvTab>('messages')
	const [liveStatus, setLiveStatus] = useState(() => getLiveStatus(user.id))

	useEffect(() => {
		setNick(user.nick || '')
	}, [user.nick])

	useEffect(() => {
		const tick = () => setLiveStatus(getLiveStatus(user.id))
		tick()
		const iv = setInterval(tick, 4000)
		return () => clearInterval(iv)
	}, [user.id])

	const du = UserStore().getUser(user.id)
	const name = displayName(du) || user.id
	const av = avatarUrl(user.id, du?.avatar, 96)
	const activePreset = detectUserPreset(user)

	const saveNick = () => {
		void patchUser(user.id, { nick: (nick || '').trim().slice(0, 50) })
	}

	const setOverride = (key: OverrideKey, val: boolean | null) => {
		void patchUser(user.id, {
			overrides: { ...user.overrides, [key]: val },
		})
		const label = getWatchedUser(user.id)?.nick
		const dn = label ? `${label} (${name})` : name
		if (val === true) showToast(`${dn}: ${key} enabled`, 'success')
		else if (val === false) showToast(`${dn}: ${key} disabled`, 'info')
		else showToast(`${dn}: ${key} reset to global`, 'success')
	}

	const applyPreset = (preset: 'stalker' | 'lite' | 'silent' | 'reset') => {
		const list = settings.watchlist
		const idx = list.findIndex(u => u.id === user.id)
		if (idx === -1) return
		const nextOverrides = { ...list[idx].overrides }
		const allKeys = Object.keys(nextOverrides) as OverrideKey[]

		if (preset === 'reset') {
			for (const k of allKeys) nextOverrides[k] = null
		} else if (preset === 'silent') {
			for (const k of allKeys) nextOverrides[k] = false
		} else if (preset === 'stalker') {
			for (const k of allKeys) nextOverrides[k] = true
		} else {
			const liteKeys = new Set<OverrideKey>([
				'msgs',
				'deletes',
				'typing',
				'avatar',
				'voice',
				'status',
			])
			for (const k of allKeys) nextOverrides[k] = liteKeys.has(k)
		}

		const nextList = [...list]
		nextList[idx] = { ...nextList[idx], overrides: nextOverrides }
		void saveWatchlist(nextList)
		showToast(
			preset === 'reset'
				? `${name}: overrides reset`
				: `${name}: ${preset} preset applied`,
			'success',
		)
	}

	const setCategoryAll = (enable: boolean) => {
		const nextOverrides = { ...user.overrides }
		for (const row of OV_GROUPS[ovTab]) {
			nextOverrides[row.key] = enable
		}
		void patchUser(user.id, { overrides: nextOverrides })
		showToast(
			`${name}: all ${OV_TAB_LABELS[ovTab]} ${enable ? 'enabled' : 'disabled'}`,
			enable ? 'success' : 'info',
		)
	}

	return (
		<Card
			variant="secondary"
			border={isPinned ? 'strong' : 'subtle'}
			style={styles.userCard}
		>
			<Pressable onPress={onToggleExpand} style={styles.userRowHeader}>
				<Pressable
					onPress={e => {
						e.stopPropagation?.()
						onTogglePin()
					}}
					hitSlop={8}
					style={styles.pinBtn}
				>
					<Text
						variant="text-md/bold"
						style={{ color: isPinned ? '#949cf4' : '#72767d' }}
					>
						{isPinned ? '📌' : '📍'}
					</Text>
				</Pressable>

				<View style={{ position: 'relative' }}>
					<Image source={{ uri: av }} style={styles.rowAvatar} />
					<View
						style={[
							styles.statusDot,
							{ backgroundColor: STATUS_COLOR[liveStatus] || '#80848e' },
						]}
					/>
				</View>

				<View style={{ flex: 1 }}>
					<Stack
						direction="horizontal"
						spacing={6}
						align="center"
						style={{ flexWrap: 'wrap' }}
					>
						<Text variant="text-md/bold" color="text-strong" lineClamp={1}>
							{name}
						</Text>
						{user.nick ? (
							<View style={styles.nickPill}>
								<Text variant="text-xxs/bold" style={{ color: '#ffffff' }}>
									{user.nick}
								</Text>
							</View>
						) : null}
						{settings.globalPresetMode === 'custom' &&
							activePreset !== 'custom' && (
								<View style={styles.presetBadge}>
									<Text
										variant="text-xxs/bold"
										style={{ color: '#949cf4', textTransform: 'uppercase' }}
									>
										{activePreset}
									</Text>
								</View>
							)}
					</Stack>
					<Text variant="text-xs/normal" color="text-muted">
						{user.id} · {timeAgo(user.addedAt)}
					</Text>
				</View>

				<Pressable
					onPress={e => {
						e.stopPropagation?.()
						setNavTarget('activity', user.id)
					}}
					style={styles.activityBtn}
				>
					<Text variant="text-xs/semibold" color="text-default">
						Log
					</Text>
					<ActivityBadge userId={user.id} />
				</Pressable>
			</Pressable>

			{expanded && (
				<View style={styles.expandedPanel}>
					<Stack spacing={14}>
						<Stack direction="horizontal" spacing={8} align="center">
							<View style={{ flex: 1 }}>
								<TextInput
									size="sm"
									label="Custom Label"
									placeholder="Label..."
									maxLength={50}
									value={nick}
									onChange={v => setNick(v.slice(0, 50))}
									onBlur={saveNick}
								/>
							</View>
							<Button
								size="sm"
								variant="secondary"
								text="Save"
								onPress={saveNick}
								style={{ marginTop: 18 }}
							/>
						</Stack>

						<Stack direction="horizontal" spacing={8}>
							<Button
								size="sm"
								variant="secondary"
								text="Open Profile"
								style={{ flex: 1 }}
								icon={getAssetIdByName('UserIcon')}
								onPress={() => openUserProfile(user.id)}
							/>
							<Button
								size="sm"
								variant="secondary"
								text="Copy ID"
								style={{ flex: 1 }}
								icon={getAssetIdByName('CopyIcon')}
								onPress={() => {
									Clipboard.setString(user.id)
									showToast('Copied User ID', 'success')
								}}
							/>
							<Button
								size="sm"
								variant="destructive"
								text="Remove"
								icon={getAssetIdByName('TrashIcon')}
								onPress={onRemove}
							/>
						</Stack>

						<Stack spacing={6}>
							<Text variant="eyebrow" color="text-muted">
								QUICK PRESETS
							</Text>
							<Stack direction="horizontal" spacing={6}>
								{(['stalker', 'lite', 'silent', 'reset'] as const).map(p => (
									<Pressable
										key={p}
										onPress={() => applyPreset(p)}
										style={[
											styles.miniPresetBtn,
											activePreset === p && {
												borderColor: '#5865f2',
												backgroundColor: 'rgba(88,101,242,0.18)',
											},
										]}
									>
										<Text
											variant="text-xs/semibold"
											color="text-default"
											style={{ textTransform: 'capitalize' }}
										>
											{p === 'reset' ? 'Reset' : p}
										</Text>
									</Pressable>
								))}
							</Stack>
						</Stack>

						<Stack spacing={8}>
							<View style={styles.ovTabsBar}>
								{(['messages', 'presence', 'profile'] as OvTab[]).map(tab => {
									const active = ovTab === tab
									return (
										<Pressable
											key={tab}
											onPress={() => setOvTab(tab)}
											style={[styles.ovTabBtn, active && styles.ovTabActive]}
										>
											<Text
												variant="text-xs/bold"
												style={{ color: active ? '#ffffff' : '#949ba4' }}
											>
												{OV_TAB_LABELS[tab]}
											</Text>
										</Pressable>
									)
								})}
							</View>

							<Stack
								direction="horizontal"
								justify="space-between"
								align="center"
							>
								<Text variant="eyebrow" color="text-muted">
									OVERRIDES
								</Text>
								<Stack direction="horizontal" spacing={12}>
									<Pressable onPress={() => setCategoryAll(true)}>
										<Text
											variant="text-xs/semibold"
											style={{ color: '#949cf4' }}
										>
											Enable All
										</Text>
									</Pressable>
									<Pressable onPress={() => setCategoryAll(false)}>
										<Text variant="text-xs/semibold" color="text-muted">
											Disable All
										</Text>
									</Pressable>
								</Stack>
							</Stack>

							<Stack spacing={6}>
								{OV_GROUPS[ovTab].map(row => {
									const isOn = isFeatureOn(user.id, row.key, row.globalKey)
									const isOv =
										user.overrides?.[row.key] !== null &&
										user.overrides?.[row.key] !== undefined

									return (
										<View
											key={row.key}
											style={[
												styles.overrideItem,
												isOv && { borderColor: 'rgba(88,101,242,0.55)' },
											]}
										>
											<View style={{ flex: 1 }}>
												<Stack
													direction="horizontal"
													spacing={6}
													align="center"
												>
													<Text variant="text-sm/semibold" color="text-strong">
														{row.label}
													</Text>
													{isOv && (
														<Text
															variant="text-xxs/bold"
															style={{ color: '#949cf4' }}
														>
															CUSTOM
														</Text>
													)}
												</Stack>
												<Text variant="text-xxs/normal" color="text-muted">
													{row.desc}
												</Text>
											</View>
											<Stack direction="horizontal" spacing={8} align="center">
												<Pressable
													onPress={() => previewNotification(user.id, row.key)}
													style={styles.previewBtn}
												>
													<Text variant="text-xxs/bold" color="text-muted">
														Test
													</Text>
												</Pressable>
												{isOv && (
													<Pressable
														onPress={() => setOverride(row.key, null)}
														style={styles.previewBtn}
													>
														<Text variant="text-xs/bold" color="text-muted">
															↩
														</Text>
													</Pressable>
												)}
												<FormSwitch
													value={isOn}
													onValueChange={(v: boolean) =>
														setOverride(row.key, v)
													}
												/>
											</Stack>
										</View>
									)
								})}
							</Stack>
						</Stack>

						<Text variant="text-xxs/normal" color="text-muted">
							Added: {exactTime(user.addedAt)}
						</Text>
					</Stack>
				</View>
			)}
		</Card>
	)
}

export function WatchlistTab() {
	const settings = useSettings()
	const users = settings.watchlist || []
	const pinned = settings.pinnedUsers || []

	const [query, setQuery] = useState('')
	const [sort, setSort] = useState<SortMode>('date')
	const [expandedId, setExpandedId] = useState<string | null>(null)

	const shown = useMemo(() => {
		const q = query.trim().toLowerCase()
		const filtered = q
			? users.filter(u => {
					const du = UserStore().getUser(u.id)
					return [displayName(du), u.nick ?? '', u.id]
						.join(' ')
						.toLowerCase()
						.includes(q)
				})
			: users

		const sorted =
			sort === 'az'
				? [...filtered].sort((a, b) =>
						(displayName(UserStore().getUser(a.id)) || a.id).localeCompare(
							displayName(UserStore().getUser(b.id)) || b.id,
						),
					)
				: [...filtered].sort((a, b) => b.addedAt - a.addedAt)

		return sorted.sort((a, b) => {
			const ap = pinned.includes(a.id) ? 1 : 0
			const bp = pinned.includes(b.id) ? 1 : 0
			return bp - ap
		})
	}, [users, query, sort, pinned])

	const handleImportWatchlist = () => {
		openJsonImportSheet(
			'Import Watchlist JSON',
			'[{"id":"123456789012345678","nick":"friend"}]',
			async text => {
				try {
					const data = JSON.parse(text)
					if (!Array.isArray(data)) throw new Error('Expected a JSON array')
					let added = 0
					let skipped = 0
					for (const u of data) {
						const id = typeof u?.id === 'string' ? u.id.trim() : ''
						if (!/^\d{17,20}$/.test(id)) {
							skipped++
							continue
						}
						if (isWatched(id)) continue
						const nick =
							typeof u?.nick === 'string' ? u.nick.trim().slice(0, 50) : ''
						const ok = await addUser(id, nick)
						if (ok) {
							void fetchNewUserBaseline(id)
							added++
						}
					}
					showToast(
						skipped > 0
							? `Imported ${added} users (${skipped} skipped)`
							: `Imported ${added} users`,
						'success',
					)
				} catch (err: any) {
					showToast(
						`Import failed: ${err?.message || 'Invalid JSON'}`,
						'critical',
					)
				}
			},
		)
	}

	const handleExportWatchlist = async () => {
		if (users.length === 0) {
			showToast('Watchlist is empty', 'critical')
			return
		}
		const json = JSON.stringify(users, null, 2)
		Clipboard.setString(json)
		showToast(`Copied ${users.length} users to clipboard`, 'success')
		try {
			await Share.share({
				title: 'UserRadar Watchlist',
				message: json,
			})
		} catch {}
	}

	const handleClearAllLogs = () => {
		showConfirmAlert({
			key: 'ur-clear-all-logs',
			title: 'Clear all activity logs?',
			message:
				'This deletes all logged activity for EVERY watched user. This cannot be undone.',
			confirmText: 'Clear All',
			destructive: true,
			onConfirm: async () => {
				await activityStore.clearAll()
				showToast('All activity logs cleared', 'success')
			},
		})
	}

	return (
		<ScrollView
			style={{ flex: 1 }}
			contentContainerStyle={{ paddingBottom: 32 }}
			showsVerticalScrollIndicator={false}
		>
			<Stack spacing={18}>
				<AddUserSection />
				<GlobalPresetControl />

				<Stack spacing={10}>
					<Stack direction="horizontal" justify="space-between" align="center">
						<Text variant="eyebrow" color="text-muted">
							WATCHLIST ({users.length})
						</Text>
						<Pressable
							onPress={() => setSort(s => (s === 'az' ? 'date' : 'az'))}
							style={styles.sortChip}
						>
							<Text variant="text-xs/semibold" color="text-default">
								{sort === 'az' ? 'Sort: A–Z' : 'Sort: Newest'}
							</Text>
						</Pressable>
					</Stack>

					<SearchInput
						size="md"
						placeholder="Search watchlist..."
						value={query}
						onChange={setQuery}
						isClearable
					/>

					{users.length === 0 ? (
						<Card variant="secondary" border="subtle" style={{ padding: 28 }}>
							<Stack spacing={6} align="center">
								<Text variant="heading-md/bold" color="text-strong">
									Nobody here yet
								</Text>
								<Text variant="text-sm/normal" color="text-muted">
									Add someone above or long-press a message to start tracking.
								</Text>
							</Stack>
						</Card>
					) : shown.length === 0 ? (
						<Card variant="secondary" border="subtle" style={{ padding: 20 }}>
							<Text
								variant="text-sm/medium"
								color="text-muted"
								style={{ textAlign: 'center' }}
							>
								No results for "{query}"
							</Text>
						</Card>
					) : (
						<Stack spacing={10}>
							{shown.map(u => (
								<WatchedUserRow
									key={u.id}
									user={u}
									expanded={expandedId === u.id}
									onToggleExpand={() =>
										setExpandedId(prev => (prev === u.id ? null : u.id))
									}
									isPinned={pinned.includes(u.id)}
									onTogglePin={() => void togglePin(u.id)}
									onRemove={() => {
										showConfirmAlert({
											key: `ur-remove-${u.id}`,
											title: 'Remove watched user?',
											message: `Stop tracking ${displayName(UserStore().getUser(u.id)) || u.id}?`,
											confirmText: 'Remove',
											destructive: true,
											onConfirm: async () => {
												await removeUser(u.id)
												purgeUserCaches(u.id)
												if (settings.autoCleanupLogs) {
													await activityStore.clearLogs(u.id)
												}
												if (getPinned().includes(u.id)) await togglePin(u.id)
												showToast('Removed from watchlist', 'info')
											},
										})
									}}
								/>
							))}
						</Stack>
					)}
				</Stack>

				<Stack spacing={8}>
					<Text variant="eyebrow" color="text-muted">
						BACKUP & DATA
					</Text>
					<Stack direction="horizontal" spacing={8}>
						<Button
							size="sm"
							variant="secondary"
							text="Import List"
							style={{ flex: 1 }}
							onPress={handleImportWatchlist}
						/>
						<Button
							size="sm"
							variant="secondary"
							text="Export List"
							style={{ flex: 1 }}
							onPress={() => void handleExportWatchlist()}
						/>
						<Button
							size="sm"
							variant="destructive"
							text="Clear All Logs"
							onPress={handleClearAllLogs}
						/>
					</Stack>
				</Stack>
			</Stack>
		</ScrollView>
	)
}

const styles = StyleSheet.create({
	sectionCard: {
		padding: 14,
		borderRadius: 16,
	},
	lookupAvatar: {
		width: 52,
		height: 52,
		borderRadius: 26,
	},
	innerBox: {
		backgroundColor: 'rgba(0,0,0,0.22)',
		borderRadius: 10,
		padding: 10,
	},
	infoGrid: {
		flexDirection: 'row',
		flexWrap: 'wrap',
		gap: 8,
	},
	infoTile: {
		width: '48%',
		backgroundColor: 'rgba(0,0,0,0.22)',
		borderRadius: 10,
		padding: 8,
		gap: 2,
	},
	presetGrid: {
		flexDirection: 'row',
		flexWrap: 'wrap',
		gap: 8,
	},
	presetCard: {
		width: '48.5%',
		borderRadius: 14,
		padding: 10,
		borderWidth: 1,
		borderColor: 'rgba(255,255,255,0.08)',
		backgroundColor: 'rgba(255,255,255,0.03)',
		gap: 4,
	},
	dot: {
		width: 8,
		height: 8,
		borderRadius: 4,
	},
	sortChip: {
		paddingHorizontal: 10,
		paddingVertical: 5,
		borderRadius: 14,
		backgroundColor: 'rgba(255,255,255,0.06)',
	},
	userCard: {
		padding: 0,
		borderRadius: 16,
		overflow: 'hidden',
	},
	userRowHeader: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 10,
		padding: 12,
	},
	pinBtn: {
		padding: 4,
	},
	rowAvatar: {
		width: 42,
		height: 42,
		borderRadius: 21,
	},
	statusDot: {
		position: 'absolute',
		right: -1,
		bottom: -1,
		width: 13,
		height: 13,
		borderRadius: 7,
		borderWidth: 2,
		borderColor: '#2b2d31',
	},
	nickPill: {
		backgroundColor: 'rgba(88,101,242,0.35)',
		borderRadius: 12,
		paddingHorizontal: 7,
		paddingVertical: 2,
	},
	presetBadge: {
		backgroundColor: 'rgba(148,156,244,0.18)',
		borderRadius: 10,
		paddingHorizontal: 6,
		paddingVertical: 2,
	},
	activityBtn: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 6,
		paddingHorizontal: 10,
		paddingVertical: 6,
		borderRadius: 12,
		backgroundColor: 'rgba(255,255,255,0.06)',
	},
	expandedPanel: {
		padding: 12,
		paddingTop: 10,
		borderTopWidth: 1,
		borderTopColor: 'rgba(255,255,255,0.06)',
		backgroundColor: 'rgba(0,0,0,0.16)',
	},
	miniPresetBtn: {
		flex: 1,
		paddingVertical: 8,
		borderRadius: 10,
		alignItems: 'center',
		borderWidth: 1,
		borderColor: 'rgba(255,255,255,0.08)',
		backgroundColor: 'rgba(255,255,255,0.03)',
	},
	ovTabsBar: {
		flexDirection: 'row',
		backgroundColor: 'rgba(0,0,0,0.28)',
		borderRadius: 18,
		padding: 3,
		gap: 4,
	},
	ovTabBtn: {
		flex: 1,
		paddingVertical: 6,
		borderRadius: 15,
		alignItems: 'center',
	},
	ovTabActive: {
		backgroundColor: '#5865f2',
	},
	overrideItem: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 10,
		padding: 10,
		borderRadius: 12,
		borderWidth: 1,
		borderColor: 'rgba(255,255,255,0.06)',
		backgroundColor: 'rgba(255,255,255,0.025)',
	},
	previewBtn: {
		paddingHorizontal: 8,
		paddingVertical: 4,
		borderRadius: 8,
		backgroundColor: 'rgba(255,255,255,0.06)',
	},
})
