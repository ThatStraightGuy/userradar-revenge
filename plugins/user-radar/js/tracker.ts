import {
	ChannelStore,
	getCurrentChannelId,
	getHTTP,
	guildName,
	MessageStore,
	PresenceStore,
	showToast,
	UserStore,
	VoiceStateStore,
} from './discord'
import { getVendetta } from './vendetta'

function onFluxEventDispatched<T>(
	event: string,
	handler: (payload: T) => unknown,
): () => void {
	const dispatcher = getVendetta().metro.common.FluxDispatcher
	const wrapped = (payload: T) => {
		try {
			handler(payload)
		} catch {}
	}
	dispatcher.subscribe(event, wrapped)
	return () => {
		try {
			dispatcher.unsubscribe(event, wrapped)
		} catch {}
	}
}

import {
	activityStore,
	getSettings,
	getWatchedUser,
	getWatchlist,
	isFeatureOn,
	isWatched,
	loadSavedSessions,
	logActivity,
	logUserActivity,
	persistSessions,
} from './storage'
import {
	ACT_VERB,
	avatarUrl,
	CLIENT_EMOJI,
	CLIENT_LABEL_MAP,
	camelize,
	displayName,
	formatDuration,
	inQuietHours,
	resolveActivityImage,
	resolveAllClients,
	resolveClient,
	STATUS_EMOJI,
	STATUS_LABEL,
	trunc,
} from './utils'
import type {
	ActiveSession,
	GuildMemberEvent,
	MsgBulkDeleteEvent,
	MsgCreateEvent,
	MsgDeleteEvent,
	MsgUpdateEvent,
	PresenceEvent,
	StatusSessionState,
	TypingEvent,
	VoiceStateEvent,
} from './types'

const TYPING_LOG_TTL_MS = 3 * 60 * 1000
const MAX_SESSION_AGE_MS = 24 * 60 * 60 * 1000
const MAX_CACHED_MESSAGES = 1000

const profileCache: Record<string, any> = {}
const vcCache: Record<string, string | null> = {}
const statusCache: Record<string, string> = {}
const activityCache: Record<string, string[]> = {}
const guildCache: Record<string, Set<string>> = {}
const vcJoinTime: Record<string, number> = {}
const clientCache: Record<string, string | null> = {}
const cameraCache: Record<string, boolean> = {}
const streamCache: Record<string, boolean> = {}
const customStatusCache: Record<string, string | null> = {}
const statusSessionCache: Record<string, StatusSessionState | null> = {}
const activeSessions: Record<string, ActiveSession> = {}
const pendingTypingLog: Record<string, { logId: string; ts: number }> = {}

const watchedMsgCache = new Map<
	string,
	{
		id: string
		channel_id: string
		content: string
		attachments: { id?: string; filename: string; url?: string }[]
		author: any
	}
>()

const _notifDebounce: Record<string, number> = {}
const _logDebounce: Record<string, number> = {}
const presenceDebounce = new Map<string, ReturnType<typeof setTimeout>>()

const appIconCache: Record<string, string | null> = {}
const _appIconFetching: Partial<Record<string, Promise<string | null>>> = {}

let pluginStartedAt = 0
let pluginActive = false
let pollTimer: ReturnType<typeof setInterval> | null = null
let sessSaveTimer: ReturnType<typeof setTimeout> | null = null
let sessSaveInterval: ReturnType<typeof setInterval> | null = null
let startupFetchTimer: ReturnType<typeof setTimeout> | null = null
let pollRunning = false

const sessionListeners = new Set<() => void>()
function emitSessionChange() {
	for (const cb of sessionListeners) cb()
}

export function onSessionsChange(cb: () => void) {
	sessionListeners.add(cb)
	return () => {
		sessionListeners.delete(cb)
	}
}

export function isLogLive(logId: string): boolean {
	for (const s of Object.values(activeSessions)) {
		if (s.logId === logId) return true
	}
	return false
}

export function getLiveStatus(uid: string): string {
	try {
		const s = PresenceStore().getStatus?.(uid)
		if (s) return s
	} catch {}
	return statusCache[uid] || 'offline'
}

function sessionKey(uid: string, type: string, channelId?: string): string {
	return channelId ? `${uid}_${type}_${channelId}` : `${uid}_${type}`
}

function scheduleSessionSave() {
	emitSessionChange()
	if (sessSaveTimer) return
	sessSaveTimer = setTimeout(() => {
		sessSaveTimer = null
		void persistSessions({ ...activeSessions })
	}, 1000)
}

function cacheWatchedMessage(msg: {
	id: string
	channel_id: string
	content?: string
	attachments?: any[]
	author?: any
}) {
	if (!msg?.id || !msg?.author?.id) return
	if (watchedMsgCache.has(msg.id)) watchedMsgCache.delete(msg.id)
	watchedMsgCache.set(msg.id, {
		id: msg.id,
		channel_id: msg.channel_id,
		content: msg.content ?? '',
		attachments: Array.isArray(msg.attachments) ? msg.attachments : [],
		author: msg.author,
	})
	if (watchedMsgCache.size > MAX_CACHED_MESSAGES) {
		const first = watchedMsgCache.keys().next().value
		if (first) watchedMsgCache.delete(first)
	}
}

function isOfflineStatus(s?: string) {
	return s === 'offline' || s === 'invisible'
}

function platformSuffixLog(uid: string): string {
	const c = clientCache[uid]
	if (!c) return ''
	return ` · on ${CLIENT_EMOJI[c] || '📡'} ${CLIENT_LABEL_MAP[c] || c}`
}

function msgPreview(content?: string, filename?: string): string {
	const s = getSettings()
	if (!s.showPreview) return 'tap to view'
	return trunc(content || filename || '(attachment)', s.previewLen)
}

function notify(opts: {
	title: string
	body: string
	icon?: string
	_uid?: string
	force?: boolean
}) {
	const s = getSettings()
	if (!opts.force) {
		if (inQuietHours(s)) return
		if (s.globalPresetMode === 'silent') return
		if (!s.showToastNotifications) return
	}

	const key = `${opts._uid ?? opts.title}\x00${opts.title}\x00${opts.body}`
	const now = Date.now()
	if (!opts.force && _notifDebounce[key] && now - _notifDebounce[key] < 1500)
		return
	_notifDebounce[key] = now

	if (Object.keys(_notifDebounce).length > 500) {
		for (const k of Object.keys(_notifDebounce)) {
			if (now - _notifDebounce[k] > 60000) delete _notifDebounce[k]
		}
	}

	if (s.debugLog) {
		console.log(`[UserRadar] [notif] ${opts.title} — ${opts.body}`)
	}

	const text = opts.body ? `${opts.title}: ${opts.body}` : opts.title
	showToast(text, 'info', opts.icon)
}

export function previewNotification(uid: string, type: string) {
	const u = UserStore().getUser(uid)
	const label = getWatchedUser(uid)?.nick
	const name = displayName(u) || uid
	const dn = label ? `${label} (${name})` : name
	const icon = u ? avatarUrl(u.id, u.avatar, 80) : undefined

	const previews: Record<string, { title: string; body: string }> = {
		msgs: {
			title: `${dn} sent a message`,
			body: 'Preview of how message notifications appear.',
		},
		edits: {
			title: `${dn} edited a message`,
			body: '"before" → "after preview text"',
		},
		deletes: {
			title: `${dn} deleted a message`,
			body: '"deleted message preview"',
		},
		typing: { title: `${dn} is typing…`, body: 'in #general' },
		status: { title: `${dn} is now online`, body: 'was: offline' },
		activity: {
			title: `${dn} is playing Game Name`,
			body: 'doing something — details here',
		},
		voice: { title: `${dn} joined voice`, body: '#General Voice' },
		joins: { title: `${dn} joined a server`, body: 'Server Name' },
		profile: {
			title: `${dn} updated their profile`,
			body: 'bio, display name',
		},
		avatar: { title: `${dn} changed their avatar`, body: 'new pfp' },
	}

	const p = previews[type] || {
		title: `${dn}: ${type}`,
		body: 'preview notification',
	}
	notify({ title: `[Preview] ${p.title}`, body: p.body, icon, force: true })
}

