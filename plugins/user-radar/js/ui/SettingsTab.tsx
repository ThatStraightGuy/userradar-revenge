import TableRowAssetIcon from '@revenge-mod/components/TableRowAssetIcon'
import { Design } from '@revenge-mod/discord/design'
import { ScrollView, View } from 'react-native'
import { updateSettings, useSettings } from '../storage'

const { Stack, TableRow, TableRowGroup, TableSwitchRow, Text, TextInput } =
	Design

export function SettingsTab() {
	const s = useSettings()

	return (
		<ScrollView
			style={{ flex: 1 }}
			contentContainerStyle={{ paddingBottom: 32 }}
			showsVerticalScrollIndicator={false}
		>
			<Stack spacing={20}>
				<TableRowGroup
					title="Global Tracking Defaults"
					description="Used whenever a watched user does not have a per-user override set."
					hasIcons
				>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="ChatIcon" />}
						label="Messages"
						subLabel="Log new messages sent by watched users."
						value={s.globalMsgs}
						onValueChange={v => void updateSettings({ globalMsgs: v })}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="PencilIcon" />}
						label="Message Edits"
						subLabel="Log before & after text when a message is edited."
						value={s.globalEdits}
						onValueChange={v => void updateSettings({ globalEdits: v })}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="TrashIcon" />}
						label="Message Deletes"
						subLabel="Log deleted messages (cached automatically for watched users)."
						value={s.globalDeletes}
						onValueChange={v => void updateSettings({ globalDeletes: v })}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="MoreHorizontalIcon" />}
						label="Typing Indicators"
						subLabel="Notify & log when watched users start typing."
						value={s.globalTyping}
						onValueChange={v => void updateSettings({ globalTyping: v })}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="UserIcon" />}
						label="Profile Changes"
						subLabel="Track username, display name, bio, banner, pronouns, custom status."
						value={s.globalProfile}
						onValueChange={v => void updateSettings({ globalProfile: v })}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="ImageIcon" />}
						label="Avatar Changes"
						subLabel="Track profile picture changes with before/after comparison."
						value={s.globalAvatar}
						onValueChange={v => void updateSettings({ globalAvatar: v })}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="MicrophoneIcon" />}
						label="Voice Activity"
						subLabel="Track voice joins, leaves, moves, camera & screen share."
						value={s.globalVoice}
						onValueChange={v => void updateSettings({ globalVoice: v })}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="CircleInformationIcon" />}
						label="Status Changes"
						subLabel="Track online/idle/dnd/offline & platform changes (can be spammy)."
						value={s.globalStatus}
						onValueChange={v => void updateSettings({ globalStatus: v })}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="GamepadIcon" />}
						label="Activity & Spotify"
						subLabel="Track games, streaming, and listening sessions."
						value={s.globalActivity}
						onValueChange={v => void updateSettings({ globalActivity: v })}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="UserPlusIcon" />}
						label="Server Joins & Leaves"
						subLabel="Track shared server join/leave events."
						value={s.globalJoins}
						onValueChange={v => void updateSettings({ globalJoins: v })}
					/>
				</TableRowGroup>

				<TableRowGroup title="Notifications & Quiet Hours" hasIcons>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="BellIcon" />}
						label="In-App Toast Notifications"
						subLabel="Show Discord toast alerts when tracked events occur."
						value={s.showToastNotifications}
						onValueChange={v =>
							void updateSettings({ showToastNotifications: v })
						}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="EyeIcon" />}
						label="Show Message Preview"
						subLabel="Include message content in notifications and logs."
						value={s.showPreview}
						onValueChange={v => void updateSettings({ showPreview: v })}
					/>
					<TableRow
						icon={<TableRowAssetIcon name="TextIcon" />}
						label="Preview Length"
						subLabel="Max characters for previews (0 = unlimited)."
						trailing={
							<View style={{ width: 76 }}>
								<TextInput
									size="sm"
									value={String(s.previewLen)}
									onChange={v => {
										const n = parseInt(v.replace(/\D/g, ''), 10)
										void updateSettings({
											previewLen: Number.isFinite(n) ? n : 0,
										})
									}}
									placeholder="120"
								/>
							</View>
						}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="ChatIcon" />}
						label="Skip Current Channel"
						subLabel="Mute notifications for activity in the channel you are currently viewing."
						value={s.skipCurrentChannel}
						onValueChange={v => void updateSettings({ skipCurrentChannel: v })}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="ClockIcon" />}
						label="Quiet Hours"
						subLabel="Mute all notifications during a 24-hour time range."
						value={s.quietHours}
						onValueChange={v => void updateSettings({ quietHours: v })}
					/>
					{s.quietHours && (
						<>
							<TableRow
								icon={<TableRowAssetIcon name="ClockIcon" />}
								label="Quiet Start (24h)"
								trailing={
									<View style={{ width: 84 }}>
										<TextInput
											size="sm"
											value={s.quietStart}
											onChange={v => void updateSettings({ quietStart: v })}
											placeholder="23:00"
										/>
									</View>
								}
							/>
							<TableRow
								icon={<TableRowAssetIcon name="ClockIcon" />}
								label="Quiet End (24h)"
								trailing={
									<View style={{ width: 84 }}>
										<TextInput
											size="sm"
											value={s.quietEnd}
											onChange={v => void updateSettings({ quietEnd: v })}
											placeholder="07:00"
										/>
									</View>
								}
							/>
						</>
					)}
				</TableRowGroup>

				<TableRowGroup title="Storage & Privacy" hasIcons>
					<TableRow
						icon={<TableRowAssetIcon name="PaperIcon" />}
						label="Max Logs Per User"
						subLabel="Cap stored events per person (0 = unlimited)."
						trailing={
							<View style={{ width: 84 }}>
								<TextInput
									size="sm"
									value={String(s.maxLogsPerUser)}
									onChange={v => {
										const n = parseInt(v.replace(/\D/g, ''), 10)
										void updateSettings({
											maxLogsPerUser: Number.isFinite(n) ? n : 0,
										})
									}}
									placeholder="500"
								/>
							</View>
						}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="TrashIcon" />}
						label="Auto Cleanup Logs"
						subLabel="Delete a user's activity logs when removing them from the watchlist."
						value={s.autoCleanupLogs}
						onValueChange={v => void updateSettings({ autoCleanupLogs: v })}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="ListViewIcon" />}
						label="Compact Activity Log"
						subLabel="Show denser cards in the Activity Log view."
						value={s.compactLogView}
						onValueChange={v => void updateSettings({ compactLogView: v })}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="GroupIcon" />}
						label="Log VC Members"
						subLabel="Also record names of other people in the same voice channel."
						value={s.logVcMembers}
						onValueChange={v => void updateSettings({ logVcMembers: v })}
					/>
					<TableSwitchRow
						icon={<TableRowAssetIcon name="SettingsIcon" />}
						label="Debug Logging"
						subLabel="Print detailed notification logs to console."
						value={s.debugLog}
						onValueChange={v => void updateSettings({ debugLog: v })}
					/>
				</TableRowGroup>

				<Text
					variant="text-xs/normal"
					color="text-muted"
					style={{ textAlign: 'center', paddingHorizontal: 16 }}
				>
					All data is stored locally on your device. UserRadar never sends your
					tracking logs to any external server.
				</Text>
			</Stack>
		</ScrollView>
	)
}
