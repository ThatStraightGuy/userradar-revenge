import { getErrorStack } from '@revenge-mod/utils/error'
import { patchActionSheets } from './actionsheets'
import { initDiscordModules } from './discord'
import { activityStore, DefaultSettings, initStorage } from './storage'
import { startTracking } from './tracker'
import UserRadarScreen from './ui/UserRadarScreen'
import type { Settings } from './types'

export default plugin<{ jsonStorage: Settings }>({
	jsonStorage: { load: true, default: DefaultSettings },
	start(api) {
		initStorage(api)

		api.cleanup(
			initDiscordModules(api.plugin.manifest.id),
			startTracking(),
			patchActionSheets(e => {
				api.plugin.reportError(`ActionSheet error: ${getErrorStack(e)}`)
			}),
			() => {
				activityStore.resetMemory()
			},
		)
	},
	SettingsComponent: UserRadarScreen,
})
