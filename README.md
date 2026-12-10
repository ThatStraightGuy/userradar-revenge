# UserRadar for Revenge

Port of [UserRadar](https://github.com/k1ng0p/UserRadar) (originally for Vencord/Equicord by `k1ng_op`) to **Revenge** (Discord Android, installed via [Revenge Manager v1.3.2](https://github.com/revenge-mod/revenge-manager/releases/tag/v1.3.2)).

## Features

- **Watchlist Manager**: Add users by Discord User ID (with live profile & snowflake lookup), assign custom labels, pin/favorite users, search & sort, and configure per-user overrides (`Custom`, `Stalker`, `Lite`, `Silent` presets or individual toggles).
- **Message Tracking**: Logs sent messages, edits (before/after diff), deletions (with an in-memory watched-user message cache so deleted content is recovered even without an external message logger), and typing indicators.
- **Voice Tracking**: Tracks voice channel joins, leaves, channel moves, camera on/off, screen share sessions, platform, and optional VC members list.
- **Presence & Activity Tracking**: Tracks online/idle/dnd/offline sessions with full status & platform timelines, custom status changes (with disconnect-blip protection), Spotify / music listening sessions, and game/streaming sessions.
- **Profile Tracking**: Polls watched profiles and listens to live `USER_UPDATE` / `USER_PROFILE_FETCH_SUCCESS` events for avatar, username, display name, bio, banner, and pronouns changes with before/after comparison.
- **Server Joins & Leaves**: Tracks shared server joins and leaves (`GUILD_MEMBER_ADD` / `GUILD_MEMBER_REMOVE`).
- **Action Sheet Integration**: Long-press any message in Discord to Watch/Unwatch the author, jump straight to their UserRadar Activity Log, or open the Watchlist Manager.
- **Activity Log**: Today's quick stats, search, category filter chips, compact view toggle, Jump to Discord button, and JSON import/export via clipboard & Android Share sheet.

## Structure

- `plugins/user-radar/manifest.json` — Revenge plugin manifest (`k1ngop.user-radar`)
- `plugins/user-radar/js/` — TypeScript/TSX source files:
  - `index.ts` — Plugin entry point
  - `types.ts` — Types and Flux event payloads
  - `utils.ts` — Helpers, formatters, snowflake decoder, and category matching
  - `discord.ts` — Revenge store/HTTP/navigation/toast adapters
  - `storage.ts` — JSON storage for settings, watchlist, activity logs, and active sessions
  - `tracker.ts` — Flux event listeners, profile polling, session manager, and notifications
  - `actionsheets.tsx` — `LongPressMessageActionSheet` patch, confirmation alerts, and JSON import sheet
  - `ui/` — React Native UI (`UserRadarScreen.tsx`, `WatchlistTab.tsx`, `ActivityLogTab.tsx`, `SettingsTab.tsx`)

## Build & Package

```sh
npm install --legacy-peer-deps
npm run lint:types
npm run build
```

To generate a repository index or serve locally for Revenge on Android:

```sh
npm run generate-index -- --dist build/dist --base-url http://127.0.0.1:8080
npm run serve -- --base-url http://127.0.0.1:8080
```
