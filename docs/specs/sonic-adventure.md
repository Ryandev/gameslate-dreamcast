# Sonic Adventure

From mabelguide/mabelguide-dreamcast#1 ("phase and location at least, then whatever the evidence
backs"), the maintainer, 2026-12-14.

- **SA-01** The app says where the game is: the logo, the title screen and the attract demos (a
  demo is the title's loop, not the player's play), the menus, a movie or a stage's event,
  loading, or a stage in play; a game mode the game has no value for is refused, never guessed.
  (#1, 2026-12-14; the title screen apart from the menus, 2026-12-21)
- **SA-02** In a stage the app names the stage and act and who is played, and shows the HUD's
  rings, lives, time and score, each only once its evidence ships (unknown otherwise, never 0) and
  the time, score and act only where the game has them (no clock in a field, Sky Chase or for
  Big; the score, in the clock's place, only on a board run, Sand Hill or Ice Cap's third act in
  a trial, while the Trial menu's last pick is Mini Game);
  outside a stage it says Menus and shows none of a stage's values. (#1, 2026-12-14; the
  score's place, 2026-12-15)
- **SA-03** What ships with a known gap says so in a short Caveats section of the game's README,
  a line or two each, before Limitations and pointing to it, and what no screen has shown is
  marked "(untested)" (the maintainer's decision of 2026-12-16, the core's `memory-offsets.md`;
  the design audit of 2026-12-16).
- **SA-04** A value the game holds is shown as the game holds it, even past what normal play
  allows: the rings, lives, clock, score and act. A stage number the game has no stage for is
  named by its number ("stage 99"), with no act or clock since its kind is unknown, and a character number it has no character for is
  told to the AI by its number ("character #8": no panel shows the character), the rest of the state kept; only the game's own mode, demo and Trial-pick bytes, which say what
  the screen is, are refused when they hold no value the game has. (the maintainer's decision of
  2026-12-17, the core's `fail-loud.md`, "The game's own value")

Maps and live position, from the maintainer's "finish up sonic as a starting point as the decomps
are available too" (2026-12-20):

- **SA-05** The cog builds a map of every place with land (each action stage, boss, field,
  mini-game and Chao garden) from the player's own US disc, on their PC: a layer per act or
  area (or per floor, SA-20), drawn from the act's land and the ground its objects place (Emerald Coast's piers and bridge,
  Sky Deck's walkways, Final Egg's belts and lifts, Hot Shelter's gears, lifts and bridge, Perfect
  Chaos's roads and buildings, Windy Valley's and Red Mountain's rope bridges, Red Mountain's rafts, scaffolds and rubble,
  Ice Cap's snow mounds, the platforms of Twinkle Park and Speed Highway, each where it starts; 2026-12-23), seen from above (the highest
  floor at each spot that faces up, so no ceiling is drawn as ground, shaded by
  height, water under it). Nothing derived from the disc is committed. A place with no land
  (Sky Chase) gets no map and the build says so. (2026-12-20)
- **SA-06** On the Map, player 1 is shown where they stand and facing where they face, on the
  layer of the act they're in, whenever the game has a player in an act with land; in the
  menus, an attract demo, a load or Sky Chase no position is sent. A player pointer outside main RAM is a
  misread and is refused. (2026-12-20)
- **SA-07** On the Map, each act's emblems, upgrades (and Big's lures) and item boxes are pinned
  where the player's own disc places them, each in its filter category (item boxes off at
  first). An emblem or upgrade pin is hidden once the played save or the event flags say it's
  taken, an upgrade or lure is shown only to the character it's for, and a pin one character's
  set file places and another's doesn't is hidden while the other is played. Item boxes, which
  come back, stay. In the last story, an act with the last story's own set file shows that
  file's pins and no other's (its upgrades Sonic's, who the story plays as); an act with none
  shows Sonic's, as the game reads them. (2026-12-20; the last story 2026-12-22)
- **SA-08** Inventory shows the Emblems counter (out of 130, every emblem the played save holds),
  the characters playable and the upgrades taken; its checklist lists each of the 130 emblems
  once, by its save bit. An upgrade says where it's found, or for Amy's two where they're won. Missions shows each character's story, open once they're playable, its
  stages (not its bosses) ticked as the event flags record them cleared, and the last story once
  all six have ended; and for each character a mission per action stage with emblems, its C, B
  and A emblems as steps in the order a run wins them, each saying what it asks. (2026-12-20)
- **SA-09** Ref lists Enemies: each enemy the player's disc places in some act, built on their PC
  from the set files (every character's), in the table's order, each with the places it's met in
  as its card's Where and a tip in our own words as its Tip. A stage module's step is that stage's only. The game keeps no
  record of enemies met, so the list names them at the Everything spoiler level. (2026-12-20)
- **SA-10** The AI is told the played save's emblem count and, where the player is, the played
  character's next emblem in this stage and what it asks (or that all three are won), or how many
  of a field's emblems are left. Chat offers "Next emblem here?" while a character is played, and
  "What does <character> need here?" to that character only. (2026-12-20)
- **SA-11** Missions lists each character's stage missions, and the Emblems checklist that
  character's stage emblems, in the order the game's Emblem Results page shows the character's
  stages (row by row, the story's order), not by stage number. (2026-12-21)
- **SA-12** Missions lists each character's story steps in the order the story plays them, not by
  stage number: its action stages in the Emblem Results page's order, and Sky Chase's acts and
  Sand Hill where Sonic's and Tails' stories play them; a step is only a stage that story plays.
  (2026-12-21)
- **SA-13** Missions gives each stage mission whose A emblem asks a time that time in its A step
  ("A: Clear it in under m:ss."), read from the game's own table on the player's disc by the
  cog's build and never committed, in the words the game's check takes: Sonic under it, Knuckles
  and Amy in it or less, E-102 with more than it left. The mission's title stays the stage's name.
  Tails' and Big's A steps (a race, a fish), and every A step before a build ("the stage's target
  time"), keep the committed words; the AI is told the next emblem's step as Missions words it,
  so with the target when it is A. A table with no time where a character has emblems, or one
  where they have none, fails the build rather than show a wrong time. (2026-12-21; in the A step
  rather than the title since sdk 0.24.0 let a build label a step)
- **SA-14** The Stage counters show the HUD's own pictures, built by the cog's build from the
  player's disc and never committed: the ring beside Rings, and beside Lives the face the HUD draws
  for the character played (Tails' for Tails); Inventory's Characters shows each character with
  that face. Lives with no character known shows no face. Each picture is the sprite the HUD
  draws, cut from its texture as the game cuts it. (2026-12-21)
- **SA-15** Ref reads like the game's manual: Backstory, The Story So Far, People and How to Play,
  in that order, in the pack's own words, then Bosses (SA-30), with Enemies kept as it was. (the lead, for the
  maintainer's manuals ask of 2026-12-21; 2026-12-22)
- **SA-16** The Story So Far tells each character's story in parts, in the order the story plays.
  A part opens once that character is playable and their story has cleared every stage up to the
  part's own, read from the save's event flags (Missions' Stories reads the same); until then it is
  "?" at the middle spoiler level and left out at the lowest. Sonic's first part shows on a new
  file; in the menus and the demos no part shows. (2026-12-22)
- **SA-17** People names the six heroes, Dr. Eggman, Chaos, Froggy, ZERO and Amy's bird, each as
  "Name, the description" with where they're found, from the start. (2026-12-22)
- **SA-18** How to Play gives each character's moves with the buttons the game reads, rings and
  lives, item boxes, the fields and stages, upgrades, emblems, the mini-games, the Chao Garden in
  outline and saving, from the start. (2026-12-22)
- **SA-19** No text the pack draws tells the story's turns: the ancient past and who is in it, the
  last story and its fight, how a story ends; and no part names what a later part brings in.
  Ref's Bosses are the one exception: each is told by its own entry, once beaten (SA-30).
  (2026-12-22, 2026-12-24)
- **SA-20** An indoor act whose floors stack (Hot Shelter, Casinopolis, Final Egg, the Egg Carrier's
  decks and rooms, Twinkle Park's castle, Ice Cap's cave, E-101 Beta's room, the Final Egg base in
  Mystic Ruins, Station Square's station) has a map layer a floor, named from its lowest (1F, 2F),
  the top one first; the Map shows the floor the player's height is on, and each pin is on the
  floor it stands on or floats over. An act that climbs in the open (Speed Highway) stays one
  layer. (the maintainer, 2026-12-23, "Floor buttons indoors, like Zelda's")
- **SA-21** A floor's drawing is the floor itself in light slate with its walls as white lines, the
  floors below it still drawn, darker than any of it, and those above it only a thin outline where
  nothing is under them. (the maintainer, 2026-12-23)
- **SA-23** Every map hands the app its ground and walls with their heights, so ground is shaded
  relative to the player (the core's MAP-65 to MAP-92): the ground's own triangles, no grid's
  squares, with a quiet outline under them. An act in the open draws the walls the game shows, not
  the unseen barriers round it. A floor's heights leave out the ground above it, which stays an
  outline. A device that can't shade shows the drawings of SA-05 and SA-21. (the maintainer,
  2026-12-23, the smooth one of three sketches)
- **SA-22** While the game shows a boss's health bar, Inventory's Stage shows Boss health, the units
  left out of the full bar's (halves as they are, below 0 as the empty bar the game draws), and the
  AI is told it. It goes when the bar does: a finished fight's health is never shown.
  (2026-12-23)
- **SA-24** A build of the maps starts with the place the player is in, its Outline and then its pictures
  (SA-36), then the other places' Outlines, the other pictures, and last Ref's enemies, the target times and the pictures, the bosses' last. _(the maintainer, 2026-12-24; the core's MAP-51)_
- **SA-25** On the Map, each adventure field's ways out are pinned where the disc places them, named by
  where they lead (a stage, another field, an area by its layer's name), under the app's Entrances & warps, each
  shown only to the characters it takes; where one door leads two ways by the Egg Carrier's shape, only the
  way open is shown. _(the maintainer, 2026-12-24: "no options under maps?")_
- **SA-26** In a stage, the Map pins its checkpoints and its goal (the animal capsule, the Chaos Emerald or spot that
  ends it, Amy's balloon, Froggy), never one away from the act's ground, for the character played; and, off at first, every spot a Master Emerald
  shard can be in Knuckles' stages. (2026-12-24)
- **SA-27** The Map pins each enemy Ref names where the act places it, under the app's Enemies.
  (2026-12-24)
- **SA-28** Inventory shows a picture of every upgrade and of the emblem beside the Emblems counter, drawn
  by the cog's build from the models on the player's disc (the Ancient Light from its glow) and
  never committed; an upgrade's and an emblem's pin on the Map are the same pictures.
  _(the maintainer, 2026-12-24: "no graphics/icons under inventory")_
- **SA-29** Ref's Enemies, and their pins on the Map, show each enemy's picture, drawn the same way.
  (2026-12-24)
- **SA-30** Ref's Bosses lists every boss, with where and in whose story it's fought and a short tip.
  Each is named and pictured once the save records it beaten in any story that fights it, and until
  then only at the Everything spoiler level: "?" at the middle one, left out at the lowest. In the
  menus and the demos none is named. _(the maintainer, 2026-12-24: pictures of bosses in every
  game's Ref)_
- **SA-31** Each boss's picture is drawn by the cog's build from the model the game draws for it, as
  the enemies' are, and never committed; in the build's list its line names no boss. (2026-12-24)
- **SA-32** Where an object, not the land, is the way, the Map draws it at rest, so the way has no hole: Lost
  World's wheels, stones and steps, Casinopolis's gears and its gold (full, as Knuckles finds it), Station Square's lifts, the bridge inside the
  Egg Carrier, and Mystic Ruins' way to Ice Cap and its pyramid, which the field's code makes. What a player
  doesn't stand on isn't drawn. _(the maintainer, 2026-12-24: maps that are whole)_
- **SA-33** While the game shows a boss's health bar in an act with a map, the boss is on the Map where
  it stands, by the name the game writes on the screen as the fight starts, marked as a boss with what
  its bar has left (a half counts as one) and the full bar's, so the Map draws its bar. There is none
  before the bar comes, while an event hides it, once the boss is gone, in a demo, or in Sky Chase,
  which has no map. A read that catches its task being made or ended gives no sample.
  _(2026-12-25, for the core's MAP-121)_
- **SA-34** Ref's Enemies has a chip for each action stage, each enemy under every one that places it on the
  player's disc. A stage is offered once the player is in it or any story has cleared it, and the list
  opens on the stage they're in. Bosses have their own section (SA-30), so no chip. _(2026-12-25)_
- **SA-35** The cog's build finds the disc by itself where a `.gdi` is normally kept: with its tracks in a folder
  of its own (`Sonic Adventure`, `Sonic Adventure (USA)`, or any name the core's FILES-27 takes) inside the console's folder, or
  straight in that. Another disc there that can't be read never stops the build; with no Sonic disc found, the build says which couldn't be read and why. It asks for `.gdi`, `.bin` and `.raw` files only, and what the player says yes to lists each
  folder. _(2026-12-25, a build on the maintainer's PC found one stray file and no disc)_
- **SA-36** Every map has a picture, the app's Render, which the Map opens on: its ground from straight above in the game's own textures,
  painted by the cog's build from the player's disc and never committed. It is the Outline's own layer in the Outline's
  frame, so pins, the arrow and notes stand in the same place on both, and the Outline stays to pick, unchanged. A
  map has only the Outline when the game draws nothing on more than half its ground (Sky Deck's first act, four of Chaos's
  fights) or its textures aren't among the files. No line is painted in: the app draws its own. _(2026-12-25)_
- **SA-37** A picture shows no place the Outline doesn't: its ground and its water, and a margin of 10 world units at
  most round them. A roof over the ground is cut away, a solid one too: ground with nothing on it the player uses or collects, close over
  ground with a pin, is painted only where its floor has no other. Where such things stand on both, the higher is painted. On a floor (SA-20) the ground above isn't
  there and the floors below are darker. _(2026-12-25, solid roofs 2026-12-27)_
- **SA-38** A picture is lit as the game lights the act, a field by day; a floor dark on the whole is
  raised and bright spots are held back, so pins read on it. Where the game's land draws nothing, or only black, the
  ground is a plain colour, never a hole. _(2026-12-25)_
- **SA-39** Missions' Next follows the story being played: at every section and step the game's own record of a
  story can stand at, Next is the place its scripts wait for the player, in our own words. A step ends where that
  record, or the event flag the story waits for, says it is done, never on standing near a place. A stage on the way
  to a section is Next while it is played. A stone to carry is Next until the player is where its stand is, and only
  then is setting it down. The records come from the game's memory; a read that fails gives no sample. _(2026-12-28)_
- **SA-40** Only the story being played gives Next. A finished one, or a trial, says to finish the six, then points to the
  last story until it is being played or told, so one left part way sends the player back to the title for it; with
  that told nothing is left. The last story played again is followed again. In the menus and
  a demo nothing is read, so no step counts as done or left. _(2026-12-28)_
- **SA-41** No step's title names a person, a boss or a turn of the story; a step in the past, or the last fight, links to no place. An area a
  step names is the Map's own number for it. _(2026-12-28)_
