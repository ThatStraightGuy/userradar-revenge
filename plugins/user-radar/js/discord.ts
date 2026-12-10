import { ToastActionCreators } from '@revenge-mod/discord/actions'
import { ImportTrackerModuleId } from '@revenge-mod/discord/common/import-tracker'
import { LoggerModuleId } from '@revenge-mod/discord/common/logger'
import { Stores, withStoreName } from '@revenge-mod/discord/flux'
import { RootNavigationRef } from '@revenge-mod/discord/modules/main_tabs_v2'
import { getModules, lookupModule } from '@revenge-mod/modules/finders'
import {
	withDependencies,
	withName,
	withProps,
} from '@revenge-mod/modules/finders/filters'
import { lookupGeneratedIconComponent } from '@revenge-mod/utils/discord'
import { Linking } from 'react-native'
import type { DiscordModules } from '@revenge-mod/discord/types'

export interface HTTPClient {
	get(options: {
		url: string
		query?: Record<string, unknown>
		oldFormErrors?: boolean
	}): Promise<{ body: any }>
}

interface ChannelRouter {
	joinGuild?(...args: unknown[]): unknown
	transitionToGuildSync?(guildId: string): unknown
	selectChannel?(opts: {
		guildId?: string | null
		channelId?: string
		messageId?: string
	}): unknown
}

interface MessageJumpUtils {
	jumpToMessage?(opts: {
		channelId: string
		messageId: string
		flash?: boolean
	}): unknown
}

interface LinkHandler {
	handleClick(props: { href: string; onConfirm: () => void }): void
}

type ShowUserProfileActionSheet = (
	props: {
		ignoreBlockedSpeedBump?: boolean
		userId: string
		channelId?: string
	},
	stackingBehavior?: 'replaceTopSheet' | 'replaceAll' | 'stack',
) => void

const store =
	<T>(name: string) =>
	() =>
		(Stores as Record<string, unknown>)[name] as DiscordModules.Flux.Store<T>

export const UserStore = store<{
	getUser(userId: string): any | undefined
	getCurrentUser(): any | undefined
}>('UserStore')

export const ChannelStore = store<{
	getChannel(channelId: string): any | undefined
}>('ChannelStore')

export const GuildStore = store<{
	getGuild(guildId: string): { id: string; name: string } | undefined
}>('GuildStore')

export const MessageStore = store<{
	getMessage(channelId: string, messageId: string): any | undefined
}>('MessageStore')

export const PresenceStore = store<{
	getStatus?(userId: string): string | undefined
	getActivities?(userId: string): any[] | undefined
	getClientStatus?(userId: string): Record<string, string> | undefined
}>('PresenceStore')

export const VoiceStateStore = store<{
	getVoiceStateForUser?(userId: string): any | undefined
	getVoiceStatesForChannel?(channelId: string): any
}>('VoiceStateStore')

export const SelectedChannelStore = store<{
	getChannelId?(): string | undefined
	getVoiceChannelId?(): string | undefined
}>('SelectedChannelStore')

let httpClient: HTTPClient | undefined
let guildActionCreators: ChannelRouter | undefined
let channelSelector: ChannelRouter | undefined
let messageJumpUtils: MessageJumpUtils | undefined
let showUserProfileActionSheet: ShowUserProfileActionSheet | undefined
let linkHandler: LinkHandler | undefined
let pluginIdRef = 'k1ngop.user-radar'

const { ordered, relative } = withDependencies
const getStoreModuleId = (name: string) => lookupModule(withStoreName(name))[1]

export function initDiscordModules(pluginId: string): () => void {
	pluginIdRef = pluginId
	const unsubs = [
		getModules(withProps<{ HTTP: HTTPClient }>('HTTP'), exports => {
			httpClient = exports.HTTP
		}),
		getModules(
			withProps<ChannelRouter>('joinGuild', 'transitionToGuildSync'),
			exports => {
				guildActionCreators = exports
			},
		),
		getModules(withProps<ChannelRouter>('selectChannel'), exports => {
			channelSelector = exports
		}),
		getModules(withProps<MessageJumpUtils>('jumpToMessage'), exports => {
			messageJumpUtils = exports
		}),
	]

	return () => {
		for (const u of unsubs) u()
		httpClient = undefined
		guildActionCreators = undefined
		channelSelector = undefined
		messageJumpUtils = undefined
		showUserProfileActionSheet = undefined
		linkHandler = undefined
	}
}

export function getHTTP(): HTTPClient | undefined {
	if (!httpClient) {
		const [mod] = lookupModule(withProps<{ HTTP: HTTPClient }>('HTTP'))
		httpClient = mod?.HTTP
	}
	return httpClient
}

export function getCurrentChannelId(): string | undefined {
	try {
		return SelectedChannelStore().getChannelId?.()
	} catch {
		return undefined
	}
}

export function guildName(guildId?: string | null): string | null {
	if (!guildId) return null
	try {
		return GuildStore().getGuild(guildId)?.name ?? null
	} catch {
		return null
	}
}

