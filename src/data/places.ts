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

/** What people choose from. Each group is named after one of its categories, and uses its pictogram. */
export const GROUPS = {
  town: ['town'],
  beach: ['beach'],
  nature: ['nature', 'water'],
  history: ['history', 'ruins', 'museum'],
  family: ['family'],
} satisfies Partial<Record<Category, Category[]>>
export type Group = keyof typeof GROUPS
