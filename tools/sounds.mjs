// Builds app/sounds/ and app/js/library.js from two CC0 (public domain) sound libraries.
//   node tools/sounds.mjs <folder with alvana-audio/ and sfx-kit/ checked out>      (needs ffmpeg)
//   node tools/sounds.mjs --list                                                    (prints the files it needs)
// alvana-audio: https://github.com/seyedpouramir/alvana-audio   sfx-kit: https://github.com/wyzowl/sfx-kit
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const run = promisify(execFile), src = process.argv[2], out = join(dirname(fileURLToPath(import.meta.url)), '../app');

// mood: { file: note }
const MUSIC = {
  Happy: { 'upbeat/happy-dance': 'Bouncy and cheerful', 'upbeat/bouncing': 'Short and playful', 'upbeat/love-love-love': 'Feel-good pop', 'upbeat/back-in-the-80s': 'Bright 80s pop', 'lofi/new-shoes': 'Easy, happy beat' },
  Chill: { 'lofi/morning-coffee': 'Slow lo-fi', 'lofi/blue-skies': 'Sunny lo-fi', 'lofi/windows-down': 'Lo-fi for the road', 'lofi/puppy-love': 'Sweet and light', 'chill/childhood': 'Laid-back and warm' },
  Calm: { 'calm/night-driving': 'Quiet and smooth', 'calm/love': 'Slow and tender', 'ambient/quiet-village-4': 'Peaceful background' },
  Funk: { 'funk/make-funk': 'Groovy', 'funk/breath': 'Funk from the first beat', 'funk/eat': 'Cheeky groove' },
  'Hip hop': { 'hiphop/hard-mode': 'Hard-hitting beat', 'hiphop/legends': 'Steady beat', 'hiphop/final-level': 'Big and confident' },
  Electronic: { 'synthwave/50-over-the-speed-limit': 'Fast 80s synths', 'synthwave/dear-mr-super-computer': 'Driving synths', 'synthwave/mutant-club': 'Dark club beat', 'scifi/sky-fish': 'Floating and spacey' },
  Dramatic: { 'intro/beginning-7': 'Opening titles', 'intro/beginning-4': 'Steady build', 'dark/game-over-4': 'Heavy and serious', 'synthwave/drama': 'Tense synths' },
  Sad: { 'sad/fire-place': 'Soft and sad', 'sad/seasons-change': 'Bittersweet', 'sad/yesterday': 'Looking back' },
  Scary: { 'horror/haunted-houses': 'Spooky beat', 'horror/tragedy-waiting-to-happen': 'Creeping dread', 'horror/floor-2': 'Haunted house' },
  Gaming: { 'chiptune/pixel-party': '8-bit party', 'chiptune/adventure-begins-loop': '8-bit adventure', 'chiptune/space-castle': '8-bit boss fight' },
};
// group: [file, name, times to repeat]; a leading "k/" means sfx-kit
const FX = {
  Whooshes: [['k/whooshes/whoosh-fast-hard', 'Quick whoosh'], ['k/whooshes/whoosh-medium-medium', 'Medium whoosh'], ['k/whooshes/whoosh-slow-soft', 'Slow whoosh'], ['whoosh/cinematic', 'Big film whoosh'], ['whoosh/deep', 'Deep whoosh'], ['whoosh/reverse', 'Reverse whoosh'], ['whoosh/pass-by', 'Passing by'], ['whoosh/double', 'Double whoosh'], ['whoosh/scifi', 'Space whoosh'], ['k/swipes/swipe-medium-soft', 'Finger swipe'], ['k/swishes-and-zips/zip-in-medium', 'Zip in'], ['k/swishes-and-zips/zip-out-medium', 'Zip out'], ['transition/whoosh-hit-1', 'Whoosh and hit']],
  'Hits and booms': [['impact/cinematic-heavy', 'Film hit'], ['impact/distant-boom', 'Far-off boom'], ['impact/gong-01', 'Gong'], ['k/cinematic-hits/cinematic-drum-massive', 'Huge drum'], ['k/cinematic-hits/cinematic-slam-big', 'Title slam'], ['k/cinematic-hits/cinematic-metal-big', 'Metal hit'], ['k/booms-and-bass/bass-808-medium', '808 bass'], ['k/booms-and-bass/bass-sub-drop-medium', 'Bass drop'], ['k/impacts/impact-medium-firm', 'Thud'], ['explosion/explosion', 'Explosion'], ['explosion/cannon-01', 'Cannon'], ['break/glass-breaking-01', 'Glass breaking']],
  'Build-ups': [['riser/quick-1s', 'Quick riser'], ['riser/tension-4s', 'Tension riser'], ['riser/epic-6s', 'Epic riser'], ['riser/tonal-3s', 'Musical riser'], ['riser/downlifter-long', 'Falling away'], ['transition/swell-cymbal-long', 'Cymbal swell'], ['transition/riser-hit', 'Riser and hit'], ['notification/countdown-beeps', 'Countdown beeps']],
  'Pops and clicks': [['k/pops/pop-large-bubble', 'Bubble pop'], ['k/pops/pop-medium-in', 'Pop in'], ['k/pops/pop-medium-out', 'Pop out'], ['k/interface/click-mouse-medium', 'Mouse click'], ['k/interface/click-snap-firm', 'Snap'], ['k/interface/click-clap-medium', 'Clap'], ['k/keyboard/keyboard-typing-quick-long', 'Typing'], ['k/phone/phone-keypad', 'Phone keypad'], ['camera/shutter-dslr', 'Camera shutter'], ['camera/shutter-film', 'Film camera']],
  'Dings and alerts': [['notification/notify-ding', 'Bright ding'], ['notification/notify-message', 'New message'], ['notification/like-tap', 'Like'], ['notification/success-arpeggio', 'Success'], ['notification/level-up', 'Level up'], ['notification/error-buzz', 'Wrong buzzer'], ['k/notifications/notification-failure-fall', 'Fail'], ['k/phone/phone-ring-classic', 'Old phone ringing'], ['k/phone/phone-vibrate-table', 'Phone buzzing'], ['k/time/time-alarm', 'Alarm'], ['k/everyday-props/props-doorbell', 'Doorbell']],
  'Magic and sparkle': [['magic/sparkle', 'Sparkle'], ['magic/sparkle-rise', 'Rising sparkle'], ['magic/shimmer-pad', 'Soft shimmer'], ['k/shimmers/shimmer-long-bright', 'Bright shimmer'], ['k/appear-and-vanish/appear-poof', 'Poof'], ['k/appear-and-vanish/appear-materialise', 'Appear']],
  'Funny and cartoon': [['misc/spring-01', 'Boing'], ['misc/spring-04', 'Spring'], ['k/bounce-spin-zoom/move-bounce', 'Bounce'], ['k/shape-changes/transform-deflate', 'Deflate'], ['body/burp-02', 'Burp'], ['body/snore', 'Snore'], ['body/eat-04', 'Munching'], ['body/cough-01', 'Cough'], ['jingle/sax-03', 'Sax sting'], ['jingle/pizzicato-01', 'Plucked sting']],
  'Animals and monsters': [['creature/barking-01', 'Bark'], ['creature/howl', 'Howl'], ['creature/roar-01', 'Roar'], ['creature/monster-04', 'Monster'], ['creature/cute-03', 'Cute creature'], ['creature/alien-04', 'Alien'], ['creature/scream-01', 'Scream']],
  'Nature and places': [['ambience/night-crickets', 'Crickets at night', 2], ['ambience/rain', 'Steady rain', 3], ['ambience/wind', 'Howling wind', 2], ['ambience/thunder-01', 'Thunder'], ['ambience/water-01', 'Running water', 3], ['ambience/highway', 'Highway', 3], ['ambience/construction-site', 'Building site', 2], ['water/splash-04', 'Splash'], ['k/everyday-props/props-drip', 'Water drip'], ['footsteps/classic-steps', 'Footsteps']],
  'Doors and things': [['door/open-1', 'Door opening'], ['door/close-1', 'Door closing'], ['foley/creak-2', 'Creak'], ['k/everyday-props/props-page-turn', 'Page turn'], ['k/everyday-props/props-zip', 'Zip'], ['k/everyday-props/props-scissors', 'Scissors'], ['k/writing-and-drawing/writing-pencil-write', 'Pencil writing'], ['k/time/time-clock', 'Clock ticking'], ['casino/card-shuffle', 'Shuffling cards'], ['casino/dice-throw-1', 'Dice']],
  'Money and wins': [['k/money/money-register', 'Till'], ['k/money/money-coins-pour', 'Coins pouring'], ['k/money/money-notes', 'Counting cash'], ['k/celebration/celebration-applause-big', 'Applause'], ['k/celebration/celebration-popper', 'Party popper'], ['k/celebration/celebration-fireworks', 'Fireworks'], ['k/notifications/notification-success-fanfare', 'Little fanfare'], ['k/logo-stings/sting-bright-long', 'Bright logo'], ['k/logo-stings/sting-bold-long', 'Bold logo']],
  'Gaming and tech': [['game/power-up-1', 'Power up'], ['jingle/8bit-13', '8-bit win'], ['game/high-down', '8-bit lose'], ['scifi/laser-1', 'Laser'], ['scifi/zap-1', 'Zap'], ['scifi/force-field-000', 'Force field'], ['glitch/long', 'Long glitch'], ['glitch/stutter', 'Stutter glitch'], ['k/digital/digital-static', 'Static'], ['k/digital/digital-radio', 'Radio tuning'], ['k/digital/digital-scan-clear', 'Scanner'], ['transition/power-down', 'Power down'], ['k/data/data-countup-medium', 'Counting up']],
};
const songFile = f => `alvana-audio/music/${f}.mp3`, fxFile = f => f.startsWith('k/') ? `sfx-kit/sounds/${f.slice(2)}.wav` : `alvana-audio/sfx/${f}.wav`;
const songs = Object.entries(MUSIC).flatMap(([mood, l]) => Object.entries(l).map(([f, note]) => ({ mood, f, note })));
const fx = Object.entries(FX).flatMap(([group, l]) => l.map(([f, name, rep = 1]) => ({ group, f, name, rep, id: 'x-' + f.split('/').pop() })));
for (const s of songs) s.id = 'm-' + s.f.split('/')[1];
if (new Set([...songs, ...fx].map(s => s.id)).size !== songs.length + fx.length) throw new Error('two sounds share an id');
if (src === '--list') { console.log([...songs.map(s => songFile(s.f)), ...fx.map(s => fxFile(s.f))].join('\n')); process.exit(); }

