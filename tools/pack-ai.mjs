// Puts the on-device AI files (fetched into dl/) into app/ai. Hosted pages can't serve raw model files, so weights travel as base64 JSON.
import fs from 'fs';
import { gzipSync } from 'zlib';
const pack = b => JSON.stringify({ gz: gzipSync(b, { level: 9 }).toString('base64') });
const out = 'app/ai/', src = 'dl/w/', CH = 21e6;
const nm = 'node_modules/';
for (const f of fs.readdirSync(out)) if (/^whisper-|selfie/.test(f)) fs.unlinkSync(out + f);
const parts = {};
for (const f of ['onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx']) { const b = fs.readFileSync(src + f); parts[f] = [];
  for (let i = 0; i * CH < b.length; i++) { const n = `whisper-${f.includes('enc') ? 'encoder' : 'decoder'}-${i}.json`; fs.writeFileSync(out + n, pack(b.subarray(i * CH, (i + 1) * CH))); parts[f].push(n); } }
const text = {}; for (const f of ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json']) text[f] = JSON.parse(fs.readFileSync(src + f, 'utf8'));
fs.writeFileSync(out + 'whisper-text.json', JSON.stringify({ text, parts }));
fs.writeFileSync(out + 'selfie-model.json', pack(fs.readFileSync('dl/selfie.tflite')));
const cp = (a, b) => fs.copyFileSync(nm + a, out + b);
cp('@huggingface/transformers/dist/transformers.min.js', 'transformers.min.js'); cp('onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.mjs'); fs.writeFileSync(out + 'ort-wasm.json', pack(fs.readFileSync(nm + 'onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm')));
cp('@mediapipe/tasks-vision/vision_bundle.mjs', 'vision_bundle.js'); cp('@mediapipe/tasks-vision/wasm/vision_wasm_internal.js', 'vision_wasm_internal.js'); fs.writeFileSync(out + 'vision-wasm.json', pack(fs.readFileSync(nm + '@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm')));
