// Picture processing on the graphics card: colour, effects, green screen, cut-outs and transitions.
import { TRANSITIONS } from './transitions.js';
export { TRANSITIONS };

let cv, gl, quad, progs = {}, tex = [], maxTex = 4096;
function init() {
  if (gl && !gl.isContextLost()) return gl;
  cv = document.createElement('canvas'); progs = {}; tex = [];
  gl = cv.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
  if (!gl) return null;
  maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); return gl;
}
const VS = 'attribute vec2 p;varying vec2 _uv;void main(){_uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
function program(key, fs) {
  if (progs[key]) return progs[key];
  const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(key + ': ' + gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(key + ': ' + gl.getProgramInfoLog(p));
  const u = {}; return (progs[key] = { p, u: n => (n in u ? u[n] : (u[n] = gl.getUniformLocation(p, n))) });
}
function upload(unit, src) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  if (!tex[unit]) { tex[unit] = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex[unit]); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
  else gl.bindTexture(gl.TEXTURE_2D, tex[unit]);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
}
function draw(w, h) { gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
function size(w, h) { if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } }

/* ---------- transitions ---------- */
const byId = Object.fromEntries(TRANSITIONS.map(t => [t.id, t]));
export function transition(id, a, b, progress) {
  const t = byId[id] || byId.fade; if (!init()) return progress < .5 ? a : b;
  const pr = program('t:' + t.id, `precision highp float;varying vec2 _uv;uniform sampler2D _a,_b;uniform float progress,ratio;
vec4 getFromColor(vec2 u){return texture2D(_a,u);}vec4 getToColor(vec2 u){return texture2D(_b,u);}
${t.glsl}
void main(){vec4 c=clamp(transition(_uv),0.,1.);gl_FragColor=vec4(c.rgb*c.a,c.a);}`);
  size(a.width, a.height); gl.useProgram(pr.p); upload(0, a); upload(1, b);
  gl.uniform1i(pr.u('_a'), 0); gl.uniform1i(pr.u('_b'), 1); gl.uniform1f(pr.u('progress'), progress); gl.uniform1f(pr.u('ratio'), a.width / a.height);
  draw(cv.width, cv.height); return cv;
}

/* ---------- colour and effects ---------- */
export const ADJUST = [['exp', 'Brightness'], ['con', 'Contrast'], ['sat', 'Colour strength'], ['temp', 'Warmth'], ['tint', 'Tint'], ['hi', 'Highlights'], ['sh', 'Shadows'], ['fade', 'Faded blacks'], ['sharp', 'Sharpness'], ['vig', 'Dark edges']];
export const LOOKS = { // each value runs -1..1; lo/hiC tint the shadows and highlights
  '': { label: 'Original' },
  crisp: { label: 'Crisp', con: .22, sat: .18, sharp: .4 }, vivid: { label: 'Vivid', con: .15, sat: .5, exp: .03 },
  golden: { label: 'Golden', temp: .38, sat: .12, hi: -.1, loC: [.05, .01, -.02], hiC: [.05, .02, -.05] },
  teal: { label: 'Teal & orange', con: .15, sat: .12, loC: [-.06, .03, .07], hiC: [.07, .02, -.06] },
  cinema: { label: 'Cinema', con: .25, sat: -.15, exp: -.04, vig: .35, loC: [-.02, .01, .05] },
  faded: { label: 'Faded film', fade: .45, con: -.12, sat: -.2, temp: .1 }, retro: { label: 'Retro 70s', temp: .3, tint: .12, fade: .35, sat: -.1, vig: .3, loC: [.06, .01, .02] },
  cool: { label: 'Cool', temp: -.35, con: .08, sat: -.05 }, moody: { label: 'Moody', exp: -.12, con: .2, sat: -.35, loC: [0, .02, .04], vig: .3 },
  soft: { label: 'Soft skin', con: -.12, exp: .08, temp: .1, sh: .2 }, noir: { label: 'Black & white', sat: -1, con: .28 }, silver: { label: 'Silver', sat: -1, fade: .25, con: .05 },
  sepia: { label: 'Sepia', sat: -1, loC: [.07, .03, -.04], hiC: [.09, .04, -.08] }, night: { label: 'Night', exp: -.2, temp: -.45, sat: -.2, con: .12, loC: [-.02, 0, .07] }, candy: { label: 'Candy', sat: .3, tint: .25, exp: .06, hiC: [.05, -.02, .05] },
};
export const EFFECTS = [['blur', 'Blur'], ['glow', 'Glow'], ['grain', 'Film grain'], ['rgb', 'Colour split'], ['glitch', 'Glitch'], ['vhs', 'VHS'], ['pixel', 'Pixelate'], ['mirror', 'Mirror'], ['shake', 'Shake'], ['strobe', 'Flash pulse'], ['wave', 'Wave'], ['zoomp', 'Zoom pulse']];