const MAX = 165; // seconds of each song to keep
const ff = (...a) => run('ffmpeg', ['-v', 'error', '-y', ...a], { encoding: 'buffer', maxBuffer: 1 << 27 });
const secs = async f => +(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f])).stdout;
const each = async (l, f) => { const q = [...l]; await Promise.all([1, 2, 3, 4].map(async () => { for (let s; s = q.shift();) await f(s); })); };

const info = {}, cat = join(src, 'alvana-audio/catalog');
for (const f of await readdir(cat)) if (f.startsWith('music-')) for (const m of (await readFile(join(cat, f), 'utf8')).matchAll(/\| `music\/(\S+)` \| (.*?) \| \S+ \| (\d+) /g)) info[m[1]] = { name: m[2], bpm: +m[3] };
await mkdir(join(out, 'sounds'), { recursive: true });
await each(songs, async s => {
  const i = join(src, songFile(s.f)), d = await secs(i);
  s.dur = Math.floor(Math.min(d, MAX)); s.file = s.id.slice(2) + '.mp3';
  await ff('-i', i, '-t', String(MAX), '-map', '0:a', '-map_metadata', '-1', ...(d > MAX ? ['-af', `afade=t=out:st=${MAX - 4}:d=4`] : []), '-c:a', 'libmp3lame', '-b:a', '96k', join(out, 'sounds', s.file));
});
await each(fx, async s => { s.data = (await ff('-stream_loop', String(s.rep - 1), '-i', join(src, fxFile(s.f)), '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '80k', '-f', 'mp3', 'pipe:1')).stdout.toString('base64'); });
await writeFile(join(out, 'sounds/effects.json'), JSON.stringify(Object.fromEntries(fx.map(s => [s.id, s.data]))));

const rows = l => l.map(o => '  ' + JSON.stringify(o)).join(',\n');
await writeFile(join(out, 'js/library.js'), `// Written by tools/sounds.mjs. All of these recordings are CC0 (public domain); see THIRD-PARTY.md.
export const SONGS = [
${rows(songs.map(s => ({ id: s.id, ...info[s.f], note: s.note, mood: s.mood, dur: s.dur, file: s.file })))},
];
export const EFFECTS = [
${rows(fx.map(s => ({ id: s.id, name: s.name, group: s.group })))},
];
`);
console.log(songs.length, 'songs,', fx.length, 'effects');