export async function fetchAppIcon(appId: string): Promise<string | null> {
	if (appId in appIconCache) return appIconCache[appId] ?? null
	if (_appIconFetching[appId]) return _appIconFetching[appId]!
	const p = (async () => {
		try {
			const http = getHTTP()
			if (!http) return null
			const { body } = await http.get({ url: `/applications/${appId}/rpc` })
			const icon = body?.icon
			const url = icon
				? `https://cdn.discordapp.com/app-icons/${appId}/${icon}.png?size=128`
				: null
			appIconCache[appId] = url
			return url
		} catch {
			appIconCache[appId] = null
			return null
		} finally {
			delete _appIconFetching[appId]
		}
	})()
	_appIconFetching[appId] = p
	return p
}

export function getCachedAppIcon(appId: string): string | null | undefined {
	return appIconCache[appId]
}

export function purgeUserCaches(uid: string) {
	delete profileCache[uid]
	delete vcCache[uid]
	delete statusCache[uid]
	delete activityCache[uid]
	delete guildCache[uid]
	delete vcJoinTime[uid]
	delete clientCache[uid]
	delete cameraCache[uid]
	delete streamCache[uid]
	delete customStatusCache[uid]
	delete statusSessionCache[uid]
	for (const k of Object.keys(activeSessions)) {
		if (k === uid || k.startsWith(`${uid}_`)) delete activeSessions[k]
	}
	scheduleSessionSave()
	for (const k of Object.keys(_logDebounce)) {
		if (k.includes(uid)) delete _logDebounce[k]
	}
}

export async function fetchNewUserBaseline(uid: string) {
	if (!pluginActive) return
	try {
		const pres = PresenceStore()
		const status = pres.getStatus?.(uid)
		if (status) statusCache[uid] = status
		const acts: any[] = pres.getActivities?.(uid) ?? []
		const realActs = acts.filter((a: any) => a.type !== 4)
		activityCache[uid] = realActs.map((a: any) =>
			a.type === 2
				? `2\x00${a.name}\x00${a.details || ''}\x00${a.state || ''}`
				: `${a.type}\x00${a.name}`,
		)
		const customAct = acts.find((a: any) => a.type === 4) ?? null
		customStatusCache[uid] = customAct
			? [customAct.emoji?.name, customAct.state].filter(Boolean).join(' ') ||
				null
			: null
		const cs = pres.getClientStatus?.(uid)
		if (cs) clientCache[uid] = resolveClient(cs)
		guildCache[uid] = new Set()

		const http = getHTTP()
		if (!http) return
		const { body } = await http.get({
			url: `/users/${uid}/profile`,
			query: { with_mutual_guilds: true, with_mutual_friends_count: false },
		})
		const data = camelize(body)
		profileCache[uid] = data
		if (Array.isArray(data.mutualGuilds)) {
			guildCache[uid] = new Set(data.mutualGuilds.map((g: any) => g.id))
		}
	} catch {}
}

function checkProfileChanged(uid: string, fresh: any) {
	if (!isWatched(uid)) return
	const old = profileCache[uid]
	if (!old) {
		profileCache[uid] = fresh
		return
	}

	const oldAvatar = old.user?.avatar ?? old.user?.avatarUrl ?? null
	const newAvatar = fresh.user?.avatar ?? fresh.user?.avatarUrl ?? null
	if (newAvatar !== oldAvatar) {
		if (isFeatureOn(uid, 'avatar', 'globalAvatar')) {
			const name = displayName(fresh.user)
			const label = getWatchedUser(uid)?.nick
			const dn = label ? `${label} (${name})` : name
			const oldAvatarUrl = oldAvatar ? avatarUrl(uid, oldAvatar, 256) : null
			const newAvatarUrl = newAvatar ? avatarUrl(uid, newAvatar, 256) : null
			notify({
				_uid: uid,
				title: newAvatar
					? `${dn} changed their avatar`
					: `${dn} removed their avatar`,
				body: newAvatar ? 'updated profile picture' : 'reset to default',
				icon: newAvatarUrl ?? undefined,
			})
			logUserActivity(
				uid,
				'avatar',
				'🖼️',
				newAvatar ? 'changed their avatar' : 'removed their avatar',
				'',
				{ metadata: { oldAvatar: oldAvatarUrl, newAvatar: newAvatarUrl } },
			).catch(() => {})
		}
	}

	if (isFeatureOn(uid, 'profile', 'globalProfile')) {
		const u = UserStore().getUser(uid)
		const name = displayName(fresh.user)
		const label = getWatchedUser(uid)?.nick
		const dn = label ? `${label} (${name})` : name
		const icon = u ? avatarUrl(u.id, u.avatar, 80) : undefined

		const fields = [
			'username',
			'globalName',
			'bio',
			'banner',
			'pronouns',
		] as const
		const fieldNames: Record<string, string> = {
			username: 'username',
			globalName: 'display name',
			bio: 'about me',
			banner: 'banner',
			pronouns: 'pronouns',
		}
		const typeMap: Record<string, any> = {
			username: 'username',
			globalName: 'displayname',
			bio: 'bio',
			banner: 'banner',
			pronouns: 'pronouns',
		}
		const iconMap: Record<string, string> = {
			username: '🏷️',
			globalName: '📛',
			bio: '📝',
			banner: '🏳️',
			pronouns: '🪪',
		}

		for (const f of fields) {
			const rawOld =
				f === 'pronouns'
					? (old.pronouns ?? old.user?.pronouns ?? null)
					: (old.user?.[f] ?? null)
			const rawNew =
				f === 'pronouns'
					? (fresh.pronouns ?? fresh.user?.pronouns ?? null)
					: (fresh.user?.[f] ?? null)
			const oldVal = rawOld === '' ? null : rawOld
			const newVal = rawNew === '' ? null : rawNew
			if (oldVal === newVal) continue

			const fieldLabel = fieldNames[f] ?? f
			const notifyBody = newVal
				? oldVal
					? `${oldVal} → ${newVal}`
					: newVal
				: `removed ${fieldLabel}`

			notify({
				_uid: uid,
				title: `${dn} changed their ${fieldLabel}`,
				body: notifyBody,
				icon,
			})
			logUserActivity(
				uid,
				typeMap[f] ?? 'profile',
				iconMap[f] ?? '👤',
				`changed their ${fieldLabel}`,
				'',
				{ metadata: { field: f, before: oldVal, after: newVal } },
			).catch(() => {})
		}
	}

	profileCache[uid] = fresh
}

async function sweepStaleSessions() {
	const now = Date.now()
	let touched = false
	for (const [sk, sess] of Object.entries(activeSessions)) {
		if (now - sess.startTime < MAX_SESSION_AGE_MS) continue
		delete activeSessions[sk]
		touched = true
		try {
			await activityStore.updateLog(sk.split('_')[0], sess.logId, {
				title: sess.metadata?.channel
					? `Was in #${sess.metadata.channel}`
					: 'Session ended',
				body: 'session ended unexpectedly (no close event received)',
				metadata: {
					...sess.metadata,
					duration: formatDuration(now - sess.startTime),
					startTime: sess.startTime,
					endTime: now,
				},
			})
		} catch {}
	}
	if (touched) scheduleSessionSave()
}

