import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import { Icon } from './Icon';
import { linksLabel, placeLinks, type Place } from '../data/places';
import { reducedMotion } from '../data/motion';

const EDGE = 16;       // room kept between the card and the top of the screen
const CLOSE_MS = 300;  // same as the closing transition in shell.css

/** A place with more than one link: its button itself grows into a card to pick the reel or post, or the account, then shrinks back. */
export function LinksMenu({ place, button, closing, onClose, onClosed }: { place: Place; button: HTMLElement; closing: boolean; onClose: () => void; onClosed: () => void }) {
  const links = placeLinks(place);
  const same = links.every(l => l.instagram);
  const shade = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null), rows = useRef<HTMLDivElement>(null);
  const close = useEffectEvent(onClose), closed = useEffectEvent(onClosed);

  // The card starts exactly on the button, and grows up and to the left (down, when there's no room above).
  useLayoutEffect(() => {
    const el = card.current!, b = button.getBoundingClientRect(), box = shade.current!.getBoundingClientRect();
    const size = (w: number, h: number) => { el.style.width = w + 'px'; el.style.height = h + 'px'; };
    if (closing) return size(b.width, b.height);
    const height = rows.current!.offsetHeight, up = b.bottom - box.top - EDGE >= height;
    el.dataset.grow = up ? 'up' : 'down';
    el.style.right = box.right - b.right + 'px';
    el.style[up ? 'bottom' : 'top'] = (up ? box.bottom - b.bottom : b.top - box.top) + 'px';
    size(b.width, b.height);
    void el.offsetWidth; // start from there
    shade.current!.dataset.open = 'true';
    size(Math.max(b.width, rows.current!.offsetWidth), height);
  }, [button, closing]);

  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => closed(), reducedMotion() ? 0 : CLOSE_MS);
    return () => clearTimeout(timer);
  }, [closing]);

  useEffect(() => {
    rows.current!.querySelector('a')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    const onResize = () => close();
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      button.focus({ preventScroll: true });
    };
  }, [button]);

  return (
    <div className="menu-shade" ref={shade} data-open={closing ? false : undefined} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="link-menu" ref={card} role="dialog" aria-modal="true" aria-label={linksLabel(links)}>
        <span className="link-menu-label" aria-hidden="true"><Icon name={same ? 'instagram' : 'link'} />{linksLabel(links)}</span>
        <div className="link-menu-rows" ref={rows}>
          {links.map(l => (
            <a key={l.href} className="where-row" target="_blank" rel="noopener" href={l.href} onClick={onClose}>
              <span className="where-icon"><Icon name={l.name === 'Reel' ? 'play' : l.name === 'Account' ? 'instagram' : l.instagram ? 'photo' : 'link'} /></span>
              <span className="where-text"><b>{l.instagram && !same && l.name !== 'Instagram' ? 'Instagram ' + l.name.toLowerCase() : l.name}</b><small>{l.detail}</small></span>
              <Icon name="chevron" />
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
