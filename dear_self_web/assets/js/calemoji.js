/* ============================================================
   Calendar event emojis — curated searchable set & smart suggestions
   ============================================================ */
import * as S from './store.js';

export const EVENT_EMOJIS = [
  { emoji: '💗', label: 'Personal date', keywords: 'personal date love boyfriend girlfriend anniversary dinner' },
  { emoji: '🎂', label: 'Birthday', keywords: 'birthday bday cake party celebration' },
  { emoji: '🛍️', label: 'Shopping', keywords: 'shopping shop mall groceries buy' },
  { emoji: '💼', label: 'Work', keywords: 'work meeting standup review client office sync' },
  { emoji: '📚', label: 'Learning', keywords: 'learning study class exam course read lecture' },
  { emoji: '🌿', label: 'Self-care', keywords: 'self care skincare spa relax rest nature' },
  { emoji: '💰', label: 'Finance', keywords: 'finance payday salary bill tax bank budget' },
  { emoji: '✈️', label: 'Travel', keywords: 'travel flight trip vacation airport train' },
  { emoji: '🏋️‍♀️', label: 'Fitness', keywords: 'fitness gym workout exercise yoga run walk' },
  { emoji: '🎬', label: 'Entertainment', keywords: 'movie cinema show concert entertainment' },
  { emoji: '🩺', label: 'Health', keywords: 'health doctor dentist clinic medical checkup' },
  { emoji: '☕', label: 'Meetup', keywords: 'meetup coffee hangout brunch catchup friend' },
  { emoji: '🗓️', label: 'Planning', keywords: 'plan schedule calendar review' },
  { emoji: '🎉', label: 'Celebration', keywords: 'party event celebration festival' },
  { emoji: '🍽️', label: 'Meal', keywords: 'lunch dinner breakfast food restaurant' },
  { emoji: '🧘‍♀️', label: 'Mindfulness', keywords: 'meditation yoga calm journal' },
  { emoji: '📞', label: 'Call', keywords: 'call phone zoom video' },
  { emoji: '💡', label: 'Focus', keywords: 'focus deep work brainstorm idea' },
  { emoji: '🎯', label: 'Goal', keywords: 'goal milestone target deadline' },
  { emoji: '🌸', label: 'Wellness', keywords: 'wellness period cycle care' },
  { emoji: '🏠', label: 'Home', keywords: 'home family chores cleaning' },
  { emoji: '🎵', label: 'Music', keywords: 'music practice concert' },
];

export function suggestEventEmoji(title = '', type = '') {
  const titleLow = String(title || '').toLowerCase();
  if (titleLow) {
    for (const item of EVENT_EMOJIS) {
      const words = item.keywords.split(/\s+/);
      if (words.some((w) => w.length > 2 && new RegExp(`\\b${w}\\b`, 'i').test(titleLow))) {
        return item.emoji;
      }
    }
  }
  const cat = findEventCategory(type);
  if (cat?.emoji) return cat.emoji;
  const low = String(type || '').toLowerCase();
  if (low === 'personal') return '💗';
  if (low === 'focus') return '📚';
  if (low === 'meeting') return '💼';
  return '🗓️';
}

export function findEventCategory(type = '') {
  const list = S.catList('events', true);
  const low = String(type || '').toLowerCase();
  return list.find((c) => c.name.toLowerCase() === low || c.id.toLowerCase() === low) || null;
}

export function resolveEventEmoji(event) {
  if (!event) return '';
  if (event.emoji !== undefined) return event.emoji;
  return suggestEventEmoji(event.title, event.type);
}

const DEFAULT_CATEGORY_COLORS = {
  personal: '#df8fb3',
  work: '#87a8ce',
  meeting: '#87a8ce',
  health: '#7fb892',
  finance: '#e0a377',
  learning: '#9c88cc',
  focus: '#9c88cc',
  social: '#e28f84',
  travel: '#7eb8d6',
  other: '#a9b0bd',
};

export function resolveEventColor(event) {
  const cat = findEventCategory(event?.type);
  if (cat?.color) return cat.color;
  const low = String(event?.type || '').toLowerCase();
  if (DEFAULT_CATEGORY_COLORS[low]) return DEFAULT_CATEGORY_COLORS[low];
  return '#a9b0bd';
}