async function pollProfiles() {
	if (pollRunning || !pluginActive) return
	pollRunning = true
	const list = getWatchlist()
	const http = getHTTP()
	try {
		await sweepStaleSessions()
		if (!http) return
		for (const wu of list) {
			if (!pluginActive) break
			try {
				const { body } = await http.get({
					url: `/users/${wu.id}/profile`,
					query: {
						with_mutual_guilds: false,
						with_mutual_friends_count: false,
					},
				})
				checkProfileChanged(wu.id, camelize(body))
			} catch {}
			await new Promise(r => setTimeout(r, 1500))
		}
	} finally {
		pollRunning = false
	}
}

async function handlePresenceUpdate(
	uid: string,
	u: PresenceEvent['updates'][number],
	isStartup: boolean,
) {
	const oldStatus = statusCache[uid]
	const newStatus = u.status
	const wasOffline = isOfflineStatus(oldStatus)
	const isOffline = isOfflineStatus(newStatus)
	const watchedUser = getWatchedUser(uid)
	const discordUser = UserStore().getUser(uid)
	const dn = watchedUser?.nick
		? `${watchedUser.nick} (${displayName(discordUser) || uid})`
		: displayName(discordUser) || uid
	const icon = discordUser
		? avatarUrl(discordUser.id, discordUser.avatar, 80)
		: undefined

	let sessionJustEnded = false

	const comingOnline = wasOffline && !isOffline
	const goingOffline = !wasOffline && isOffline
	const onlineStateChange = comingOnline || goingOffline
	const transitionKey = `transition:${uid}`
	if (onlineStateChange) _logDebounce[transitionKey] = Date.now()
	const recentlyTransitioned =
		onlineStateChange || Date.now() - (_logDebounce[transitionKey] || 0) < 3000

	if (!isOffline && !isStartup) {
		if (!statusSessionCache[uid]) {
			statusSessionCache[uid] = {
				startTime: Date.now(),
				startStatus: newStatus,
				changes: [{ status: newStatus, ts: Date.now() }],
				platforms: clientCache[uid]
					? [{ platform: clientCache[uid]!, ts: Date.now() }]
					: [],
			}
		}
	}

	if (
		!isOffline &&
		statusSessionCache[uid] &&
		oldStatus !== undefined &&
		oldStatus !== newStatus &&
		!isStartup &&
		!recentlyTransitioned
	) {
		statusSessionCache[uid]!.changes.push({
			status: newStatus,
			ts: Date.now(),
		})
		if (isFeatureOn(uid, 'status', 'globalStatus')) {
			notify({
				_uid: uid,
				title: `${dn} is now ${newStatus}`,
				body: `was: ${STATUS_LABEL[oldStatus] || oldStatus}`,
				icon,
			})
		}
	}

	if (isOffline && statusSessionCache[uid] && !isStartup) {
		const session = statusSessionCache[uid]!
		const duration = Date.now() - session.startTime
		const durStr = formatDuration(duration)
		const changes = session.changes
		const sessionPlatform = clientCache[uid]
			? CLIENT_LABEL_MAP[clientCache[uid]!] || clientCache[uid]
			: undefined

		const statusTimeline = changes
			.map((ch, i) => {
				const prev = i > 0 ? changes[i - 1].status : session.startStatus
				if (ch.status === prev && i > 0) return null
				return {
					status: ch.status,
					emoji: STATUS_EMOJI[ch.status] || '⚫',
					label: STATUS_LABEL[ch.status] || ch.status,
					time: new Date(ch.ts).toLocaleTimeString([], {
						hour: '2-digit',
						minute: '2-digit',
						second: '2-digit',
						hour12: true,
					}),
					ts: ch.ts,
				}
			})
			.filter(Boolean)

		const platformTimeline = (session.platforms || [])
			.map((pt, i) => {
				const prev = i > 0 ? session.platforms[i - 1].platform : null
				if (pt.platform === prev && i > 0) return null
				return {
					platform: pt.platform,
					time: new Date(pt.ts).toLocaleTimeString([], {
						hour: '2-digit',
						minute: '2-digit',
						second: '2-digit',
						hour12: true,
					}),
					ts: pt.ts,
				}
			})
			.filter(Boolean)

		if (isFeatureOn(uid, 'status', 'globalStatus')) {
			notify({
				_uid: uid,
				title: `${dn} went offline`,
				body: durStr ? `Online for ${durStr}` : '',
				icon,
			})
		}

		logUserActivity(
			uid,
			'session',
			'⏱️',
			durStr ? `Online session · ${durStr}` : 'Online session',
			'',
			{
				metadata: {
					action: 'status_session',
					startTime: session.startTime,
					endTime: Date.now(),
					duration: durStr || '< 1m',
					startStatus: session.startStatus,
					endStatus: newStatus,
					statusTimeline,
					platformTimeline,
					changeCount: changes.length,
					platform: sessionPlatform,
				},
			},
		).catch(() => {})

		statusSessionCache[uid] = null
		sessionJustEnded = true
	}

	if (
		oldStatus !== undefined &&
		oldStatus !== newStatus &&
		isFeatureOn(uid, 'status', 'globalStatus') &&
		!isStartup &&
		!statusSessionCache[uid] &&
		!sessionJustEnded &&
		!recentlyTransitioned
	) {
		const platLog = platformSuffixLog(uid)
		notify({
			_uid: uid,
			title: `${dn} is now ${newStatus}`,
			body: `was: ${STATUS_LABEL[oldStatus] || oldStatus}`,
			icon,
		})
		logActivity(
			uid,
			'status',
			STATUS_EMOJI[newStatus] || '⚫',
			`${STATUS_LABEL[oldStatus] || oldStatus} → ${STATUS_LABEL[newStatus] || newStatus}${platLog}`,
		)
	}
	statusCache[uid] = newStatus

	const newClient = resolveClient(u.client_status ?? u.clientStatus)
	const oldClient = clientCache[uid]
	if (
		oldClient !== undefined &&
		newClient !== null &&
		oldClient !== newClient &&
		!isStartup &&
		!recentlyTransitioned
	) {
		clientCache[uid] = newClient
		if (statusSessionCache[uid]) {
			statusSessionCache[uid]!.platforms.push({
				platform: newClient,
				ts: Date.now(),
			})
		}
		if (
			!statusSessionCache[uid] &&
			isFeatureOn(uid, 'status', 'globalStatus')
		) {
			const allClients = resolveAllClients(u.client_status ?? u.clientStatus)
			const clientLabel =
				allClients.length > 1 ? allClients.join(' + ') : newClient
			const emoji = CLIENT_EMOJI[newClient] || '📡'
			const oldEmoji = oldClient ? CLIENT_EMOJI[oldClient] || '📡' : ''
			logActivity(
				uid,
				'status',
				emoji,
				`${oldClient ? `${oldEmoji} ${oldClient} → ` : ''}${emoji} ${clientLabel}`,
			)
		}
	} else if (newClient !== null) {
		clientCache[uid] = newClient
	}

	const actKeyOf = (a: any) =>
		a.type === 2
			? `2\x00${a.name}\x00${a.details || ''}\x00${a.state || ''}`
			: `${a.type}\x00${a.name}`

	const rawActs = (u.activities || []).filter(
		a => a.type !== 4 && !(a.type === 2 && !a.details),
	)
	const newActKeys = rawActs.map(actKeyOf)
	const oldActKeys = activityCache[uid] || []
	activityCache[uid] = newActKeys

	if (isFeatureOn(uid, 'activity', 'globalActivity') && !isStartup) {
		const actPlatform = clientCache[uid]
			? CLIENT_LABEL_MAP[clientCache[uid]!] || clientCache[uid]
			: undefined

		const captureFullMeta = (act: any) => ({
			applicationId: act.application_id ?? act.applicationId ?? undefined,
			flags: act.flags ?? undefined,
			sessionId: act.session_id ?? act.sessionId ?? undefined,
			syncId: act.sync_id ?? act.syncId ?? undefined,
			party: act.party
				? {
						id: act.party.id,
						size: act.party.size?.[0],
						max: act.party.size?.[1],
					}
				: undefined,
			smallImage:
				resolveActivityImage({
					...act,
					assets: {
						large_image: act.assets?.small_image ?? act.assets?.smallImage,
					},
				}) || undefined,
			smallText: act.assets?.small_text ?? act.assets?.smallText ?? undefined,
			largeText: act.assets?.large_text ?? act.assets?.largeText ?? undefined,
			buttons: act.buttons ?? undefined,
			url: act.url ?? undefined,
		})

		const closeListening = async (songName: string, artistName: string) => {
			const sk = sessionKey(uid, 'listening', `${songName}:${artistName}`)
			const sess = activeSessions[sk]
			if (!sess) return
			const elapsed = Date.now() - sess.startTime
			const dur = elapsed > 60000 ? formatDuration(elapsed) : ''
			await activityStore.updateLog(uid, sess.logId, {
				type: 'session',
				title: dur ? `${songName} · ${dur}` : songName,
				body: `${songName} by ${artistName}`,
				metadata: {
					...sess.metadata,
					type: 2,
					appName: sess.metadata?.appName || 'Spotify',
					action: 'listening_session',
					endTime: Date.now(),
					duration: dur || '< 1m',
				},
			})
			delete activeSessions[sk]
			scheduleSessionSave()
		}

		const closeActivity = async (sk: string, actName: string, type: number) => {
			const sess = activeSessions[sk]
			if (!sess) return
			const elapsed = Date.now() - sess.startTime
			const dur = elapsed > 60000 ? formatDuration(elapsed) : ''
			await activityStore.updateLog(uid, sess.logId, {
				type: 'session',
				title: dur ? `${actName} · ${dur}` : actName,
				body: `${ACT_VERB[type] ?? 'playing'} ${actName}`,
				metadata: {
					...sess.metadata,
					appName: sess.metadata?.appName || actName,
					action: 'activity_session',
					endTime: Date.now(),
					duration: dur || '< 1m',
				},
			})
			delete activeSessions[sk]
			scheduleSessionSave()
		}

		const openListening = async (act: any) => {
			const song = act.details || ''
			const artist = (act.state || '').replace(/;.*/, '').trim()
			const album = act.assets?.large_text || act.assets?.largeText || ''
			const trackId = act.sync_id || act.syncId || ''
			const albumArtUrl = resolveActivityImage(act)
			const sk = sessionKey(uid, 'listening', `${song}:${artist}`)
			const title = song && artist ? `${song} — ${artist}` : song || act.name
			const body =
				song && artist
					? `${song} by ${artist}${album ? ` · ${album}` : ''}`
					: song || act.name

			notify({
				_uid: uid,
				title: `${dn} is listening to ${song || act.name}`,
				body,
				icon,
			})

			const meta = {
				type: 2,
				appName: act.name || 'Spotify',
				song,
				artist,
				album,
				trackId,
				albumArtUrl,
				platform: actPlatform,
				startTimestamp: act.timestamps?.start,
				endTimestamp: act.timestamps?.end,
			}

			const entry = await logUserActivity(uid, 'activity', '🎵', title, body, {
				metadata: { ...meta, startTime: Date.now(), action: 'listening_start' },
			})
			activeSessions[sk] = {
				logId: entry.id,
				startTime: Date.now(),
				metadata: meta,
			}
			scheduleSessionSave()
		}

		const openActivity = async (act: any) => {
			const verb = ACT_VERB[act.type] ?? 'playing'
			const emojiIcon =
				act.type === 1
					? '📺'
					: act.type === 3
						? '🎬'
						: act.type === 5
							? '🏆'
							: '🎮'
			const sk = sessionKey(uid, 'activity', actKeyOf(act))
			let desc = act.name || ''
			let body = `${verb} ${act.name}`
			if (act.type === 1 && act.details) {
				desc = `${act.name}: ${act.details}`
				body = `streaming ${act.details}`
			} else if (act.details) {
				desc = `${act.name} — ${act.details}`
				body = `${act.name}: ${act.details}${act.state ? ` · ${act.state}` : ''}`
			}
			const title = act.details
				? `${verb} ${act.name} — ${act.details}`
				: `${verb} ${act.name}`
			const appId = act.application_id || act.applicationId || ''
			const iconUrl =
				resolveActivityImage(act) || (appId ? appIconCache[appId] || '' : '')

			notify({
				_uid: uid,
				title: `${dn} is ${verb} ${act.name}`,
				body: desc,
				icon,
			})

			const meta = {
				type: act.type,
				appName: act.name,
				name: act.name,
				details: act.details,
				state: act.state,
				platform: actPlatform,
				gameIconUrl: iconUrl,
				iconUrl,
				startTime: Date.now(),
				startTimestamp: act.timestamps?.start,
				endTimestamp: act.timestamps?.end,
				...captureFullMeta(act),
			}
			const entry = await logUserActivity(
				uid,
				'activity',
				emojiIcon,
				title,
				body,
				{
					metadata: { ...meta, action: 'activity_start' },
				},
			)
			activeSessions[sk] = {
				logId: entry.id,
				startTime: Date.now(),
				metadata: meta,
			}
			scheduleSessionSave()

			if (!iconUrl && appId && appIconCache[appId] === undefined) {
				fetchAppIcon(appId)
					.then(url => {
						if (!url) return
						const live = activeSessions[sk]
						const patchedMeta = { ...meta, gameIconUrl: url, iconUrl: url }
						if (live && live.logId === entry.id) live.metadata = patchedMeta
						activityStore
							.updateLog(uid, entry.id, { metadata: patchedMeta })
							.catch(() => {})
					})
					.catch(() => {})
			}
		}

		for (const k of oldActKeys) {
			if (newActKeys.includes(k)) continue
			const [typeStr, ...parts] = k.split('\x00')
			const type = parseInt(typeStr, 10)
			if (type === 2) {
				await closeListening(parts[1] || '', (parts[2] || '').trim())
			} else {
				const actName = parts.join('\x00')
				await closeActivity(sessionKey(uid, 'activity', k), actName, type)
				notify({
					_uid: uid,
					title: `${dn} stopped ${ACT_VERB[type] ?? 'playing'} ${actName}`,
					body: '',
					icon,
				})
			}
		}

		for (let idx = 0; idx < rawActs.length; idx++) {
			if (oldActKeys.includes(newActKeys[idx])) continue
			const act = rawActs[idx]
			if (act.type === 2) await openListening(act)
			else await openActivity(act)
		}
	}

	if (isFeatureOn(uid, 'profile', 'globalProfile') && !isStartup) {
		const customAct = (u.activities || []).find(a => a.type === 4) ?? null
		const newCustomStatus = customAct
			? [customAct.emoji?.name, customAct.state].filter(Boolean).join(' ') ||
				null
			: null
		const oldCustomStatus = customStatusCache[uid]
		const statusUnstable = isOffline || wasOffline || recentlyTransitioned

		if (statusUnstable) {
			// leave cache alone during transitions
		} else if (
			oldCustomStatus !== undefined &&
			oldCustomStatus !== newCustomStatus &&
			newCustomStatus === null
		) {
			const holdKey = `cs-hold:${uid}`
			_logDebounce[holdKey] = Date.now()
			setTimeout(() => {
				if (!pluginActive) return
				if (customStatusCache[uid] !== oldCustomStatus) return
				if (Date.now() - (_logDebounce[holdKey] || 0) < 1900) return
				if (isOfflineStatus(statusCache[uid])) return
				customStatusCache[uid] = null
				notify({
					_uid: uid,
					title: `${dn} changed their status`,
					body: 'removed custom status',
					icon,
				})
				logUserActivity(
					uid,
					'custom_status',
					'💬',
					'changed their status',
					'removed custom status',
					{ metadata: { before: oldCustomStatus, after: null } },
				).catch(() => {})
			}, 2000)
		} else if (
			oldCustomStatus !== undefined &&
			oldCustomStatus !== newCustomStatus
		) {
			customStatusCache[uid] = newCustomStatus
			const bodyText = newCustomStatus
				? oldCustomStatus
					? `${oldCustomStatus} → ${newCustomStatus}`
					: newCustomStatus
				: 'removed custom status'
			const _ldk = `cs-change:${uid}`
			const _ldt = Date.now()
			if (!_logDebounce[_ldk] || _ldt - _logDebounce[_ldk] > 2000) {
				_logDebounce[_ldk] = _ldt
				notify({
					_uid: uid,
					title: `${dn} changed their status`,
					body: bodyText,
					icon,
				})
				logUserActivity(
					uid,
					'custom_status',
					'💬',
					'changed their status',
					bodyText,
					{ metadata: { before: oldCustomStatus, after: newCustomStatus } },
				).catch(() => {})
			}
		} else {
			customStatusCache[uid] = newCustomStatus
		}
	}
}

