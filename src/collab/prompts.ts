export const STUDIO_FUN_PROMPTS: readonly string[] = [
  'Rocket Ship',
  'Cat with Glasses',
  'Mountain Sunrise',
  'Coffee Mug',
  'Paper Airplane',
  'Crescent Moon',
  'Lightning Bolt',
  'Origami Crane',
  'Tiny Lighthouse',
  'Ringed Planet',
  'Smiling Cactus',
  'Cozy Cabin',
  'Slice of Pizza',
  'Paper Boat',
  'Bicycle',
  'Hot Air Balloon',
  'Camping Tent',
  'Diamond Gem',
  'Pineapple',
  'Crown',
];

export const FUN_REACTION_EMOJIS: readonly string[] = ['✨', '🔥', '👏', '😂', '❤️'];

/**
 * Generates a uniform 6-digit numeric room code (e.g. "482917").
 */
export function generateSixDigitCode(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export function sanitizeRoomCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, 6);
}

export function pickNextPrompt(current: string | null): string {
  const pool = current
    ? STUDIO_FUN_PROMPTS.filter((p) => p !== current)
    : STUDIO_FUN_PROMPTS;
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx] ?? STUDIO_FUN_PROMPTS[0];
}
