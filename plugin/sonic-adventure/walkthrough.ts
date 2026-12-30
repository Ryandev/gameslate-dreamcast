import { guard, type Condition, type Walkthrough, type WalkthroughChapter, type WalkthroughStep } from '@mabelguide/sdk';
import { eventFlag, SA_LAST_STORY_FLAG } from './pins.js';
import { getPlaceName, SA_PLACES } from './places.js';
import { FLAG_ALL_CLEAR, FLAG_CLEAR_LAST, storyClearFlagOf, type SaStoryCharacter } from './progress.js';
import { CHARACTER_NAMES } from './source.js';
import { playedFlag, STORY_ENDED, storyPlace, toldTo, type SaStoryId } from './story.js';

/*
 * What to do next in each character's story (SA-39 to SA-41): a chapter a character, a step for
 * each place the story waits for the player to go. A step ends where the game's own record of the
 * story (story.ts) says that wait is over, or, a little sooner, on the event flag the wait is for. So
 * it never ends on standing near a place, and nothing used up undoes one. The directions are our own;
 * an area is numbered as the Map numbers it. No title names a person, a boss or a turn of the story.
 */

interface Step {
    readonly id: string;
    /** the place it sends the player to (places.ts) */
    readonly at: string;
    readonly title: string;
    readonly text: string;
    /** where the story stands once it's done: the section and the step in it, or -1 for the way there
     * from the section before, with whatever stage or fight lies on it (story.ts) */
    readonly until: readonly [section: number, seq: number] | 'end';
    /** the event flag the story waits for here, where one says it sooner */
    readonly flag?: number;
}

/** An action stage to clear: done as the story records it cleared. */
const clear = (c: SaStoryCharacter, stage: number, at: string, until: readonly [number, number], text: string): Step => ({
    id: at,
    at,
    title: getPlaceName(at),
    text,
    until,
    flag: storyClearFlagOf(c, stage),
});

const SQUARE = 'station-square';
const RUINS = 'mystic-ruins';
const SHIP = 'egg-carrier';
/* the story takes the player there by itself: its steps name no place, which would tell a turn (SA-19) */
const PAST = 'the-past';
/* a place whose name is the boss's (SA-41), so its step names none either */
const LAST_FIGHT = 'perfect-chaos';

const ENDING = 'Let the ending and the credits play: only then does the story count as finished.';

