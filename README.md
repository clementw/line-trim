# LINE Trim for Loon

A Loon plugin that edits LINE's server-delivered config so the app hides:

1. The Home tab feed
2. The News tab
3. Agent i (Yahoo! AI agent) entry points
4. Everything in the Wallet tab except mini app favorites and recently used (MyMini)
5. AI Friends entry points, the Chat top banner, Album ads and Calendar ads

It edits these replies from `legy-jp.line-apps.com`

- `/S4` `getConfigurations`: flips the feature flags
- `/WALLET4` `getModuleLayoutV3`: keeps only the `MyMini2` module
- `GetModulesByPageId` and `GetModulesByCursor` filter Home feed cards, their layout module and breaking news in single uncompressed gRPC frames. The Home pagination cursor is removed to stop further feed loading. Other modules such as safety checks pass through.
- `/ext/lgfp/lad/v2` clears ads only for known Album placements.

Every other method passes through untouched, and any decode error falls back to the original response.

## Install

1. Install [Loon](https://apps.apple.com/app/id1373567447) from the App Store.
2. Open Loon’s settings and enable **MITM**. Follow Loon’s prompts to generate and install its root certificate if needed.
3. On iOS, go to **Settings → General → About → Certificate Trust Settings**. Under **Enable Full Trust for Root Certificates**, turn on the switch for the certificate you just installed from Loon and confirm. This allows Loon to inspect HTTPS traffic for configured hosts.
4. Add the plugin in Loon from `https://raw.githubusercontent.com/clementw/line-trim/main/LINE_trim.plugin`.
5. Confirm that MITM covers `legy-jp.line-apps.com`.
6. Force-quit and reopen LINE (a relaunch or two may be needed because LINE caches its config).

## Settings

Browse the [configuration reference](CONFIGURATIONS.md) for all 1,388 observed LINE keys, plugin defaults and 50 overrides grouped by switch.

Each part has its own switch in Loon's plugin settings (all on by default):

| Switch | Effect |
|---|---|
| Hide Home tab feed | Filters Home feed modules and disables feed flags. Switch it off if the Home tab breaks. |
| Hide News tab | Removes the News tab and its search-bar rolling keywords |
| Disable Agent i | Removes Agent i entry points (chat search bar, mentions, Shopping header, LINE AI search entry) |
| Disable AI Friends | Disables the AI character button, v2, Moments and migration popup independently of Agent i |
| Hide Chat top banner | Disables Talk Head and Smart Channel display settings. May also hide non-ad announcements. |
| Hide Album ads | Disables both Album ad flags and clears list and end banner ads |
| Hide Calendar ads | Turns off the Calendar ad flag |
| Trim Wallet tab | Keeps only mini app favorites and recently used |
| Record log page | Off by default. Records each LINE launch on the phone for the log page below |
| Log level | `info` logs edit counts; `debug` also lists each changed key and any unhandled Thrift method; `error` and `off` are quieter |

The plugin also blocks `da.flvcdn.net` for ad media across placements. This domain rule stays active even when individual switches are off. Cached ads may remain visible. The plugin leaves shared Home, news, AI media and Calendar API hosts accessible.

## Log page

Turn on **Record log page**, reopen LINE, then run the **Open LINE Trim log** button in the plugin and tap the notification (or open http://line-trim.invalid/ in Safari). The script generates the page on the phone; `line-trim.invalid` is not a real website.

<img src="assets/log-page-preview.png" alt="Log page with records, missing keys and other methods" width="260">

- **Records:** each `getConfigurations` / `getModuleLayoutV3` / `GetModulesByPageId` / `GetModulesByCursor` / `AlbumAds` run with its outcome, edit count, body sizes, LINE version and which switches were on (last 20 shown, up to 200 kept).
- **Missing keys:** keys line-trim edits that the latest config no longer contains, a sign LINE renamed them in an update.
- **Other methods seen:** a count of other Thrift methods (`noop`, `sync`, …) passing through.
- **Export** downloads `line-trim.log` (one JSON object per line); **Clear** empties the records.
- Records stay in Loon's storage on the phone and are re-filtered through an allowlist on every read and write: no bodies, config values, tokens or account IDs. Turning the switch off clears them.

After changing a switch, force-quit and reopen LINE. The exact keys for each switch are in `GROUPS` at the top of `line_trim.js`.

Requires Loon 3.5.1 (build 983) or later for the Script v2 declaration. Built against LINE iOS 26.19.0. Flag names can change between LINE versions.