const FX = `precision highp float;varying vec2 _uv;uniform sampler2D img,mask,soft;uniform vec2 px;uniform float t;
uniform float exp_,con,sat,temp,tint,hi,sh,fade,sharp,vig,grain,rgb,glitch,vhs,pixel,mirror,wave,strobe,glow,blur;uniform vec3 loC,hiC;
uniform float lutOn,lutN;uniform sampler2D lut;uniform float mType,mFeather,mInv,mRot;uniform vec4 mBox;uniform float keyOn,keyTol,keySoft,maskOn;uniform vec3 keyC;
float R(vec2 c){return fract(sin(dot(c,vec2(12.9898,78.233)))*43758.5453);}
vec4 S(vec2 u){vec4 c=texture2D(img,u);return blur>0.?texture2D(soft,u):c;}
vec3 L3(vec3 c){float n=lutN;c=clamp(c,0.,1.)*(n-1.);float z=floor(c.b),f=c.b-z;vec2 a=vec2((c.r+.5)/n,1.-(z*n+c.g+.5)/(n*n)),b=vec2(a.x,1.-(min(z+1.,n-1.)*n+c.g+.5)/(n*n));return mix(texture2D(lut,a).rgb,texture2D(lut,b).rgb,f);}
void main(){vec2 u=_uv;
if(mirror>0.)u.x=u.x>.5?1.-u.x:u.x;
if(wave>0.)u+=vec2(sin(u.y*18.+t*5.),cos(u.x*14.+t*4.))*.012*wave;
if(pixel>0.){vec2 n=vec2(px.y/px.x,1.)*mix(160.,14.,pixel);u=(floor(u*n)+.5)/n;}
float sp=rgb*.012;
if(glitch>0.){float k=floor(t*12.);float on=step(1.-glitch*.75,R(vec2(k,3.)));float b=floor(u.y*mix(8.,26.,R(vec2(k,1.))));u.x+=on*(R(vec2(b,k))-.5)*.16*glitch*step(.55,R(vec2(b,k+9.)));sp+=on*.014*glitch;}
if(vhs>0.){u.x+=(R(vec2(floor(u.y*240.),floor(t*24.)))-.5)*.006*vhs;float bd=fract(u.y*.9+t*.13);u.x+=smoothstep(.97,1.,bd)*.03*vhs;sp+=.004*vhs;}
u=clamp(u,0.,1.);vec4 c=S(u);
if(sp>0.){vec4 a=S(clamp(u+vec2(sp,0.),0.,1.)),b=S(clamp(u-vec2(sp,0.),0.,1.));c.r=a.r;c.b=b.b;c.a=max(c.a,max(a.a,b.a));}
if(sharp>0.){vec3 n=(S(u+vec2(px.x,0.)).rgb+S(u-vec2(px.x,0.)).rgb+S(u+vec2(0.,px.y)).rgb+S(u-vec2(0.,px.y)).rgb)*.25;c.rgb+=(c.rgb-n)*sharp*2.2;}
if(keyOn>0.){vec3 k=keyC;float ky=dot(k,vec3(.299,.587,.114)),cy=dot(c.rgb,vec3(.299,.587,.114));vec2 kc=vec2((k.b-ky)*.565,(k.r-ky)*.713),cc=vec2((c.b-cy)*.565,(c.r-cy)*.713);
float d=distance(kc,cc);float a=smoothstep(keyTol,keyTol+keySoft+.001,d);float g=1.-smoothstep(keyTol+keySoft,keyTol+keySoft+.18,d);vec3 dir=normalize(k-ky+1e-5);float over=max(0.,dot(c.rgb-cy,dir));c.rgb-=dir*over*g;c.a*=a;}
if(maskOn>0.){float m=texture2D(mask,vec2(_uv.x,_uv.y)).r;c.a*=smoothstep(.35,.7,m);}
if(mType>0.){vec2 asp=vec2(px.y/px.x,1.);vec2 d=(vec2(_uv.x,1.-_uv.y)-mBox.xy)*asp;float cs=cos(mRot),sn=sin(mRot);d=vec2(d.x*cs+d.y*sn,-d.x*sn+d.y*cs);vec2 h=mBox.zw*.5*asp;float s;
if(mType<1.5){vec2 e=abs(d)-h;s=length(max(e,0.))+min(max(e.x,e.y),0.);}else if(mType<2.5)s=(length(d/max(h,.001))-1.)*min(h.x,h.y);else if(mType<3.5)s=d.x;else s=abs(d.y)-h.y;
float m=1.-smoothstep(-mFeather*.5-.0015,mFeather*.5+.0015,s);c.a*=mInv>0.?1.-m:m;}
vec3 q=c.rgb;
if(glow>0.){vec3 g=texture2D(soft,u).rgb;q=1.-(1.-q)*(1.-g*g*glow*.9);}
q*=pow(2.,exp_*1.6);q.r*=1.+temp*.22;q.b*=1.-temp*.26;q.g*=1.-tint*.16;q.rb*=1.+tint*.06;
float l=dot(q,vec3(.2126,.7152,.0722));
q+=hi*.35*smoothstep(.45,1.,l)*q;q+=sh*.3*(1.-smoothstep(0.,.55,l))*(q+.06);
q=(q-.5)*(1.+con*(con>0.?1.1:.75))+.5;l=dot(q,vec3(.2126,.7152,.0722));q=mix(vec3(l),q,1.+sat);
l=clamp(l,0.,1.);q+=loC*(1.-l)*1.4+hiC*l*1.4;q=mix(q,q*.78+.16,max(0.,fade));
if(vhs>0.){q=mix(q,q*(.9+.1*sin(_uv.y*px.y*0.+_uv.y*900.)),vhs);q+=(R(_uv+fract(t))-.5)*.12*vhs;}
if(grain>0.)q+=(R(_uv*vec2(1.,.97)+fract(t*7.13))-.5)*.28*grain;
if(vig!=0.){float d=distance(_uv,vec2(.5))*1.25;q*=1.-vig*.95*smoothstep(.3,1.,d);}
if(strobe>0.)q+=strobe*.55*pow(max(0.,1.-fract(t*2.)*3.),2.);
q=clamp(q,0.,1.);if(lutOn>0.)q=mix(q,L3(q),lutOn);gl_FragColor=vec4(q*c.a,c.a);}`;

