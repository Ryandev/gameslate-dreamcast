# Sonic Adventure

<!-- mabel:game-support:start -->

| Game | Builds | Map & Layers | Camera | Live on Map | Pins & Wayfind | Inventory & Missions | Ref & AI |
|---|---|---|---|---|---|---|---|
| [Sonic Adventure](README.md) | `MK-51000.V1.005` (shared saves) | 2D surfaces · multi-floor | pan/zoom, 2D rotate | player (heading+room), enemies (tokens) | exits, items, POIs, auto-hide, wayfind, notes | items (partial)+game icons; missions (main+side+collectibles) | ref (6), chips, wayfind UI |

**3 stars: 63%**

Map 18 of 32, Items 3 of 7, Missions 3 of 7, Manual 12 of 14, Chat 2 of 3

Not in this game: Equipment (Nothing is put on or taken off: an upgrade works from the moment you have it); Level and experience (The game has no levels to gain); Optional bosses (Every boss is part of a story, and none can be skipped)

<!-- mabel:game-support:end -->

## Builds & Asset Extraction

The US disc, `MK-51000.V1.005` (IP.BIN's product number and version), run in RetroArch's Flycast
core from a `.gdi`. Its pin, over its data tracks:
sha1 `965dc5def50f6b8c6e9776c292c1a13a0947c403`, from `mabel drive sha1` on the PC, 2026-12-14.
Other regions and versions are refused.

The addresses come from reshaped/sonic-adventure at `34f90f76` (the US build's `symbols.txt`, the
types and enums in its headers; facts only, no code ported). Its target `1ST_READ.BIN` sha256
(`45bc5d3c…f0367a`) matches the boot file read from the maintainer's disc on the PC
(2026-12-14), but no build was recorded, so the addresses are leads, each confirmed on the game's
screen before its value ships (Verification). Almar's Guides' CodeBreaker codes for the US disc
were a second lead for the lives, rings and time.

The maps are built on the player's PC from their own disc (the cog's build, `plugin/assets.ts`):
the `.gdi` and its track files, in one of the manifest's folders (Limitations says which), read
in the core's sandbox. From the disc's ISO 9660 file system it reads `1ST_READ.BIN` (the boot
file, whose `world_lands` table at 0x8C19E9FC names each stage's and act's land table) and the
stage's module (`SONICADV/STG01.PRS` and so on, PRS-packed, unpacked by `dreamcast/prs.ts`,
derived from the decomp's MIT-licensed prskit), loaded where the decomp's `splits.txt` puts it.
Each land table's entries are Ninja models (`dreamcast/ninja.ts`: `NJS_OBJECT`, `NJS_MODEL`,
`NJS_MESHSET`, from the decomp's headers; the order a node turns in and how a strip is read are
facts from its `njRotateY.c` and `collision/polygon.c`, no code taken). Nothing
read from the disc is committed. About 26 s for all 33 maps on the PC before the floors,
which about double the build's work (not timed on the PC yet).

Decomp search (2026-12-14): reshaped/sonic-adventure decompiles Sonic Adventure (JP, US, EU) and
its US target hashes match the maintainer's disc; this pack reads its addresses.

## Map

Every place with land has a map, built from the disc (`status: partial`): the 13 action
stages, the bosses, the adventure fields (Station Square, Mystic Ruins, the Egg Carrier
outside and inside, the Past), the mini-games but Sky Chase (whose land is the sky), and the
Chao gardens and race. A layer for each act ("Act 1") or field area ("Area 2"; the Egg Carrier's
"Outside, area 1" and "Inside, area 1"): 85 acts in 33 maps. An act whose land is another's is
that layer's room too (Station Square's three stage numbers share their six areas; Sand Hill's
two acts one land).

