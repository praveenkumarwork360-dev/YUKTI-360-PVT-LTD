/* SPA fallback for static hosts (Render): copy dist/index.html → dist/404.html.
 * Static hosts serve 404.html for any path that doesn't match a file, so every
 * client-side route (and a refresh on a deep link) loads the app instead of a
 * bare "Not Found". React Router then renders the right page from the URL. */
import { copyFileSync, existsSync } from 'node:fs';

const src = 'dist/index.html';
const dest = 'dist/404.html';
if (existsSync(src)) {
  copyFileSync(src, dest);
  console.log('spa-404: wrote', dest);
} else {
  console.warn('spa-404: skipped — ' + src + ' not found');
}
