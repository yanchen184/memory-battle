// 把 record-acceptance.mjs 錄到的兩支 webm 合成左右並排的驗收影片，依 events.json 疊步驟字幕。
// 用法：FF=<ffmpeg bin 資料夾> node scripts/vdd/compose-acceptance.mjs <錄影資料夾> <輸出 mp4>
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const [inDir, outFile] = process.argv.slice(2).map((p) => resolve(p));
const ff = (bin) => join(process.env.FF, bin);
const { videos, events } = JSON.parse(readFileSync(join(inDir, 'events.json'), 'utf8'));
const work = join(inDir, 'compose');
mkdirSync(join(work, 'cap'), { recursive: true });
copyFileSync('C:/Windows/Fonts/msjh.ttc', join(work, 'font.ttc'));

const steps = events.filter((e) => e.who !== 'ERR');
const begin = steps[0].t - 0.8;
const end = steps.at(-1).t + 5;
const dur = end - begin;
const clean = (s) => s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/「\s+/g, '「').trim();

// 每個視角一條字幕：顯示最近一則屬於該玩家（或兩人共同）的步驟
const lane = (k) => steps.filter((e) => e.who.includes(k)).map((e, i, arr) => ({
  text: clean(e.text), from: e.t - begin, to: (arr[i + 1]?.t ?? end) - begin,
}));

const W = 1920, H = 1080, PW = 960, PH = 600, PY = 150;
const draw = [];
const text = (name, body, x, y, size, color, extra = '') => {
  writeFileSync(join(work, 'cap', `${name}.txt`), body);
  draw.push(`drawtext=fontfile=font.ttc:textfile=cap/${name}.txt:x=${x}:y=${y}:fontsize=${size}:fontcolor=${color}${extra}`);
};
text('title', '記憶翻牌｜正式站雙人對戰驗收（兩個瀏覽器同時錄的真實畫面）', '(w-text_w)/2', 30, 40, 'white');
text('la', '玩家 A 視角（建房）', `(${PW}-text_w)/2`, 95, 32, '0x7fe3ff');
text('lb', '玩家 B 視角（以房號加入）', `${PW}+(${PW}-text_w)/2`, 95, 32, '0xff9cc4');
text('note', '帳號名稱與 email 已模糊遮蓋；大廳「開始遊戲」原為開新分頁，錄影改在同分頁開啟以連續錄製', '(w-text_w)/2', H - 50, 22, '0xaaaaaa');
for (const k of ['A', 'B']) {
  lane(k).forEach((c, i) => {
    const x = k === 'A' ? `(${PW}-text_w)/2` : `${PW}+(${PW}-text_w)/2`;
    text(`${k}${i}`, c.text, x, PY + PH + 60, 38, 'white',
      `:box=1:boxcolor=black@0.55:boxborderw=14:enable='between(t,${c.from.toFixed(2)},${c.to.toFixed(2)})'`);
  });
}

const trim = (v) => (begin - v.start).toFixed(3);
const [a, b] = ['a', 'b'].map((k) => videos.find((v) => v.key === k));
const graph = [
  `color=c=0x15171c:s=${W}x${H}:r=30:d=${dur.toFixed(2)}[bg]`,
  `[0:v]trim=start=${trim(a)}:duration=${dur.toFixed(2)},setpts=PTS-STARTPTS,fps=30,scale=${PW}:${PH}[va]`,
  `[1:v]trim=start=${trim(b)}:duration=${dur.toFixed(2)},setpts=PTS-STARTPTS,fps=30,scale=${PW}:${PH}[vb]`,
  `[bg][va]overlay=0:${PY}[t1]`,
  `[t1][vb]overlay=${PW}:${PY}:eof_action=pass,drawbox=x=${PW - 2}:y=${PY}:w=4:h=${PH}:color=white@0.6:t=fill,${draw.join(',')}[out]`,
].join(';\n');
writeFileSync(join(work, 'graph.txt'), graph);

execFileSync(ff('ffmpeg'), ['-v', 'error', '-y', '-i', a.file, '-i', b.file,
  '-filter_complex_script', 'graph.txt', '-map', '[out]', '-t', dur.toFixed(2),
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outFile],
{ cwd: work, stdio: 'inherit' });
console.log(`done ${outFile} (${dur.toFixed(1)}s)`);