const SONIC: readonly Step[] = [
    { id: 'start', at: SQUARE, title: 'Station Square at night', text: 'The opening leads straight into a first fight, outside the city hall. Win it.', until: [1, 0] },
    clear('sonic', 1, 'emerald-coast', [1, 3], 'Go through the hotel (area 5) and out past the pool to the beach.'),
    { id: 'workshop', at: RUINS, title: 'The workshop, Mystic Ruins', text: 'Take the train to Mystic Ruins, then go up to the workshop at the top of the cliff.', until: [2, 2] },
    { id: 'workshop-fight', at: RUINS, title: 'The fight at the workshop', text: 'Win the fight that starts outside the workshop.', until: [2, 4] },
    {
        id: 'wind-stone',
        at: RUINS,
        title: 'The Wind Stone',
        text: 'The stone now lies near the workshop. Carry it to the cave in area 1 where the wind blows, and set it on the stand there.',
        until: [2, 6],
        flag: 149,
    },
    clear('sonic', 2, 'windy-valley', [2, 6], 'Step into the wind in the cave you opened: it carries you up.'),
    {
        id: 'sewer',
        at: SQUARE,
        title: 'Under Station Square',
        text: 'Take the train back to Station Square and go out to area 4. A manhole there is open: go down it, take the Light Speed Shoes, and use the dash they give you along the rings to come up in area 1.',
        until: [3, 3],
    },
    {
        id: 'casino-doors',
        at: SQUARE,
        title: 'The doors of Casinopolis',
        text: 'Go on to area 2. A switch near Casinopolis lays out a line of rings: a light speed dash along them takes you to the button that opens its doors.',
        until: [3, 5],
        flag: 135,
    },
    clear('sonic', 9, 'casinopolis', [3, 5], 'Its doors are open: go in from area 2 of Station Square.'),
    {
        id: 'ice-stone',
        at: SQUARE,
        title: 'The Ice Stone',
        text: 'The stone lies in the alley by Casinopolis. Pick it up and take the train to Mystic Ruins with it in your hands.',
        until: [5, 0],
    },
    {
        id: 'ice-cave',
        at: RUINS,
        title: 'The way to Ice Cap',
        text: 'The rock west of the station has opened. Carry the Ice Stone through to area 2 and set it on the stand by the cave. If you came without it, it still lies in Station Square, where you found it.',
        until: [5, 3],
        flag: 152,
    },
    clear('sonic', 8, 'ice-cap', [5, 3], 'Climb the ladder inside the cave in area 2 of Mystic Ruins.'),
    { id: 'station-fights', at: RUINS, title: 'Back to the station, Mystic Ruins', text: 'Head back to area 1, towards the station. Two fights follow, one after the other.', until: [5, 10] },
    { id: 'workshop-again', at: RUINS, title: 'The workshop again', text: 'Climb back up to the workshop on the cliff.', until: [6, -1] },
    clear('sonic', 36, 'sky-chase-act-1', [6, 1], 'It starts by itself. Hold the fire button while you aim to lock on to targets, then let go.'),
    { id: 'casino-area', at: SQUARE, title: 'Outside Casinopolis', text: 'Walk to area 2 of Station Square, where Casinopolis stands.', until: [6, 3] },
    { id: 'park-lift', at: SQUARE, title: 'The way to Twinkle Park', text: 'Go back to area 4 and over to the lift that goes up to Twinkle Park.', until: [7, -1] },
    clear('sonic', 3, 'twinkle-park', [7, 1], 'Its way in is in area 6 of Station Square, up the lift from area 4.'),
    {
        id: 'card',
        at: SQUARE,
        title: 'The employee card',
        text: 'A card lies on the grass in area 4 of Station Square. Hold it up to the reader by the lift there: that opens the way to Speed Highway.',
        until: [8, -1],
        flag: 140,
    },
    clear('sonic', 4, 'speed-highway', [8, 1], 'Ride the lift the card opened, in area 4 of Station Square.'),
    { id: 'casino-area-again', at: SQUARE, title: 'Outside Casinopolis again', text: 'Go to area 2 of Station Square once more.', until: [8, 1] },
    { id: 'train-to-ruins', at: RUINS, title: 'The train to Mystic Ruins', text: 'The trains run again: take one to Mystic Ruins.', until: [9, 0] },
    {
        id: 'mountain-gate',
        at: RUINS,
        title: 'The gate to Red Mountain',
        text: 'Go to area 2 of Mystic Ruins, down on the fallen island. A monkey in a cage keeps the gate shut: only a light speed attack breaks the cage. The Ancient Light, on this same island, teaches you that.',
        until: [10, -1],
        flag: 153,
    },
    clear('sonic', 5, 'red-mountain', [10, 1], 'Go in through the open gate in area 2 of Mystic Ruins.'),
    clear('sonic', 37, 'sky-chase-act-2', [10, 1], 'It follows Red Mountain by itself. Hold the fire button while you aim to lock on to targets, then let go.'),
    { id: 'deck', at: SHIP, title: 'The Egg Carrier’s deck', text: 'Go along the deck, down on the Map, until the ship changes shape.', until: [10, 5] },
    { id: 'to-sky-deck', at: SHIP, title: 'The way to Sky Deck', text: 'With the ship changed, go on along the deck, down on the Map (outside, area 2): the hatch to Sky Deck opens as you reach its end.', until: [11, -1] },
    clear('sonic', 6, 'sky-deck', [11, 1], 'Go down the hatch at the end of the deck.'),
    { id: 'upper-deck', at: SHIP, title: 'Up to the upper deck', text: 'Take the round lift in the hall up to the deck. A fight follows.', until: [11, 7] },
    {
        id: 'ship-shape',
        at: SHIP,
        title: 'The ship’s controls',
        text: 'Go into the control room (outside, area 4) from the upper deck, and use the switch there to change the ship back to its first shape.',
        until: [11, 9],
    },
    { id: 'deck-fight', at: SHIP, title: 'The deck again', text: 'Leave the control room for the deck (outside, area 1) and go up along it on the Map until the next fight starts.', until: [11, 12] },
    { id: 'jungle', at: RUINS, title: 'The jungle, Mystic Ruins', text: 'You come down in the jungle (area 3), and a scene shows you the way on.', until: [13, -1] },
    clear('sonic', 7, 'lost-world', [13, 1], 'Go into the temple that rose out of the ground in the jungle, area 3 of Mystic Ruins.'),
    { id: 'past', at: PAST, title: 'The shrine', text: 'Walk up to the shrine and the small figures before it.', until: [14, -1] },
    {
        id: 'base-gate',
        at: RUINS,
        title: 'The gate in the jungle',
        text: 'Find the base’s gate in the jungle (area 3). Each of its six switches also flips the ones beside it: get all six lit at once and it opens.',
        until: [15, -1],
        flag: 160,
    },
    clear('sonic', 10, 'final-egg', [15, 1], 'Go through the base (area 4 of Mystic Ruins) and in.'),
    { id: 'ending', at: RUINS, title: 'The end of the story', text: `One last fight follows Final Egg. ${ENDING}`, until: 'end' },
];

