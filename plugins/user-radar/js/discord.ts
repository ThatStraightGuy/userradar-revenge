import React from 'react'
import { Image, Linking } from 'react-native'
import { getAssetIdByName, getTabsNavigationRef, getVendetta } from './vendetta'
import type { ComponentType } from 'react'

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

const storeCache = new Map<string, any>()
const store =
	<T>(name: string) =>
	(): T => {
		if (!storeCache.has(name)) {
			const s = getVendetta().metro.findByStoreName(name)
			if (s) storeCache.set(name, s)
			return (s ?? {}) as T
		}
		return storeCache.get(name) as T
	}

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
let screenComponentRef: ComponentType<any> | undefined

export function initDiscordModules(
	screenComponent?: ComponentType<any>,
): () => void {
	screenComponentRef = screenComponent
	return () => {
		httpClient = undefined
		guildActionCreators = undefined
		channelSelector = undefined
		messageJumpUtils = undefined
		showUserProfileActionSheet = undefined
		linkHandler = undefined
		screenComponentRef = undefined
		storeCache.clear()
	}
}

export function getHTTP(): HTTPClient | undefined {
	if (!httpClient) {
		const m = getVendetta().metro
		httpClient =
			m.findByProps('HTTP')?.HTTP ?? m.findByProps('getAPIBaseURL', 'get')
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
			const m = getVendetta().metro
			showUserProfileActionSheet =
				m.findByName('showUserProfileActionSheet', true) ??
				m.findByProps('showUserProfileActionSheet')?.showUserProfileActionSheet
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
		const m = getVendetta().metro
		if (!messageJumpUtils) {
			messageJumpUtils = m.findByProps('jumpToMessage')
		}
		if (msgId && channelId && messageJumpUtils?.jumpToMessage) {
			messageJumpUtils.jumpToMessage({
				channelId,
				messageId: msgId,
				flash: true,
			})
			return true
		}

		if (!channelSelector) {
			channelSelector = m.findByProps('selectChannel')
		}
		if (!guildActionCreators) {
			guildActionCreators = m.findByProps('joinGuild', 'transitionToGuildSync')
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
				linkHandler = m.findByProps('handleClick')
			}
			if (linkHandler?.handleClick) {
				linkHandler.handleClick({
					href: url,
					onConfirm: () => void Linking.openURL(url),
				})
				return true
			}
			void Linking.openURL(url)
			return true
		}
	} catch {}
	return false
}

export function showToast(
	message: string,
	variant: 'success' | 'critical' | 'info' = 'info',
	avatarSrc?: string,
	keySuffix?: string,
) {
	try {
		const v = getVendetta()
		const toasts = v.metro.common.toasts
		const fallbackAsset =
			variant === 'success'
				? (getAssetIdByName('CircleCheckIcon') ??
					getAssetIdByName('CheckmarkLargeIcon'))
				: variant === 'critical'
					? (getAssetIdByName('CircleXIcon') ?? getAssetIdByName('XSmallIcon'))
					: getAssetIdByName('EyeIcon')

		if (avatarSrc && toasts?.open) {
			const key = `USER_RADAR:${keySuffix ?? Math.random().toString(36).slice(2, 8)}`
			const AvatarIcon = () =>
				React.createElement(Image, {
					source: { uri: avatarSrc },
					style: { width: 20, height: 20, borderRadius: 10 },
				})
			toasts.open(key, {
				text: message,
				icon: AvatarIcon,
				variant: variant === 'critical' ? 'critical' : undefined,
			})
			return
		}

		v.ui.toasts.showToast(message, fallbackAsset)
	} catch {}
}

export function navigateToUserRadar() {
	try {
		if (!screenComponentRef) {
			showToast('Open UserRadar from Revenge plugin settings', 'info')
			return
		}
		const nav =
			getTabsNavigationRef()?.getRootNavigationRef?.() ??
			getVendetta().metro.common.navigation

		if (nav?.navigate) {
			nav.navigate('BUNNY_CUSTOM_PAGE', {
				title: 'UserRadar',
				render: screenComponentRef,
			})
			return
		}
		if (nav?.push) {
			nav.push('BUNNY_CUSTOM_PAGE', {
				title: 'UserRadar',
				render: screenComponentRef,
			})
			return
		}
		showToast('Open UserRadar from Revenge plugin settings', 'info')
	} catch {
		showToast('Open UserRadar from Revenge plugin settings', 'info')
	}
}
