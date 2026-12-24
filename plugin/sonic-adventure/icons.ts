import { SA_UPGRADES } from './pins.js';
import { upgradeItemId } from './progress.js';
import { SA_CHARACTERS, type SaCharacter } from './source.js';

/*
 * The pictures the pack names, by icon id: the HUD's own, built on the player's PC from their disc
 * (tools/icons.ts); ids commit, the pictures don't (data-licensing.md). The ring is the one the HUD
 * draws beside the rings; each head the face it draws beside the lives, by the character played.
 * The upgrades and the emblem are pictures of the models the game draws (tools/pictures.ts).
 */

export const SA_RING_ICON = 'ring';

export const headIconId = (c: SaCharacter): string => `head-${c}`;

/** Every icon the icons asset builds. */
export const SA_ICON_IDS: readonly string[] = [SA_RING_ICON, ...SA_CHARACTERS.map(headIconId)];

export const SA_EMBLEM_ICON = 'emblem';

/** An upgrade's picture goes by its Inventory item's id. */
export const upgradeIconId = upgradeItemId;

/** Every icon the upgrade pictures' asset builds. */
export const SA_PICTURE_ICON_IDS: readonly string[] = [...SA_UPGRADES.map(u => upgradeIconId(u.name)), SA_EMBLEM_ICON];
