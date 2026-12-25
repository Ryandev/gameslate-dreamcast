/*
 * The Ref manual's text (manual.ts says when each part of the story shows), in our own words and
 * order, from fact lists; each story fact is in two or more of the sources the commit names.
 * `gameslate-plugin overlap` finds no run of 6 or more words shared with them. Names of people,
 * places and moves only; no game text (no line of dialogue, no booklet sentence). The story parts
 * say where things stand, not the run of events, and leave out what comes after each story's last
 * action stage, the visions every character has, and the last story (manual.test.ts holds the list).
 */
import type { PadId, ReferenceRow } from '@gameslate/sdk';
import type { SaStoryCharacter } from './progress.js';

export interface SaManualText {
    readonly title: string;
    readonly summary: string;
    readonly notes: readonly string[];
}

/** A part of The Story So Far: whose story, and the action stage (stage.h's number) whose clear
 * opens it, with every stage that story plays before it; `null` opens with the story. */
export interface SaStoryPart extends SaManualText {
    readonly id: string;
    readonly character: SaStoryCharacter;
    readonly after: number | null;
}

/** A person: titled "Name, the description", with a Where line; all are named from the start. */
export interface SaPerson {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly where: string;
    readonly notes?: readonly string[];
}

export interface SaHowTo {
    readonly id: string;
    readonly title: string;
    /** a character with moves of their own: their own drawing of the pad */
    readonly pad?: PadId;
    readonly summary: string;
    readonly rows?: readonly ReferenceRow[];
    readonly notes?: readonly string[];
}

export const SA_BACKSTORY: ReadonlyArray<{ readonly id: string } & SaManualText> = [
    {
        id: 'places',
        title: 'Station Square and Mystic Ruins',
        summary: 'Station Square: hotels, a casino, a train station. Mystic Ruins, one stop away: jungle, cliffs and old stone.',
        notes: ['Tails’ workshop and Big’s home are both out in Mystic Ruins.'],
    },
    {
        id: 'emeralds',
        title: 'Seven Chaos Emeralds',
        summary: 'Gems with power enough to run a plane, or to make a monster.',
        notes: ['Dr. Eggman wants all seven, and so does anyone trying to stop him.'],
    },
    {
        id: 'eggman',
        title: 'Dr. Eggman again',
        summary: 'Sonic’s old enemy (Dr. Robotnik, to give him his proper name) has a new scheme.',
        notes: ['The goal: Station Square gone, and a city named after himself in its place.', 'The means: Chaos, a stage stronger for each emerald it is given.'],
    },
    {
        id: 'master-emerald',
        title: 'The Master Emerald',
        summary: 'The gem Knuckles guards. While it’s in one piece, his island floats in the sky.',
        notes: ['Now it lies in pieces: Dr. Eggman shattered it to set Chaos free, and without it the island sank to the sea.'],
    },
    {
        id: 'six',
        title: 'Six stories',
        summary: 'Sonic’s story is open from the first day; each friend’s opens once you’ve met them.',
        notes: ['The stories cross each other. Some scenes turn up in several of them, seen from a different side each time.'],
    },
];

/* each story's parts in the order the story plays them (progress.ts's storyStages); each says
 * where things stand once its stage is cleared, and nothing past it */
