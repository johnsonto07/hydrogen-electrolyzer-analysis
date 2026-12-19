const vendor = new URL('../../vendor/three/', import.meta.url);
const npmAddons = new URL('./node_modules/three/examples/jsm/', import.meta.url);
// Addons the site does not ship (the GLTF exporter) come from the same three
// release in node_modules; 'three' itself always resolves to the vendored copy,
// so there is one Three instance.
export async function resolve(specifier, context, next) {
  if (specifier === 'three') return { url: new URL('three.module.min.js', vendor).href, shortCircuit: true };
  if (specifier.startsWith('three/addons/exporters/')) return { url: new URL(specifier.slice(13), npmAddons).href, shortCircuit: true };
  if (specifier.startsWith('three/addons/')) return { url: new URL('addons/' + specifier.slice(13), vendor).href, shortCircuit: true };
  return next(specifier, context);
}
