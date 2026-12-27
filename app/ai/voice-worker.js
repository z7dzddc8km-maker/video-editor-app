// AI voice cleaner: runs DeepFilterNet3 (MIT/Apache-2.0) over a recording, away from the page so that it stays responsive.
let wasm, state, FRAME;
const u8 = () => new Uint8Array(wasm.memory.buffer), f32 = () => new Float32Array(wasm.memory.buffer);
const imports = { './df_bg.js': {
  __wbg___wbindgen_throw_6b64449b9b9ed33c: (p, n) => { throw new Error(new TextDecoder().decode(u8().slice(p >>> 0, (p >>> 0) + n))); },
  __wbg_getRandomValues_cc7f052a444bb2ce: (p, n) => { crypto.getRandomValues(u8().subarray(p >>> 0, (p >>> 0) + n)); },
  __wbg_new_from_slice_b6858b485924da4e: (p, n) => f32().slice((p >>> 0) / 4, (p >>> 0) / 4 + n),
  __wbindgen_init_externref_table: () => { const t = wasm.__wbindgen_externrefs, o = t.grow(4); t.set(0, undefined); t.set(o, undefined); t.set(o + 1, null); t.set(o + 2, true); t.set(o + 3, false); },
} };
export async function load(wasmBytes, model) {
  wasm = (await WebAssembly.instantiate(wasmBytes, imports)).instance.exports; wasm.__wbindgen_start();
  const p = wasm.__wbindgen_malloc_command_export(model.length, 1) >>> 0; u8().set(model, p); state = wasm.df_create(p, model.length, 100) >>> 0; FRAME = wasm.df_get_frame_length(state) >>> 0;
}
export function frame(x) { const p = wasm.__wbindgen_malloc_command_export(x.length * 4, 4) >>> 0; f32().set(x, p / 4); return wasm.df_process_frame(state, p, x.length); }
export const frameSize = () => FRAME;

/* messages: {job, from, x} in, where x starts `lead` samples early so that the model has settled. {job, y} out. */
const LAG = 1440; let ready;
const get = () => (ready ||= (async () => {
  const at = n => new URL(n, import.meta.url), [w, m] = await Promise.all([fetch(at('voice.wasm')).then(r => { if (!r.ok) throw new Error('model ' + r.status); return r.arrayBuffer(); }), fetch(at('voice-model.json')).then(r => { if (!r.ok) throw new Error('model ' + r.status); return r.json(); })]);
  await load(w, Uint8Array.from(atob(m), c => c.charCodeAt(0)));
})());
if (typeof self !== 'undefined' && typeof WorkerGlobalScope !== 'undefined') self.onmessage = async ({ data: { job, x, lead, n } }) => {
  try {
    await get(); const y = new Float32Array(n), skip = lead + LAG, N = FRAME, f = new Float32Array(N);
    for (let i = 0; i < skip + n; i += N) { f.fill(0); f.set(x.subarray(i, Math.min(i + N, x.length))); const o = frame(f); for (let j = 0; j < N; j++) { const k = i + j - skip; if (k >= 0 && k < n) y[k] = o[j]; } }
    self.postMessage({ job, y }, [y.buffer]);
  } catch (e) { self.postMessage({ job, error: String(e?.message || e) }); }
};