const TAILS: readonly Step[] = [
    { id: 'start', at: SQUARE, title: 'Station Square by day', text: 'Let the opening play. It ends in the hotel, by the beach.', until: [1, -1] },
    { id: 'workshop', at: RUINS, title: 'The workshop, Mystic Ruins', text: 'Take the train to Mystic Ruins and go up to the workshop at the top of the cliff.', until: [1, 2] },
    { id: 'workshop-fight', at: RUINS, title: 'The fight at the workshop', text: 'Win the fight that starts outside the workshop.', until: [1, 4] },
    {
        id: 'wind-stone',
        at: RUINS,
        title: 'The Wind Stone',
        text: 'The stone now lies near the workshop. Carry it to the cave in area 1 where the wind blows, and set it on the stand there.',
        until: [1, 6],
        flag: 212,
    },
    clear('tails', 2, 'windy-valley', [1, 6], 'Step into the wind in the cave you opened, then win the race to the emerald.'),
    clear('tails', 9, 'casinopolis', [2, 3], 'Take the train to Station Square. Casinopolis is in area 2: touch the button that opens its doors, then win the race there too.'),
    {
        id: 'ice-stone',
        at: SQUARE,
        title: 'The Ice Stone',
        text: 'The stone lies in the alley by Casinopolis. Pick it up and take the train to Mystic Ruins with it in your hands.',
        until: [4, 0],
    },
    {
        id: 'ice-cave',
        at: RUINS,
        title: 'The way to Ice Cap',
        text: 'The rock west of the station has opened. Carry the Ice Stone through to area 2 and set it on the stand by the cave. If you came without it, it still lies in Station Square, where you found it.',
        until: [4, 3],
        flag: 215,
    },
    clear('tails', 8, 'ice-cap', [4, 3], 'Climb the ladder inside the cave in area 2 of Mystic Ruins.'),
    { id: 'station-fights', at: RUINS, title: 'Back to the station, Mystic Ruins', text: 'Head back to area 1, towards the station. Two fights follow, one after the other.', until: [4, 10] },
    { id: 'workshop-again', at: RUINS, title: 'The workshop again', text: 'Go back up to the workshop on the cliff.', until: [5, -1] },
    clear('tails', 36, 'sky-chase-act-1', [5, 1], 'It starts by itself. Hold the fire button while you aim to lock on to targets, then let go.'),
    { id: 'jungle', at: RUINS, title: 'The jungle, Mystic Ruins', text: 'Scenes follow in the jungle, then back by the station (area 1).', until: [5, 4] },
    { id: 'to-sand-hill', at: RUINS, title: 'The way to Sand Hill', text: 'Ride the mine cart in area 1 back to the jungle (area 3), and go to its west side, left on the Map: the way to Sand Hill is there.', until: [6, -1] },
    clear('tails', 38, 'sand-hill', [6, 1], 'Ride the board to the bottom.'),
    { id: 'badge', at: PAST, title: 'The Rhythm Badge', text: 'Look round the village you find yourself in: the Rhythm Badge is on its west side, left on the Map.', until: [6, 3], flag: 219 },
    { id: 'village', at: PAST, title: 'The village', text: 'With the badge, go on through the middle of the village until a scene starts.', until: [7, -1] },
    { id: 'workshop-night', at: RUINS, title: 'The workshop at night', text: 'Go up to the workshop once more.', until: [8, -1] },
    clear('tails', 37, 'sky-chase-act-2', [8, 1], 'It starts by itself. Hold the fire button while you aim to lock on to targets, then let go.'),
    { id: 'deck', at: SHIP, title: 'The Egg Carrier’s deck', text: 'Go along the deck, down on the Map, until the ship changes shape.', until: [8, 5] },
    { id: 'to-sky-deck', at: SHIP, title: 'The way to Sky Deck', text: 'With the ship changed, go on along the deck, down on the Map (outside, area 2): the hatch to Sky Deck opens as you reach its end.', until: [9, -1] },
    clear('tails', 6, 'sky-deck', [9, 1], 'Go down the hatch at the end of the deck.'),
    { id: 'upper-deck', at: SHIP, title: 'Up to the upper deck', text: 'Take the round lift in the hall up to the deck. A fight follows.', until: [10, -1] },
    { id: 'city-again', at: SQUARE, title: 'Station Square again', text: 'Scenes play by the station, and lead on to Speed Highway.', until: [10, 4] },
    clear('tails', 4, 'speed-highway', [10, 5], 'It starts by itself. Reach the end before your rival does.'),
    { id: 'casino-area', at: SQUARE, title: 'Outside Casinopolis', text: 'Go to area 2 of Station Square. A last fight starts there: win it.', until: [10, 7] },
    { id: 'ending', at: RUINS, title: 'The end of the story', text: ENDING, until: 'end' },
];

