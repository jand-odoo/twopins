import { APP_VERSION } from '../data/live';
import { useRef, useState } from 'react';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { Face } from './UsView';
import { people, type Person, type Profile } from '../data/places';
import { anniversaryInfo, hkDay, showDate, shrinkPhoto, validDay } from '../data/days';
import { api } from '../data/api';
import { usePush, type PushState } from '../data/push';

export type Appearance = 'light' | 'dark' | 'system';

function Portrait({ person, who }: { person: Profile; who: Person }) {
  return <span className="person-portrait" data-person={who} data-double={Array.from(person.initial).length > 1}><Face person={person} /></span>;
}

interface Props {
  anniversary: string;
  appearance: Appearance;
  onAppearance: (a: Appearance) => void;
  onBack: () => void;
  onEditProfile: (who: Person) => void;
  onAnniversary: () => void;
  onPrivacy: () => void;
  onHint: (message: string) => void;
}

const pushText: Record<PushState, string> = {
  checking: 'New places, moods, notes and plans',
  on: 'New places, moods, notes and plans',
  off: 'New places, moods, notes and plans',
  install: 'Add Two Pins to your Home Screen first',
  denied: 'Allow them in iPhone Settings › Notifications › Two Pins',
  unsupported: 'Not available on this device',
};

