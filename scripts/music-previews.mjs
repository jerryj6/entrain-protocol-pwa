import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

// Regenerate numerical preview data from the distributed audio assets.
const catalog = readFileSync(new URL('../src/audio/catalog.ts', import.meta.url), 'utf8');
const prepared = readFileSync(new URL('../src/audio/prepared-music.ts', import.meta.url), 'utf8');
const preparedIds = [...prepared.matchAll(/"([^"\s]+)":\s*\{/g)].map(match => match[1]);
const ids = [...catalog.matchAll(/\['([^']+)',/g)].map(match => match[1]);
const result = {};
for (const id of ids) {
  const file = new URL(`../public/music/${id}${preparedIds.includes(id) ? '-grid.flac' : '.mp3'}`, import.meta.url).pathname;
  const bytes = execFileSync('ffmpeg', ['-v','error','-ss','15','-i',file,'-t','8','-ar','12000','-ac','2','-f','f32le','pipe:1']);
  const values = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength/4);
  result[id] = Array.from({length:480}, (_, bin) => {
    let power = 0;
    for (let i=bin*400; i<(bin+1)*400; i++) power += (values[i] ?? 0) ** 2;
    return +Math.sqrt(power/400).toFixed(4);
  });
}
const module = '// Stereo RMS at 60 bins/s from eight-second excerpts. Visual previews only.\nexport const musicPreviews: Record<string, readonly number[]> = {\n'+Object.entries(result).map(([id,bins])=>'  '+JSON.stringify(id)+': '+JSON.stringify(bins)+',').join('\n')+'\n};\n';
writeFileSync(new URL('../src/audio/music-previews.ts', import.meta.url), module);
console.log('Generated '+ids.length+' track-derived waveform previews.');
