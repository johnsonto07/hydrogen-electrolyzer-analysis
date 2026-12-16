# Three.js r187 (vendored)

`three.core.min.js` and `three.module.min.js` are minified copies of
`build/three.core.js` and `build/three.module.js` from the npm package
`three@0.187.0`. That release ships no `.min.js` builds, so they were made with
terser 5:

```
sed "s#'./three.core.js'#'./three.core.min.js'#g" build/three.module.js > three.module.src.js
terser build/three.core.js --module -c -m --comments '/@license/' -o three.core.min.js
terser three.module.src.js --module -c -m --comments '/@license/' -o three.module.min.js
```

`addons/` holds unmodified files from `examples/jsm/` of the same release; they
import from `three`, which the importmap in `index.html` points at
`three.module.min.js`.