export const SA_STORY: readonly SaStoryPart[] = [
    {
        id: 'sonic-start',
        character: 'sonic',
        after: null,
        title: 'Back in Station Square',
        summary: 'Sonic is back in Station Square, where the police have a creature they can’t hurt.',
        notes: ['It’s made of water: bullets pass straight through.'],
    },
    {
        id: 'sonic-tails',
        character: 'sonic',
        after: 1,
        title: 'A plane in the surf',
        summary: 'Tails came down on the beach, unhurt. His plane ran on a Chaos Emerald.',
        notes: ['The water creature got away after Sonic fought it in town.', 'Next stop: Tails’ workshop, out in Mystic Ruins.'],
    },
    {
        id: 'sonic-casino',
        character: 'sonic',
        after: 9,
        title: 'The hunt for emeralds',
        summary: 'The creature is Chaos, and it’s Dr. Eggman’s. He wants the Chaos Emeralds.',
        notes: ['Chaos holds the emerald from Tails’ plane.', 'Sonic and Tails found one in Windy Valley and one at Casinopolis; Dr. Eggman was waiting outside the casino with sleeping gas.'],
    },
    {
        id: 'sonic-shot-down',
        character: 'sonic',
        after: 36,
        title: 'Knuckles on the wrong side',
        summary: 'Every emerald Sonic found is in Chaos now, and the plane is wrecked.',
        notes: [
            'Knuckles, sure Sonic had something of his, picked a fight at the worst moment, then fought Chaos beside him.',
            'The guns of the Egg Carrier, Dr. Eggman’s flying fortress, brought the plane down as they gave chase.',
        ],
    },
    {
        id: 'sonic-amy',
        character: 'sonic',
        after: 4,
        title: 'Amy and the bird',
        summary: 'ZERO has carried off Amy and her bird, and Sonic is after it.',
        notes: ['Amy was waiting when Sonic came down in Station Square. The bird she looks after is what ZERO wants.'],
    },
    {
        id: 'sonic-carrier',
        character: 'sonic',
        after: 37,
        title: 'Aboard the flying fortress',
        summary: 'Sonic is on the Egg Carrier’s deck.',
        notes: ['Somewhere on board: Amy and the bird, as prisoners.', 'Tails has a new plane, the Tornado 2; Sonic got his lift in it from Red Mountain.'],
    },
    {
        id: 'sonic-ruins',
        character: 'sonic',
        after: 7,
        title: 'Overboard',
        summary: 'Sonic is down in Mystic Ruins again, still after Dr. Eggman.',
        notes: [
            'Amy is with Tails, safe. Gamma freed her, so she stood between him and Sonic.',
            'Sonic has beaten Chaos again, on the ship.',
            'The trail led from the Egg Carrier to a lost temple in the jungle.',
        ],
    },
    {
        id: 'tails-start',
        character: 'tails',
        after: null,
        title: 'Tails’ test flight',
        summary: 'Tails is fine; his new plane isn’t, down on the beach by Station Square.',
        notes: ['A Chaos Emerald was its engine.', 'Sonic was there, and Tails wants to take him out to the workshop in Mystic Ruins.'],
    },
    {
        id: 'tails-casino',
        character: 'tails',
        after: 9,
        title: 'Two emeralds found',
        summary: 'Two Chaos Emeralds so far, and Tails beat Sonic to both.',
        notes: ['Windy Valley had one, Casinopolis the other.', 'The one from Tails’ plane is Dr. Eggman’s, inside Chaos.'],
    },
    {
        id: 'tails-shot-down',
        character: 'tails',
        after: 36,
        title: 'Falling apart',
        summary: 'Tails is alone in Mystic Ruins: no plane, no Sonic.',
        notes: ['Chaos holds every emerald they had; Knuckles’ fight with them gave Dr. Eggman his chance.', 'The plan: a new plane, then back after the Egg Carrier.'],
    },
    {
        id: 'tails-carrier',
        character: 'tails',
        after: 37,
        title: 'The Tornado 2',
        summary: 'The Tornado 2 flies, on an emerald Tails found himself, and it got him and Sonic onto the Egg Carrier.',
        notes: ['Sonic came aboard at Red Mountain.'],
    },
    {
        id: 'tails-missile',
        character: 'tails',
        after: 4,
        title: 'A race through the city',
        summary: 'Dr. Eggman has a missile aimed at Station Square, and Tails got to it first.',
        notes: ['The Egg Carrier lies in the sea. Amy came off it with Tails.'],
    },
    {
        id: 'knuckles-start',
        character: 'knuckles',
        after: null,
        title: 'Pieces everywhere',
        summary: 'The Master Emerald is in pieces and Knuckles’ island has sunk. He wants every piece back.',
        notes: ['Chaos came out of the gem as it broke.'],
    },
    {
        id: 'knuckles-city',
        character: 'knuckles',
        after: 9,
        title: 'Pieces in the city',
        summary: 'Knuckles holds six pieces now, from Speed Highway and Casinopolis.',
        notes: [],
    },
    {
        id: 'knuckles-mountain',
        character: 'knuckles',
        after: 5,
        title: 'Dr. Eggman’s tip',
        summary: 'Red Mountain gave up more pieces. Dr. Eggman has told Knuckles that Sonic wants them.',
        notes: ['Knuckles has beaten Chaos once already, two emeralds stronger.'],
    },
    {
        id: 'knuckles-shrine',
        character: 'knuckles',
        after: 7,
        title: 'Not Sonic after all',
        summary: 'Knuckles knows Dr. Eggman lied. A temple in the jungle gave up more pieces.',
        notes: ['Dr. Eggman is in the sky aboard the Egg Carrier.'],
    },
    {
        id: 'knuckles-carrier',
        character: 'knuckles',
        after: 6,
        title: 'The last pieces',
        summary: 'The Egg Carrier held the last pieces, and Knuckles has them.',
        notes: [],
    },
    {
        id: 'amy-start',
        character: 'amy',
        after: null,
        title: 'A bird in trouble',
        summary: 'Amy is looking after a little bird, and Dr. Eggman’s robot ZERO is hunting it.',
        notes: ['Amy won’t give it up.'],
    },
    {
        id: 'amy-park',
        character: 'amy',
        after: 3,
        title: 'A day out with Sonic',
        summary: 'Amy followed Sonic into Twinkle Park, the bird with her.',
        notes: ['ZERO is never far behind.'],
    },
    {
        id: 'amy-ship',
        character: 'amy',
        after: 12,
        title: 'Locked up',
        summary: 'Amy is out of her cell on the Egg Carrier, the bird with her.',
        notes: ['ZERO brought them aboard. Gamma, one of Dr. Eggman’s robots, opened the door: Amy got through to him.'],
    },
    {
        id: 'amy-search',
        character: 'amy',
        after: 10,
        title: 'The bird’s family',
        summary: 'Amy is looking for the bird’s family, pictured in a photo it carries.',
        notes: ['Dr. Eggman has the Chaos Emerald from the bird’s pendant.'],
    },
    {
        id: 'gamma-start',
        character: 'e-102',
        after: null,
        title: 'Switched on',
        summary: 'Gamma, the E-102, is Dr. Eggman’s newest robot, with a test to pass.',
        notes: ['Those of the E-100 line who pass serve aboard the Egg Carrier.'],
    },
    {
        id: 'gamma-frog',
        character: 'e-102',
        after: 1,
        title: 'A frog with a tail',
        summary: 'Gamma made the Egg Carrier’s crew, and has the frog with a tail he was sent for.',
        notes: ['Beta, the E-101, lost the test to him.', 'Delta, Epsilon and Zeta were sent for the frog too. Gamma’s, at Emerald Coast, was with a big cat.'],
    },
    {
        id: 'gamma-turn',
        character: 'e-102',
        after: 2,
        title: 'Gamma’s own mission',
        summary: 'Gamma takes no more orders from Dr. Eggman, and is after Delta, Epsilon and Zeta.',
        notes: ['Delta, in Windy Valley, was first.', 'A girl and her bird owe him their way out of a cell.'],
    },
    {
        id: 'gamma-mountain',
        character: 'e-102',
        after: 5,
        title: 'On Red Mountain',
        summary: 'Epsilon, the E-104, met Gamma on Red Mountain, and is no more.',
        notes: [],
    },
    {
        id: 'gamma-zeta',
        character: 'e-102',
        after: 12,
        title: 'Under the sea',
        summary: 'Zeta, the E-105, was aboard the Egg Carrier, now in the sea; Gamma saw to him too.',
        notes: [],
    },
    {
        id: 'big-start',
        character: 'big',
        after: null,
        title: 'Froggy runs off',
        summary: 'Froggy has grown a tail and run off, Big’s Chaos Emerald inside him. Big is going after him.',
        notes: [],
    },
    {
        id: 'big-chase',
        character: 'big',
        after: 8,
        title: 'Always one step behind',
        summary: 'Twinkle Park, then Ice Cap: Big keeps catching up with Froggy and losing him again.',
        notes: [],
    },
    {
        id: 'big-beach',
        character: 'big',
        after: 1,
        title: 'Taken at the beach',
        summary: 'At Emerald Coast a robot of Dr. Eggman’s carried Froggy off.',
        notes: [],
    },
    {
        id: 'big-ship',
        character: 'big',
        after: 12,
        title: 'Froggy found',
        summary: 'Big followed onto the Egg Carrier, and found Froggy deep inside it.',
        notes: [],
    },
];

