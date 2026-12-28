/*
 * Which of the values the Sonic Adventure decoder reads ship as tracked. A group ships only once
 * the README's Verification names its evidence on the Dreamcast's route (memory-offsets.md,
 * Dreamcast): the value matching the game's own screen in three snapshots from attract runs or
 * shared saves, one of them a change the game made itself. Until then `saState` leaves the
 * group's fields out of the state (unknown, never 0), and the README's "Untracked" table says
 * what run would lift it. The phase and the place (stage_current, act_current) aren't groups: a
 * state has to name them, and the attract run of 2026-12-14 confirmed both. Turn a group on by
 * adding it to `SA_TRACKED` in the change that records its evidence.
 */

export const SA_EVIDENCE_GROUPS = [
    /* character_current: who the screen shows */
    'character',
    /* rings (Sint16): the HUD's ring count */
    'rings',
    /* lives (Sint8): the HUD's lives beside the character's face */
    'lives',
    /* time_minutes, time_seconds, time_frames: the HUD's clock */
    'time',
    /* score (int): the HUD's score, where it draws one (a board run picked as a mini game) */
    'score',
    /* player_work[0]'s pos and ang.y: where player 1 stands and faces, on the act's map */
    'position',
    /* saves[save_slot].emblems: the emblems taken, as Trial's Emblem Results shows them */
    'emblems',
    /* event_flags: who is playable, the stories and their stages cleared, the upgrades and lures
     * taken (the upgrades untested on screen: README Caveats) */
    'events',
    /* last_story (Bool): the last story playing, which picks the map's pins from its own set
     * files (untested on screen: README Caveats) */
    'last-story',
    /* life_gauge_health and life_gauge_units, while the gauge's task runs: the boss's health bar
     * (untested on screen: README Caveats) */
    'boss-health',
    /* story_records and player_record: how far each story has been told, and which is being
     * played, which Missions' Next goes by */
    'story',
] as const;

export type SaEvidenceGroup = (typeof SA_EVIDENCE_GROUPS)[number];

/* the README's Verification: the attract run of 2026-12-14 (character, rings, time), the shared
 * save's runs of 2026-12-15 (lives, score), the map's runs of 2026-12-20 (position), the shared
 * saves' Emblem Results of 2026-12-20 (emblems; events, the stories cleared matching their
 * emblems). The upgrades among the events ship untested (decided 2026-12-16: an unambiguous
 * source, marked in the README's Caveats), and so does a boss's health (the same:
 * symbols the decomp names and the code that draws the bar from them); the shared saves' stories
 * loaded on 2026-12-28 (story, each file's where the game loaded it; last-story, 1 in the last story and 0 in the nine others) */
export const SA_TRACKED: ReadonlySet<SaEvidenceGroup> = new Set<SaEvidenceGroup>([
    'character',
    'rings',
    'lives',
    'time',
    'score',
    'position',
    'emblems',
    'events',
    'last-story',
    'boss-health',
    'story',
]);

/** Every group on: for decoder tests, and for the evidence runs that will lift them. */
export const SA_ALL_GROUPS: ReadonlySet<SaEvidenceGroup> = new Set(SA_EVIDENCE_GROUPS);
