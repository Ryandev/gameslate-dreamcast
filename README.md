# mabelguide-dreamcast

A [Mabel](https://www.npmjs.com/package/@mabelguide/sdk) plugin for Dreamcast games, read in
RetroArch's Flycast core: Sonic Adventure (US) first.

```bash
yarn install     # `init` made this a git repository with its files staged and the hook on;
                 # in a fresh clone, install points git at .githooks: a commit runs the check
yarn run check   # typecheck, lint caps, tests (in the core's own sandbox), build, validate, support
yarn check-and-commit -m "feat(game): what changed" <path>...   # the check, then a commit of only those paths
yarn audit:deps  # known advisories and licences of every locked package (needs the network; CI runs it)
```

`plugin/live.ts` lists the games; each has its folder (`plugin/sonic-adventure/`) with its
addresses, decoder, pack, tests and README. Agents start at `AGENTS.md`: the skills in
`.claude/skills/` are the how-to, `.claude/rules/` the rules they cite, and
`.claude/commands/review.md` the review every release gets.

## Support matrix

What each game gets, from its `plugin/<game>/README.md` (or `plugin/README.md` in a plugin of one
game). `yarn support` checks every one against the built code and fails when this table is out of
date; `yarn mabel-plugin support plugin --built dist/dreamcast --write` rewrites it.

<!-- mabel:support-table:start -->

| Game | Builds | Map & Layers | Camera | Live on Map | Pins & Wayfind | Inventory & Missions | Ref & AI |
|---|---|---|---|---|---|---|---|
| [Sonic Adventure](plugin/sonic-adventure/README.md) | `MK-51000.V1.005` (shared saves) | 2D surfaces · multi-floor | pan/zoom, 2D rotate | player (heading+room), enemies (tokens) | exits, items, POIs, auto-hide, wayfind, notes | items (partial)+game icons; missions (main+side+collectibles) | ref (6), chips, wayfind UI |

<!-- mabel:support-table:end -->

## Themes

Each game's look comes from four seed colours sampled from its own screens (`themeFromSeeds` in
`@mabelguide/sdk`). `plugin/theme.test.ts` holds every game's text to 4.5:1, its base dark, its
accent out of the done green, and every two games apart.

## Maps and assets from the player's files

Nothing derived from a game is committed: maps, icons and text are built on the player's PC by
`plugin/assets.ts`, from their own files, when they press Build in Mabel's settings (the cog).
What may be committed is in `.claude/rules/data-licensing.md`. Code ported from another project
is named in `THIRD_PARTY_NOTICES.md`.

## Tests against your own files

Tests that need a game's files (a ROM, an executable, snapshots) run only when their variable is
set, and the normal check skips them. `.env.local.example` lists every variable the repo reads:
copy it to `.env.local` (git-ignored) and fill in your paths.

## Verify routes

`verify/` holds routes that run the game to a known moment and check what Mabel reports
(`mabel-plugin verify verify/<route>.json`); `verify/README.md` describes the files.

## Release

Bump the version in `package.json` and `plugin/manifest.json`, then push a `vX.Y.Z` tag. The release
workflow runs the whole check, then uploads `dreamcast-X.Y.Z.zip`, its `.sha256` and `manifest.json`.
Players add the plugin in Mabel's settings (the cog, "Add plugin") with
`https://github.com/<owner>/mabelguide-dreamcast/releases/latest/download/manifest.json`, and Mabel
checks that URL for updates.

## Licence

This plugin is free software under the GNU General Public License, version 3 or later (`LICENSE`).
Releases up to 0.3.2 stay under the MIT licence they came with. Mabel itself is under the same
licence, with an added permission that lets a plugin carry any licence
([PLUGIN-EXCEPTION.md](https://github.com/mabelguide/mabelguide/blob/main/PLUGIN-EXCEPTION.md)).

## Disclaimer

Mabel is an unofficial, free, open source project. It is not made, endorsed or sponsored by, or
affiliated with, any game's publisher or developer, or any console maker. Game and console names
are trademarks of their owners and are used only to say what Mabel works with. This repository
contains no games, ROMs, or artwork or audio copied from them: maps and pictures are built on your
own PC from your own copy of the game.

If you hold rights in something you think this repository contains, please
[open an issue](https://github.com/mabelguide/mabelguide-dreamcast/issues/new) saying what and where, and
it will be looked at promptly.