export const SA_PEOPLE: readonly SaPerson[] = [
    {
        id: 'sonic',
        title: 'Sonic, the hedgehog',
        summary: 'The fastest of the six, and the one every new game starts with.',
        where: 'Station Square.',
    },
    {
        id: 'tails',
        title: 'Miles “Tails” Prower, the fox',
        summary: 'Sonic’s best friend. Builds planes, and flies by spinning his two tails.',
        where: 'His workshop in Mystic Ruins.',
    },
    {
        id: 'knuckles',
        title: 'Knuckles, the echidna',
        summary: 'Strong, proud, and a little too trusting. Guards the Master Emerald.',
        where: 'Wherever the Master Emerald’s pieces are.',
    },
    {
        id: 'amy',
        title: 'Amy Rose, the girl with the hammer',
        summary: 'Sonic’s biggest fan, sure she’s his girlfriend. Her weapon: the Piko Piko Hammer.',
        where: 'Station Square, where she lives.',
    },
    {
        id: 'gamma',
        title: 'E-102 Gamma, the robot with a gun arm',
        summary: 'One of Dr. Eggman’s E-100 line, armed with a laser that locks on to targets.',
        where: 'Dr. Eggman’s base, then his flying ship.',
    },
    {
        id: 'big',
        title: 'Big, the cat',
        summary: 'The biggest and slowest of the six, and happiest with a rod in his hands.',
        where: 'A hut in the trees of Mystic Ruins.',
    },
    {
        id: 'eggman',
        title: 'Dr. Eggman, the scientist',
        summary: 'A genius with a grudge against Sonic, also known as Dr. Robotnik.',
        where: 'Behind every robot you meet.',
    },
    {
        id: 'chaos',
        title: 'Chaos, the creature',
        summary: 'Living water in a monster’s shape, and Dr. Eggman’s weapon.',
        where: 'First seen in the streets of Station Square.',
    },
    {
        id: 'froggy',
        title: 'Froggy, the frog',
        summary: 'Big’s pal, a frog who has lately grown a tail.',
        where: 'On the loose.',
    },
    {
        id: 'zero',
        title: 'ZERO, the hunter',
        summary: 'Dr. Eggman’s robot hunter. Knock it down and it gets back up.',
        where: 'Close behind Amy.',
    },
    {
        id: 'bird',
        title: 'The bird, Amy’s companion',
        summary: 'Small, blue and on the run from Dr. Eggman.',
        where: 'With Amy.',
    },
];

