import { actorLabelToSlug } from '@gameslate/sdk';

/*
 * Ref's Enemies: each kind of enemy an act's set files place, by the step its object list gives
 * it. The steps are the US disc's, from reshaped/sonic-adventure's config/us symbols (saru_start,
 * sai_step, …; checked against the disc's object lists by tools/disc.test.ts); the names are
 * the ones the guides agree on, and each tip is our own words, written from what the player sees
 * (the decomp's notes checked it, `gameslate-plugin overlap` against them: no shared run). Which places each enemy is met in is read from the player's disc (tools/bestiary.ts).
 */

export const ENEMIES_ASSET = 'enemies';
export const ENEMIES_NOTES_FILE = `notes/${ENEMIES_ASSET}.json`;

/** An enemy's picture (tools/pictures.ts), which its note names: its name's slug, so its pins on the
 * Map are drawn with it too. */
export const enemyPictureId = (name: string): string => actorLabelToSlug(name);

/** A step in the boot file is the same in every stage; one in a stage's module is that stage's. */
export interface EnemyStep {
    readonly step: number;
    /** the stage whose module holds the step: absent for the boot file's */
    readonly stage?: number;
}

export interface SaEnemy {
    readonly name: string;
    /** at most 400 characters: the core's limit for an actor note's tip (sdk 0.22.0) */
    readonly tip: string;
    readonly steps: readonly EnemyStep[];
}

/* the module stages: Twinkle Park, Speed Highway, Ice Cap */
const TWINKLE_PARK = 3;
const SPEED_HIGHWAY = 4;
const ICE_CAP = 8;

export const SA_ENEMIES: readonly SaEnemy[] = [
    { name: 'Kiki', tip: 'Perches out of reach and lobs bombs, or spiked balls, your way.', steps: [{ step: 0x8c0fbe04 }] },
    { name: 'Rhinotank', tip: 'Rolls around on treads; it charges the moment it sees you.', steps: [{ step: 0x8c0f3eaa }] },
    { name: 'Sweep', tip: "Skates over the water's surface on long legs.", steps: [{ step: 0x8c0f5040 }] },
    { name: 'Leon', tip: 'Goes invisible to creep up on you, then lashes out up close.', steps: [{ step: 0x8c0f5d40 }] },
    { name: 'Boa-Boa', tip: 'Loops round and round one spot; break any part and the whole chain pops.', steps: [{ step: 0x8c0f4ed6 }] },
    {
        name: 'Spinner',
        tip: 'Hovers with a rotor of blades: some home in, some sway on a fixed beat.',
        steps: [{ step: 0x8c102ad4 }, { step: 0x8c102c04 }],
    },
    { name: 'Electro Spinner', tip: 'Sways on a fixed beat and spits out electric sparks.', steps: [{ step: 0x8c102d2a }] },
    {
        name: 'Unidus',
        tip: 'Spikes orbit its round body; some get thrown, some kinds circle with fire.',
        steps: [{ step: 0x8c1006d4 }, { step: 0x8c100a96 }, { step: 0x8c100e20 }],
    },
    { name: 'Buyon', tip: 'Bounces in place, then puffs up big and gives chase if you get close.', steps: [{ step: 0x0c909e9e, stage: TWINKLE_PARK }] },
    { name: 'Kart Kiki', tip: 'Steers a kart round the track; any kart left empty is yours to drive.', steps: [{ step: 0x0c90c8c4, stage: TWINKLE_PARK }] },
    {
        name: 'Cop Speeder',
        tip: 'A floating squad car guarding its patch of road, siren on when it sees you.',
        steps: [{ step: 0x0c90c160, stage: SPEED_HIGHWAY }],
    },
    {
        name: 'Ice Ball',
        tip: 'A snowman bot with icy breath; break the body and its head runs off.',
        steps: [{ step: 0x0c90ff40, stage: ICE_CAP }],
    },
];

/** The enemy a placed kind's step is in a stage, if it's one. */
export function findEnemy(stage: number, step: number): SaEnemy | undefined {
    return SA_ENEMIES.find(e => e.steps.some(s => s.step === step && (s.stage === undefined || s.stage === stage)));
}