async function handleVoiceStateUpdates({ voiceStates }: VoiceStateEvent) {
	const s = getSettings()
	for (const vs of voiceStates || []) {
		const uid = vs.userId
		if (!isWatched(uid)) continue
		const old = vcCache[uid]
		const now = vs.channelId || null
		const channelChanged = old !== now

		if (old === undefined) {
			vcCache[uid] = now
			cameraCache[uid] = vs.selfVideo ?? false
			streamCache[uid] = vs.selfStream ?? false
			continue
		}

		if (channelChanged) vcCache[uid] = now

		if (!isFeatureOn(uid, 'voice', 'globalVoice')) {
			cameraCache[uid] = vs.selfVideo ?? false
			streamCache[uid] = vs.selfStream ?? false
			continue
		}

		const label = getWatchedUser(uid)?.nick
		const u = UserStore().getUser(uid)
		const name = displayName(u) || uid
		const dn = label ? `${label} (${name})` : name
		const icon = u ? avatarUrl(u.id, u.avatar, 80) : undefined
		const ch = now
			? ChannelStore().getChannel(now)
			: old
				? ChannelStore().getChannel(old)
				: null
		const chName = ch?.name || 'unknown'

		if (!old && now) {
			vcJoinTime[uid] = Date.now()
			const guildNameVc = guildName(ch?.guild_id)
			const sk = sessionKey(uid, 'voice', now)
			notify({
				_uid: uid,
				title: `${dn} Joined Voice`,
				body: guildNameVc ? `${guildNameVc} · #${chName}` : `#${chName}`,
				icon,
			})
			const vcMembers = s.logVcMembers
				? (() => {
						try {
							const raw = VoiceStateStore().getVoiceStatesForChannel?.(now)
							if (!raw) return []
							const states: any[] =
								raw instanceof Map ? [...raw.values()] : Object.values(raw)
							return states
								.filter(st => st?.userId && st.userId !== uid)
								.map(st => {
									const m = UserStore().getUser(st.userId)
									return m ? m.globalName || m.username : st.userId
								})
						} catch {
							return []
						}
					})()
				: []
			const joinPlatform = clientCache[uid]
				? CLIENT_LABEL_MAP[clientCache[uid]!] || clientCache[uid]
				: undefined
			const entry = await logUserActivity(
				uid,
				'voice',
				'🎙️',
				`joined #${chName}`,
				joinPlatform ? `on ${joinPlatform}` : '',
				{
					guildId: ch?.guild_id,
					channelId: now,
					metadata: {
						server: guildNameVc || 'DM',
						channel: chName,
						action: 'joined',
						platform: joinPlatform,
						members: vcMembers.length > 0 ? vcMembers : undefined,
					},
				},
			)
			const orphan = activeSessions[sk]
			if (orphan && orphan.logId !== undefined) {
				const orphanElapsed = Date.now() - orphan.startTime
				activityStore
					.updateLog(uid, orphan.logId, {
						title: orphan.metadata?.channel
							? `Was in #${orphan.metadata.channel}`
							: 'Session ended',
						body: '',
						metadata: {
							...orphan.metadata,
							duration: formatDuration(orphanElapsed),
							startTime: orphan.startTime,
							endTime: Date.now(),
						},
					})
					.catch(() => {})
			}
			activeSessions[sk] = {
				logId: entry.id,
				startTime: Date.now(),
				channelId: now,
				guildId: ch?.guild_id,
				metadata: {
					server: guildNameVc || 'DM',
					channel: chName,
					platform: joinPlatform,
					members: vcMembers.length > 0 ? vcMembers : undefined,
				},
			}
			scheduleSessionSave()
		} else if (old && !now) {
			const spent = vcJoinTime[uid] ? Date.now() - vcJoinTime[uid] : 0
			delete vcJoinTime[uid]
			const dur = spent > 60000 ? formatDuration(spent) : ''
			const oldCh = ch ?? ChannelStore().getChannel(old)
			const guildNameVcLeftStr = guildName(oldCh?.guild_id)
			const sk = sessionKey(uid, 'voice', old)
			const session = activeSessions[sk]

			if (session) {
				await activityStore.updateLog(uid, session.logId, {
					type: 'session',
					title: `In #${chName}`,
					body: '',
					metadata: {
						...session.metadata,
						action: 'voice_session',
						startTime: session.startTime,
						endTime: Date.now(),
						duration: dur || '< 1m',
						platform:
							session.metadata?.platform ||
							(clientCache[uid]
								? CLIENT_LABEL_MAP[clientCache[uid]!] || clientCache[uid]
								: undefined),
						appName:
							session.metadata?.appName || guildNameVcLeftStr || 'Discord',
					},
				})
				delete activeSessions[sk]
				scheduleSessionSave()
				notify({
					_uid: uid,
					title: `${dn} Left Voice`,
					body: guildNameVcLeftStr
						? `${guildNameVcLeftStr} · #${chName}${dur ? ` · ${dur}` : ''}`
						: `#${chName}${dur ? ` · ${dur}` : ''}`,
					icon,
				})
			} else {
				notify({
					_uid: uid,
					title: `${dn} Left Voice`,
					body: guildNameVcLeftStr
						? `${guildNameVcLeftStr} · #${chName}`
						: `#${chName}`,
					icon,
				})
				logUserActivity(uid, 'voice', '🎙️', `left #${chName}`, '', {
					guildId: ch?.guild_id || oldCh?.guild_id,
					channelId: old,
					metadata: {
						server: guildNameVcLeftStr || 'DM',
						channel: chName,
						action: 'left',
					},
				}).catch(() => {})
			}
		} else if (old && now && old !== now) {
			const oldCh = ChannelStore().getChannel(old)
			const guildNameVcMove = guildName(ch?.guild_id)
			notify({
				_uid: uid,
				title: `${dn} Moved Voice Channels`,
				body: guildNameVcMove
					? `${guildNameVcMove}: #${oldCh?.name || '?'} → #${chName}`
					: `#${oldCh?.name || '?'} → #${chName}`,
				icon,
			})
			logUserActivity(
				uid,
				'voice',
				'🎙️',
				'moved voice channels',
				`${guildNameVcMove ? `${guildNameVcMove} · ` : ''}#${oldCh?.name || '?'} → #${chName}`,
				{
					guildId: ch?.guild_id,
					channelId: now,
					metadata: {
						server: guildNameVcMove || 'DM',
						fromChannel: oldCh?.name || '?',
						toChannel: chName,
						action: 'moved',
					},
				},
			).catch(() => {})
		}

		const currentCh = now ? ChannelStore().getChannel(now) : ch
		const currentChName = currentCh?.name || chName || 'unknown'
		const currentChId = now || (old ?? undefined)
		const currentGuildId = currentCh?.guild_id

		if (now) {
			const newCamera = vs.selfVideo ?? false
			const oldCamera = cameraCache[uid] ?? false
			if (oldCamera !== newCamera) {
				cameraCache[uid] = newCamera
				const camSk = sessionKey(uid, 'camera')
				if (newCamera) {
					notify({
						_uid: uid,
						title: `${dn} turned on camera`,
						body: `in #${currentChName}`,
						icon,
					})
					const camPlatform = clientCache[uid]
						? CLIENT_LABEL_MAP[clientCache[uid]!] || clientCache[uid]
						: undefined
					logUserActivity(uid, 'voice', '📷', 'camera on', '', {
						guildId: currentGuildId,
						channelId: currentChId,
						metadata: {
							server: guildName(currentGuildId) || 'DM',
							channel: currentChName,
							action: 'camera_on',
							platform: camPlatform,
						},
					})
						.then(camEntry => {
							activeSessions[camSk] = {
								logId: camEntry.id,
								startTime: Date.now(),
								channelId: currentChId,
								guildId: currentGuildId,
								metadata: {
									server: guildName(currentGuildId) || 'DM',
									channel: currentChName,
									platform: camPlatform,
								},
							}
							scheduleSessionSave()
						})
						.catch(() => {})
				} else {
					const camSession = activeSessions[camSk]
					const camSpent = camSession ? Date.now() - camSession.startTime : 0
					const camDur = camSpent > 60000 ? formatDuration(camSpent) : ''
					if (camSession) {
						activityStore
							.updateLog(uid, camSession.logId, {
								type: 'session',
								title: camDur ? `Camera on · ${camDur}` : 'Camera on',
								body: '',
								metadata: {
									...camSession.metadata,
									action: 'camera_session',
									startTime: camSession.startTime,
									endTime: Date.now(),
									duration: camDur || '< 1m',
								},
							})
							.finally(() => {
								delete activeSessions[camSk]
								scheduleSessionSave()
							})
					}
					notify({
						_uid: uid,
						title: `${dn} turned off camera`,
						body: `in #${currentChName}${camDur ? ` · ${camDur}` : ''}`,
						icon,
					})
				}
			}

			const newStream = vs.selfStream ?? false
			const oldStream = streamCache[uid] ?? false
			if (oldStream !== newStream) {
				streamCache[uid] = newStream
				const streamSk = sessionKey(uid, 'stream')
				if (newStream) {
					notify({
						_uid: uid,
						title: `${dn} started screen sharing`,
						body: `in #${currentChName}`,
						icon,
					})
					const streamPlatform = clientCache[uid]
						? CLIENT_LABEL_MAP[clientCache[uid]!] || clientCache[uid]
						: undefined
					logUserActivity(uid, 'voice', '🖥️', 'screen sharing', '', {
						guildId: currentGuildId,
						channelId: currentChId,
						metadata: {
							server: guildName(currentGuildId) || 'DM',
							channel: currentChName,
							action: 'stream_on',
							platform: streamPlatform,
						},
					})
						.then(streamEntry => {
							activeSessions[streamSk] = {
								logId: streamEntry.id,
								startTime: Date.now(),
								channelId: currentChId,
								guildId: currentGuildId,
								metadata: {
									server: guildName(currentGuildId) || 'DM',
									channel: currentChName,
									platform: streamPlatform,
								},
							}
							scheduleSessionSave()
						})
						.catch(() => {})
				} else {
					const streamSession = activeSessions[streamSk]
					const streamSpent = streamSession
						? Date.now() - streamSession.startTime
						: 0
					const streamDur =
						streamSpent > 60000 ? formatDuration(streamSpent) : ''
					if (streamSession) {
						activityStore
							.updateLog(uid, streamSession.logId, {
								type: 'session',
								title: streamDur
									? `Screen sharing · ${streamDur}`
									: 'Screen sharing',
								body: '',
								metadata: {
									...streamSession.metadata,
									action: 'stream_session',
									startTime: streamSession.startTime,
									endTime: Date.now(),
									duration: streamDur || '< 1m',
								},
							})
							.finally(() => {
								delete activeSessions[streamSk]
								scheduleSessionSave()
							})
					}
					notify({
						_uid: uid,
						title: `${dn} stopped screen sharing`,
						body: `in #${currentChName}${streamDur ? ` · ${streamDur}` : ''}`,
						icon,
					})
				}
			}
		} else {
			cameraCache[uid] = false
			streamCache[uid] = false
		}
	}
}

