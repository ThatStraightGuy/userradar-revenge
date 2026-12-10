import { useSyncExternalStore } from 'react'
import { getVendetta } from './vendetta'
import type {
	ActiveSession,
	ActivityEntry,
	MainTab,
	OverrideKey,
	Settings,
	WatchedUser,
} from './types'

export const DefaultSettings: Settings = {
	watchlist: [],
	pinnedUsers: [],
	globalPresetMode: 'custom',
	globalMsgs: true,
	globalEdits: true,
	globalDeletes: true,
	globalTyping: true,
	globalProfile: true,
	globalAvatar: true,
	globalVoice: true,
	globalStatus: false,
	globalActivity: false,
	globalJoins: true,
	showPreview: true,
	previewLen: 120,
	quietHours: false,
	quietStart: '23:00',
	quietEnd: '07:00',
	skipCurrentChannel: true,
	maxLogsPerUser: 500,
	compactLogView: false,
	autoCleanupLogs: true,
	debugLog: false,
	logVcMembers: false,
	showToastNotifications: true,
}

interface StorageBackendLike<T> {
	get(): Promise<T>
	set(data: T): Promise<void> | void
}

let activityBackend:
	| StorageBackendLike<Record<string, ActivityEntry[]>>
	| undefined
let sessionsBackend:
	| StorageBackendLike<Record<string, ActiveSession>>
	| undefined

export function initStorage() {
	const v = getVendetta()
	activityBackend = v.storage.createFileBackend(
		'userradar-activity-log.json',
		{},
	)
	sessionsBackend = v.storage.createFileBackend(
		'userradar-active-sessions.json',
		{},
	)
}

export function getSettings(): Settings {
	try {
		const raw = getVendetta().plugin.storage as Partial<Settings> | undefined
		return {
			...DefaultSettings,
			...raw,
			watchlist: Array.isArray(raw?.watchlist) ? raw.watchlist : [],
			pinnedUsers: Array.isArray(raw?.pinnedUsers) ? raw.pinnedUsers : [],
		}
	} catch {
		return { ...DefaultSettings }
	}
}

export function useSettings(): Settings {
	const v = getVendetta()
	const proxied = v.storage.useProxy(v.plugin.storage) as
		| Partial<Settings>
		| undefined
	return {
		...DefaultSettings,
		...proxied,
		watchlist: Array.isArray(proxied?.watchlist) ? proxied.watchlist : [],
		pinnedUsers: Array.isArray(proxied?.pinnedUsers) ? proxied.pinnedUsers : [],
	}
}

export async function updateSettings(patch: Partial<Settings>) {
	try {
		const store = getVendetta().plugin.storage as Record<string, any>
		for (const [key, val] of Object.entries(patch)) {
			if (val !== undefined) store[key] = val
		}
	} catch {}
}

export function getWatchlist(): WatchedUser[] {
	const list = getSettings().watchlist
	return Array.isArray(list) ? list : []
}

export async function saveWatchlist(list: WatchedUser[]) {
	await updateSettings({ watchlist: list })
}

export function isWatched(uid: string): boolean {
	return getWatchlist().some(u => u.id === uid)
}

export function getWatchedUser(uid: string): WatchedUser | undefined {
	return getWatchlist().find(u => u.id === uid)
}

export async function addUser(uid: string, nick = ''): Promise<boolean> {
	const list = getWatchlist()
	if (list.some(u => u.id === uid)) return false
	const next: WatchedUser[] = [
		...list,
		{
			id: uid,
			nick,
			addedAt: Date.now(),
			overrides: {
				msgs: null,
				edits: null,
				deletes: null,
				typing: null,
				profile: null,
				avatar: null,
				voice: null,
				status: null,
				activity: null,
				joins: null,
			},
		},
	]
	await saveWatchlist(next)
	return true
}

export async function removeUser(uid: string) {
	await saveWatchlist(getWatchlist().filter(u => u.id !== uid))
}

export async function patchUser(uid: string, patch: Partial<WatchedUser>) {
	await saveWatchlist(
		getWatchlist().map(u => (u.id === uid ? { ...u, ...patch } : u)),
	)
}

export function getPinned(): string[] {
	const pinned = getSettings().pinnedUsers
	return Array.isArray(pinned) ? pinned : []
}

export async function togglePin(uid: string) {
	const cur = getPinned()
	const next = cur.includes(uid) ? cur.filter(id => id !== uid) : [...cur, uid]
	await updateSettings({ pinnedUsers: next })
}

export function isFeatureOn(
	uid: string,
	userKey: OverrideKey,
	globalKey: keyof Settings,
): boolean {
	const u = getWatchedUser(uid)
	if (!u) return false
	const s = getSettings()
	const mode = s.globalPresetMode ?? 'custom'
	if (mode !== 'custom') {
		if (mode === 'silent') return false
		if (mode === 'stalker') return true
		if (mode === 'lite') {
			return [
				'msgs',
				'deletes',
				'typing',
				'avatar',
				'voice',
				'status',
			].includes(userKey)
		}
	}
	const ov = u.overrides?.[userKey]
	if (ov !== null && ov !== undefined) return ov
	return Boolean(s[globalKey])
}