/** Combined settings for a clip: its filter (scaled) plus its own adjustments. Null when nothing is on. */
export const luts = new Map(); // id -> {id, name, n, cv}
export function grade(c) {
  const g = { loC: [0, 0, 0], hiC: [0, 0, 0] }; let any = false; const L = LOOKS[c.look], a = c.lookAmt ?? 1;
  for (const [k] of ADJUST) { g[k] = (L?.[k] || 0) * a + (c.adj?.[k] || 0); if (Math.abs(g[k]) > .004) any = true; }
  if (L?.loC) { g.loC = L.loC.map(v => v * a); any = true; } if (L?.hiC) { g.hiC = L.hiC.map(v => v * a); any = true; }
  for (const [k] of EFFECTS) { g[k] = c.fx?.[k] || 0; if (g[k] && k !== 'shake' && k !== 'zoomp') any = true; }
  if (c.key?.on || c.cutout || c.mask?.type || luts.has(c.lut)) any = true; return any ? g : null;
}
const softC = [document.createElement('canvas'), document.createElement('canvas')];
/** Cheap wide blur: shrink, then grow back in steps. */
export function blurred(src, amt) {
  const k = 1 / (1 + amt * 28), w = Math.max(4, Math.round(src.width * k)), h = Math.max(4, Math.round(src.height * k));
  const steps = Math.max(1, Math.ceil(Math.log2(1 / k))); let cur = src;
  for (let i = 1; i <= steps; i++) { const f = Math.pow(k, i / steps), d = softC[i % 2], W = i === steps ? w : Math.max(w, Math.round(src.width * f)), H = i === steps ? h : Math.max(h, Math.round(src.height * f)); d.width = W; d.height = H; const x = d.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, W, H); cur = d; }
  for (let i = 0; i < Math.min(3, steps); i++) { const d = softC[0] === cur ? softC[1] : softC[0]; d.width = Math.min(src.width, cur.width * 2); d.height = Math.min(src.height, cur.height * 2); const x = d.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, d.width, d.height); cur = d; }
  return cur;
}
const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) / 255);
export function process(src, c, t, mask) {
  const g = grade(c); if (!g || !init()) return src;
  const pr = program('fx', FX), W = Math.min(src.width, maxTex), H = Math.min(src.height, maxTex);
  let s2 = null; if (g.blur || g.glow) s2 = blurred(src, g.blur ? g.blur : .45);
  size(W, H); gl.useProgram(pr.p); upload(0, src); if (mask) upload(1, mask); if (s2) upload(2, s2);
  gl.uniform1i(pr.u('img'), 0); gl.uniform1i(pr.u('mask'), mask ? 1 : 0); gl.uniform1i(pr.u('soft'), s2 ? 2 : 0);
  gl.uniform2f(pr.u('px'), 1 / W, 1 / H); gl.uniform1f(pr.u('t'), t % 1000);
  for (const k of ['con', 'sat', 'temp', 'tint', 'hi', 'sh', 'fade', 'sharp', 'vig', 'grain', 'rgb', 'glitch', 'vhs', 'pixel', 'mirror', 'wave', 'strobe', 'glow', 'blur']) gl.uniform1f(pr.u(k), g[k] || 0);
  gl.uniform1f(pr.u('exp_'), g.exp); gl.uniform3fv(pr.u('loC'), g.loC); gl.uniform3fv(pr.u('hiC'), g.hiC);
  const K = c.key; gl.uniform1f(pr.u('keyOn'), K?.on ? 1 : 0); gl.uniform1f(pr.u('keyTol'), (K?.tol ?? .3) * .35); gl.uniform1f(pr.u('keySoft'), (K?.soft ?? .2) * .3); gl.uniform3fv(pr.u('keyC'), hex(K?.color || '#00ff00'));
  gl.uniform1f(pr.u('maskOn'), mask ? 1 : 0);
  const U = luts.get(c.lut); if (U) { upload(3, U.cv); gl.uniform1i(pr.u('lut'), 3); gl.uniform1f(pr.u('lutN'), U.n); } else gl.uniform1i(pr.u('lut'), 0); gl.uniform1f(pr.u('lutOn'), U ? c.lutAmt ?? 1 : 0);
  const M = c.mask; gl.uniform1f(pr.u('mType'), M?.type ? { box: 1, circle: 2, split: 3, band: 4 }[M.type] : 0); if (M?.type) { gl.uniform4f(pr.u('mBox'), M.x, M.y, M.w, M.h); gl.uniform1f(pr.u('mRot'), M.rot * Math.PI / 180); gl.uniform1f(pr.u('mFeather'), M.feather * .5); gl.uniform1f(pr.u('mInv'), M.inv ? 1 : 0); }
  draw(W, H); return cv;
}
/** Read a .cube colour table. */
export function parseCube(id, name, text) {
  let n = 0; const v = []; for (const raw of text.split(/\r?\n/)) { const l = raw.trim(); if (!l || l[0] === '#') continue; const m = l.match(/^LUT_3D_SIZE\s+(\d+)/i); if (m) { n = +m[1]; continue; } if (/^[-\d.]/.test(l)) { const p = l.split(/\s+/).map(Number); if (p.length >= 3) v.push(p[0], p[1], p[2]); } }
  if (n < 2 || n > 65 || v.length < n * n * n * 3) throw new Error('This isn’t a 3D .cube colour file.');
  const cv = document.createElement('canvas'); cv.width = n; cv.height = n * n; const g = cv.getContext('2d'), im = g.createImageData(n, n * n); for (let i = 0; i < n * n * n; i++) { for (let k = 0; k < 3; k++) im.data[i * 4 + k] = Math.round(v[i * 3 + k] * 255); im.data[i * 4 + 3] = 255; } g.putImageData(im, 0, 0);
  const L = { id, name, n, cv, text }; luts.set(id, L); return L;
}
export function compileAll() { init(); const bad = []; const a = document.createElement('canvas'); a.width = a.height = 8; for (const t of TRANSITIONS) try { transition(t.id, a, a, .5); } catch (e) { bad.push(e.message); } try { program('fx', FX); } catch (e) { bad.push(e.message); } return bad; }
