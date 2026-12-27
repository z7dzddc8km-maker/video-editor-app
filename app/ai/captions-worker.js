// Speech to text with OpenAI's Whisper (base), through Transformers.js. Nothing leaves this computer.
import { pipeline, env } from './transformers.min.js';
const here = new URL('./', import.meta.url).href;
env.allowRemoteModels = false; env.allowLocalModels = true; env.localModelPath = here + 'model/'; env.useBrowserCache = false; env.useWasmCache = false;
env.backends.onnx.wasm.wasmPaths = { mjs: here + 'ort-wasm-simd-threaded.asyncify.mjs', wasm: here + 'ort-wasm-simd-threaded.asyncify.wasm' }; env.backends.onnx.wasm.numThreads = 1; env.backends.onnx.wasm.proxy = false;

let meta; const TOTAL = 103e6; let got = 0;
async function pull(name) {
  const r = await fetch(here + name); if (!r.ok) throw new Error('Couldn’t load the speech model (' + r.status + ').');
  const rd = r.body.getReader(), bits = []; for (;;) { const { value, done } = await rd.read(); if (done) break; bits.push(value); got += value.length; postMessage({ load: Math.min(1, got / TOTAL) }); }
  const j = JSON.parse(await new Blob(bits).text()); if (!j.data) return j;
  return Uint8Array.fromBase64 ? Uint8Array.fromBase64(j.data) : Uint8Array.from(atob(j.data), c => c.charCodeAt(0));
}
env.useCustomCache = true;
env.customCache = { async match(req) { const u = String(req?.url || req); meta ||= await pull('whisper-text.json');
  for (const [k, v] of Object.entries(meta.text)) if (u.endsWith('/' + k)) return new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } });
  for (const [k, list] of Object.entries(meta.parts)) if (u.endsWith('/' + k)) { const b = []; for (const n of list) b.push(await pull(n)); const blob = new Blob(b); return new Response(blob, { headers: { 'content-length': String(blob.size) } }); }
  return undefined; }, async put() {} };
let asr;
onmessage = async ({ data: { audio, language, translate } }) => {
  try {
    asr ||= await pipeline('automatic-speech-recognition', 'whisper', { dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' }, device: 'wasm' });
    postMessage({ load: 1 });
    // One 28 s window at a time, cut at the quietest nearby moment, so progress can be shown
    const SR = 16000, W = 28 * SR; let at = 0;
    while (at < audio.length - SR * .2) {
      let to = Math.min(audio.length, at + W);
      if (to < audio.length) { let best = Infinity, bi = to; for (let i = to - 6 * SR; i < to; i += 800) { let s = 0; for (let j = 0; j < 1600; j++) s += Math.abs(audio[i + j] || 0); if (s < best) { best = s; bi = i + 800; } } to = bi; }
      const seg = audio.subarray(at, to); let e = 0; for (let i = 0; i < seg.length; i += 16) e += seg[i] * seg[i];
      if (Math.sqrt(e / (seg.length / 16)) > .0015) {
        const r = await asr(seg, { return_timestamps: 'word', language, task: translate ? 'translate' : 'transcribe', no_repeat_ngram_size: 6 });
        const bits = []; for (const c of r.chunks || []) { const q = bits.at(-1); if (q && /^['’-]\S/.test(c.text)) { q.text += c.text; q.timestamp = [q.timestamp[0], c.timestamp[1] ?? q.timestamp[1]]; } else bits.push({ ...c }); } // j + 'aime is one word
        const words = bits.map(c => ({ w: c.text.trim(), t: c.timestamp[0], e: c.timestamp[1] ?? c.timestamp[0] + .3 })).filter(w => w.w && !/^[\[(♪].*[\])♪]?$/.test(w.w)).map(w => ({ ...w, t: at / SR + w.t, e: at / SR + Math.max(w.e, w.t + .08) }));
        postMessage({ words });
      }
      at = to; postMessage({ progress: at / audio.length });
    }
    postMessage({ done: true });
  } catch (e) { postMessage({ error: e.message || String(e) }); }
};
