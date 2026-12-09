# LINE Trim for Loon

A Loon plugin that edits LINE's server-delivered config so the app hides:

1. The Home tab feed
2. The News tab
3. Agent i (Yahoo! AI agent) entry points
4. Everything in the Wallet tab except mini app favorites and recently used (MyMini)

It rewrites two binary Thrift (compact protocol) replies from `legy-jp.line-apps.com`:

- `/S4` `getConfigurations`: flips the feature flags
- `/WALLET4` `getModuleLayoutV3`: keeps only the `MyMini2` module

Every other method passes through untouched, and any decode error falls back to the original response.

## Install

1. Add the plugin in Loon from `https://raw.githubusercontent.com/clementw/line-trim/main/LINE_trim.plugin`.
2. MITM for `legy-jp.line-apps.com` is required.
3. Force-quit and reopen LINE (a relaunch or two may be needed because LINE caches its config).

To change what's hidden, edit `CONFIG_SET`, `CONFIG_JSON` or `WALLET_KEEP` at the top of `line_trim.js`.

Requires Loon 3.5.1 (build 983) or later for the Script v2 declaration. Built against LINE iOS 26.19.0. Flag names can change between LINE versions.
