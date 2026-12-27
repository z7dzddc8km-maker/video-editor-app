// The big AI files travel as gzipped base64 inside JSON, because hosted pages can't serve raw model files and have a size limit.
const bin = s => (Uint8Array.fromBase64 ? Uint8Array.fromBase64(s) : Uint8Array.from(atob(s), c => c.charCodeAt(0)));
export const unpack = async j => (j.gz ? new Uint8Array(await new Response(new Blob([bin(j.gz)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : bin(j.data));
export const fetchFile = async url => { const r = await fetch(url); if (!r.ok) throw new Error('Couldn’t load part of the AI tools (' + r.status + ').'); return unpack(await r.json()); };