// ---------------------------------------------------------------------------
// Activity Log Store (queued writes + debounced persistence)
// ---------------------------------------------------------------------------

const activityListeners = new Set<(uid: string, entry: ActivityEntry) => void>()
const activityRemoveListeners = new Set<(uid: string, logId: string) => void>()

export function onActivityUpdate(
	cb: (uid: string, entry: ActivityEntry) => void,
) {
	activityListeners.add(cb)
	return () => {
		activityListeners.delete(cb)
	}
}

function emitActivityUpdate(uid: string, entry: ActivityEntry) {
	for (const cb of activityListeners) cb(uid, entry)
}

export function onActivityRemove(cb: (uid: string, logId: string) => void) {
	activityRemoveListeners.add(cb)
	return () => {
		activityRemoveListeners.delete(cb)
	}
}

function emitActivityRemove(uid: string, logId: string) {
	for (const cb of activityRemoveListeners) cb(uid, logId)
}

class ActivityStore {
	private cache: Record<string, ActivityEntry[]> = {}
	private loaded = false
	private loadPromise: Promise<void> | null = null
	private saveTimer: ReturnType<typeof setTimeout> | null = null
	private pendingSave: Array<() => void> = []
	private writeQueue: Promise<unknown> = Promise.resolve()

	async load() {
		if (this.loaded) return
		if (this.loadPromise) return this.loadPromise
		this.loadPromise = (async () => {
			try {
				if (activityBackend) {
					const data = await activityBackend.get()
					if (data && typeof data === 'object' && !Array.isArray(data)) {
						this.cache = { ...data }
					}
				}
			} catch (e) {
				console.error('[UserRadar] Failed to load activity log', e)
			} finally {
				this.loaded = true
			}
		})()
		return this.loadPromise
	}

	private async save() {
		try {
			if (activityBackend) {
				await activityBackend.set(this.cache)
			}
		} catch (e) {
			console.error('[UserRadar] Failed to save activity log', e)
		}
	}

	private scheduleSave(): Promise<void> {
		return new Promise(resolve => {
			this.pendingSave.push(resolve)
			if (this.saveTimer) return
			this.saveTimer = setTimeout(async () => {
				this.saveTimer = null
				const waiters = this.pendingSave
				this.pendingSave = []
				await this.save()
				for (const w of waiters) w()
			}, 1500)
		})
	}

	async flushSave() {
		if (this.saveTimer) {
			clearTimeout(this.saveTimer)
			this.saveTimer = null
		}
		const waiters = this.pendingSave
		this.pendingSave = []
		await this.save()
		for (const w of waiters) w()
	}

	private enqueue<T>(fn: () => Promise<T>): Promise<T> {
		const next = this.writeQueue.then(fn, fn)
		this.writeQueue = next.catch(() => {})
		return next
	}

	getLogs(uid: string): ActivityEntry[] {
		return this.cache[uid] || []
	}

	getCount(uid: string): number {
		return (this.cache[uid] || []).length
	}

	async addLog(entry: Omit<ActivityEntry, 'id'>): Promise<ActivityEntry> {
		return this.enqueue(async () => {
			await this.load()
			if (!this.cache[entry.uid]) this.cache[entry.uid] = []
			const fullEntry: ActivityEntry = {
				...entry,
				id: `${entry.uid}_${entry.ts}_${Math.random().toString(36).slice(2, 8)}`,
			}
			this.cache[entry.uid].unshift(fullEntry)
			const rawMax = getSettings().maxLogsPerUser
			const max = rawMax < 0 ? 0 : Math.min(rawMax, 50000)
			if (max > 0 && this.cache[entry.uid].length > max) {
				this.cache[entry.uid].length = max
			}
			await this.scheduleSave()
			return fullEntry
		})
	}

	async updateLog(
		uid: string,
		logId: string,
		updates: Partial<ActivityEntry>,
	): Promise<boolean> {
		return this.enqueue(async () => {
			await this.load()
			const logs = this.cache[uid]
			if (!logs) return false
			const idx = logs.findIndex(l => l.id === logId)
			if (idx === -1) return false
			const updated = { ...logs[idx], ...updates, ts: Date.now() }
			logs.splice(idx, 1)
			logs.unshift(updated)
			await this.save()
			emitActivityUpdate(uid, updated)
			return true
		})
	}

	async removeLog(uid: string, logId: string): Promise<boolean> {
		return this.enqueue(async () => {
			await this.load()
			const logs = this.cache[uid]
			if (!logs) return false
			this.cache[uid] = logs.filter(l => l.id !== logId)
			await this.save()
			emitActivityRemove(uid, logId)
			return true
		})
	}