function handleDeletedMessage(channelId: string, id: string) {
	const msg =
		MessageStore().getMessage(channelId, id) ?? watchedMsgCache.get(id)
	if (!msg?.author) return
	const uid = msg.author.id
	if (!isWatched(uid)) return
	if (!isFeatureOn(uid, 'deletes', 'globalDeletes')) return

	const s = getSettings()
	const label = getWatchedUser(uid)?.nick
	const name = displayName(msg.author)
	const dn = label ? `${label} (${name})` : name
	const ch = ChannelStore().getChannel(channelId)
	const gName = guildName(ch?.guild_id)
	const chName = ch?.name || 'dm'
	const skipNotify = s.skipCurrentChannel && getCurrentChannelId() === channelId
	if (!skipNotify) {
		notify({
			_uid: uid,
			title: `${dn} deleted a message`,
			body: msgPreview(msg.content, msg.attachments?.[0]?.filename),
			icon: avatarUrl(uid, msg.author?.avatar, 80),
		})
	}
	logUserActivity(
		uid,
		'delete',
		'🗑️',
		'deleted a message',
		msgPreview(msg.content, msg.attachments?.[0]?.filename),
		{
			guildId: ch?.guild_id,
			channelId,
			msgId: msg.id,
			metadata: {
				server: gName || 'Direct Message',
				channel: chName,
				content: msg.content,
			},
		},
	).catch(() => {})
}

