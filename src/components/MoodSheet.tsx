import { useState } from 'react';
import { Sheet } from './Sheet';
import { MOODS, lastEmoji, type Mood } from '../data/moods';
import { useSaveOnClose } from '../data/autosave';

/**
 * Pick how you're feeling (and a few optional words); your partner sees it on the Us tab.
 * It saves when the sheet closes. Tap the chosen mood again to clear it.
 * The last tile (dashed face) opens the keyboard for any emoji of your own.
 */
export function MoodSheet({ current, onSave, onClose }: { current: Mood | null; onSave: (emoji: string, note: string) => void; onClose: () => void }) {
  const [emoji, setEmoji] = useState(current?.emoji ?? '');
  const [note, setNote] = useState(current?.note ?? '');
  const custom = emoji && !MOODS.some(m => m.emoji === emoji) ? emoji : '';
  useSaveOnClose({ emoji, note: emoji ? note.trim() : '' }, v => onSave(v.emoji, v.note));
  return (
    <Sheet title="How are you feeling?" onClose={onClose}
      footer={<div className="od-row"><button type="button" className="action primary od-fill" onClick={onClose}>Done</button></div>}>
      <div className="mood-grid" role="radiogroup" aria-label="Mood">
        {MOODS.map(m => (
          <button key={m.emoji} type="button" role="radio" aria-checked={emoji === m.emoji} className="mood-pick"
            onClick={() => setEmoji(emoji === m.emoji ? '' : m.emoji)}>
            <span aria-hidden="true">{m.emoji}</span>{m.label}
          </button>
        ))}
        <label className="mood-pick mood-own" role="radio" aria-checked={!!custom} data-empty={!custom}>
          {custom
            ? <span aria-hidden="true">{custom}</span>
            : <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="12" cy="12" r="9" strokeDasharray="3 2.5" /><path d="M9 10h.01M15 10h.01M8.5 14.5c1 1.2 2.2 1.8 3.5 1.8s2.5-.6 3.5-1.8" /></svg>}
          <input type="text" aria-label={custom ? `Your own emoji: ${custom}. Change it` : 'Your own emoji'} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" value=""
            onChange={e => { const pick = lastEmoji(e.target.value); if (pick) { setEmoji(pick); e.target.blur(); } }}
            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        </label>
      </div>
      <div className="calendar-form mood-words"><label className="od-field">A few words (optional)
        <input type="text" maxLength={80} value={note} placeholder={emoji ? 'Excited for Saturday' : 'Pick a mood first'} disabled={!emoji} enterKeyHint="done"
          onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onClose(); } }} />
      </label></div>
    </Sheet>
  );
}