const KNUCKLES: readonly Step[] = [
    { id: 'start', at: RUINS, title: 'The island', text: 'Let the opening play. It ends in Station Square.', until: [1, -1] },
    clear('knuckles', 4, 'speed-highway', [1, 4], 'From area 4 of Station Square go to area 1: the way into Speed Highway is there. Find the three pieces.'),
    clear('knuckles', 9, 'casinopolis', [2, 1], 'Go through the hotel (area 5) to area 2 of Station Square, and touch the button that opens Casinopolis’s doors. Three more pieces are inside.'),
    { id: 'past-village', at: PAST, title: 'The village', text: 'Walk on through the village until a scene starts.', until: [3, -1] },
    { id: 'hotel', at: SQUARE, title: 'The hotel, Station Square', text: 'Go from outside Casinopolis into the hotel (area 5).', until: [3, 3] },
    { id: 'hotel-lift', at: SQUARE, title: 'The lift in the hotel', text: 'A lift in the hotel now goes up. Ride it, and win the fight at the top.', until: [3, 4] },
    { id: 'claw', at: RUINS, title: 'The Shovel Claw', text: 'In Mystic Ruins, go down to the low ground of area 1, near the way to the Chao Garden. The Shovel Claw is there: it lets you dig.', until: [4, 6], flag: 281 },
    {
        id: 'mountain-gate',
        at: RUINS,
        title: 'The gates to Red Mountain',
        text: 'Go to area 2 of Mystic Ruins, down on the fallen island. Dig up the switch from the mound of earth, carry it to each monkey’s cage and press it there: a gate opens with each cage.',
        until: [4, 6],
        flag: 272,
    },
    clear('knuckles', 5, 'red-mountain', [4, 6], 'Go in through the gate in area 2 of Mystic Ruins and find three more pieces.'),
    { id: 'station-fights', at: RUINS, title: 'Back to the station, Mystic Ruins', text: 'Head back to area 1, towards the station. Two fights follow, one after the other.', until: [4, 13] },
    {
        id: 'statues',
        at: RUINS,
        title: 'The temple’s two statues',
        text: 'Ride the mine cart to the jungle (area 3). A gold statue and a silver one belong in the stands by the temple door: the gold lies near the temple, the silver has to be dug up.',
        until: [5, -1],
        flag: 279,
    },
    clear('knuckles', 7, 'lost-world', [5, 1], 'Go in between the two statues, in the jungle (area 3 of Mystic Ruins).'),
    { id: 'past-shrine', at: PAST, title: 'The shrine', text: 'Climb the steps to the top of the shrine.', until: [6, -1] },
    { id: 'altar', at: RUINS, title: 'The altar on the island', text: 'You are back on the island (area 2 of Mystic Ruins), and a scene plays there.', until: [6, 4] },
    { id: 'to-the-ship', at: RUINS, title: 'The base in the jungle', text: 'Ride the mine cart to the jungle (area 3) and go to the gate of the base, at its top on the Map.', until: [7, -1] },
    { id: 'deck', at: SHIP, title: 'The Egg Carrier’s deck', text: 'Go along the deck, up on the Map, until the ship changes shape. You go on from the upper deck.', until: [7, 5] },
    { id: 'pool', at: SHIP, title: 'The pool on the Egg Carrier', text: 'Go to the pool (outside, area 6), and down where the water was: the hatch to Sky Deck is there.', until: [8, -1] },
    clear('knuckles', 6, 'sky-deck', [8, 1], 'Go down the hatch at the bottom of the pool. The last three pieces are inside.'),
    { id: 'past-fire', at: PAST, title: 'The shrine again', text: 'Go up to the small figures before the shrine.', until: [9, -1] },
    { id: 'deck-fight', at: SHIP, title: 'The deck again', text: 'Leave the pool for the deck (outside, area 1) and go up along it on the Map until a last fight starts.', until: [9, 6] },
    { id: 'ending', at: RUINS, title: 'The end of the story', text: ENDING, until: 'end' },
];

