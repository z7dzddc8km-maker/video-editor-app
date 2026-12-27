# Shrinks the Supertonic 2 voices (Supertone, Open RAIL-M) for the page: big weights become 7-bit rows, unpacked again in ai/speak-worker.js.
# python3 tools/pack-speak.py <folder with the files of huggingface.co/onnx-community/Supertonic-TTS-2-ONNX>
import base64, gzip, json, math, sys
from pathlib import Path
import numpy as np, onnx
src, out, PART, LEVELS = Path(sys.argv[1]), Path(__file__).parent.parent / 'app/ai', 26_000_000, 63 # 7 bits: small enough for the page, and sounds the same
stream, files = [], {}
at = 0
def add(b):
    global at
    b += b'\0' * (-len(b) % 4); stream.append(b); p = at; at += len(b); return p
for name in ['text_encoder', 'latent_denoiser', 'voice_decoder']:
    g = (src / f'onnx/{name}.onnx').read_bytes(); files[f'onnx/{name}.onnx'] = {'at': add(g), 'size': len(g)}
    data = (src / f'onnx/{name}.onnx_data').read_bytes(); rows, end = [], 0
    ext = sorted(((int(e.get('offset', 0)), int(e['length']), t) for t in onnx.load(src / f'onnx/{name}.onnx', load_external_data=False).graph.initializer if t.data_location == 1 for e in [{x.key: x.value for x in t.external_data}]), key=lambda x: x[0])
    for off, n, t in ext:
        if t.data_type == 1 and len(t.dims) >= 2 and n > 16384 and t.dims[0] > 1:
            a = np.frombuffer(data, np.float32, n // 4, off).reshape(t.dims[0], -1); s = np.abs(a).max(1) / LEVELS; s[s == 0] = 1
            rows.append([off, n, a.shape[0], add(s.astype('<f4').tobytes()), add(np.rint(a / s[:, None]).astype(np.int8).tobytes())])
        else: rows.append([off, n, 0, add(data[off:off + n]), 0])
    files[f'onnx/{name}.onnx_data'] = {'size': len(data), 'rows': rows}
voices = {p.stem: base64.b64encode(p.read_bytes()).decode() for p in sorted((src / 'voices').glob('*.bin'))}
blob = b''.join(stream); parts = math.ceil(len(blob) / PART)
for i in range(parts): (out / f'speak-{i}.json').write_text(json.dumps({'gz': base64.b64encode(gzip.compress(blob[i * PART:(i + 1) * PART], 9, mtime=0)).decode()}))
(out / 'speak-info.json').write_text(json.dumps({'size': len(blob), 'parts': parts, 'files': files, 'voices': voices, 'text': {f: json.loads((src / f).read_text()) for f in ['config.json', 'tokenizer.json', 'tokenizer_config.json']}}))
print(len(blob), parts)
