// Node resolve hook: the page paths (/core/lib.js, three) point into the library, as the render server does.
import { pathToFileURL } from 'node:url';
const LIB = process.env.LIB;
export async function resolve(spec, ctx, next) {
  if (spec.startsWith('/core/')) return next(pathToFileURL(LIB + spec).href, ctx);
  if (spec === 'three') return next(pathToFileURL(LIB + '/node_modules/three/build/three.module.js').href, ctx);
  return next(spec, ctx);
}