export function startTracking(): () => void {
	pluginActive = true
	pluginStartedAt = Date.now()
	activityStore.load().catch(() => {})

	// Pre-populate caches from current store state
	try {
		const vsMod = VoiceStateStore()
		const presMod = PresenceStore()

		for (const wu of getWatchlist()) {
			try {
				const vs = vsMod.getVoiceStateForUser?.(wu.id)
				vcCache[wu.id] = vs?.channelId ?? null
				cameraCache[wu.id] = vs?.selfVideo ?? false
				streamCache[wu.id] = vs?.selfStream ?? false
			} catch {
				vcCache[wu.id] = null
				cameraCache[wu.id] = false
				streamCache[wu.id] = false
			}

			try {
				const cs = presMod.getClientStatus?.(wu.id)
				clientCache[wu.id] = cs ? resolveClient(cs) : null
			} catch {}

			try {
				const status = presMod.getStatus?.(wu.id)
				if (status) statusCache[wu.id] = status
				const acts: any[] = presMod.getActivities?.(wu.id) ?? []
				activityCache[wu.id] = acts
					.filter(a => a.type !== 4)
					.map(a =>
						a.type === 2
							? `2\x00${a.name}\x00${a.details || ''}\x00${a.state || ''}`
							: `${a.type}\x00${a.name}`,
					)
				const customAct = acts.find(a => a.type === 4) ?? null
				customStatusCache[wu.id] = customAct
					? [customAct.emoji?.name, customAct.state]
							.filter(Boolean)
							.join(' ') || null
					: null
			} catch {}

			guildCache[wu.id] = new Set()
		}
	} catch {}

	// Restore sessions across restart
	loadSavedSessions()
		.then(async saved => {
			if (!pluginActive) return
			for (const [sk, sess] of Object.entries(saved)) {
				const uid = sk.split('_')[0]
				const rest = sk.slice(uid.length + 1)
				if (!isWatched(uid)) continue
				let stillLive = false
				if (rest.startsWith('voice_')) {
					const channelId = rest.slice(6)
					stillLive = vcCache[uid] != null && vcCache[uid] === channelId
				} else if (rest === 'camera') {
					stillLive =
						cameraCache[uid] === true &&
						vcCache[uid] != null &&
						vcCache[uid] === sess.channelId
				} else if (rest === 'stream') {
					stillLive =
						streamCache[uid] === true &&
						vcCache[uid] != null &&
						vcCache[uid] === sess.channelId
				} else if (rest.startsWith('activity_')) {
					const key = rest.slice(9)
					stillLive = (activityCache[uid] || []).includes(key)
				} else if (rest.startsWith('listening_')) {
					const suffix = rest.slice(10)
					stillLive = (activityCache[uid] || []).some(k => {
						const parts = k.split('\x00')
						if (parts[0] !== '2') return false
						const details = parts[2] || ''
						const artist = (parts[3] || '').replace(/;.*/, '').trim()
						return `${details}:${artist}` === suffix
					})
				}
				if (stillLive) {
					activeSessions[sk] = sess
				} else {
					try {
						await activityStore.updateLog(uid, sess.logId, {
							title: sess.metadata?.channel
								? `Was in #${sess.metadata.channel}`
								: sess.metadata?.appName
									? `${sess.metadata.appName} · ended offline`
									: 'Session ended',
							body: 'ended while discord was closed — exact end time unknown',
							metadata: {
								...sess.metadata,
								duration: formatDuration(Date.now() - sess.startTime),
								startTime: sess.startTime,
								endTime: Date.now(),
							},
						})
					} catch {}
				}
			}
			scheduleSessionSave()
		})
		.catch(() => {})

	// Staggered baseline profile fetch
	const list = getWatchlist()
	let idx = 0
	const fetchNext = () => {
		if (!pluginActive || idx >= list.length) return
		const wu = list[idx++]
		const http = getHTTP()
		if (!http) {
			startupFetchTimer = setTimeout(fetchNext, 800)
			return
		}
		http
			.get({
				url: `/users/${wu.id}/profile`,
				query: { with_mutual_guilds: true, with_mutual_friends_count: false },
			})
			.then(res => {
				if (!pluginActive) return
				const data = camelize(res.body)
				profileCache[wu.id] = data
				if (Array.isArray(data.mutualGuilds)) {
					guildCache[wu.id] = new Set(data.mutualGuilds.map((g: any) => g.id))
				}
				startupFetchTimer = setTimeout(fetchNext, 800)
			})
			.catch(() => {
				if (pluginActive) startupFetchTimer = setTimeout(fetchNext, 800)
			})
	}
	startupFetchTimer = setTimeout(fetchNext, 500)

	pollTimer = setInterval(
		() => {
			void pollProfiles()
		},
		5 * 60 * 1000,
	)

	sessSaveInterval = setInterval(() => {
		void persistSessions({ ...activeSessions })
	}, 8000)

	const unsubs = [
		onFluxEventDispatched<MsgCreateEvent>('MESSAGE_CREATE', payload => {
			try {
				const { optimistic, type, message, channelId } = payload
				if (!optimistic && type === 'MESSAGE_CREATE') {
					const uid = message?.author?.id
					if (uid && isWatched(uid)) {
						cacheWatchedMessage(message)
						const typingKey = `${uid}_${channelId}`
						const pendingTyping = pendingTypingLog[typingKey]
						if (pendingTyping) {
							delete pendingTypingLog[typingKey]
							if (Date.now() - pendingTyping.ts < TYPING_LOG_TTL_MS) {
								activityStore
									.removeLog(uid, pendingTyping.logId)
									.catch(() => {})
							}
						}
						if (isFeatureOn(uid, 'msgs', 'globalMsgs')) {
							const s = getSettings()
							const label = getWatchedUser(uid)?.nick
							const name = displayName(message.author)
							const dn = label ? `${label} (${name})` : name
							const ch = ChannelStore().getChannel(channelId)
							const gName = guildName(ch?.guild_id)
							const chName = ch?.name || 'dm'
							const skipNotify =
								s.skipCurrentChannel && getCurrentChannelId() === channelId
							const preview = msgPreview(
								message.content,
								message.attachments?.[0]?.filename,
							)
							if (!skipNotify) {
								notify({
									_uid: uid,
									title: `${dn} sent a message`,
									body: preview,
									icon: avatarUrl(uid, message.author?.avatar, 80),
								})
							}
							logUserActivity(uid, 'msg', '💬', 'sent a message', preview, {
								guildId: ch?.guild_id,
								channelId,
								msgId: message.id,
								metadata: {
									server: gName || 'Direct Message',
									channel: chName,
									content: message.content,
								},
							}).catch(() => {})
						}
					}
				}
			} catch {}
			return payload
		}),

		onFluxEventDispatched<MsgUpdateEvent>('MESSAGE_UPDATE', payload => {
			try {
				const { message } = payload
				const uid = message?.author?.id
				if (uid && isWatched(uid) && message.edited_timestamp) {
					const cached =
						MessageStore().getMessage(message.channel_id, message.id) ??
						watchedMsgCache.get(message.id)
					const beforeContent =
						cached?.content && cached.content !== message.content
							? cached.content
							: null
					const afterContent = message.content || null
					cacheWatchedMessage({
						id: message.id,
						channel_id: message.channel_id,
						content: message.content ?? cached?.content ?? '',
						attachments: message.attachments ?? cached?.attachments ?? [],
						author: message.author ?? cached?.author,
					})
					if (isFeatureOn(uid, 'edits', 'globalEdits')) {
						const s = getSettings()
						const label = getWatchedUser(uid)?.nick
						const name = displayName(message.author)
						const dn = label ? `${label} (${name})` : name
						const ch = ChannelStore().getChannel(message.channel_id)
						const gName = guildName(ch?.guild_id)
						const chName = ch?.name || 'dm'
						const skipNotify =
							s.skipCurrentChannel &&
							getCurrentChannelId() === message.channel_id
						const notifyBody = beforeContent
							? `"${trunc(beforeContent, 60)}" → "${trunc(afterContent || '', 60)}"`
							: afterContent
								? `"${trunc(afterContent, 60)}"`
								: 'tap to view'
						if (!skipNotify) {
							notify({
								_uid: uid,
								title: `${dn} edited a message`,
								body: notifyBody,
								icon: avatarUrl(uid, message.author?.avatar, 80),
							})
						}
						logUserActivity(uid, 'edit', '✏️', 'edited a message', '', {
							guildId: ch?.guild_id,
							channelId: message.channel_id,
							msgId: message.id,
							metadata: {
								server: gName || 'Direct Message',
								channel: chName,
								before: beforeContent,
								after: afterContent,
							},
						}).catch(() => {})
					}
				}
			} catch {}
			return payload
		}),

		onFluxEventDispatched<MsgDeleteEvent>('MESSAGE_DELETE', payload => {
			try {
				handleDeletedMessage(payload.channelId, payload.id)
			} catch {}
			return payload
		}),

		onFluxEventDispatched<MsgBulkDeleteEvent>(
			'MESSAGE_DELETE_BULK',
			payload => {
				try {
					for (const id of payload.ids || []) {
						handleDeletedMessage(payload.channelId, id)
					}
				} catch {}
				return payload
			},
		),

		onFluxEventDispatched<TypingEvent>('TYPING_START', payload => {
			try {
				const { channelId, userId } = payload
				if (
					isWatched(userId) &&
					isFeatureOn(userId, 'typing', 'globalTyping')
				) {
					const s = getSettings()
					const label = getWatchedUser(userId)?.nick
					const u = UserStore().getUser(userId)
					const name = displayName(u) || userId
					const dn = label ? `${label} (${name})` : name
					const ch = ChannelStore().getChannel(channelId)
					const gName = guildName(ch?.guild_id)
					const chName = ch?.name || 'dm'
					const location = gName
						? `${gName} · #${chName}`
						: ch?.recipients?.length
							? 'Direct Message'
							: `#${chName}`
					const skipNotify =
						s.skipCurrentChannel && getCurrentChannelId() === channelId
					if (!skipNotify) {
						notify({
							_uid: userId,
							title: `${dn} is typing…`,
							body: location,
							icon: u ? avatarUrl(u.id, u.avatar, 80) : undefined,
						})
					}
					logUserActivity(userId, 'typing', '💭', 'is typing…', '', {
						guildId: ch?.guild_id,
						channelId,
						metadata: {
							server: gName || 'Direct Message',
							channel: chName,
						},
					})
						.then(entry => {
							pendingTypingLog[`${userId}_${channelId}`] = {
								logId: entry.id,
								ts: Date.now(),
							}
						})
						.catch(() => {})
				}
			} catch {}
			return payload
		}),

		onFluxEventDispatched<VoiceStateEvent>('VOICE_STATE_UPDATES', payload => {
			try {
				void handleVoiceStateUpdates(payload)
			} catch {}
			return payload
		}),

		onFluxEventDispatched<PresenceEvent>('PRESENCE_UPDATES', payload => {
			try {
				const isStartup = Date.now() - pluginStartedAt < 15000
				for (const u of payload.updates || []) {
					const uid = u.user?.id
					if (!uid || !isWatched(uid)) continue
					const touchesOffline =
						isOfflineStatus(statusCache[uid]) || isOfflineStatus(u.status)
					if (touchesOffline) {
						const pending = presenceDebounce.get(uid)
						if (pending) {
							clearTimeout(pending)
							presenceDebounce.delete(uid)
						}
						void handlePresenceUpdate(uid, u, isStartup)
						continue
					}
					const pending = presenceDebounce.get(uid)
					if (pending) clearTimeout(pending)
					presenceDebounce.set(
						uid,
						setTimeout(() => {
							presenceDebounce.delete(uid)
							void handlePresenceUpdate(uid, u, isStartup)
						}, 300),
					)
				}
			} catch {}
			return payload
		}),

		onFluxEventDispatched<{ user: any }>('USER_UPDATE', payload => {
			try {
				const user = payload.user
				if (user?.id && isWatched(user.id)) {
					const relevant = [
						'username',
						'global_name',
						'globalName',
						'avatar',
						'discriminator',
						'pronouns',
					]
					if (relevant.some(f => user[f] !== undefined)) {
						const old = profileCache[user.id]
						if (!old) {
							profileCache[user.id] = { user: camelize(user) }
						} else {
							checkProfileChanged(user.id, {
								...old,
								user: { ...old.user, ...camelize(user) },
							})
						}
					}
				}
			} catch {}
			return payload
		}),

		onFluxEventDispatched<any>('USER_PROFILE_FETCH_SUCCESS', payload => {
			try {
				if (payload?.user?.id) {
					const uid = payload.user.id
					if (isWatched(uid) && profileCache[uid]) {
						checkProfileChanged(uid, camelize(payload))
					} else {
						profileCache[uid] = camelize(payload)
					}
				}
			} catch {}
			return payload
		}),

		onFluxEventDispatched<GuildMemberEvent>('GUILD_MEMBER_ADD', payload => {
			try {
				const { guildId, user } = payload
				if (
					user?.id &&
					isWatched(user.id) &&
					isFeatureOn(user.id, 'joins', 'globalJoins')
				) {
					if (!guildCache[user.id]) guildCache[user.id] = new Set()
					if (!guildCache[user.id].has(guildId)) {
						guildCache[user.id].add(guildId)
						const gn = guildName(guildId)
						const label = getWatchedUser(user.id)?.nick
						const name = displayName(user)
						const dn = label ? `${label} (${name})` : name
						notify({
							_uid: user.id,
							title: `${dn} Joined a Server`,
							body: gn || 'a server',
							icon: avatarUrl(user.id, user.avatar, 80),
						})
						logActivity(
							user.id,
							'join',
							'📥',
							`joined ${gn || guildId}`,
							guildId,
							guildId,
						)
					}
				}
			} catch {}
			return payload
		}),

		onFluxEventDispatched<GuildMemberEvent>('GUILD_MEMBER_REMOVE', payload => {
			try {
				const { guildId, user } = payload
				if (
					user?.id &&
					isWatched(user.id) &&
					isFeatureOn(user.id, 'joins', 'globalJoins')
				) {
					if (!guildCache[user.id]) guildCache[user.id] = new Set()
					if (guildCache[user.id].has(guildId)) {
						guildCache[user.id].delete(guildId)
						const gn = guildName(guildId)
						const label = getWatchedUser(user.id)?.nick
						const name = displayName(user)
						const dn = label ? `${label} (${name})` : name
						notify({
							_uid: user.id,
							title: `${dn} Left a Server`,
							body: gn || 'a server',
							icon: avatarUrl(user.id, user.avatar, 80),
						})
						logActivity(
							user.id,
							'leave',
							'📤',
							`left ${gn || guildId}`,
							guildId,
							guildId,
						)
					}
				}
			} catch {}
			return payload
		}),
	]

	return () => {
		pluginActive = false
		void activityStore.flushSave()
		void persistSessions({ ...activeSessions })
		if (startupFetchTimer) {
			clearTimeout(startupFetchTimer)
			startupFetchTimer = null
		}
		if (pollTimer) {
			clearInterval(pollTimer)
			pollTimer = null
		}
		if (sessSaveInterval) {
			clearInterval(sessSaveInterval)
			sessSaveInterval = null
		}
		if (sessSaveTimer) {
			clearTimeout(sessSaveTimer)
			sessSaveTimer = null
		}
		for (const u of unsubs) u()
		for (const t of presenceDebounce.values()) clearTimeout(t)
		presenceDebounce.clear()
		watchedMsgCache.clear()
		for (const obj of [
			profileCache,
			vcCache,
			statusCache,
			activityCache,
			guildCache,
			vcJoinTime,
			clientCache,
			cameraCache,
			streamCache,
			customStatusCache,
			statusSessionCache,
			activeSessions,
			pendingTypingLog,
			_notifDebounce,
			_logDebounce,
		]) {
			for (const k of Object.keys(obj)) delete (obj as any)[k]
		}
		pluginStartedAt = 0
	}
}
