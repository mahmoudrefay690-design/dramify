// Generates a small placeholder video for local development. Replace with licensed content in production.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const out = path.join(root, 'media', 'videos', 'sample.mp4');
fs.mkdirSync(path.dirname(out), { recursive: true });
if (fs.existsSync(out)) { console.log('Exists:', out); process.exit(0); }
execFileSync('ffmpeg', [
  '-y', '-hide_banner', '-loglevel', 'error',
  '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24:duration=90',
  '-f', 'lavfi', '-i', 'sine=frequency=330:duration=90',
  '-vf', "drawtext=font=DejaVu Sans:fontsize=28:fontcolor=white:box=1:boxcolor=black@0.5:x=(w-text_w)/2:y=h-60:text='Dramify placeholder video'",
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '30',
  '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', out,
], { stdio: 'inherit' });
console.log('Created', out);
