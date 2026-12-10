import { patchActionSheets } from './actionsheets'
import { initDiscordModules } from './discord'
import { activityStore, initStorage } from './storage'
import { startTracking } from './tracker'
import UserRadarScreen from './ui/UserRadarScreen'
import { getVendetta } from './vendetta'

const cleanups: Array<() => void> = []

export function onLoad() {
	const v = getVendetta()
	initStorage()

	cleanups.push(
		initDiscordModules(UserRadarScreen),
		startTracking(),
		patchActionSheets(e => {
			v.logger.error('ActionSheet error', e)
		}),
		() => {
			activityStore.resetMemory()
		},
	)
}

export function onUnload() {
	while (cleanups.length > 0) {
		const fn = cleanups.pop()
		try {
			fn?.()
		} catch {}
	}
}

export const settings = UserRadarScreen

export default {
	onLoad,
	onUnload,
	settings,
}
