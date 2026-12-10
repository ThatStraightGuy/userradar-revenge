import type {
	ActivityEntry,
	ActivityType,
	OverrideKey,
	Settings,
} from './types'

export const FALLBACK_AVATAR = 'https://cdn.discordapp.com/embed/avatars/0.png'

export const STATUS_EMOJI: Record<string, string> = {
	online: '🟢',
	idle: '🌙',
	dnd: '🔴',
	offline: '⚫',
	invisible: '⚫',
}

export const STATUS_LABEL: Record<string, string> = {
	online: 'Online',
	idle: 'Away',
	dnd: 'Do Not Disturb',
	offline: 'Offline',
	invisible: 'Invisible',
}

export const STATUS_COLOR: Record<string, string> = {
	online: '#23a55a',
	idle: '#f0b232',
	dnd: '#da373c',
	offline: '#80848e',
	invisible: '#80848e',
}

export const CLIENT_EMOJI: Record<string, string> = {
	desktop: '💻',
	mobile: '📱',
	web: '🌐',
	embedded: '🎮',
	vr: '🥽',
}

export const CLIENT_LABEL_MAP: Record<string, string> = {
	desktop: 'Desktop',
	mobile: 'Mobile',
	web: 'Web',
	embedded: 'Console',
	vr: 'VR',
}

export const ACT_VERB: Record<number, string> = {
	0: 'playing',
	1: 'streaming',
	2: 'listening to',
	3: 'watching',
	5: 'competing in',
}

export const MUSIC_APP_ICONS: Record<string, string> = {
	spotify: 'https://cdn.simpleicons.org/spotify/1ED760',
	'apple music': 'https://cdn.simpleicons.org/applemusic/FA243C',
	'youtube music': 'https://cdn.simpleicons.org/youtubemusic/FF0000',
	tidal: 'https://cdn.simpleicons.org/tidal/000000',
	deezer: 'https://cdn.simpleicons.org/deezer/FEAA2D',
	soundcloud: 'https://cdn.simpleicons.org/soundcloud/FF5500',
	pandora: 'https://cdn.simpleicons.org/pandora/224099',
	qobuz: 'https://cdn.simpleicons.org/qobuz/000000',
	'last.fm': 'https://cdn.simpleicons.org/lastdotfm/D51007',
}

export const PROFILE_TEXT = [
	'username',
	'globalName',
	'bio',
	'banner',
	'pronouns',
] as const

export const FIELD_NAME: Record<string, string> = {
	username: 'username',
	globalName: 'display name',
	bio: 'about me',
	banner: 'banner',
	pronouns: 'pronouns',
}

export const PROFILE_TYPE_MAP: Record<string, ActivityType> = {
	username: 'username',
	globalName: 'displayname',
	bio: 'bio',
	banner: 'banner',
	pronouns: 'pronouns',
}

export const PROFILE_ICON_MAP: Record<string, string> = {
	username: '🏷️',
	globalName: '📛',
	bio: '📝',
	banner: '🏳️',
	pronouns: '🪪',
}

export interface CategoryDef {
	key: ActivityType
	label: string
	color: string
	iconName: string
}

export const ACTIVITY_CATEGORIES: CategoryDef[] = [
	{ key: 'msg', label: 'Messages', color: '#5865f2', iconName: 'ChatIcon' },
	{ key: 'edit', label: 'Edits', color: '#f0b232', iconName: 'PencilIcon' },
	{ key: 'delete', label: 'Deletes', color: '#da373c', iconName: 'TrashIcon' },
	{
		key: 'typing',
		label: 'Typing',
		color: '#949cf4',
		iconName: 'MoreHorizontalIcon',
	},
	{
		key: 'status',
		label: 'Status',
		color: '#23a55a',
		iconName: 'CircleInformationIcon',
	},
	{
		key: 'voice',
		label: 'Voice',
		color: '#dbdee1',
		iconName: 'MicrophoneIcon',
	},
	{ key: 'profile', label: 'Profile', color: '#ff6b6b', iconName: 'UserIcon' },
	{
		key: 'activity',
		label: 'Activity',
		color: '#f0b232',
		iconName: 'GamepadIcon',
	},
]

export type OvTab = 'messages' | 'presence' | 'profile'

export interface OverrideOption {
	label: string
	key: OverrideKey
	globalKey: keyof Settings
	desc: string
	iconName: string
}

