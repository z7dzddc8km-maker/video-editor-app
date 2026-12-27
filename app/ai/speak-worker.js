// Text to speech with Supertonic 2 (Supertone), through Transformers.js. Nothing leaves this computer.
import { pipeline, env } from './transformers.min.js';
import { unpack, fetchFile } from './unpack.js';
const here = new URL('./', import.meta.url).href;
env.allowRemoteModels = false; env.allowLocalModels = true; env.localModelPath = here + 'model/'; env.useBrowserCache = false; env.useWasmCache = false;
env.backends.onnx.wasm.wasmPaths = { mjs: here + 'ort-wasm-simd-threaded.asyncify.mjs' }; env.backends.onnx.wasm.numThreads = 1; env.backends.onnx.wasm.proxy = false;
const bin = s => (Uint8Array.fromBase64 ? Uint8Array.fromBase64(s) : Uint8Array.from(atob(s), c => c.charCodeAt(0)));
const pull = async n => { const r = await fetch(here + n); if (!r.ok) throw new Error('Couldn’t load the AI voices (' + r.status + ').'); return r.json(); };
let info, all, tts;
async function load() { info = await pull('speak-info.json'); all = new Uint8Array(info.size); let at = 0; for (let i = 0; i < info.parts; i++) { const b = await fetchFile(here + `speak-${i}.json`); all.set(b, at); at += b.length; postMessage({ load: (i + 1) / info.parts }); } }
/** Weights are stored as 8-bit rows with one scale each. */
function weights(f) { const out = new Uint8Array(f.size), F = new Float32Array(out.buffer, 0, f.size >> 2); for (const [off, n, rows, a, b] of f.rows) { if (!rows) { out.set(all.subarray(a, a + n), off); continue; } const s = new Float32Array(all.buffer, a, rows), q = new Int8Array(all.buffer, b, n >> 2), w = (n >> 2) / rows; let o = off >> 2, k = 0; for (let r = 0; r < rows; r++) for (let i = 0; i < w; i++) F[o++] = q[k++] * s[r]; } return out; }
env.useCustomCache = true;
env.customCache = { async match(req) { const u = String(req?.url || req); for (const [k, v] of Object.entries(info.text)) if (u.endsWith('/' + k)) return new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } });
  for (const [k, f] of Object.entries(info.files)) if (u.endsWith('/' + k)) { const b = f.rows ? weights(f) : all.slice(f.at, f.at + f.size); return new Response(b, { headers: { 'content-length': String(b.length) } }); } return undefined; }, async put() {} };
onmessage = async ({ data: { lines, voice, speed, lang } }) => {
  try {
    if (!tts) { await load(); env.backends.onnx.wasm.wasmBinary ||= (await fetchFile(here + 'ort-wasm.json')).buffer; tts = await pipeline('text-to-speech', 'supertonic', { dtype: 'fp32', device: 'wasm' }); all = null; } postMessage({ load: 1, ready: true });
    const style = new Float32Array(bin(info.voices[voice]).buffer);
    for (const [i, t] of lines.entries()) { const r = await tts(`<${lang}>${t}</${lang}>`, { speaker_embeddings: style, num_inference_steps: 6, speed }); const x = new Float32Array(r.audio ?? r.data); postMessage({ x, rate: r.sampling_rate, i }, [x.buffer]); }
    postMessage({ done: true });
  } catch (e) { postMessage({ error: e.message || String(e) }); }
};
