// Resolve 'three' and 'three/addons/...' the way index.html's importmap does,
// to the vendored copy, so these checks run the same files as the site.
import { register } from 'node:module';
register('./resolve.mjs', import.meta.url);