export const OV_GROUPS: Record<OvTab, OverrideOption[]> = {
	messages: [
		{
			label: 'Messages',
			key: 'msgs',
			globalKey: 'globalMsgs',
			desc: 'Notify on new messages',
			iconName: 'ChatIcon',
		},
		{
			label: 'Edits',
			key: 'edits',
			globalKey: 'globalEdits',
			desc: 'Notify on message edits',
			iconName: 'PencilIcon',
		},
		{
			label: 'Deletes',
			key: 'deletes',
			globalKey: 'globalDeletes',
			desc: 'Notify on deleted messages',
			iconName: 'TrashIcon',
		},
		{
			label: 'Typing',
			key: 'typing',
			globalKey: 'globalTyping',
			desc: 'Notify when typing starts',
			iconName: 'MoreHorizontalIcon',
		},
	],
	presence: [
		{
			label: 'Status',
			key: 'status',
			globalKey: 'globalStatus',
			desc: 'Notify on status changes',
			iconName: 'CircleInformationIcon',
		},
		{
			label: 'Activity',
			key: 'activity',
			globalKey: 'globalActivity',
			desc: 'Game / music activity',
			iconName: 'GamepadIcon',
		},
		{
			label: 'Voice',
			key: 'voice',
			globalKey: 'globalVoice',
			desc: 'Voice channel activity',
			iconName: 'MicrophoneIcon',
		},
		{
			label: 'Joins',
			key: 'joins',
			globalKey: 'globalJoins',
			desc: 'Server joins / leaves',
			iconName: 'UserPlusIcon',
		},
	],
	profile: [
		{
			label: 'Profile',
			key: 'profile',
			globalKey: 'globalProfile',
			desc: 'Username, bio, banner, pronouns',
			iconName: 'UserIcon',
		},
		{
			label: 'Avatar',
			key: 'avatar',
			globalKey: 'globalAvatar',
			desc: 'Avatar updates',
			iconName: 'ImageIcon',
		},
	],
}

export const OV_TAB_LABELS: Record<OvTab, string> = {
	messages: 'Messages',
	presence: 'Presence',
	profile: 'Profile',
}

export function camelize(obj: any): any {
	if (Array.isArray(obj)) return obj.map(camelize)
	if (obj !== null && typeof obj === 'object') {
		return Object.fromEntries(
			Object.entries(obj).map(([k, v]) => [
				k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()),
				camelize(v),
			]),
		)
	}
	return obj
}

export function displayName(user: any): string {
	if (!user) return 'Unknown'
	return (
		user.globalName ?? user.global_name ?? user.username ?? user.id ?? 'Unknown'
	)
}

export function avatarUrl(id: string, hash?: string | null, size = 80): string {
	try {
		if (hash) {
			const ext = hash.startsWith('a_') ? 'gif' : 'webp'
			return `https://cdn.discordapp.com/avatars/${id}/${hash}.${ext}?size=${size}`
		}
		let i = 0
		try {
			i = Number((BigInt(id) >> 22n) % 6n)
		} catch {
			i = parseInt(id.slice(-4), 10) % 6 || 0
		}
		return `https://cdn.discordapp.com/embed/avatars/${i}.png`
	} catch {
		return FALLBACK_AVATAR
	}
}

export function trunc(s: string, max: number): string {
	return max > 0 && s.length > max ? `${s.slice(0, max)}…` : s
}

export function resolveClient(
	cs?: Record<string, string> | null,
): string | null {
	if (!cs) return null
	if (cs.mobile) return 'mobile'
	if (cs.desktop) return 'desktop'
	if (cs.web) return 'web'
	if (cs.embedded) return 'embedded'
	if (cs.vr) return 'vr'
	const first = Object.keys(cs).find(k => cs[k])
	return first ?? null
}

export function resolveAllClients(
	cs?: Record<string, string> | null,
): string[] {
	if (!cs) return []
	return Object.keys(cs).filter(k => cs[k])
}

export function inQuietHours(s: Settings): boolean {
	if (!s.quietHours) return false
	const now = new Date()
	const cur = now.getHours() * 60 + now.getMinutes()
	const parse = (t: string) => {
		const [h, m] = (t || '00:00').split(':').map(Number)
		return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0)
	}
	const start = parse(s.quietStart || '23:00')
	const end = parse(s.quietEnd || '07:00')
	return start > end ? cur >= start || cur < end : cur >= start && cur < end
}

export function formatDuration(ms: number): string {
	if (!ms || ms < 0) return '0m'
	const totalSeconds = Math.floor(ms / 1000)
	const mins = Math.floor(totalSeconds / 60)
	const hours = Math.floor(mins / 60)
	const days = Math.floor(hours / 24)

	if (days > 0) {
		const remH = hours % 24
		const remM = mins % 60
		if (remH > 0 && remM > 0) return `${days}d ${remH}h ${remM}m`
		if (remH > 0) return `${days}d ${remH}h`
		return `${days}d ${remM}m`
	}
	if (hours > 0) {
		const remM = mins % 60
		return remM > 0 ? `${hours}h ${remM}m` : `${hours}h`
	}
	if (mins > 0) {
		const remS = totalSeconds % 60
		return remS > 0 ? `${mins}m ${remS}s` : `${mins}m`
	}
	return `${totalSeconds}s`
}