const AMY: readonly Step[] = [
    { id: 'start', at: SQUARE, title: 'Station Square at dusk', text: 'Let the opening play. It ends outside the city hall (area 1).', until: [1, 4] },
    { id: 'casino-area', at: SQUARE, title: 'Outside Casinopolis', text: 'Go through the hotel (area 5) to area 2 of Station Square.', until: [1, 5] },
    { id: 'park-lift', at: SQUARE, title: 'The way to Twinkle Park', text: 'Go to area 4 and over to the lift that goes up to Twinkle Park.', until: [1, 6] },
    clear('amy', 3, 'twinkle-park', [1, 8], 'It starts by itself. Keep running from what chases you, and grab the balloon at the end.'),
    { id: 'after-park', at: SQUARE, title: 'Out of Twinkle Park', text: 'Go back down to area 4 of Station Square.', until: [2, -1] },
    { id: 'cell', at: SHIP, title: 'Out of the cell', text: 'Once the door opens, leave the cells (inside, area 4) for the next room (inside, area 3).', until: [2, 4] },
    {
        id: 'hammer',
        at: SHIP,
        title: 'Hedgehog Hammer',
        text: 'Play the machine in this room and beat its best score: hit the Sonics, yellow ones above all, and leave the Eggmans. It opens the way on, and wins the Warrior Feather.',
        until: [2, 5],
        flag: 331,
    },
    clear('amy', 12, 'hot-shelter', [3, 1], 'Go out to the hall (inside, area 2) and hit the small button by Hot Shelter’s door with the hammer.'),
    { id: 'past', at: PAST, title: 'The village', text: 'Walk through the village and on to the shrine (area 2).', until: [4, -1] },
    { id: 'ship-decks', at: SHIP, title: 'Back on the Egg Carrier', text: 'Go from the pool (outside, area 6) to the upper deck (outside, area 3).', until: [5, -1] },
    { id: 'to-the-ruins', at: RUINS, title: 'On to Mystic Ruins', text: 'Scenes play in Station Square, then the train takes you to Mystic Ruins.', until: [6, 1] },
    { id: 'jungle', at: RUINS, title: 'The jungle, Mystic Ruins', text: 'Ride the mine cart in area 1 to the jungle (area 3), and go to the gate of the base, at its top on the Map.', until: [6, 2] },
    {
        id: 'base-gate',
        at: RUINS,
        title: 'The gate in the jungle',
        text: 'Each of the gate’s six switches also flips the ones beside it: get all six lit at once and it opens.',
        until: [6, 3],
        flag: 337,
    },
    clear('amy', 10, 'final-egg', [7, 1], 'Go through the base (area 4 of Mystic Ruins) and in. The Long Hammer can still be won on the Egg Carrier first.'),
    { id: 'raft', at: SHIP, title: 'The raft to the Egg Carrier', text: 'The ship lies in the sea. Take the raft from Mystic Ruins out to it.', until: [8, 2] },
    { id: 'deck-fight', at: SHIP, title: 'The fight on the deck', text: 'Win the fight that starts on the deck.', until: [8, 4] },
    { id: 'ending', at: SHIP, title: 'The end of the story', text: ENDING, until: 'end' },
];

