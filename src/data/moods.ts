// The moods you can pick on the Us tab (the server accepts only these: functions/api/[[route]].ts MOODS).
export const MOODS = [
  { emoji: '🥰', label: 'Loved' },
  { emoji: '😊', label: 'Happy' },
  { emoji: '😌', label: 'Calm' },
  { emoji: '😏', label: 'In the mood' },
  { emoji: '🤗', label: 'Need a hug' },
  { emoji: '🥺', label: 'Miss you' },
  { emoji: '😴', label: 'Sleepy' },
  { emoji: '😐', label: 'Meh' },
  { emoji: '😫', label: 'Stressed' },
  { emoji: '😢', label: 'Sad' },
  { emoji: '😤', label: 'Annoyed' },
  { emoji: '🤒', label: 'Unwell' },
] as const;

export interface Mood { emoji: string; note: string; at: string }

export const moodLabel = (emoji: string) => MOODS.find(m => m.emoji === emoji)?.label ?? 'Mood';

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