export function openUserProfile(userId: string, channelId?: string) {
	try {
		if (!showUserProfileActionSheet) {
			const [, AsyncToGeneratorModuleId] = lookupModule(
				withName('_asyncToGenerator'),
			)
			const [, AsyncRequireModuleId] = lookupModule(withName('asyncRequire'))

			if (AsyncToGeneratorModuleId && AsyncRequireModuleId) {
				;[showUserProfileActionSheet] = lookupModule(
					withName<ShowUserProfileActionSheet>(
						'showUserProfileActionSheet',
					).and(
						withDependencies([
							AsyncToGeneratorModuleId,
							null,
							null,
							null,
							null,
							AsyncRequireModuleId,
							relative(1),
							relative(2),
							null,
							relative(3),
							null,
							null,
							2,
						]),
					),
				)
			}

			if (!showUserProfileActionSheet) {
				const userStoreId = getStoreModuleId('UserStore')
				if (userStoreId) {
					;[showUserProfileActionSheet] = lookupModule(
						withName<ShowUserProfileActionSheet>(
							'showUserProfileActionSheet',
						).and(
							withDependencies(
								ordered([
									LoggerModuleId,
									userStoreId,
									relative(1),
									relative(2),
									relative(3),
									ImportTrackerModuleId,
								]),
							),
						),
					)
				}
			}

			if (!showUserProfileActionSheet) {
				;[showUserProfileActionSheet] = lookupModule(
					withName<ShowUserProfileActionSheet>('showUserProfileActionSheet'),
				)
			}
		}

		if (showUserProfileActionSheet) {
			showUserProfileActionSheet({ userId, channelId }, 'stack')
		} else {
			showToast('Could not open user profile', 'critical')
		}
	} catch {
		showToast('Could not open user profile', 'critical')
	}
}

export function jumpTo(
	guildId?: string,
	channelId?: string,
	msgId?: string,
): boolean {
	try {
		if (msgId && channelId && messageJumpUtils?.jumpToMessage) {
			messageJumpUtils.jumpToMessage({
				channelId,
				messageId: msgId,
				flash: true,
			})
			return true
		}

		if (channelId && channelSelector?.selectChannel) {
			if (guildId) guildActionCreators?.transitionToGuildSync?.(guildId)
			channelSelector.selectChannel({
				guildId: guildId ?? '@me',
				channelId,
				messageId: msgId,
			})
			return true
		}

		if (guildId && guildActionCreators?.transitionToGuildSync) {
			guildActionCreators.transitionToGuildSync(guildId)
			return true
		}

		if (channelId) {
			const url = `https://discord.com/channels/${guildId ?? '@me'}/${channelId}${msgId ? `/${msgId}` : ''}`
			if (!linkHandler) {
				const chId = getStoreModuleId('ChannelStore')
				const gId = getStoreModuleId('GuildStore')
				const mId = getStoreModuleId('MessageStore')
				if (chId && gId && mId) {
					;[linkHandler] = lookupModule(
						withProps<LinkHandler>('handleClick').and(
							withDependencies(
								ordered([
									relative(1),
									chId,
									gId,
									relative(2),
									mId,
									ImportTrackerModuleId,
								]),
							),
						),
					)
				}
			}
			if (linkHandler) {
				linkHandler.handleClick({
					href: url,
					onConfirm: () => Linking.openURL(url),
				})
				return true
			}
			void Linking.openURL(url)
			return true
		}
	} catch {}
	return false
}

const SuccessIcon = () =>
	lookupGeneratedIconComponent(
		'CircleCheckIcon',
		'CircleCheckIcon-secondary',
		'CircleCheckIcon-primary',
	)
const ErrorIcon = () =>
	lookupGeneratedIconComponent(
		'CircleXIcon',
		'CircleXIcon-secondary',
		'CircleXIcon-primary',
	)
const InfoIcon = () => lookupGeneratedIconComponent('EyeIcon')

export function showToast(
	message: string,
	variant: 'success' | 'critical' | 'info' = 'info',
	avatarSrc?: string,
	keySuffix?: string,
) {
	try {
		const key = `USER_RADAR:${keySuffix ?? Math.random().toString(36).slice(2, 8)}`
		const icon = avatarSrc
			? ({ type: 'avatar', src: avatarSrc, alt: 'UserRadar' } as const)
			: variant === 'success'
				? SuccessIcon()
				: variant === 'critical'
					? ErrorIcon()
					: InfoIcon()

		ToastActionCreators.open(key, {
			text: message,
			icon,
			variant: variant === 'critical' ? 'critical' : undefined,
		} as any)
	} catch {}
}

export function navigateToUserRadar() {
	try {
		const navigation = RootNavigationRef.getRootNavigationRef()
		if (navigation.isReady()) {
			navigation.navigate(pluginIdRef as never)
		} else {
			navigation.addListener('ready', function self() {
				navigation.navigate(pluginIdRef as never)
				navigation.removeListener('ready', self)
			})
		}
	} catch {
		showToast('Open UserRadar from Revenge plugin settings', 'info')
	}
}
