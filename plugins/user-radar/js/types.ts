export type Status = 'online' | 'idle' | 'dnd' | 'offline' | 'invisible'

export type PresetMode = 'custom' | 'stalker' | 'lite' | 'silent'

export type OverrideKey =
	| 'msgs'
	| 'edits'
	| 'deletes'
	| 'typing'
	| 'profile'
	| 'avatar'
	| 'voice'
	| 'status'
	| 'activity'
	| 'joins'

export interface WatchedUser {
	id: string
	nick: string
	addedAt: number
	overrides: Record<OverrideKey, boolean | null>
}

export interface Settings {
	watchlist: WatchedUser[]
	pinnedUsers: string[]
	globalPresetMode: PresetMode
	globalMsgs: boolean
	globalEdits: boolean
	globalDeletes: boolean
	globalTyping: boolean
	globalProfile: boolean
	globalAvatar: boolean
	globalVoice: boolean
	globalStatus: boolean
	globalActivity: boolean
	globalJoins: boolean
	showPreview: boolean
	previewLen: number
	quietHours: boolean
	quietStart: string
	quietEnd: string
	skipCurrentChannel: boolean
	maxLogsPerUser: number
	compactLogView: boolean
	autoCleanupLogs: boolean
	debugLog: boolean
	logVcMembers: boolean
	showToastNotifications: boolean
}

export type ActivityType =
	| 'msg'
	| 'edit'
	| 'delete'
	| 'typing'
	| 'status'
	| 'activity'
	| 'voice'
	| 'join'
	| 'leave'
	| 'boost'
	| 'profile'
	| 'avatar'
	| 'banner'
	| 'bio'
	| 'username'
	| 'displayname'
	| 'pronouns'
	| 'custom_status'
	| 'online'
	| 'offline'
	| 'idle'
	| 'dnd'
	| 'game_start'
	| 'game_stop'
	| 'spotify'
	| 'streaming'
	| 'vc_join'
	| 'vc_leave'
	| 'vc_move'
	| 'session'

export interface ActivityEntry {
	id: string
	uid: string
	ts: number
	type: ActivityType
	icon: string
	title: string
	body: string
	guildId?: string
	channelId?: string
	msgId?: string
	metadata?: Record<string, any>
}

export interface ActiveSession {
	logId: string
	startTime: number
	channelId?: string
	guildId?: string
	metadata?: Record<string, any>
}

export interface StatusSessionState {
	startTime: number
	startStatus: string
	changes: { status: string; ts: number }[]
	platforms: { platform: string; ts: number }[]
}

export interface MsgCreateEvent {
	type: string
	guildId?: string
	channelId: string
	optimistic?: boolean
	message: {
		id: string
		type: number
		content: string
		channel_id: string
		attachments?: { id?: string; filename: string; url?: string }[]
		author?: {
			id: string
			username: string
			global_name?: string
			globalName?: string
			avatar?: string
		}
	}
}

export interface MsgUpdateEvent {
	type: string
	guildId?: string
	message: {
		id: string
		content?: string
		channel_id: string
		edited_timestamp?: string | null
		attachments?: { id?: string; filename: string }[]
		author?: {
			id: string
			username: string
			global_name?: string
			globalName?: string
			avatar?: string
		}
	}
}

export interface MsgDeleteEvent {
	id: string
	channelId: string
	guildId?: string
}

export interface MsgBulkDeleteEvent {
	ids: string[]
	channelId: string
	guildId?: string
}

export interface TypingEvent {
	channelId: string
	userId: string
}

export interface VoiceStateEvent {
	voiceStates: {
		userId: string
		channelId: string | null
		guildId?: string
		selfVideo?: boolean
		selfStream?: boolean
		selfDeaf?: boolean
		selfMute?: boolean
	}[]
}

export interface PresenceEvent {
	updates: {
		user: { id: string }
		status: Status
		client_status?: Record<string, string>
		clientStatus?: Record<string, string>
		activities?: {
			type: number
			name: string
			details?: string
			state?: string
			application_id?: string
			applicationId?: string
			sync_id?: string
			syncId?: string
			session_id?: string
			sessionId?: string
			flags?: number
			url?: string
			buttons?: unknown[]
			party?: { id?: string; size?: [number, number] }
			timestamps?: { start?: number; end?: number }
			assets?: {
				large_image?: string
				largeImage?: string
				large_text?: string
				largeText?: string
				small_image?: string
				smallImage?: string
				small_text?: string
				smallText?: string
			}
			emoji?: { name?: string }
		}[]
	}[]
}

export interface GuildMemberEvent {
	guildId: string
	user: {
		id: string
		username: string
		global_name?: string
		globalName?: string
		avatar?: string
	}
}

export type MainTab = 'watchlist' | 'activity' | 'settings'