const E102: readonly Step[] = [
    { id: 'base', at: RUINS, title: 'The base, Mystic Ruins', text: 'Go to the training room’s door, on the upper floor of the base (area 4).', until: [0, 3] },
    clear('e-102', 10, 'final-egg', [0, 5], 'It starts by itself. Hold the fire button and sweep the beam over several targets, then let go.'),
    { id: 'base-again', at: RUINS, title: 'Report back', text: 'Go down to the lower floor of the base (area 4), to its left side on the Map. A fight follows.', until: [0, 10] },
    { id: 'orders', at: SHIP, title: 'Orders on the Egg Carrier', text: 'Let the scene in the hall play: it ends in Station Square.', until: [2, -1] },
    clear('e-102', 1, 'emerald-coast', [3, 1], 'Go through the hotel (area 5 of Station Square) and out past the pool to the beach.'),
    { id: 'past', at: PAST, title: 'The shrine', text: 'Walk on to the shrine.', until: [4, -1] },
    { id: 'cells', at: SHIP, title: 'The cells', text: 'From the hall (inside, area 2) go through the room with the machine (area 3) to the cells (area 4).', until: [4, 7] },
    {
        id: 'booster',
        at: SHIP,
        title: 'The Jet Booster',
        text: 'Go back to the hall. When the scene is over, go through the door on its upper floor (inside, area 1): the Jet Booster is down in that room.',
        until: [4, 10],
        flag: 393,
    },
    { id: 'upper-deck', at: SHIP, title: 'Up to the upper deck', text: 'Take the round lift in the hall up to the deck. A fight follows.', until: [5, -1] },
    {
        id: 'wind-stone',
        at: RUINS,
        title: 'The Wind Stone',
        text: 'Find the stone in area 1 of Mystic Ruins, carry it to the cave where the wind blows, and set it on the stand there.',
        until: [6, 1],
        flag: 401,
    },
    clear('e-102', 2, 'windy-valley', [6, 1], 'Step into the wind in the cave you opened, in area 1 of Mystic Ruins. A fight waits at the end.'),
    {
        id: 'mountain-gate',
        at: RUINS,
        title: 'The gate to Red Mountain',
        text: 'Go to area 2 of Mystic Ruins, down on the fallen island, and shoot the monkey’s cage open: the gate opens with it.',
        until: [7, -1],
        flag: 403,
    },
    clear('e-102', 5, 'red-mountain', [7, 1], 'Go in through the gate in area 2 of Mystic Ruins. A fight waits at the end.'),
    { id: 'raft', at: SHIP, title: 'The raft to the Egg Carrier', text: 'The ship lies in the sea. Take the raft from Mystic Ruins out to it.', until: [8, 1] },
    clear('e-102', 12, 'hot-shelter', [8, 3], 'Go down inside the ship. Its door is on the lower floor of the hall (inside, area 2). A fight waits at the end.'),
    { id: 'deck-fight', at: SHIP, title: 'The deck again', text: 'Go back out to the deck (outside, area 1) and up along it on the Map until a last fight starts.', until: [8, 7] },
    { id: 'ending', at: SHIP, title: 'The end of the story', text: ENDING, until: 'end' },
];

