// Person cut-out ("remove background") with Google's MediaPipe selfie model, running on this computer.
let seg = null, loading = null; const masks = new Map();
let last = 0;
export async function loadCutout() {
  if (seg) return seg;
  return (loading ||= (async () => {
    const base = new URL('../ai/', import.meta.url).href;
    const [{ ImageSegmenter }, { fetchFile }] = await Promise.all([import('../ai/vision_bundle.js'), import('../ai/unpack.js')]), [wasm, bytes] = await Promise.all([fetchFile(base + 'vision-wasm.json'), fetchFile(base + 'selfie-model.json')]);
    const files = { wasmLoaderPath: base + 'vision_wasm_internal.js', wasmBinaryPath: URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' })) };
    const mk = delegate => ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetBuffer: bytes.slice(), delegate }, runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true });
    try { seg = await mk('GPU'); } catch { seg = await mk('CPU'); } return seg;
  })().catch(e => { loading = null; throw e; }));
}
/** Mask canvas (white = person) for this picture. Smooths a little over time to stop flicker. */
export function cutMask(id, img, exact) {
  let k = masks.get(id); if (!seg) { loadCutout().catch(() => {}); return k?.cv || null; }
  if (k && k.img === img && !exact && performance.now() - k.at < 30) return k.cv;
  seg.segment(img, res => {
    const m = res.confidenceMasks.at(-1), w = m.width, h = m.height, d = m.getAsFloat32Array(); if (!k || k.w !== w || k.h !== h) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; k = { cv, w, h, prev: null }; masks.set(id, k); }
    const g = k.cv.getContext('2d'), im = g.createImageData(w, h), p = im.data, q = k.prev; for (let i = 0; i < d.length; i++) { const v = q ? d[i] * .75 + q[i] * .25 : d[i]; const b = v * 255; p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = b; p[i * 4 + 3] = 255; if (q) d[i] = v; }
    k.prev = d.slice(); g.putImageData(im, 0, 0);
  });
  k.img = img; k.at = performance.now(); return k.cv;
}
export const forgetMasks = () => masks.clear();
/** How much of the person is in each column and row of this picture, 0..1. Null when nobody is there. */
export function personIn(img) {
  let out = null; seg.segment(img, res => { const m = res.confidenceMasks.at(-1), w = m.width, h = m.height, d = m.getAsFloat32Array(), cols = new Float32Array(w), rows = new Float32Array(h); let n = 0; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (d[i] > .5) { cols[x]++; rows[y]++; n++; } if (n > w * h * .006) out = { cols, rows, amount: n / (w * h) }; }); return out;
}
