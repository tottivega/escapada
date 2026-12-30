export const CATEGORIES = [
  'town',
  'beach',
  'water',
  'nature',
  'ruins',
  'museum',
  'history',
  'family',
] as const
export type Category = (typeof CATEGORIES)[number]