const BIG: readonly Step[] = [
    { id: 'start', at: RUINS, title: 'The hut in the jungle', text: 'Let the opening play. It ends in Station Square.', until: [1, -1] },
    { id: 'city-hall', at: SQUARE, title: 'Outside the city hall', text: 'Go to area 1 of Station Square.', until: [1, 3] },
    { id: 'sewer', at: SQUARE, title: 'Under Station Square', text: 'Go down into the sewer (area 3) and through it, back up to area 4.', until: [1, 6] },
    clear('big', 3, 'twinkle-park', [1, 7], 'Ride the lift in area 4 of Station Square, go in from area 6, and catch Froggy.'),
    {
        id: 'ice-stone',
        at: SQUARE,
        title: 'The Ice Stone',
        text: 'The stone lies in area 4 of Station Square. Pick it up and take the train to Mystic Ruins with it in your hands.',
        until: [2, -1],
    },
    {
        id: 'ice-cave',
        at: RUINS,
        title: 'The way to Ice Cap',
        text: 'The rock west of the station has opened. Carry the Ice Stone through to area 2 and set it on the stand by the cave. If you came without it, it still lies in Station Square, where you found it.',
        until: [2, 3],
        flag: 462,
    },
    clear('big', 8, 'ice-cap', [2, 3], 'Climb the ladder inside the cave in area 2 of Mystic Ruins, and catch Froggy. The Life Belt lies in the cave.'),
    { id: 'station', at: RUINS, title: 'Back to the station, Mystic Ruins', text: 'Go back to area 1, by the station.', until: [3, -1] },
    clear('big', 1, 'emerald-coast', [4, 1], 'Take the train to Station Square, then go through the hotel (area 5) to the beach, and catch Froggy.'),
    clear('big', 12, 'hot-shelter', [5, 1], 'Its door is on the lower floor of the hall (inside, area 2). Stand on the small button to open it, and catch Froggy inside.'),
    { id: 'past', at: PAST, title: 'The shrine', text: 'Walk on to the shrine.', until: [6, -1] },
    { id: 'deck-fight', at: SHIP, title: 'The deck again', text: 'Take the monorail or the round lift up to the deck (outside, area 1) and go up along it on the Map until a last fight starts.', until: [6, 6] },
    { id: 'plane', at: SHIP, title: 'The end of the deck', text: 'Go on along the deck to its very end, up on the Map.', until: [7, -1] },
    { id: 'ending', at: RUINS, title: 'The end of the story', text: ENDING, until: 'end' },
];

