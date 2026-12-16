import { useState } from 'react';
import { Sheet } from './Sheet';
import { MOODS, type Mood } from '../data/moods';

/** Pick how you're feeling (and a few optional words); your partner sees it on the Us tab. */
export function MoodSheet({ current, onSave, onClose }: { current: Mood | null; onSave: (emoji: string, note: string) => Promise<void>; onClose: () => void }) {
  const [emoji, setEmoji] = useState(current?.emoji ?? '');
  const [note, setNote] = useState(current?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function save() {
    if (!emoji) return;
    setBusy(true); setFailed(false);
    try { await onSave(emoji, note.trim()); } catch { setFailed(true); setBusy(false); }
  }
  return (
    <Sheet title="How are you feeling?" onClose={onClose}
      footer={<div className="od-row"><button type="button" className="action primary od-fill" disabled={!emoji || busy} onClick={save}>Share mood</button></div>}>
      <div className="mood-grid" role="radiogroup" aria-label="Mood">
        {MOODS.map(m => (
          <button key={m.emoji} type="button" role="radio" aria-checked={emoji === m.emoji} className="mood-pick" onClick={() => setEmoji(m.emoji)}>
            <span aria-hidden="true">{m.emoji}</span>{m.label}
          </button>
        ))}
      </div>
      <div className="calendar-form mood-words"><label className="od-field">A few words (optional)
        <input type="text" maxLength={80} value={note} placeholder="Excited for Saturday" enterKeyHint="send"
          onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); save(); } }} />
      </label></div>
      {failed && <p className="error" role="alert">Couldn’t share that. Try again.</p>}
    </Sheet>
  );
}
