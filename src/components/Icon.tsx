// Icon set ported from the prototype (24px stroke icons).
const paths = {
  checkmark: '<path d="m4 12 5 5L20 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  back: '<path d="M19 12H5m7 7-7-7 7-7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  minus: '<path d="M5 12h14"/>',
  send: '<path d="M12 20V4m-7 7 7-7 7 7"/>',
  focus: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3"/>',
  moreMap: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
  lessMap: '<path d="M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="4"/><path d="M7 3v4m10-4v4M3 10h18M8 15h2"/>',
  route: '<path d="m3 10 17-7-7 17-2-8z"/>',
  pin: '<path d="M20 10c0 5-5.5 10-8 12-2.5-2-8-7-8-12a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  moon: '<path d="M20.8 13.4A9.3 9.3 0 0 1 10.6 3.2 9 9 0 1 0 20.8 13.4Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  search: '<circle cx="10.4" cy="10.4" r="7.6"/><path d="m16 16 5.2 5.2"/>',
  sliders: '<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  wallet: '<path d="M20 8V6a2 2 0 0 0-2-2H5a2.5 2.5 0 0 0 0 5h15a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 20H5a2.5 2.5 0 0 1-2.5-2.5v-11M17 14.5h.3"/>',
  tag: '<path d="M3 4.5A1.5 1.5 0 0 1 4.5 3H12l9 9a2 2 0 0 1 0 2.8L14.8 21a2 2 0 0 1-2.8 0l-9-9Z"/><circle cx="7.8" cy="7.8" r="1.1"/>',
  heart: '<path d="M12 21S2 14.9 2 8.3C2 3 8.5 1 12 6.3 15.5 1 22 3 22 8.3 22 14.9 12 21 12 21Z"/>',
  grid: '<rect x="2.5" y="2.5" width="7.7" height="7.7" rx="2"/><rect x="13.8" y="2.5" width="7.7" height="7.7" rx="2"/><rect x="2.5" y="13.8" width="7.7" height="7.7" rx="2"/><rect x="13.8" y="13.8" width="7.7" height="7.7" rx="2"/>',
  map: '<path d="m2.5 5.5 6.3-3 6.4 3 6.3-3v16l-6.3 3-6.4-3-6.3 3ZM8.8 2.5v16m6.4-13v16"/>',
  us: '<circle cx="9" cy="8" r="3.6"/><path d="M2 20v-1.2c0-3 2.8-5 7-5s7 2 7 5V20M16 4.6a3.5 3.5 0 0 1 0 6.8m2 3c2.8.7 4 2.3 4 4.9"/>',
  locate: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15Z"/><path d="M10 21h4"/>',
  privacy: '<rect x="4.5" y="10" width="15" height="11.5" rx="3"/><path d="M7.5 10V7a4.5 4.5 0 1 1 9 0v3M12 15v2"/>',
  specialDay: '<rect x="3" y="5" width="18" height="16" rx="4"/><path d="M7 3v4m10-4v4M3 10h18"/><path fill="currentColor" stroke="none" d="M12 19s-3.7-2.45-3.7-4.5c0-2.3 2.7-2.8 3.7-1.15 1.1-1.65 3.7-1.15 3.7 1.15C15.7 16.55 12 19 12 19Z"/>',
  star: '<path d="m12 2.5 2.9 6.1 6.6.9-4.8 4.6 1.2 6.7-5.9-3.2-5.9 3.2 1.2-6.7-4.8-4.6 6.6-.9Z"/>',
  tick: '<circle cx="12" cy="12" r="9.3"/><path d="m7.7 12.2 2.9 2.9 5.8-6.1"/>',
  camera: '<path d="M3 9a2 2 0 0 1 2-2h2l2-3h6l2 3h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><circle cx="12" cy="13" r="4"/>',
  plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  restore: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6M14 11v6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5.5"/><circle cx="12" cy="12" r="4.2"/><path d="M17 7v.1"/>',
  play: '<rect x="3" y="3" width="18" height="18" rx="5.5"/><path d="m10 8.5 5.5 3.5-5.5 3.5Z"/>',
  photo: '<rect x="3" y="3" width="18" height="18" rx="5.5"/><circle cx="8.8" cy="8.8" r="1.6"/><path d="m4 18 5-4.5 3 2.5 4-4 5 4.5"/>',
  link: '<path d="M10 14a5 5 0 0 0 7.1 0l3-3A5 5 0 0 0 13 3.9l-1.2 1.2M14 10a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.2-1.2"/>',
  pen: '<path d="m4 16 12-12a2.83 2.83 0 0 1 4 4L8 20l-5 1zM14 6l4 4"/>',
  eat: '<path d="M3 2v7a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6a2 2 0 0 0 2 2h3Zm0 0v7"/>',
  ticket: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2ZM13 5v2m0 4v2m0 4v2"/>',
} as const;

export type IconName = keyof typeof paths;

/** The same icon as text, for a map's own markers. */
export const iconSvg = (name: IconName) => `<svg class="od-icon" aria-hidden="true" viewBox="0 0 24 24">${paths[name]}</svg>`;

export function Icon({ name }: { name: IconName }) {
  return <svg className="od-icon" aria-hidden="true" viewBox="0 0 24 24" dangerouslySetInnerHTML={{ __html: paths[name] }} />;
}