export function timeAgo(ts: number): string {
	const diff = Date.now() - ts
	const d = new Date(ts)
	const now = new Date()
	const mins = Math.floor(diff / 60000)
	const isSameDay =
		d.getDate() === now.getDate() &&
		d.getMonth() === now.getMonth() &&
		d.getFullYear() === now.getFullYear()
	const yesterday = new Date(now)
	yesterday.setDate(yesterday.getDate() - 1)
	const isYesterday =
		d.getDate() === yesterday.getDate() &&
		d.getMonth() === yesterday.getMonth() &&
		d.getFullYear() === yesterday.getFullYear()

	if (mins < 1) return 'just now'
	if (mins < 60) return `${mins}m ago`
	if (isSameDay) return `${Math.floor(mins / 60)}h ago`
	if (isYesterday) return 'Yesterday'
	return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function exactTime(ts: number): string {
	return new Date(ts).toLocaleString(undefined, {
		dateStyle: 'medium',
		timeStyle: 'medium',
		hour12: true,
	})
}

export function decodeSnowflake(id: string) {
	try {
		const snowflake = BigInt(id)
		const timestamp = Number(snowflake >> 22n) + 1420070400000
		const workerId = Number((snowflake >> 17n) & 0x1fn)
		const processId = Number((snowflake >> 12n) & 0x1fn)
		const increment = Number(snowflake & 0xfffn)
		return {
			timestamp,
			workerId,
			processId,
			increment,
			date: new Date(timestamp),
		}
	} catch {
		return null
	}
}

export function resolveActivityImage(act: any): string {
	const img: string = act.assets?.large_image || act.assets?.largeImage || ''
	const appId: string = act.application_id || act.applicationId || ''
	if (img.startsWith('spotify:'))
		return `https://i.scdn.co/image/${img.slice(8)}`
	if (img.startsWith('twitch:'))
		return `https://static-cdn.jtvnw.net/previews-ttv/live_user_${img.slice(7)}-256x144.jpg`
	if (img.startsWith('youtube:'))
		return `https://i.ytimg.com/vi/${img.slice(8)}/hqdefault.jpg`
	if (img.startsWith('mp:external/'))
		return `https://media.discordapp.net/external/${img.slice(12)}`
	if (img.startsWith('mp:app-asset/'))
		return `https://media.discordapp.net/app-assets/${img.slice(13)}`
	if (img.startsWith('mp:'))
		return `https://media.discordapp.net/${img.slice(3)}`
	if (img.startsWith('http')) return img
	if (img.startsWith('external/')) return `https://media.discordapp.net/${img}`
	if (img.startsWith('app-asset/')) return `https://media.discordapp.net/${img}`
	if (appId && img && !img.includes(':'))
		return `https://cdn.discordapp.com/app-assets/${appId}/${img}.png`
	if (act.type === 2)
		return MUSIC_APP_ICONS[(act.name || '').toLowerCase()] || ''
	return ''
}

export function matchesCategory(
	log: ActivityEntry,
	category: ActivityType,
): boolean {
	if (category === 'msg') return log.type === 'msg'
	if (category === 'edit') return log.type === 'edit'
	if (category === 'delete') return log.type === 'delete'
	if (category === 'typing') return log.type === 'typing'
	if (category === 'status') {
		return (
			log.type === 'online' ||
			log.type === 'offline' ||
			log.type === 'idle' ||
			log.type === 'dnd' ||
			log.type === 'status' ||
			log.type === 'custom_status' ||
			(log.type === 'session' && log.metadata?.action === 'status_session')
		)
	}
	if (category === 'voice') {
		const action = (log.metadata?.action as string) || ''
		return (
			log.type === 'voice' ||
			log.type === 'vc_join' ||
			log.type === 'vc_leave' ||
			log.type === 'vc_move' ||
			(log.type === 'session' &&
				(['voice_session', 'stream_session', 'camera_session'].includes(
					action,
				) ||
					action.includes('voice')))
		)
	}
	if (category === 'profile') {
		return (
			log.type === 'profile' ||
			log.type === 'avatar' ||
			log.type === 'banner' ||
			log.type === 'bio' ||
			log.type === 'username' ||
			log.type === 'displayname' ||
			log.type === 'pronouns'
		)
	}
	if (category === 'activity') {
		const action = (log.metadata?.action as string) || ''
		return (
			log.type === 'activity' ||
			log.type === 'game_start' ||
			log.type === 'game_stop' ||
			log.type === 'spotify' ||
			log.type === 'streaming' ||
			(log.type === 'session' &&
				(action.includes('activity') || action === 'listening_session'))
		)
	}
	return log.type === category
}

export function getActivityAccent(entry: ActivityEntry): string {
	const type = entry.type
	const meta = entry.metadata || {}
	if (type === 'msg') return '#5865f2'
	if (type === 'edit') return '#f0b232'
	if (type === 'delete') return '#da373c'
	if (type === 'typing') return '#949cf4'
	if (
		type === 'profile' ||
		type === 'avatar' ||
		type === 'banner' ||
		type === 'bio' ||
		type === 'username' ||
		type === 'displayname' ||
		type === 'pronouns'
	)
		return '#ff6b6b'
	if (type === 'custom_status') return '#949cf4'
	if (type === 'join') return '#23a55a'
	if (type === 'leave') return '#da373c'
	if (type === 'vc_move') return '#dbdee1'
	if (type === 'game_start' || type === 'game_stop') return '#f0b232'
	if (type === 'spotify') return '#c586f5'
	if (type === 'streaming') return '#9146ff'
	if (type === 'online') return '#23a55a'
	if (type === 'offline') return '#80848e'
	if (type === 'idle') return '#f0b232'
	if (type === 'dnd') return '#da373c'
	if (type === 'voice' || type === 'vc_join' || type === 'vc_leave') {
		const action = String(meta.action || '').toLowerCase()
		if (action.includes('camera')) return '#23a55a'
		if (action.includes('stream') || action.includes('screen')) return '#ff5e5e'
		return '#23a55a'
	}
	if (type === 'activity' || type === 'session') {
		const action = String(meta.action || '').toLowerCase()
		const activityType = meta.type
		if (action === 'status_session') return '#23a55a'
		if (action.includes('listening') || activityType === 2 || meta.trackId)
			return '#c586f5'
		if (action.includes('voice')) return '#23a55a'
		if (action.includes('camera')) return '#23a55a'
		if (action.includes('stream') || action.includes('screen')) return '#ff5e5e'
		if (action.includes('game') || activityType === 0) return '#f0b232'
		if (activityType === 1) return '#9146ff'
		return '#949ba4'
	}
	if (type === 'status') return '#23a55a'
	return '#949ba4'
}

export function getActivityIconName(entry: ActivityEntry): string {
	const type = entry.type
	const meta = entry.metadata || {}
	if (type === 'msg') return 'ChatIcon'
	if (type === 'edit') return 'PencilIcon'
	if (type === 'delete') return 'TrashIcon'
	if (type === 'typing') return 'MoreHorizontalIcon'
	if (
		type === 'profile' ||
		type === 'avatar' ||
		type === 'banner' ||
		type === 'bio' ||
		type === 'username' ||
		type === 'displayname' ||
		type === 'pronouns'
	)
		return type === 'avatar' ? 'ImageIcon' : 'UserIcon'
	if (type === 'custom_status') return 'ChatIcon'
	if (type === 'join') return 'UserPlusIcon'
	if (type === 'leave') return 'UserMinusIcon'
	if (type === 'vc_move') return 'ArrowsUpDownIcon'
	if (type === 'game_start' || type === 'game_stop') return 'GamepadIcon'
	if (type === 'spotify') return 'MusicIcon'
	if (type === 'streaming') return 'ScreenIcon'
	if (type === 'voice' || type === 'vc_join' || type === 'vc_leave') {
		const action = String(meta.action || '').toLowerCase()
		if (action.includes('camera')) return 'VideoIcon'
		if (action.includes('stream') || action.includes('screen'))
			return 'ScreenIcon'
		return 'MicrophoneIcon'
	}
	if (type === 'activity' || type === 'session') {
		const action = String(meta.action || '').toLowerCase()
		const activityType = meta.type
		if (action === 'status_session') return 'ClockIcon'
		if (action.includes('listening') || activityType === 2 || meta.trackId)
			return 'MusicIcon'
		if (action.includes('voice')) return 'MicrophoneIcon'
		if (action.includes('camera')) return 'VideoIcon'
		if (action.includes('stream') || action.includes('screen'))
			return 'ScreenIcon'
		if (action.includes('game') || activityType === 0) return 'GamepadIcon'
		return 'ClockIcon'
	}
	return 'CircleInformationIcon'
}
