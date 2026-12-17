import { useEffect, useRef, useState } from 'react';
import { Sheet } from './Sheet';
import { EmojiPicker } from './EmojiPicker';
import { Icon } from './Icon';
import { preloadEmoji } from '../data/emojiPicks';
import { MOODS, type Mood } from '../data/moods';
import { useSaveOnClose } from '../data/autosave';

/**
 * Pick how you're feeling (and a few optional words); your partner sees it on the Us tab.
 * It saves when the sheet closes. Tap the chosen mood again to clear it.
 * The last tile (dashed face) opens a picker for any emoji of your own.
 */
export function MoodSheet({ current, onSave, onClose }: { current: Mood | null; onSave: (emoji: string, note: string) => void; onClose: () => void }) {
  const [emoji, setEmoji] = useState(current?.emoji ?? '');
  const [note, setNote] = useState(current?.note ?? '');
  const noteRef = useRef<HTMLInputElement>(null);
  const [picking, setPicking] = useState<HTMLElement | null>(null), [away, setAway] = useState(false), [landed, setLanded] = useState(0);
    const custom = emoji && !MOODS.some(m => m.emoji === emoji) ? emoji : '';
  useSaveOnClose({ emoji, note: emoji ? note.trim() : '' }, v => onSave(v.emoji, v.note));
  useEffect(() => { void preloadEmoji(); }, []);
  return (
    <Sheet title="How are you feeling?" onClose={onClose}
      footer={<div className="od-row"><button type="button" className="action primary od-fill" onClick={onClose}>Done</button></div>}>
      <div className="mood-grid" role="radiogroup" aria-label="Mood" data-away={away} inert={away}>
        {MOODS.map(m => (
          <button key={m.emoji} type="button" role="radio" aria-checked={emoji === m.emoji} className="mood-pick"
            onClick={() => setEmoji(emoji === m.emoji ? '' : m.emoji)}>
            <span aria-hidden="true">{m.emoji}</span>{m.label}
          </button>
        ))}
        <button type="button" role="radio" aria-checked={!!custom} className="mood-pick mood-own" data-empty={!custom}
          aria-label={custom ? `Your own emoji: ${custom}. Change it` : 'Pick your own emoji'}
          onClick={e => { setAway(true); setPicking(e.currentTarget); }}>
          {custom
            ? <span key={landed} className={landed ? 'mood-landed' : undefined} aria-hidden="true">{custom}</span>
            : <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="12" cy="12" r="9" strokeDasharray="3 2.5" /><path d="M9 10h.01M15 10h.01M8.5 14.5c1 1.2 2.2 1.8 3.5 1.8s2.5-.6 3.5-1.8" /></svg>}
        </button>
      </div>
      {picking && (
        <EmojiPicker tile={picking} onClosing={() => setAway(false)}
          onDone={e => { picking.focus({ preventScroll: true }); setPicking(null); if (e) { setEmoji(e); setLanded(n => n + 1); } }} />
      )}
      <div className="calendar-form mood-words"><label className="od-field">A few words (optional)
        <span className="mood-note-box">
          <input ref={noteRef} type="text" maxLength={80} value={note} placeholder={emoji ? 'Excited for Saturday' : 'Pick a mood first'} disabled={!emoji} enterKeyHint="done"
            onChange={e => { setNote(e.target.value); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onClose(); } }} />
          {emoji && note && <button type="button" className="mood-note-clear" aria-label="Clear the words"
            onClick={() => { setNote(''); noteRef.current?.focus(); }}><Icon name="close" /></button>}
        </span>
      </label></div>
    </Sheet>
  );
}
