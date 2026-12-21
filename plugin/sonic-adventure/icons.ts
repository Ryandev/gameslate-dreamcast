import { SA_CHARACTERS, type SaCharacter } from './source.js';

/*
 * The pictures the pack names, by icon id: the HUD's own, built on the player's PC from their disc
 * (tools/icons.ts); ids commit, the pictures don't (data-licensing.md). The ring is the one the HUD
 * draws beside the rings; each head the face it draws beside the lives, by the character played.
 */

export const SA_RING_ICON = 'ring';

export const headIconId = (c: SaCharacter): string => `head-${c}`;

/** Every icon the icons asset builds. */
export const SA_ICON_IDS: readonly string[] = [SA_RING_ICON, ...SA_CHARACTERS.map(headIconId)];