const LAST_STORY: readonly Step[] = [
    { id: 'scenes', at: RUINS, title: 'Mystic Ruins again', text: 'Scenes follow in the jungle, on the island and by the station.', until: [1, 7] },
    { id: 'island', at: RUINS, title: 'The island', text: 'Go to area 2 of Mystic Ruins, and across the island to the altar at its foot on the Map.', until: [2, -1] },
    { id: 'past', at: PAST, title: 'The shrine', text: 'Go up to the shrine, stopping for each scene, and climb its steps.', until: [3, -1] },
    { id: 'jungle', at: RUINS, title: 'The jungle once more', text: 'A scene plays on the island. Then go back to area 1 and ride the mine cart to the jungle (area 3).', until: [3, 2] },
    { id: 'end', at: LAST_FIGHT, title: 'The last fight', text: `It starts by itself. Keep your rings up and your speed high. ${ENDING}`, until: 'end' },
];

/** The six stories' steps, by character, and the last story's, in the order they're told. */
export const SA_STORY_STEPS: Readonly<Record<SaStoryId, readonly Step[]>> = {
    sonic: SONIC,
    tails: TAILS,
    knuckles: KNUCKLES,
    amy: AMY,
    'e-102': E102,
    big: BIG,
    last: LAST_STORY,
};

/* the chapters' order: the game's own (Emblem Results), the last story after the six */
const CHAPTERS: readonly SaStoryCharacter[] = ['sonic', 'tails', 'knuckles', 'amy', 'e-102', 'big'];

const possessive = (name: string): string => (name.endsWith('s') ? `${name}'` : `${name}'s`);
/** The step's link to its place on the Map; none where the name would tell. */
function linkTo(at: string): Pick<WalkthroughStep, 'locationId'> {
    guard(SA_PLACES.has(at), () => `sonic-adventure: no place ${at} for a step`);
    return at === PAST || at === LAST_FIGHT ? {} : { locationId: at };
}
const placeOf = (until: Step['until']): number => (until === 'end' ? STORY_ENDED : storyPlace(until[0], until[1]));

function characterStep(c: SaStoryCharacter, step: Step): WalkthroughStep {
    const told = toldTo(c, placeOf(step.until));
    return {
        id: `next-${c}-${step.id}`,
        title: step.title,
        text: step.text,
        ...linkTo(step.at),
        done: step.flag === undefined ? told : { any: [told, playedFlag(c, step.flag)] },
    };
}

/** Told once, the last story stays told: its record goes back to the start when it's played again,
 * and then its steps come round again. */
const lastStoryOver: Condition = { all: [eventFlag(FLAG_CLEAR_LAST), { not: { flag: SA_LAST_STORY_FLAG } }] };

const lastStoryChapter: WalkthroughChapter = {
    id: 'next-last',
    title: 'After the six stories',
    revealWhen: eventFlag(FLAG_ALL_CLEAR),
    steps: [
        {
            id: 'next-last-start',
            title: 'One more story',
            text: 'Go back to the title, and pick the new choice where you pick a character.',
            /* its record can't say this: left part way, it still stands where the player left it */
            done: { any: [eventFlag(FLAG_CLEAR_LAST), { flag: SA_LAST_STORY_FLAG }] },
        },
        ...LAST_STORY.map(step => ({
            id: `next-last-${step.id}`,
            title: step.title,
            text: step.text,
            ...linkTo(step.at),
            /* the record has no end of its own: the save's flag says it's over */
            done: step.until === 'end' ? lastStoryOver : { any: [toldTo('last', placeOf(step.until)), lastStoryOver] },
        })),
    ],
};

export const SA_WALKTHROUGH: Walkthrough = {
    chapters: [
        ...CHAPTERS.map(c => ({ id: `next-${c}`, title: `${possessive(CHARACTER_NAMES[c])} story`, steps: SA_STORY_STEPS[c].map(s => characterStep(c, s)) })),
        {
            id: 'next-six',
            title: 'The six stories',
            steps: [
                {
                    id: 'next-six-all',
                    /* shown at a story's end and in a trial, which may be before any has ended */
                    title: 'Finish the six stories',
                    text: 'Six characters each have a story. Go back to the title and pick a character whose story isn’t finished: Missions, under Stories, shows how far each has come.',
                    done: eventFlag(FLAG_ALL_CLEAR),
                },
            ],
        },
        lastStoryChapter,
    ],
};