export const SA_HOW_TO_PLAY: readonly SaHowTo[] = [
    {
        id: 'controls',
        title: 'The controller',
        summary: 'The same buttons work for everyone; each character’s own moves are in their entry below.',
        rows: [
            { label: 'Analog Thumb Pad', detail: 'Move. Tip it a little to walk, push it all the way to run.', buttons: ['stick'], short: 'Walk or run' },
            { label: 'A Button', detail: 'Jump. Each character jumps to a different height.', buttons: ['A'], short: 'Jump' },
            { label: 'B, X or Y Button', detail: 'Pick something up in front of you.', buttons: ['B', 'X', 'Y'], when: ['at the right spot'], short: 'Pick something up' },
            { label: 'B, X or Y Button, carrying on the move', detail: 'Throw it.', buttons: ['B', 'X', 'Y'], when: ['holding something', 'with a direction'], short: 'Throw it' },
            { label: 'B, X or Y Button, carrying and standing still', detail: 'Put it down.', buttons: ['B', 'X', 'Y'], when: ['holding something', 'standing still'], short: 'Put it down' },
            { label: 'B, X or Y Button, held while carrying', detail: 'Move the pad to shake it.', buttons: ['B', 'X', 'Y'], when: ['held', 'holding something', 'with a direction'], short: 'Shake it' },
            { label: 'L and R Triggers', detail: 'Turn the camera round you.', buttons: ['L', 'R'], short: 'Turn the camera' },
            { label: 'D-Pad', detail: 'Up or down, standing still, to look ahead.', buttons: ['dpad'], when: ['standing still'], short: 'Look ahead' },
            { label: 'D-Pad, in some places', detail: 'Zoom the camera.', buttons: ['dpad'], when: ['at the right spot'], short: 'Zoom the camera' },
            { label: 'Start Button', detail: 'Pause.', buttons: ['start'], short: 'Pause' },
            { label: 'A, B, X, Y and Start together', detail: 'Back to the title screen.', buttons: ['start'], with: ['A', 'B', 'X', 'Y'], short: 'Back to the title screen' },
        ],
        notes: ['While carrying something you can walk and run, but not use your character’s own moves.'],
    },
    {
        id: 'sonic',
        title: 'Playing as Sonic',
        pad: 'dreamcast',
        summary: 'Get to the end of the stage, usually a capsule full of animals, as fast as you can.',
        rows: [
            { label: 'Spin attack', detail: 'Jump (A) and land on an enemy.' },
            { label: 'Homing attack', detail: 'A again in the air: Sonic darts at the nearest enemy, or straight ahead with none near.', buttons: ['A'], when: ['in the air'] },
            { label: 'Spin dash', detail: 'Hold B or X to spin on the spot, let go to shoot off. Steer with the pad.', buttons: ['B', 'X'], when: ['held'] },
            { label: 'Light speed dash', detail: 'With the Light Speed Shoes: hold B or X until Sonic glows, then let go to zip along a line of rings.', buttons: ['B', 'X'], when: ['held'] },
            { label: 'Light speed attack', detail: 'With the Ancient Light as well: let go of B or X with enemies close, and Sonic hits all of them.', buttons: ['B', 'X'], when: ['held'] },
        ],
    },
    {
        id: 'tails',
        title: 'Playing as Tails',
        pad: 'dreamcast',
        summary: 'Each stage is a race: reach the goal before your rival does. Flying lets you cut corners.',
        rows: [
            { label: 'Fly', detail: 'A in the air spins his tails. He tires after a while and drops.', buttons: ['A'], when: ['in the air'] },
            { label: 'Fly higher', detail: 'Hold A to climb.', buttons: ['A'], when: ['held', 'flying'] },
            { label: 'Drop', detail: 'B or X while flying, or just let go.', buttons: ['B', 'X'], when: ['flying'] },
            { label: 'Tail spin', detail: 'B or X on the ground whips round and hits anything nearby.', buttons: ['B', 'X'] },
            { label: 'Rapid tail attack', detail: 'With the Rhythm Badge: hold B or X to keep spinning.', buttons: ['B', 'X'], when: ['held'] },
        ],
        notes: ['A bar along the foot of the screen shows how far along each racer is.'],
    },
    {
        id: 'knuckles',
        title: 'Playing as Knuckles',
        pad: 'dreamcast',
        summary: 'Find three pieces of the Master Emerald hidden around the stage.',
        rows: [
            { label: 'Glide', detail: 'Hold A after a jump and steer with the pad. Let go to drop, hold it again to glide again. His fists hurt enemies; anything else bumping them hurts him.', buttons: ['A'], when: ['held', 'in the air'] },
            { label: 'Climb', detail: 'Glide into a wall to grab on, then climb with the pad.', buttons: ['stick'], when: ['at the right spot'] },
            { label: 'Jump off a wall', detail: 'A, while climbing.', buttons: ['A'], when: ['at the right spot'] },
            { label: 'Punch', detail: 'B or X. Two quick punches, and the third is a charging blow.', buttons: ['B', 'X'] },
            { label: 'Dig', detail: 'With the Shovel Claw: B or X together with A on grass or earth turns up whatever is buried.', buttons: ['B', 'X'], with: ['A'], when: ['at the right spot'] },
        ],
        notes: [
            'The radar’s colour and beat say how near a piece is. Try the ground and the enemies too.',
        ],
    },
    {
        id: 'amy',
        title: 'Playing as Amy',
        pad: 'dreamcast',
        summary: 'Your goal is the balloon at the end; ZERO wants the bird before you get there.',
        rows: [
            { label: 'Hammer', detail: 'B or X, walking or standing. ZERO goes over when hit, but gets up again.', buttons: ['B', 'X'] },
            { label: 'Hammer jump', detail: 'B or X at a full run, once the hammer is out: she vaults far higher than a jump.', buttons: ['B', 'X'], when: ['running'] },
            { label: 'Jump attack', detail: 'B or X in the air.', buttons: ['B', 'X'], when: ['in the air'] },
            { label: 'Spinning hammer', detail: 'With the Warrior Feather: hold B or X and turn the pad in circles. Keep it up too long and she gets dizzy.', buttons: ['B', 'X'], when: ['held', 'with a direction'] },
        ],
        notes: [
            'ZERO stays down only for a moment, and once it has taken a few hits it stops going down at all.',
        ],
    },
    {
        id: 'gamma',
        title: 'Playing as E-102 Gamma',
        pad: 'dreamcast',
        summary: 'Blast your way to the target at the end before the clock runs down.',
        rows: [
            { label: 'Lock on', detail: 'Hold B or X and sweep the beam across enemies to mark them.', buttons: ['B', 'X'], when: ['held'] },
            { label: 'Fire', detail: 'Let go of B or X: a homing missile for every enemy marked.', buttons: ['B', 'X'], when: ['held'], short: 'Let go to fire' },
            { label: 'Roll', detail: 'Wheels come out at top speed. A puts him back on his feet.', buttons: ['A'], when: ['running'], short: 'Stop rolling' },
            { label: 'Hover', detail: 'With the Jet Booster: hold A in the air to sink slowly; let go to drop, hold again to catch yourself.', buttons: ['A'], when: ['held', 'in the air'] },
        ],
        notes: [
            'The clock runs down. Each kill puts seconds back, and a big volley puts back more than single shots.',
            'A countdown warns you when five seconds are left.',
        ],
    },
    {
        id: 'big',
        title: 'Playing as Big',
        pad: 'dreamcast',
        summary: 'Fish Froggy out of the water. Other fish are there for the catching too, weighed as you land them.',
        rows: [
            { label: 'Cast', detail: 'Face the water and hold B or X to show a marker, move it with the pad, then let go to cast.', buttons: ['B', 'X'], when: ['held', 'at the right spot'] },
            { label: 'Tease', detail: 'The pad twitches the lure.', buttons: ['stick'], when: ['at the right spot'], short: 'Twitch the lure' },
            { label: 'Hook', detail: 'Down on the pad sets the hook on a bite.', buttons: ['stick'], when: ['at the right spot'], short: 'Set the hook' },
            { label: 'Reel in fast', detail: 'A.', buttons: ['A'], when: ['at the right spot'] },
            { label: 'Reel in slowly', detail: 'B or X.', buttons: ['B', 'X'], when: ['at the right spot'] },
            { label: 'Steer the rod', detail: 'Use the pad as you reel, to keep the line from snapping or the fish from slipping off.', buttons: ['stick'], when: ['at the right spot'] },
            { label: 'Fight', detail: 'Cast the lure at an enemy, or swing the rod with B or X when one is close.', buttons: ['B', 'X'], when: ['in battle'], short: 'Swing the rod' },
            { label: 'Lift', detail: 'B or X: Big can pick up, throw, push and pull things too heavy for anyone else.', buttons: ['B', 'X'], short: 'Lift heavy things' },
            { label: 'Swim', detail: 'The Life Belt keeps Big up. Hold A to sink and walk along the bottom.', buttons: ['A'], when: ['held', 'in water'], short: 'Sink' },
        ],
    },
    {
        id: 'rings',
        title: 'Rings and lives',
        summary: 'Rings are your health: a hit costs you your rings, and only a hit with none costs a life.',
        notes: ['An extra life for each 100. A fall from the course costs one whatever you hold.', 'Out of lives: start the stage over, or quit.'],
    },
    {
        id: 'boxes',
        title: 'Item boxes and markers',
        summary: 'Break a box for what it shows; touch a marker to come back there.',
        rows: [
            { label: 'Rings', detail: 'A handful of rings.' },
            { label: 'Invincibility', detail: 'A few seconds where nothing hurts.' },
            { label: 'Shield', detail: 'Soaks up a hit.' },
            { label: 'Magnetic shield', detail: 'Draws rings to you; a hit ends it.' },
            { label: 'Speed shoes', detail: 'Faster for a few seconds.' },
            { label: 'Extra life', detail: 'One more life.' },
        ],
        notes: [
            'Point markers: a lost life restarts you at the last one touched, with the clock as it read then.',
            'Glowing orbs give hints.',
        ],
    },
    {
        id: 'fields',
        title: 'Adventure Fields and Action Stages',
        summary: 'Explore Station Square, Mystic Ruins and the Egg Carrier at your own pace; the stages are where the clock and goals are.',
        notes: [
            'No timer out here. Explore for stage entrances, people and upgrades; some doors want a key or a stone from close by.',
            'Bosses are fought in the fields, between stages, and rings guard you there as in a stage.',
        ],
    },
    {
        id: 'upgrades',
        title: 'Upgrades',
        summary: 'Each character has upgrades hidden in the fields, and each one is theirs for good.',
        notes: ['Inventory’s Upgrades show what you’ve found, and the Map pins where each one waits for its character.'],
    },
    {
        id: 'emblems',
        title: 'Emblems and Trial',
        summary: 'Win emblems in stages, mini-games, the fields and the Chao Race: 130 in all.',
        notes: [
            'Every action stage has three for each character who plays it, C, B and A, each harder than the last; clearing a stage wins the next one you lack.',
            'Trial on the main menu replays any stage or mini-game you have cleared, and Emblem Results shows what each character has won.',
        ],
    },
    {
        id: 'mini-games',
        title: 'Mini-games',
        summary: 'Breaks from the stages, some only for certain characters.',
        rows: [
            { label: 'Hedgehog Hammer', detail: 'Amy: whack the Sonic dolls that pop up and leave the Dr. Eggman ones alone.' },
            { label: 'Sand Hill', detail: 'Sonic and Tails: board down the dunes; A jumps.' },
            { label: 'Sky Chase', detail: 'Sonic and Tails: fly the plane and shoot. Aim with the pad, tap A, B or X to fire, hold to lock on and let go for missiles.' },
            { label: 'Twinkle Circuit', detail: 'Everyone: a race round a track. A drives, B or X brakes, the triggers help you slide.' },
        ],
    },
    {
        id: 'chao',
        title: 'The Chao Gardens',
        summary: 'Each field has a safe garden where you can hatch and raise Chao, small creatures from eggs you find.',
        notes: [
            'Race grown Chao at the Chao Stadium, or pair two for a new egg.',
            'A Chao changes to look like the small animals you hand it, freed from the stages’ robots.',
            'A garden’s clock stops when nobody is in it. Chao Adventure, on a VMU, takes a Chao out walking.',
        ],
    },
    {
        id: 'saving',
        title: 'Saving',
        summary: 'Your memory card holds three files, and the game saves on its own.',
        notes: [
            'The game writes to the card by itself after each stage, boss and scene. Leave the power on and the card in while it plays.',
            'Options → File Change swaps to another file.',
        ],
    },
];
