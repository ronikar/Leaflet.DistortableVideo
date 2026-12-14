// The declarations for dist/index.mjs, the ES module build that package.json's
// "exports" gives to `import`. Everything but the default export is re-exported
// from index.d.ts, which describes the UMD build, so a program that both imports
// and requires the package loads the `declare module 'leaflet'` augmentation
// there once, not twice, and sees one DistortableVideoOverlay class.
//
// In index.d.ts the default is the UMD's exports.default. Here it is the ES
// module's own default, which TypeScript cannot reach through index.d.ts from
// an ES module: there, a default import of a CommonJS declaration file is its
// module.exports.

import { distortableVideoOverlay, DistortableVideoOverlay } from './index.js';

export * from './index.js';

/**
 * The factory. It also carries the named exports, because up to 1.2 a default
 * import in Node's ESM, or under `"type": "module"` in Vite, esbuild or
 * webpack, was the UMD's module.exports, and code written against that reads
 * them off it.
 */
declare const factory: typeof distortableVideoOverlay & {
    readonly distortableVideoOverlay: typeof distortableVideoOverlay;
    readonly DistortableVideoOverlay: typeof DistortableVideoOverlay;
    readonly default: typeof distortableVideoOverlay;
};

export default factory;
