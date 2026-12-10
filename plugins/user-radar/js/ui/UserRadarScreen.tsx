import Page from '@revenge-mod/components/Page'
import { Design } from '@revenge-mod/discord/design'
import { Pressable, StyleSheet, View } from 'react-native'
import { setNavTarget, useNavState, useSettings } from '../storage'
import { ActivityLogTab } from './ActivityLogTab'
import { SettingsTab } from './SettingsTab'
import { WatchlistTab } from './WatchlistTab'
import type { MainTab } from '../types'

const { LayerScope, Text } = Design

const TABS: Array<{ key: MainTab; label: string }> = [
	{ key: 'watchlist', label: 'Watchlist' },
	{ key: 'activity', label: 'Activity Log' },
	{ key: 'settings', label: 'Settings' },
]

export default function UserRadarScreen() {
	const nav = useNavState()
	const settings = useSettings()
	const count = settings.watchlist?.length ?? 0

	return (
		<LayerScope>
			<Page spacing={14}>
				<View style={styles.tabBar}>
					{TABS.map(t => {
						const active = nav.tab === t.key
						return (
							<Pressable
								key={t.key}
								onPress={() => setNavTarget(t.key)}
								style={[styles.tabBtn, active && styles.tabBtnActive]}
							>
								<Text
									variant="text-sm/bold"
									style={{ color: active ? '#ffffff' : '#949ba4' }}
								>
									{t.key === 'watchlist' ? `${t.label} (${count})` : t.label}
								</Text>
							</Pressable>
						)
					})}
				</View>

				<View style={{ flex: 1 }}>
					{nav.tab === 'watchlist' ? (
						<WatchlistTab />
					) : nav.tab === 'activity' ? (
						<ActivityLogTab />
					) : (
						<SettingsTab />
					)}
				</View>
			</Page>
		</LayerScope>
	)
}

const styles = StyleSheet.create({
	tabBar: {
		flexDirection: 'row',
		backgroundColor: 'rgba(0,0,0,0.28)',
		borderRadius: 20,
		padding: 4,
		gap: 4,
		borderWidth: 1,
		borderColor: 'rgba(255,255,255,0.06)',
	},
	tabBtn: {
		flex: 1,
		paddingVertical: 8,
		borderRadius: 16,
		alignItems: 'center',
		justifyContent: 'center',
	},
	tabBtnActive: {
		backgroundColor: '#5865f2',
	},
})