	async removeLogsWhere(
		uid: string,
		predicate: (log: ActivityEntry) => boolean,
	): Promise<number> {
		return this.enqueue(async () => {
			await this.load()
			const logs = this.cache[uid]
			if (!logs) return 0
			const toRemove = logs.filter(predicate)
			if (toRemove.length === 0) return 0
			this.cache[uid] = logs.filter(l => !predicate(l))
			await this.save()
			for (const l of toRemove) emitActivityRemove(uid, l.id)
			return toRemove.length
		})
	}

	async clearLogs(uid: string) {
		return this.enqueue(async () => {
			await this.load()
			const existing = this.cache[uid] ?? []
			delete this.cache[uid]
			await this.save()
			for (const l of existing) emitActivityRemove(uid, l.id)
		})
	}

	async clearAll() {
		return this.enqueue(async () => {
			const prev = this.cache
			this.cache = {}
			this.loaded = true
			await this.save()
			for (const [uid, logs] of Object.entries(prev)) {
				for (const l of logs) emitActivityRemove(uid, l.id)
			}
		})
	}

	exportUser(uid: string, scoped?: ActivityEntry[]): string {
		const list = scoped ?? this.getLogs(uid)
		return JSON.stringify({ [uid]: list }, null, 2)
	}

	async importAll(json: string): Promise<boolean> {
		return this.enqueue(async () => {
			try {
				const parsed = JSON.parse(json)
				if (
					typeof parsed !== 'object' ||
					parsed === null ||
					Array.isArray(parsed)
				)
					return false
				for (const [uid, entries] of Object.entries(parsed)) {
					if (typeof uid !== 'string' || !Array.isArray(entries)) return false
					for (const e of entries as any[]) {
						if (typeof e !== 'object' || e === null) return false
						if (
							typeof e.id !== 'string' ||
							typeof e.uid !== 'string' ||
							typeof e.ts !== 'number'
						)
							return false
					}
				}
				await this.load()
				for (const [uid, entries] of Object.entries(
					parsed as Record<string, ActivityEntry[]>,
				)) {
					if (!this.cache[uid]) this.cache[uid] = []
					const existingIds = new Set(this.cache[uid].map(e => e.id))
					for (const e of entries) {
						if (!existingIds.has(e.id)) this.cache[uid].push(e)
					}
					this.cache[uid].sort((a, b) => b.ts - a.ts)
					if (this.cache[uid][0]) emitActivityUpdate(uid, this.cache[uid][0])
				}
				await this.save()
				return true
			} catch {
				return false
			}
		})
	}

	resetMemory() {
		if (this.saveTimer) {
			clearTimeout(this.saveTimer)
			this.saveTimer = null
		}
		this.cache = {}
		this.loaded = false
		this.loadPromise = null
		this.pendingSave = []
	}
}

export const activityStore = new ActivityStore()

export async function logUserActivity(
	uid: string,
	type: ActivityEntry['type'],
	icon: string,
	title: string,
	body: string,
	options?: {
		guildId?: string
		channelId?: string
		msgId?: string
		metadata?: Record<string, any>
	},
): Promise<ActivityEntry> {
	const entry = await activityStore.addLog({
		uid,
		ts: Date.now(),
		type,
		icon,
		title,
		body,
		...options,
	})
	emitActivityUpdate(uid, entry)
	return entry
}

export function logActivity(
	uid: string,
	type: ActivityEntry['type'],
	icon: string,
	title: string,
	body?: string,
	guildId?: string,
	channelId?: string,
	msgId?: string,
) {
	logUserActivity(uid, type, icon, title, body ?? title, {
		guildId,
		channelId,
		msgId,
	}).catch(() => {})
}

export async function loadSavedSessions(): Promise<
	Record<string, ActiveSession>
> {
	try {
		if (!sessionsBackend) return {}
		const data = await sessionsBackend.get()
		return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
	} catch {
		return {}
	}
}

export async function persistSessions(sessions: Record<string, ActiveSession>) {
	try {
		if (sessionsBackend) {
			await sessionsBackend.set(sessions)
		}
	} catch {}
}

// ---------------------------------------------------------------------------
// UI Navigation State (allows ActionSheets / Watchlist rows to open Activity Log directly)
// ---------------------------------------------------------------------------

interface NavState {
	tab: MainTab
	selectedUid: string | null
	version: number
}

let navState: NavState = { tab: 'watchlist', selectedUid: null, version: 0 }
const navListeners = new Set<() => void>()

export function setNavTarget(tab: MainTab, selectedUid?: string | null) {
	navState = {
		tab,
		selectedUid: selectedUid !== undefined ? selectedUid : navState.selectedUid,
		version: navState.version + 1,
	}
	for (const l of navListeners) l()
}

export function useNavState() {
	return useSyncExternalStore(
		cb => {
			navListeners.add(cb)
			return () => navListeners.delete(cb)
		},
		() => navState,
	)
}
