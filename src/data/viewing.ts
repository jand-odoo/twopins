// What the full-screen viewer (src/components/PhotoViewer.tsx) shows.

/** The photos, which one first, the words under them, and where photo `i` sits on the page behind. */
export interface Viewing {
  images: { src: string; alt: string; width?: number; height?: number }[]; // no size yet: read from the file
  start: number; title: string; line: string; thumb: (i: number) => HTMLElement | null;
}

/** Opens `srcs` full screen. `img` finds a photo on the page behind; `show` brings it into view first, as you may have swiped on. */
export function viewPhotos(srcs: string[], start: number, title: string, line: string,
  img: (i: number) => HTMLImageElement | null | undefined, show?: (i: number) => void): Viewing {
  return {
    start, title, line, thumb: i => { show?.(i); return img(i) ?? null; },
    images: srcs.map((src, i) => ({
      src, alt: `Photo from ${title}${srcs.length > 1 ? `, ${i + 1} of ${srcs.length}` : ''}`,
      width: img(i)?.naturalWidth || undefined, height: img(i)?.naturalHeight || undefined,
    })),
  };
}
