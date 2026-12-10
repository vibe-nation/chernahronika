import { environment } from '../environments/environment';

/* What search results and link previews say about the site, and where its
   pages live. `src/index.html` carries the same texts for the timeline (`/`),
   which the build does not render (see `app.routes.server.ts`): change them
   together. */

export const SITE_NAME = 'Черна хроника на прехода';

export const SITE_DESCRIPTION = 'Убийствата, опитите за убийство и съмнителните смърти на българския преход от 1989 г. насам.';

/** The site's address without a trailing slash: `https://vibe-nation.github.io/chernahronika`. */
export const SITE_URL = environment.siteUrl.replace(/\/+$/, '');

/** The preview image of the pages that have no picture of their own (1200×630), drawn by `scripts/og-cover.mjs`. */
export const SITE_IMAGE = `${SITE_URL}/images/og-cover.png`;

/** What the cover shows, for those who cannot see it. `src/index.html` carries the same. */
export const SITE_IMAGE_ALT = 'Черна хроника на прехода: по една линия за всяко събитие от 1989 г. насам';

/** The path segments of the pages, without slashes. */
export const PATHS = {
  events: 'content',
  event: 'sabitie',
  persons: 'lichnosti',
  person: 'lichnost',
} as const;

/**
 * The full address of a page of the site: `absoluteUrl('sabitie/x')` →
 * `…/chernahronika/sabitie/x/`. With the slash, because GitHub Pages serves each page
 * as `sabitie/x/index.html` and answers the address without it by a redirect;
 * the router writes its links the same way (`TrailingSlashPathLocationStrategy`).
 * A file (`images/og-cover.png`) is given by `fileUrl`.
 */
export function absoluteUrl(path: string): string {
  const clean = path.replace(/^\/+|\/+$/g, '');
  return clean ? `${SITE_URL}/${clean}/` : `${SITE_URL}/`;
}

/** The address readers are given when they share the site: the same pages under
    the site's own domain, rather than the GitHub Pages address the site is built
    for (which canonical links and link previews keep using). */
export const SHARE_SITE_URL = 'https://vibenation.cc/chernahronika';

/** The address a share of a page gives: `shareUrl('sabitie/x')` → `https://vibenation.cc/chernahronika/sabitie/x/`. */
export function shareUrl(path: string): string {
  const clean = path.replace(/^\/+|\/+$/g, '');
  return clean ? `${SHARE_SITE_URL}/${clean}/` : `${SHARE_SITE_URL}/`;
}

/** The full address of a file of the site: `fileUrl('assets/persons/x.jpg')`. */
export function fileUrl(path: string): string {
  return `${SITE_URL}/${path.replace(/^\/+/, '')}`;
}
