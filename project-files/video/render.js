// Renders scene.js to MP4, frame by frame.
// Needs Node 18+, ffmpeg on PATH, and: npm i @napi-rs/canvas
// Optional: put SpaceGrotesk[wght].ttf (Google Fonts, OFL) next to this file as SpaceGrotesk.ttf.
// Usage: node render.js out.mp4
const path = require('path'), fs = require('fs');
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
const { spawn } = require('child_process');
const font = path.join(__dirname, 'SpaceGrotesk.ttf');
if (fs.existsSync(font)) GlobalFonts.registerFromPath(font, 'Space Grotesk');
const V = require(path.join(__dirname, 'scene.js'));
const out = process.argv[2] || 'smart-eco-station-explainer.mp4'; const N = Math.round(V.DUR * V.FPS);
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${V.W}x${V.H}`, '-r', String(V.FPS), '-i', '-',
  '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-shortest',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '96k', out], { stdio: ['pipe', 'inherit', 'inherit'] });
const c = createCanvas(V.W, V.H), x = c.getContext('2d');
(async () => {
  for (let f = 0; f < N; f++) {
    V.draw(x, f / V.FPS); const buf = Buffer.from(x.getImageData(0, 0, V.W, V.H).data.buffer);
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if (f % 300 === 0) console.log('frame', f, '/', N);
  }
  ff.stdin.end(); ff.on('close', code => console.log('ffmpeg exit', code));
})();
