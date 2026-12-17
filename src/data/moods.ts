// The moods you can pick on the Us tab. The last tile opens a picker for any one emoji of your own (the server checks: functions/api/[[route]].ts).
export const MOODS = [
  { emoji: '🥰', label: 'Loved' },
  { emoji: '😊', label: 'Happy' },
  { emoji: '🤩', label: 'Excited' },
  { emoji: '🥹', label: 'Grateful' },
  { emoji: '😌', label: 'Calm' },
  { emoji: '🤗', label: 'Need a hug' },
  { emoji: '🥺', label: 'Miss you' },
  { emoji: '🤤', label: 'Hungry' },
  { emoji: '🥱', label: 'Tired' },
  { emoji: '😴', label: 'Sleepy' },
  { emoji: '🥶', label: 'Cold' },
  { emoji: '🫠', label: 'Busy' },
  { emoji: '😐', label: 'Meh' },
  { emoji: '😫', label: 'Stressed' },
  { emoji: '😢', label: 'Sad' },
  { emoji: '😤', label: 'Annoyed' },
  { emoji: '😡', label: 'Angry' },
  { emoji: '😏', label: 'In the mood' },
  { emoji: '🤒', label: 'Unwell' },
] as const;

export interface Mood { emoji: string; note: string; at: string }

/** Moods reset every morning at 5 am Hong Kong time: this is the latest 5 am that has passed. */
export function lastDawn(now = Date.now()) {
  const HK = 8 * 3600_000, FIVE = 5 * 3600_000, DAY = 86400_000;
  return Math.floor((now + HK - FIVE) / DAY) * DAY - HK + FIVE;
}
/** The mood, or null once a new day has started (5 am HK) since it was set. */
export const today = (m: Mood | null | undefined) => (m && Date.parse(m.at) >= lastDawn() ? m : null);

export const moodLabel = (emoji: string) => MOODS.find(m => m.emoji === emoji)?.label ?? emoji;

/** "Just now", "20 min ago", "2h ago", "Yesterday", "3 days ago". */
export function since(at: string, now = Date.now()) {
  const min = Math.max(0, Math.round((now - Date.parse(at)) / 60000));
  if (min < 1) return 'Just now';
  if (min < 60) return min + ' min ago';
  const h = Math.round(min / 60);
  if (h < 24) return h + 'h ago';
  const d = Math.round(h / 24);
  return d === 1 ? 'Yesterday' : d + ' days ago';
}