The drawing is the ground the player can stand on, seen from above: the land entries the game
collides with (`WORLD_SOLID`) and the ground the act's objects place (below), their triangles
whose front faces up (a ceiling faces down, and isn't drawn), the highest floor at each spot
of a 400-cell grid along the act's longer side, in four shades of slate by height (by rank, so
one deep pit doesn't flatten the rest), with water (entries flagged water and not solid) under
it in deep blue.

**Floors.** An indoor act whose floors stack has a layer a floor instead ("Act 1, 2F" and "Act 1,
1F", from its lowest; the picker lists the top one first): Hot Shelter's three acts, Casinopolis's
first three, Final Egg's second and third, the Egg Carrier's outside areas 1, 2, 3 and 6 and
inside areas 1, 2, 5 and 6, Twinkle Park's castle, Ice Cap's cave and Big's act, E-101 Beta's
room, Station Square's station and the Final Egg base in Mystic Ruins (`tools/floors.ts`,
`SA_FLOOR_ACTS`). The Map follows the player up and down by their height. The floor shown is in
light slate with its walls as white lines (`tools/walls.ts`: the walls the game collides with that
rise from it), the floors below it dark, and those above only a thin outline where nothing is
under them. A pin is on the floor of the ground under it. Where one floor ends and the next starts
is found in the act's own ground at the build: the height that parts the most stacked ground while
cutting through the least. An act that climbs in the open (Speed Highway, Windy Valley, Sky Deck)
is one drawing.

**Drawn from the game's own ground.** The build also paints each map from straight above with the game's own
ground textures (`tools/drawn/`): the app's Render map, which the Map opens on, with the Outline above still there to pick. The picture is
the same layer in the same frame, so the pins, the arrow and your notes stand where they do on the Outline, and no
line is painted into it. It shows the Outline's ground and water and at most 10 world units past their edge; a roof
more than 14 units over the ground is cut away, and one that is solid (nothing the player uses or collects on it, over
a room with a pin: `tools/drawn/roofs.ts`) is painted only past that room; the ground above a floor isn't in its picture, and the floors below are
darker. The ground is lit as the game lights it: a point takes its colour from the act's light palette
(`SONICADV/PL_<stage><act>B.BIN`) by how its normal lies to the act's light (`SL_…`), not from its material (facts
from the decomp's `src/draw/model.src` and `save/card.c`). Station Square and Mystic Ruins are drawn by day. Then a
floor that is dark on the whole is raised and its bright spots held back, so the pins read on it. Where the land
draws nothing (ground an object places, whose own textures aren't read) or only black, the ground is a plain colour. A
map with nothing drawn on more than half its ground keeps only the Outline: Sky Deck's first act, Chaos 0, 2 and 4, and
Perfect Chaos. The 127 pictures take 14 MB; the whole build took 8 minutes on
the dev machine (2026-12-27; 14 on a busy one), the pictures after every Outline.

**Shaded by height.** The ground at the player's height is always the same mid grey, higher ground
is lighter and lower ground darker, and the map shifts as they climb or drop; where roads cross, the
one nearest their height is on top. The build hands the app the ground's own triangles and the walls
with their heights (`tools/heights.ts`); the grey stops changing 900 units away. An act in the open
shows as walls only those the game draws (`LAND_DRAWN`), not the unseen barriers round a stage. On a
floor, the ground above it is left out of the heights and stays an outline. A device that can't
shade shows the flat drawing described above, whose open acts have no walls. Maps built before this
must be rebuilt from the cog.

Some ground isn't in an act's land: an object places it, from the act's set files or its code, and
gives it to the game's collision (`world_add`). The map draws it where it stands at rest
(`tools/placed.ts`): Emerald Coast's piers and the first act's floating bridge
(`stg01/pier.c`, `bridge.c`), Sky Deck's walkways, towers and the sections of its second act's deck (`stg06/`),
Final Egg's conveyor belts, lifts, swaying islands and the tubes you spin through (`stg10/`), Hot
Shelter's turntable, lifts, bridge, islands, breaking floors and the gears that carry you over a
gap (`stg12/`), Perfect Chaos's roads and buildings (`b_chaos7/road.c`, `building.c`), Lost World's turning wheels,
stones over the water and steps in the snake's chamber (`stg07/`), Casinopolis's gears and heap of gold,
which is drawn full, as Knuckles finds it: Sonic's rises with the rings he pays in (`stg09/`), the lifts of Station Square (`adv00/`), the bridge inside the Egg Carrier (`adv0130/`), Mystic
Ruins' way over to Ice Cap and its pyramid (`adv02/`), Emerald
Coast's floats, rocks, beach huts and ramps, Windy Valley's rope bridges, platforms and
walkways
(`stg02/`), the Twinkle Park castle's floating platforms and turning roofs (`stg03/`), Speed
Highway's sinking, standing and flying platforms (`stg04/`), Red Mountain's rope bridges, rubble, scaffolds, fans, lava rafts and
the pillars that topple into a way across (`stg05/`), and Ice Cap's bridge, snow mounds and the
ways joining its first acts (`stg08/`). What the
player or the boss breaks stays on the map, and what moves is drawn where it starts. Left out: the
block in Sky Deck's trench that only Tails' stage has (it would cover the others' path), Hot
Shelter's cargo train, pushed stairs and computers, the trapdoors under Amy's corridor in Twinkle
Park (those level with its floor are drawn), Speed Highway's turning lifts, cranes, escalators and road rafts,
Lost World's gravity panels (walls) and the snake, Casinopolis's lion, turning tubes and vents, Sand Hill's
pillars and rocks (things to steer round), the trains, the Egg Carrier's deck lifts, mast and the pier that's
there only once it has sunk, Emerald Coast's bobbing rocks, Red Mountain's poles and rockers, and Ice Cap's loose rocks, jump ramps and the lids that break off its water. Sonic's set files for Hot Shelter, which he
never plays, are leftovers: no ground is drawn from them.

The player (player 1, `player_work[0]`'s position and `ang.y`) is drawn on the act's layer,
facing where they face, while the game has a player in an act with land; not in an attract demo,
the menus or a load.

The pins come from what each act places: its set files on the disc (`SETssaaC.BIN`, one per
character, read where the decomp's `loader.c` names them) and the act's object list in the
module, each kind known by its step's address in the decomp's US symbols (`tools/sets.ts`,
`tools/pins.ts`). In the map's options, each with its own switch:

- **Field emblems**: the adventure fields' emblems, each hidden once taken: its bit in the played
  save's emblems (`emblem_step`'s number, the field's first plus the pickup's `scl.x`).
- **Upgrades**: each character's upgrades and Big's lures where the game places them, shown only
  to the character they're for (the game shows them to no other), each hidden once taken: the
  event flag `level_item.c` sets.
- **Goals**: where a stage ends for the character played, where the disc places it: the animal
  capsule, the Chaos Emerald or the spot that ends it, Amy's balloon, where Big's Froggy starts, and
  E-102's Froggy in Emerald Coast. Two capsules no one can reach (the first acts of Speed Highway
  and Final Egg) are left out.
- **Checkpoints**.
- **Item boxes** (off until picked in the filter): each named by what it holds, on the ground
  or floating. They come back, so they stay.
- **Emerald shard spots** (off until picked: they're most of the hunt), in Knuckles' stages: every
  place a Master Emerald shard can be, more than there are shards.
- **Entrances & warps** (the app's own switch): the ways out of each field, named by where they
  lead ("To Ice Cap", "To area 5"), each shown to the characters it takes
  (`tools/exits.ts`, from each field's `scene_change.c` and its trains, winds, carts and lifts).
- **Enemies** (the app's own switch): each enemy Ref names, where the act places it, drawn with its
  picture; its card says what Ref's does. The game keeps no record of one beaten, so they stay.

A spot one character's file places and another's doesn't is hidden while the other is played;
the character comes from the state's variant. In the last story the game reads the act's own set
file (`SETssaaL.BIN`) whatever the character, and Sonic's where the act has none (`loader.c`'s
`loader_read_set`, while `last_story` is set): an act with one (Station Square's and Mystic
Ruins' areas, on the US disc) shows the last story that file's pins and no other's, by the
`last_story` read (Caveats). On the disc's copies, read once, those files pin the same
emblems, upgrades and item boxes as Sonic's.

## Vitals, Inventory, Missions & Reference

Read live in a stage: the stage or field, the act (in an action stage or a mini-game), the
character played, the rings, the lives, and the HUD's clock (as a time, where the game runs one:
not in an adventure field or a Chao garden, Sky Chase, or for Big) or its score, which the HUD
draws in the clock's place on a board run (Sand Hill, Ice Cap's snowboard act) picked from the
Trial menu's Mini Game. Elsewhere the game keeps the score for the results screen alone, so the
app shows none.
Outside a stage (the logo, the title and its attract demos, the menus, a movie) the place is
Menus and nothing of a stage shows; the logo, the title and the demos read as the title, the
menus over it (mode select on) as the menus. The AI is told the place and act, the character, the
rings, the lives and the score where the HUD draws one; and, from the played save, the emblem
count, the played character's next emblem in this stage and what it asks, as Missions words its
step (the A step with its target time once the cog's build has run), or how many of a field's emblems are left.

### Feature checks

| Feature | Where | State |
|---|---|---|
| Stage and act | the location, all tabs; the Act counter | read live |
| Character | the location's variant, for the AI (a number with no character: "character #8") | read live |
| Rings, lives, time | the Stage counters; Rings with the HUD's ring, Lives with the face the HUD draws for the character played | read live; pictures built locally |
| Boss health | the Stage counters, first, while the game shows a boss's health bar: the units left out of the full bar's | read live, untested |
| Boss | the Map tab, while the game shows its bar: a dot where the boss is, and its name and health along the top | read live, untested |
| Score | the Stage counters, on a board run (Sand Hill; Ice Cap's third act in a trial) while the Trial menu's last pick is Mini Game | read live |
| Map | the Map tab, a layer per act or area, or per floor of an indoor act whose floors stack, built by the cog's build from the disc | built locally |
| Painted map | the Map tab, Render beside Outline and Hybrid: the ground in the game's own textures, for every map but five | built locally, untested in play |
| Player on the map | the Map tab: the player's marker and its facing, on the act's layer | read live |
| Emblem pins | the Map tab, Field emblems in the filter: the fields' emblems, gone once taken | built locally, taken read live |
| Upgrade pins | the Map tab, Upgrades: the played character's upgrades and Big's lures, gone once taken | built locally, taken read live |
| Item box pins | the Map tab, Item boxes (off at first): each box, named by what it holds | built locally |
| Ways out | the Map tab, Entrances & warps: a field's ways to the stages, the other fields and its own areas, for the character played | built locally, untested in play |
| Goals and checkpoints | the Map tab, Goals and Checkpoints: the capsule, the balloon, where Froggy starts, and each checkpoint | built locally, untested in play |
| Emerald shard spots | the Map tab, Emerald shard spots (off at first), as Knuckles: every place a shard can be | built locally, untested in play |
| Enemy pins | the Map tab, Enemies: each enemy where the act places it, with its picture | built locally, untested in play |
| Emblems | Inventory's Progress: the Emblems counter, out of 130; a tap opens every emblem, by group (each character's stages, Mini-games, Chao Race, Stories, Fields) | read live |
| Characters | Inventory's Characters: each character with the HUD's face for them, held once playable | read live; pictures built locally |
| Upgrades | Inventory's Upgrades: each upgrade's picture, held once taken; the Emblems counter's picture is the emblem | read live; pictures built locally |
| Stories | Missions, Stories: each character's story, open once they're playable, its stages in the order the story plays them, ticked as cleared (the bosses left out), done when it ends; The last story once all six have ended | read live |
| Next | Missions' Next step: where the story being played sends the player, with how to get there in our own words, from the game's own record of how far each story has been told; the other stories' steps stay out of it, and a finished story says what is left | read live, matched to shared saves; walked by no run (Caveats) |
| Stage emblems | Missions, each character's emblems: a mission per action stage, in the order the game's Emblem Results page lists them, its C, B and A emblems as steps, each with what it asks | read live |
| A target times | Missions, each character's emblems: the stage mission's A step gives the A emblem's time ("A: Clear it in under m:ss."; E-102's the time to have left) for Sonic, Knuckles, Amy and E-102, once the cog's build has read it from the disc | built locally |
| Enemies | Ref, Enemies: each enemy the stages place, its picture, its card's Where (the places it turns up) and Tip, with a chip for each action stage the player has reached; named at the Everything spoiler level (the game keeps no record of enemies met) | built locally |
| Bosses | Ref, Bosses: each boss's picture, Where (the place, and whose story fights it) and a tip; named once the save records it beaten in any story that has it (its stage's clear flag; Gamma's three brothers by their action stage's), else only at the Everything spoiler level | flags read live; pictures built locally |
| Manual | Ref: Backstory, People and How to Play (each character's moves with the buttons, rings and lives, item boxes, the fields and stages, upgrades, emblems, the mini-games, the Chao, saving), shown from the start | in the pack |
| The Story So Far | Ref: each character's story in parts, in the order it plays; a part opens once the character is playable and its story has cleared the stages up to it (the same flags as Missions' Stories), "?" until then at the middle spoiler level | read live |
| Chat chips | Chat: "Next emblem here?" in play, and "What does <character> need here?" for the one played | read live |

### Untracked

None: every group the decoder reads ships (`evidence.ts`).

## Caveats

What ships with a known gap, in a line or two each. [Limitations](#limitations) has the detail.

- **Pictures need the cog's build:** the ring, the faces, the upgrades, the emblem, the enemies and the
  bosses come from your disc; until the build has run, their places show words. After an update that adds
  some, run it again: the Map says when your maps are older than the plugin, Inventory doesn't.
- **The newer pins (untested):** ways out, goals, checkpoints, shard spots and enemies come from the
  disc and haven't been checked beside the game. "It opens during the story" on a way out means
  just that: the map can't say whether it's open yet.
- **The title screen** reads as the menus for a moment (about a fifth of a second) each time it
  comes up, from the opening movie or a demo, while the game loads the menus that draw it.
- **Sand Hill in the story (untested):** it shows the score, not the clock, when the Trial menu's
  last pick was Mini Game. That's the decomp's rule; no run has been there.
- **Cart rides and Big:** a cart ride (Twinkle Park, Twinkle Circuit) shows the time and lives, and
  Big shows his lives, though the HUD draws none there.
- **Boss health (untested):** Boss health should follow the game's own bar in each boss fight and in
  Sky Chase Act 2, and go when the bar does. No screen has shown it beside the bar yet. On the Map (not in
  Sky Chase, which has none) the boss's name and health should come with that bar, with a dot where the boss is;
  the Map counts E-105 Zeta's half units as whole ones.
- **Can be wrong:** the boss's dot is the point the game places its model at, and some motions carry the
  model away from it: the Egg Walker's dot waits while it takes a stride (about 40 units), then hops
  after it, and the Egg Hornet's stays put while it loops round (about 2 seconds).
- **Bosses in Ref:** a boss is named once the save records it beaten. In the shared saves the bosses named
  are the ones each story has passed; the fight itself hasn't been watched.
- **Next's directions (untested):** which step is Next was checked against 28 shared saves and the game's
  scripts, and in ten of the saves' stories loaded on the PC; no run has walked the way a step gives.
- **The clock** can read a second off for one poll.
- **An act without floors shows its top ground only** on a device that can't shade the map by
  height: a path under another (a loop, a tunnel) is hidden by the one above it. Shaded, the one
  nearest the player's height shows.
- **The painted map is the land's own ground:** a platform an object places is plain grey-brown on it, a few rooms are one
  colour because the game lights them so (Hot Shelter's first act green, Chaos 6 purple, the Past's last area
  red), and near-black ground stays dark (the top floor of Hot Shelter's third act).
- **Where paths cross on one floor, the painted map shows the higher:** a roof with nothing on it for the
  player to use or collect gives way to the room under it, and to any lower ground there, but where such things stand on
  both, or every room is far below, the higher hides the lower. Hot Shelter Act 3's
  third floor is the worst, its rooms one above another; then Sky Deck Act 3, Lost World Act 2, and the climbs of Red
  Mountain and Speed Highway. The pins still show there, and so does the lower ground on the Outline of a device that shades by height.
- **A slope between two floors** changes the Map's floor part way along it, and a high jump or a
  flight can show the floor above until the player comes down.
- **Ground an object places** is drawn for the action stages the Map section lists and Perfect
  Chaos and the fields; Speed Highway's lifts, cranes and escalators, the trains and the Egg Carrier's deck
  lifts can still show a gap where the way crosses an object. A lift, a gear, a raft or an island is
  drawn where it starts, not where it is now, and Red Mountain's pillars as they lie once toppled.
- **Tails, Knuckles and Gamma flying or climbing** show where they are, over whatever floor is
  below.
- **Upgrades taken (untested):** an upgrade's or lure's pin goes once its event flag is set. The
  flags read as the shared saves suggest, but no screen has shown a pin's upgrade taken.
- **Not every upgrade has a pin:** Amy's two and a lure no act places aren't in any act's set
  file, so they have no pin; the stages' own emblems (the A, B and C missions) aren't pins.
- **Stories and emblems, confirmed on screen:** both shared saves' Emblem Results pages and story
  select matched the plugin's reads on the gaming PC (2026-12-20, Verification); the game's story
  percentage isn't shown, as it doesn't follow the stages cleared.
- **The Story So Far stops short:** it tells each story up to its last stage, never a boss fight's
  outcome, an ending, the visions or the last story; in the menus and the demos no part shows,
  as no save is read there.
- **Item boxes** stay on the map after they're opened: the game keeps no record of them.
- **The last story:** in Station Square and Mystic Ruins the map's pins come from the last story's own
  set files while the game says the last story is playing (`last_story`). That read held on a shared
  save's last story in Station Square; Mystic Ruins hasn't been seen in it.

## What is missing, most useful first

What would help a player most, in that order. Nothing here is begun.

1. The next step's place marked on the Map, with the steps already told and their areas known.
2. A boss's tip on its card on the Map, as Ref already has it.
3. Each story's boss fights in its list, without giving a name away.
4. What each upgrade does, when you tap it.
5. The keys and stones of the story among what you carry.
6. The marks of a stage's enemies and item boxes going once they're beaten or broken.

## Limitations

- **Not shown:** the score off a board mini game, where the HUD draws none (the results
  screen's tally isn't read).
- **Not shown:** pictures before the cog's build has run (Rings, Lives, Characters, Upgrades and
  Ref's Enemies and Bosses show words); one for Time, Score or Boss health, which the HUD labels with words; a face on Lives while the character played is a number the game has no character for
  (plain Lives, as no face is known). The pictures are the HUD's own (`tools/icons.ts`): the ring
  `field_label_sprite` draws (the TIME and ring label's lower part) and the head `hud_sprite`
  draws for each character, cut from `SONICADV/CON_REGULAR_E.PRS` (the PVM every language but
  Japanese loads) as each sprite's texture animation says. Dr. Eggman's and Tikal's heads on the
  disc are Sonic's picture (no screen has shown either played). The upgrades, the emblem, the enemies and the bosses are drawn from the models the game
  draws (`tools/pictures.ts`, `dreamcast/still.ts`), each in its resting pose under one plain light, so a
  picture isn't the game's own lighting or animation; the Ancient Light, which has no model, is its glow;
  Boa-Boa is its head alone, and Leon has no tail (the game builds both a piece at a time). The
  PVR reader takes 16-bit textures, square (plain, with mipmaps or VQ) or rectangular; palettes
  throw (none is needed yet). Chaos and the machines are drawn as they stand at the start of a move, without
  the water, the smoke or the parts the code adds as it fights; Perfect Chaos is without its whirlpool.
- **Not shown:** in Ref, enemies the guides don't agree on a name for (the flier that sends a
  grabber in Final Egg and Hot Shelter, Final Egg's walking robots that burst), the fights between two of the heroes, and enemies the code makes rather than the set files place; which enemies you've met (the game keeps no record).
- **Not shown:** the Chao; the A target time before the cog's build has
  run (the A step says "the stage's target time"; a build by 0.2.11 or 0.2.12 put the time in
  the mission's title, where it stays until the cog's build runs again), and in the Emblems
  checklist's Where lines (a build can label a mission or a step, not a Where line yet);
  the Chao Race's and the mini-games' goals (their emblems are listed, by name only); the
  bosses among a story's steps (their names would tell what's ahead, and a step can't be held
  back on its own). On
  the map: walls, in an act without floors; the ground objects place that the Map section leaves out (Speed Highway's lifts, cranes and escalators, the
  trains, the Egg Carrier's deck lifts, Casinopolis's lion), and where a moving one is now (lifts, gears, rafts);
  pins for rings (too many to help, and the game keeps no record of one taken), springs, dash panels
  and switches (part of the way, not something to find), Tikal's hint orbs, a story's key items (placed for one
  moment of it), and people (they move as the story does); the end of an act that only leads to the next; a checkpoint's tick (no read for it yet); the ways out that aren't placed where
  they stand or come and go with the story (the Egg Carrier's monorail and inside lift, the boat, the rafts,
  the hotel's lookout elevator);
  the upgrades given rather than placed (Amy's) and a lure no act places;
  the lower of two paths at one spot in an act without floors (the drawing is the highest ground,
  so a path under another, a tunnel or a loop's inside is hidden); the second player (Tails' AI).
- **Not shown:** a map, when the build can't find the disc: it finds it only as a `.gdi` with its track files
  beside it, in one of the manifest's folders (ChimeraOS's `~/.local/share/chimera/content/dreamcast`,
  `~/ROMs/dc` and the like) or one folder down, whatever ordinary name the folder has (`Sonic Adventure`, `Sonic Adventure (USA)`).
  Another game's disc there that can't be read is passed over; with no Sonic disc found, the build says which couldn't and why.
- **Not shown:** the mini-games’ buttons are listed but not drawn on the pad: each mini-game has its own, and the pad would show them among every character’s moves.
- **Can be wrong:** the title screen reads as the menus for one poll as it comes up: the game
  loads the menus' module in `GAME_MODE_MENU` before their card screen (the title) is set, and
  the pack doesn't read `menu_entrance`, which says the menus will open at it; the last
  story's pins in Station Square and Mystic Ruins, which follow `last_story` (a misread would
  show another story's pins there); Sand Hill in the story shows the score, not the clock, when the Trial menu's last
  pick was Mini Game (the HUD's rule in the decomp, `hud.c`'s `hud_draw_timer`; no run has been
  to the story's Sand Hill yet); the HUD's hundredths come from its frame count (frames × 1000 / 60 ms); a cart ride
  (Twinkle Park, Twinkle Circuit) shows the time and lives though the HUD draws neither there,
  and Big's lives show though his HUD draws none; a read
  that falls mid-frame can show the clock a second off for one poll (the seqlock spans frames,
  not the game's own writes within one).
- **Not supported:** the Japanese and European discs, the International and Limited editions,
  Sonic Adventure DX; a `.cdi` or `.chd` image (the core reads only `.gdi`).

## Verification

- **Shared saves through every story (2026-12-28, `MK-51000.V1.005`).** 28 memory card files named
  `SONICADV_INT` from the public collection at <https://bucanero.github.io/dreamcast-saves/sonic/>, kept in
  the scratchpad, never committed:
  - Offline: each file's own checksum held. Each story's record (`struct story_record`) was read from
    every file, and each open story's Next read beside the place its record was saved at: every one leads on from there. Missions' story steps
    were ticked in order, none skipped. No story marked ended gave a step of its own.
  - On the PC, ten of their stories loaded by a boot recipe (`verify/sonic-adventure-story-*.steps`), a RAM dump and
    screenshots each: `v39183` File 2 as Knuckles (16 emblems, 80%) and Sonic (85%); `00001723` File 2 as Tails (24, 85%)
    and E-102 (30%); `00002972` File 1 as Amy (46, 80%); `00000233` File 1 as Tails (37, 70%) and Big;
    `00001313` File 1 as Super Sonic (130, the last story); `v26844` File 2 as Amy (31, 0%); `00003033`
    File 1 as Sonic, every story finished (60). In each the place, the character and the emblem count matched the
    file page and the screen, and Next fitted what the story's summary or scene said, where one showed. `last_story` read 1 in the last story and 0 in the other nine.
  - The addresses: `story_records` (0x8C799B20) and `player_record` (0x8C754BF0), from the decomp's US
    symbols; `player_record` pointed at the played character's record in all ten dumps.
  - Bosses in Ref: in each dump the bosses named were those the stories had passed (Egg Viper held back in
    `v39183`, whose Sonic stands just before Final Egg; Chaos 2 only where Knuckles had met it).
  - The app's pages were looked at from five of these states, and from the menus, on a phone and an iPad.
- **Attract demos on the gaming PC (2026-12-14, `MK-51000.V1.005`), `verification: attract_only`.**
  `gs-game headless "Sonic Adventure"`, no input, 75 snapshots 3 to 5 s apart over 5.5 minutes
  (`~/.cache/mabel-dev/runs/dc-attract-1` on the PC: each a 16 MiB RAM dump read through
  Flycast's memory object and a screenshot). The core's launch log named the build and found
  RAM holding the disc's IP.BIN, which was still whole in the last snapshot. Read from the dumps:
  - the opening movie (`game_mode` 8), then the title (11, its press-Start prompt).
  - a demo (`demo_playing` 1) in the Egg Carrier (stage 29, act 2, the HUD hidden, an event):
    Sonic facing a robot in its hangar; then Speed Highway (stage 4, act 0, Sonic, character 0):
    the city at night, the HUD's time going 00:03 → 00:36 and the rings 9, 19, 36, 42, 64 with
    the reads at 3, 7, 12, 19, 36 s and 9, 19, 36, 42, 64 rings; lives 4 beside "04".
  - the logo (1) and the title again, then a demo in Mystic Ruins (33, Tails' workshop and the
    runway on screen), then Ice Cap's third act (stage 8, act 2, Tails, character 2, on his
    board): the time 00:04 → 00:40 and the rings 0, 1, 14, 18 with the reads.
- Shipped from it: the phase, the place and act (Egg Carrier, Speed Highway, Mystic Ruins, Ice
  Cap, each in 3 or more snapshots, the game moving between them), the character (Sonic, then
  Tails), the rings and the time (each in 8 or more snapshots, changing). Screens and reads are 1
  to 2 s apart (the dump, then the shot), so the seconds agree within that.
- **A shared save on the gaming PC (2026-12-15, `MK-51000.V1.005`), `verification: shared_save`.**
  Two saves shared online, `v34162` a 100% save and `00000233` a partial one, each named `SONICADV_INT` (the US disc's file name, the one
  `save_file_name` held in the attract run's RAM); both are from the public
  collection at <https://bucanero.github.io/dreamcast-saves/sonic/>. Kept in the scratchpad, never committed:
  - `v34162.VMS` (sha1 `e2985b4209bad4f27a8df647b3cc1c3e963b1e6f`) with `v34162.vmi` (sha1
    `c7c2fbf2206020aeeca54b6cfd8efe4687b0df25`); File 1 showed 130 emblems and 14:58 played.
  - `00000233.VMS` (sha1 `17e4587e4b767fce4bb9c435a338e571ea1d9fc7`) with `00000233.VMI` (sha1
    `c7604b91da38a395e64fbdbefc74154bcf676ddf`).

  Each was put on the headless profile's own VMU (`gs-game save-import`, never the player's VMU),
  then the boot recipes in `verify/` (`sonic-adventure-trial-*.steps`: timed presses from
  power-on to a Trial stage, written before each run, screens read after), then presses through
  `gs-game press` between snapshots, each a RAM dump (`mabel drive ram`) then a screenshot, 1
  to 3 s apart. The disc is the shortcut's, pinned above; every dump holds its IP.BIN at
  0x8C008000 naming `MK-51000 V1.005`. Runs (`~/.cache/mabel-dev/runs/` on the PC):
  - **dc-lives-2** (`v34162`), Trial, Action Stage, Sonic, Emerald Coast (`game_mode` 9, stage 1,
    act 0): lives 4 beside "04" in four snapshots; the pause menu's Restart (Down, Start:
    `stage.c`'s `STAGE_END_RESTART`, a miss) brought the act back with lives 3 beside "03" (two
    snapshots), and a second Restart with lives 2 beside "02" (two). The clock read 9.43, 13.07
    and 14.00 s beside "00:09:46", "00:13:13" and "00:14:00" (paused).
  - **dc-score-4** (`v34162`), Trial, Mini Game, Sonic, Ice Cap (stage 8, act 2,
    `menu_state.trial` 1), no input for two minutes: the HUD draws the score where the clock
    goes; score 0 beside its 0 in seven snapshots, then 10 beside its 10 in seventeen after a
    ramp's jump (`sonic.c`'s `sonic_board_score`), the rings 0, 5, 6, 9 beside "000", "005",
    "006", "009".
  - **dc-score-1, dc-score-2** (`v34162`, Sand Hill, stage 38, `menu_state.trial` 1),
    **dc-score-3** (`v34162`, Ice Cap): the HUD's score at 0 and score 0 in all 36 snapshots, no
    clock drawn; lives 4 beside "04".
  - **dc-trial-kind-3** (`v34162`): `menu_state.trial` (0x8C78B451) changing in one run: 0 in
    Emerald Coast's Trial Action Stage (the clock drawn, "00:09:56"), Quit, the main menu, then 1
    at the Trial menu's mini-game list and in Ice Cap's board run (the score drawn at 0, no
    clock).
  - **dc-second-save-1** (`00000233`), the same presses: `menu_state.trial` 0 in Emerald Coast's
    Trial Action Stage (three snapshots, the clock drawn, 9.36 s beside "00:09:39"), at Quit and
    the main menu, then 1 at the mini-game list and in Ice Cap's board run (24 snapshots, no
    clock); there the score read 0 beside its 0 (five), then 10 beside its 10 (nineteen) after a
    ramp, the rings 0, 5, 6, 9 beside their numbers; lives 4 beside "04" throughout.

  The trial byte read 0 in all 75 snapshots of the attract run too, so that run decodes as before.
  Every snapshot of these runs (106) was decoded with this source: the place, act, rings, lives,
  clock or score each matched its screen. Shipped from them: lives (the change in dc-lives-2, with
  dc-second-save-1 and the attract run's "04"), the score where the HUD draws it (0 to 10 in both
  saves) and the clock left out there (the trial byte changing in both saves). Earlier runs
  (dc-lives-1, dc-trial-kind-1 and 2) were the recipes being worked out and are not counted.
- **Map and position on the gaming PC (2026-12-20, `MK-51000.V1.005`).**
  - The build: `mabel extract-assets sonic-adventure --input-dir` the disc's folder, with this
    plugin, in the core's sandbox: 33 maps, 85 layers, none failed, 26 s.
  - **dc-pos-1** (`v34162`, the Emerald Coast recipe, then the stick pushed up, right, up, left,
    up between snapshots, eight snapshots 3 s apart): the position moved from the beach by Tails
    into the shallows, as the screens showed, and every position sits on the drawn ground of Act
    1's layer. After each of the four straight runs, the yaw agreed with the direction run, within
    the turn still under way.
  - The heading's sense, from the attract run's dumps (dc-attract-1): in each pair of consecutive
    snapshots where the player ran, the direction moved lay between the yaw before and the yaw
    after, as (cos, sin) of the yaw in (x, z).
  - The frame: the distinct positions in every earlier run's dumps (Speed Highway, Ice Cap,
    Emerald Coast, Sand Hill, Mystic Ruins, the Egg Carrier) were checked against the act's land
    from the disc, read as the game's collision reads it: most lie on a floor triangle under them.
    The rest were read in the menus (no position is sent there) or in the air (Speed Highway's run
    down the building, Ice Cap's board jumps).
- **Floors, from the disc (2026-12-23, `MK-51000.V1.005`).** Every act listed as having floors was
  built from the disc's files and looked at, floor by floor: rooms, decks and corridors whole on
  their floor, pins on the ground they stand on. In each, the cuts part the stacked ground and pass
  through little of it (`tools/disc.test.ts`). The whole build ran in the core's sandbox. No run has
  watched the Map change floor with the game (untested).
- **Emblems and upgrades on the gaming PC (2026-12-20, `MK-51000.V1.005`).**
  - Offsets: `saves` (0x8C7989A0), `save_slot` (0x8C161CA4) and `event_flags` (0x8C799920) from
    the decomp's US symbols; `struct save`'s size and its `emblems` offset by `offsetof` and
    `sizeof` over the decomp's own headers (`addresses.ts`).
  - **dc-emblems-1** (`00000233`, then `v34162`): power-on to the Trial menu (the
    `sonic-adventure-trial-*` recipe's presses), Down twice to Emblem Results, A, then Right
    twice, a RAM dump and a screenshot at each step. The Sonic page's A, B and C slots for his
    ten stages, in the order the page lists them, matched the save's bits (`emblem.c`'s
    numbering: A, B and C a block of 32 apart, a stage by Sonic's stage mask) in both saves: every
    slot taken in `v34162`, and in `00000233` each slot the page shows taken set and each it shows
    empty clear; the count `v34162`'s File 1 showed matched its bits.
  - The event flags in the same dumps: every byte 0 or 1; every upgrade's flag and some lures'
    set in `v34162`, a few in `00000233`. Not yet matched to a screen (Caveats).
  - The stories and emblems, from the same dumps: in `v34162` every story's clear flag, the last story's and each story's emblem
    set; in `00000233` the stories cleared (Sonic's, E-102's) are the ones whose story emblems are
    set. Each other character's stage emblems agree with the decomp's numbering in both saves:
    a stage's C emblem set exactly where that character's story records the stage cleared, and
    no B or A without the C below it.
  - **dc-progress-1, pcrun-sa1** (`00000233`, then `v34162`; the same recipe to the Trial menu,
    then Emblem Results paged down to Adventure Field and Mini Game, then B, Adventure and the
    story select paged right, a screenshot at each step and RAM dumps on the Sonic page): every
    character's A, B and C slots and the mini-games' emblems, read with this source's
    `readSaRaw` and `stageEmblem`, matched the pages in both saves. The story select matched the
    event flags: all six characters playable in both; Sonic's and E-102's stories at 100%,
    as their clear flags say, Knuckles' and Amy's at 0% with no stage clear; Super Sonic offered
    in `v34162`, whose last-story flag is set. Tails' and Big's percentages don't follow their stages
    cleared, so the game's percentage follows another rule: the app shows none.
  - The Emblem Results page's order: its pages' items, in the menus' module (`ADVERTISE.PRS`,
    read where the decomp's `advertise/splits.txt` and `emblem_view` offsets put them) in the
    Sonic page's RAM dump and on the disc, place each character's stages row by row in its
    story's order, the trial menu's lists' order too. Missions and the Emblems list follow it
    (`tools/disc.test.ts`, SA-11). Each story's steps (SA-12) take their action stages in that
    order, which the disc's trial lists (`trial_stage_lists` in the same module) give too, and
    Sky Chase's acts and Sand Hill where the decomp's story tables (`progress/story.c`, whose
    sections run in the story's order) put them for Sonic and Tails; that placement is the
    decomp's, not checked on the disc. Tails' Emerald Coast and Red Mountain flags aren't steps:
    his story only passes through them for a scene, which sets the flag.
  - The enemies (2026-12-20, offline): each act's set files and object lists read from the
    disc's copies in the scratchpad, every enemy in the table found placed, each by the step
    the decomp's US symbols name (`tools/disc.test.ts`, SA-09).
  - The pins: each act's set files read from the disc's copies, the pins drawn over the act's
    map for three acts (Emerald Coast's first, Mystic Ruins' third area, Station Square's
    second): every emblem and upgrade pin on the drawn ground.
- **The last story (2026-12-22, offline).** `last_story` (0x8c1c001c in the decomp's US
  symbols, a `Bool` that `advertise_apply` sets from the story picked and `main.c` clears as the
  menus open) read 0 in all seven RAM dumps kept from the runs above (the menus and a trial, both
  saves), where the game holds it clear; `v34162`'s event flag for the last story
  (`FLAG_LAST_STORY`) is set in the same dumps, so the flag, which stays set after the story,
  isn't the read. On the disc's copies, the last story's set files (in Station Square's and
  Mystic Ruins' areas) differ from Sonic's in what they place, but not in the
  emblems, upgrades and item boxes the map pins (read once in the scratchpad);
  `tools/disc.test.ts` holds that each pin the last story shows is one its own file places
  (SA-07).
- **Bosses and placed ground (2026-12-24, offline).** Every boss's picture was drawn from the US disc's
  files and looked at beside its name; the clear flags were checked against the decomp, not a save. The
  maps of Lost World, Casinopolis, Station Square, the Egg Carrier and Mystic Ruins were built before and
  after, outline and heights, and looked at side by side; no run has walked the new ground yet.
- **Boss health (2026-12-23, offline).** `life_gauge_health` and `life_gauge_units`
  (`src/hud/life_gauge.c`), the two values the game draws its bar from, read while the bar's task
  (`life_gauge_step`) is in the game's task list, since nothing clears them after a fight. The
  list (`task_levels`, and `struct task`'s fields) was read in the RAM dumps kept from the runs
  below: each step sampled from it in 1ST_READ.BIN is a task function the decomp names
  (`stream_step`, `npc_step`, `sonic_step`). No dump holds a boss fight, so the bar itself is untested
  (Caveats).
- **The boss on the Map (2026-12-25, offline).** Each boss is the task whose step copies its health to
  `life_gauge_health`, and its `work`'s `pos` is the point that code places its model at (the decomp's `modules/`;
  `struct task`'s `work` at 0x20 by `offsetof`, gcc -m32). On the disc, each step's code names
  `life_gauge_health`, and the three bosses a set file places sit at the level the pack looks in
  (`tools/disc.test.ts`). No run has been in a boss fight (Caveats).
- **The title apart from the menus (2026-12-21, offline, from earlier runs' dumps).** The menus'
  screen, `advertise_task` (0x8c9610cc in the decomp's `config/us/advertise/symbols.txt`), its
  `extra` (0x2c) and that work's `screen` and `last_screen` (0x4, 0x8), by `offsetof` over the
  decomp's headers (`addresses.ts`), read in the six RAM dumps of the menus kept from the runs
  below: 11 (`SCREEN_EMBLEM_VIEW`) on the Emblem Results pages (dc-emblems-1 and dc-progress-1,
  both saves) and 3 (`SCREEN_TRIAL_STAGE`) on Sonic's stage list (sa4-targets-1, both saves),
  each with its screen. The same dumps' `screen_creates` table holds `card_screen_create` at 6,
  the value read as the title. With no memory card, the card screen's own notice before the
  title reads as the title too.
- **The title on the gaming PC (2026-12-22, `MK-51000.V1.005`, 0.2.14).** **sa-attract-1**: an
  attract run, headless, no input, the plugin on a scratch daemon, its states watched and
  screenshots and RAM dumps taken along the way. Each screenshot of the title with its "Press
  Start Button" read as the title, so did the fade from it into a demo, and the demos read as the
  title; the dumps there hold the menus' mode with the card screen. Each time the title came up
  (from the opening movie, from a demo), the state read the menus for one poll before the title
  (Caveats).
- **A target times (2026-12-21, `MK-51000.V1.005`).** No screen of this version shows a target
  time, so the table was checked three ways, none of its values written here:
  - The offset: `mission_times` at 0x8c1bf660 in the decomp's US symbols, an `int[4][13]` of
    frames in `hud.c` (rows Sonic, Knuckles, Amy, E-102; `TIME` is minutes × 3600 + seconds × 60).
    The disc's copy in `1ST_READ.BIN` equals the decomp's own table and the same bytes in RAM in
    dc-emblems-1's results-page dumps of both saves and in sa4-targets-1's.
  - The saves: each shared save's best time per stage (`struct save`'s `stage_times`, at 0x88 by
    `offsetof` over the decomp's headers, indexed as `hud.c`'s `save_stage_index`) against its A
    emblem, read from dc-emblems-1's dumps, for all 23 timed stages. In `v34162` every A is won and every
    best time beats the target as the character's check reads it (under; or at most; or, for
    E-102, more left); in `00000233` the A emblems won (2) are exactly the stages whose best time
    beats it.
  - **sa4-targets-1** (both saves, headless, `verify/`'s trial recipe's presses to the Trial
    menu, then Action Stage, Sonic, and Down through his stage list, a RAM dump and a screenshot
    at each, in `~/.cache/mabel-dev/runs/sa4-targets-1` on the PC): the record panel's Best
    Clear Time and emblems for nine of Sonic's ten stages (the list opened late, so Emerald
    Coast's shot shows the character select) matched the save reads (its sixtieths drawn as the
    clock's hundredths), and in both saves the A slot is lit exactly where the time drawn beats the disc's
    target, 18 screens.
- **The HUD's pictures on the gaming PC (2026-12-21, `MK-51000.V1.005`).**
  - The build: `mabel extract-assets sonic-adventure --input-dir` the disc's folder, with this
    plugin, in the core's sandbox: 36 assets, none failed; the icons asset wrote the ring and eight
    heads as `icons/*.webp`, each read back.
  - **sap1-heads-1 to 5** (`v34162`, headless, the Emerald Coast recipe's presses to the Trial's
    character select, then Right 1 to 5 times, A, and the first stage on the list, screenshots
    read after each run): Tails, Knuckles, Amy, Big and E-102 in their first stages, each HUD's
    face beside the lives matching that character's built head, and every HUD's ring the built
    ring; Sonic's face and ring against dc-lives-2's screens. The character select puts Big before
    E-102.
- **The models' pictures and the newer pins (2026-12-24, offline).** The whole build ran in the
  core's sandbox from the US disc: 38 assets, none failed. Every upgrade's, enemy's and the
  emblem's picture was looked at, and Inventory, Ref and the Map in the app at phone and tablet
  size. No game was run: that a pin stands where the game has the thing is read from the disc.
- Unit tests: `source.test.ts` (every game mode's phase, hacked values shown as held, the score or the
  clock by board and Trial pick), `pack.test.ts` (the AI's facts, the Stage layout),
  `places.test.ts` (the registry), `rooms.test.ts`, `tools/assets.test.ts` and
  `tools/maps.test.ts` (the maps from a hand-made disc: layers, shared land, water, ceilings, names),
  `tools/floors.test.ts` and `tools/walls.test.ts` (where floors part, each floor's drawing, a pin's
  floor, a floor's walls), `tools/placed.test.ts` (the ground objects place, and the bridge, from hand-made ones),
  `dreamcast/*.test.ts` (the `.gdi`, ISO 9660, PRS and Ninja readers, and a model drawn as a picture), `tools/disc.test.ts`
  (on your own disc's files, `SONIC_ADVENTURE_FILES`: the acts with land, every map built, floors in every act listed as having them, every
  field emblem pinned by its bit, each character's stages in the Emblem Results page's and the trial lists' order),
  `tools/drawn/*.test.ts` (the pictures from hand-made ground, light and textures; on your own disc, `tools/disc.test.ts`,
  every map's picture within its outline),
  `tools/sets.test.ts` and `tools/pins.test.ts` (the set
  files' names and entries, the pins from a hand-made act), `pins.test.ts` (emblem numbers, the
  flags' conditions), `progress.test.ts` (each emblem's number, the stages' order, each story's steps in its order, the flags, what each grade asks),
  `missions.test.ts` (every emblem once, the stories and stage missions),
  `tools/targets.test.ts` (the A target times from a hand-made table: each character's row, the
  A step's words each takes, the title left the stage's name, a misread table refused; on your own disc, `tools/disc.test.ts`, a time for
  exactly each timed character's stages with emblems), `enemies.test.ts` and
  `tools/bestiary.test.ts` (each enemy by its step, a module's in its own stage only; the Ref
  list from a hand-made act), and
  `dreamcast/pvr.test.ts` (PVM entries, twiddled texels in each 16-bit format, mipmaps and VQ),
  `tools/exits.test.ts` (where each way out leads, and for whom), `tools/pictures.test.ts` (each
  upgrade and enemy from its own model; on your own disc, `tools/disc.test.ts`, every one drawn),
  `tools/icons.test.ts` (the ring cut and each character's head from a hand-made boot file and
  archive; on your own disc, `tools/disc.test.ts`, the archive's name from the boot file and each
  head a lives texture), and
  `plugin/live.test.ts` (the built plugin in the core's sandbox).