// Profile & Settings, reached from the two faces on Us.
export function SettingsView({ anniversary, appearance, onAppearance, onBack, onEditProfile, onAnniversary, onPrivacy, onHint }: Props) {
  const push = usePush();
  const stats = anniversary ? anniversaryInfo(anniversary) : null;
  const screen = (night: boolean) => (
    <span className={'theme-screen' + (night ? ' night' : '')}><i /><i /><i /><i /><i /><i><b /><b /><b /><b /></i></span>
  );
  return (
    <section className="od-scroll" id="settings" aria-labelledby="profileHeading">
      <header className="profile-top">
        <button className="round" id="profileBack" type="button" aria-label="Back to Us" onClick={onBack}><Icon name="left" /></button>
        <h1 id="profileHeading">Profile &amp; Settings</h1>
      </header>
      <div className="people" role="group" aria-label="Edit our profiles">
        {(['me', 'partner'] as Person[]).map((who, i) => (
          <div key={who} style={{ display: 'contents' }}>
            {i === 1 && <span className="pair-join" aria-hidden="true"><Icon name="heart" /></span>}
            <button className="person-choice" type="button" aria-label={'Edit ' + people[who].name + '’s profile'} onClick={() => onEditProfile(who)}>
              <span className="portrait-holder"><Portrait person={people[who]} who={who} /><span className="profile-pencil"><Icon name="pen" /></span></span>
              <span className="profile-name od-truncate">{people[who].name}</span>
            </button>
          </div>
        ))}
      </div>
      <section className="pref-group" aria-labelledby="ourRelationship">
        <h2 id="ourRelationship">Our relationship</h2>
        <div className="pref-surface">
          <button type="button" className="pref-row od-row" id="ourAnniversary" onClick={onAnniversary}>
            <span className="pref-glyph"><Icon name="specialDay" /></span>
            <span className="pref-line od-fill"><span>Anniversary</span><span id="sinceText">{anniversary ? showDate(anniversary, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Set date'}</span></span>
            <span className="pref-next"><Icon name="right" /></span>
          </button>
          {stats && (
            <div id="relationshipDays">
              <div className="od-stat"><b>{stats.elapsed}</b><span>Together</span></div>
              <div className="od-stat"><b>{stats.remaining}</b><span>{stats.remaining === 'Today' ? 'Our anniversary' : 'Until anniversary'}</span></div>
            </div>
          )}
        </div>
      </section>
      <section className="pref-group" aria-labelledby="chooseAppearance">
        <h2 id="chooseAppearance">Appearance</h2>
        <div id="appearanceOptions" className="pref-surface" role="group" aria-labelledby="chooseAppearance">
          {(['light', 'dark', 'system'] as Appearance[]).map(mode => (
            <button key={mode} type="button" className="theme-option" aria-pressed={appearance === mode} onClick={() => onAppearance(mode)}>
              <span className="theme-swatch" aria-hidden="true">{mode !== 'dark' && screen(false)}{mode !== 'light' && screen(true)}</span>
              <span>{mode[0].toUpperCase() + mode.slice(1)}</span>
              <span className="theme-tick"><Icon name="checkmark" /></span>
            </button>
          ))}
        </div>
      </section>
      <div className="pref-group pref-surface">
        <label className="pref-row od-row" htmlFor="pushSwitch">
          <span className="pref-glyph"><Icon name="bell" /></span>
          <span className="od-field od-fill"><span>Notifications</span><span id="pushLabel">{pushText[push.state]}</span></span>
          <input id="pushSwitch" className="pref-switch" type="checkbox" role="switch" aria-describedby="pushLabel"
            checked={push.state === 'on'} disabled={push.busy || (push.state !== 'on' && push.state !== 'off')}
            onChange={e => push.toggle(e.target.checked).catch(() => onHint('Couldn’t change notifications. Try again.'))} />
        </label>
      </div>
      <div className="pref-group pref-surface">
        <button type="button" className="pref-row od-row" id="localPrivacy" onClick={onPrivacy}>
          <span className="pref-glyph"><Icon name="privacy" /></span>
          <span className="od-field od-fill"><span>Privacy &amp; storage</span><span id="storageLabel">Private to the two of you</span></span>
          <span className="pref-next"><Icon name="right" /></span>
        </button>
      </div>
      <p className="app-version">Version {APP_VERSION}</p>
    </section>
  );
}

const validInitial = (v: string) => /^(?:\p{L}\p{M}*){1,2}$/u.test(v);
const autoInitial = (name: string) => name.normalize('NFC').toUpperCase().match(/\p{L}\p{M}*/gu)?.[0] ?? '';

export function ProfileEditor({ who, onSaved, onClose }: { who: Person; onSaved: () => Promise<void>; onClose: () => void }) {
  const current = people[who];
  const [name, setName] = useState(current.name);
  const [initial, setInitial] = useState(current.initial);
  const [custom, setCustom] = useState(current.initial !== autoInitial(current.name));
  const [photo, setPhoto] = useState(current.photo);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState({ name: false, initial: false });
  const file = useRef<HTMLInputElement>(null);
  const cleanInitial = initial.trim().normalize('NFC').toUpperCase();
  const nameError = !name.trim() ? 'Enter a display name.' : '';
  const initialError = !validInitial(cleanInitial) ? 'Enter one or two letters.' : '';
  const preview: Profile = { ...current, photo, initial: validInitial(cleanInitial) ? cleanInitial : autoInitial(name) || current.initial };

  async function pick(f: File | undefined) {
    if (!f) return;
    setUploading(true); setError('');
    try { setPhoto((await api.uploadPhoto(await shrinkPhoto(f, 480))).id); }
    catch { setError('Try a different photo in JPEG or PNG format.'); }
    finally { setUploading(false); if (file.current) file.current.value = ''; }
  }
  async function save() {
    setTouched({ name: true, initial: true });
    if (nameError || initialError) return;
    setBusy(true); setError('');
    try { await api.saveProfile(who, { name: name.trim(), initial: cleanInitial, photo }); await onSaved(); }
    catch { setError('Couldn’t save that. Try again.'); setBusy(false); }
  }

  return (
    <Sheet title={who === 'me' ? 'Your profile' : (people.partner.name === 'Partner' ? 'Partner’s' : people.partner.name + '’s') + ' profile'} onClose={onClose}>
      <div className="calendar-form profile-form" onKeyDown={e => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && !e.nativeEvent.isComposing) { e.preventDefault(); save(); } }}>
        <div className="portrait-editor">
          <Portrait person={preview} who={who} />
          <div className="photo-actions">
            <input type="file" accept="image/*" ref={file} aria-label="Profile photo" hidden onChange={e => pick(e.target.files?.[0])} />
            <button type="button" className="choose" disabled={uploading} onClick={() => file.current?.click()}>
              <Icon name="camera" /><span>{uploading ? 'Preparing photo…' : photo ? 'Change photo' : 'Add photo'}</span>
            </button>
            {photo && <button type="button" className="choose" onClick={() => setPhoto(null)}>Remove photo</button>}
          </div>
        </div>
        <label className="od-field">Display name (required)
          <input type="text" maxLength={36} autoComplete="off" required value={name} aria-invalid={touched.name && !!nameError}
            onBlur={() => setTouched(t => ({ ...t, name: true }))}
            onChange={e => { setName(e.target.value); if (!custom) setInitial(autoInitial(e.target.value)); }} />
          {touched.name && nameError && <span className="error">{nameError}</span>}
        </label>
        <label className="od-field">Initials (required)
          <input type="text" autoCapitalize="characters" autoComplete="off" required value={initial} aria-invalid={touched.initial && !!initialError}
            onBlur={() => setTouched(t => ({ ...t, initial: true }))}
            onChange={e => { setCustom(true); setInitial(e.target.value); }} />
          <span className="hint">One or two letters, shown on saved places.</span>
          {touched.initial && initialError && <span className="error">{initialError}</span>}
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button type="button" className="action primary" disabled={busy || uploading} onClick={save}>Save changes</button>
      </div>
    </Sheet>
  );
}

