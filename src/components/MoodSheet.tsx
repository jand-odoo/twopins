import { useState } from 'react';
import { Sheet } from './Sheet';
import { MOODS, type Mood } from '../data/moods';
import { useSaveOnClose } from '../data/autosave';

/**
 * Pick how you're feeling (and a few optional words); your partner sees it on the Us tab.
 * It saves when the sheet closes. Tap the chosen mood again to clear it.
 */
export function MoodSheet({ current, onSave, onClose }: { current: Mood | null; onSave: (emoji: string, note: string) => void; onClose: () => void }) {
  const [emoji, setEmoji] = useState(current?.emoji ?? '');
  const [note, setNote] = useState(current?.note ?? '');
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
      </div>
      <div className="calendar-form mood-words"><label className="od-field">A few words (optional)
        <input type="text" maxLength={80} value={note} placeholder={emoji ? 'Excited for Saturday' : 'Pick a mood first'} disabled={!emoji} enterKeyHint="done"
          onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onClose(); } }} />
      </label></div>
    </Sheet>
  );
}