export function AnniversaryEditor({ since, onSave, onClose }: { since: string; onSave: (v: string | null) => Promise<void>; onClose: () => void }) {
  const [value, setValue] = useState(since);
  const [shown, setShown] = useState(false);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const today = hkDay();
  const ok = validDay(value) && value >= '1901-01-01' && value <= today;
  const stats = ok ? anniversaryInfo(value) : null;
  async function commit(v: string | null) {
    setBusy(true); setFailed(false);
    try { await onSave(v); } catch { setFailed(true); setBusy(false); }
  }
  return (
    <Sheet title="Our anniversary" onClose={onClose}>
      <div className="calendar-form profile-form">
        <label className="od-field">Together since (required)
          <input type="date" min="1901-01-01" max={today} value={value} required aria-invalid={shown && !ok}
            onChange={e => { setValue(e.target.value); setShown(true); }}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (ok) commit(value); else setShown(true); } }} />
        </label>
        <p className="hint" aria-live="polite">
          {stats ? `${stats.elapsed} together. ${stats.remaining === 'Today' ? 'Your anniversary is today!' : 'Next anniversary on ' + showDate(stats.next, { day: 'numeric', month: 'long', year: 'numeric' }) + '.'}${value.endsWith('-02-29') ? ' We use 28 February in non-leap years.' : ''}`
            : 'Choose the day your relationship began. Dates follow Hong Kong time.'}
        </p>
        {shown && !ok && <p className="error" role="alert">Choose a valid date from 1901 through today.</p>}
        {failed && <p className="error" role="alert">Couldn’t save that. Try again.</p>}
        <button type="button" className="action primary" disabled={busy} onClick={() => (ok ? commit(value) : setShown(true))}>Save anniversary</button>
        {since && !ask && <button className="remove-date" type="button" onClick={() => setAsk(true)}>Remove anniversary</button>}
        {since && ask && (
          <div className="od-stack">
            <p>Remove the date and countdown?</p>
            <div className="od-row">
              <button type="button" className="action secondary od-fill" onClick={() => setAsk(false)}>Keep</button>
              <button type="button" className="action remove-confirm od-fill" disabled={busy} onClick={() => commit(null)}>Remove</button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}

export function PrivacySheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Privacy & storage" onClose={onClose}>
      <div className="od-stack privacy-copy">
        <div className="od-stack"><h3>Who can see Two Pins?</h3><p>Only the two of you. The site sits behind an email login that lets in just your two addresses; nobody else can open it or find it in search.</p></div>
        <div className="od-stack"><h3>Where it’s kept</h3><p>Places, hearts, notes, moods, dates, memories, photos and profiles are saved in your own private database, so they stay in sync between your phones.</p></div>
        <div className="od-stack"><h3>Muse</h3><p>Muse can add and update places using its own private key. It can’t see your calendar or memories.</p></div>
        <div className="od-stack"><h3>Notifications</h3><p>When they’re on, alerts reach your phone through Apple’s push service, encrypted so only your phone can read them.</p></div>
        <div className="od-stack"><h3>On this phone</h3><p>Your appearance setting, whether notifications are on, a copy of your places and plans, and the photos and map you’ve already seen are kept on this device, so the app opens fast and works without a connection.</p></div>
      </div>
    </Sheet>
  );
}
