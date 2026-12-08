// 從 record-acceptance.mjs 的真實錄影剪約 60 秒宣傳片：片頭字卡 → 大廳登入 → 建房／加入 → 對局 → 雙視角結算 → 片尾。
// 只用錄到的畫面；快轉段會在畫面角落標示倍速。
// 用法：FF=<ffmpeg bin 資料夾> node scripts/vdd/compose-promo.mjs <錄影資料夾> <輸出 mp4>
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const [inDir, outFile] = process.argv.slice(2).map((p) => resolve(p));
const { videos, events } = JSON.parse(readFileSync(join(inDir, 'events.json'), 'utf8'));
const work = join(inDir, 'promo');
mkdirSync(join(work, 'cap'), { recursive: true });
copyFileSync('C:/Windows/Fonts/msjhbd.ttc', join(work, 'font.ttc'));

const vid = Object.fromEntries(videos.map((v, i) => [v.key, { ...v, input: i }]));
const at = (who, prefix) => {
  const e = events.find((x) => x.who === who && x.text.startsWith(prefix));
  if (!e) throw new Error(`找不到事件 ${who}: ${prefix}`);
  return e.t;
};
const local = (key, t) => t - vid[key].start;

const W = 1920, H = 1080;
const FULL = 'crop=1280:720:0:0';
const BOARD = 'crop=1100:619:90:20';
const segs = [
  { key: 'a', from: local('a', at('B', '線上對戰')) + 20, len: 4, title: true, cap: '記憶翻牌對戰', sub: '大廳帳號一鍵入座・線上雙人即時對戰' },
  { key: 'a', from: local('a', at('A', '開啟遊戲大廳')) - 0.3, len: 3, crop: FULL, cap: '從遊戲大廳 game.yanchen.app 出發' },
  { key: 'a', from: local('a', at('A', '大廳登入')) + 0.3, len: 3, crop: FULL, cap: '用大廳帳號登入（帳號已遮蓋）' },
  { key: 'a', from: local('a', at('A', '在大廳選')) - 0.3, len: 3.5, crop: FULL, cap: '在大廳選「記憶翻牌」' },
  { key: 'a', from: local('a', at('A', '線上對戰')) - 0.2, len: 3.2, crop: FULL, cap: '線上對戰：大廳帳號自動驗證' },
  { key: 'a', from: local('a', at('A', '房間建立')) - 0.2, len: 3.5, crop: FULL, cap: '開一間私人房，拿到 8 碼房號' },
  { key: 'b', from: local('b', at('B', 'B 輸入房號')) - 1.2, len: 4, crop: FULL, cap: '朋友輸入房號就能加入' },
  { key: 'a', from: local('a', at('AB', '兩人入座')) - 0.2, len: 14, crop: FULL, cap: '輪流翻牌，配對成功得分還能再翻' },
  { key: 'a', from: local('a', at('AB', '兩人入座')) + 13.8, speed: 2,
    len: (at('AB', '全部配完') - at('AB', '兩人入座') - 13.8) / 2, crop: BOARD, cap: '記住每張牌的位置，把對子收下來' },
  { sideBySide: true, len: 5, cap: '結算依各自視角顯示：勝利／落敗' },
  { key: 'b', from: local('b', at('AB', '結算')) + 1.5, len: 5, end: true, cap: 'memory.yanchen.app', sub: '從 game.yanchen.app 大廳登入就能開玩' },
];

const lines = [];
const text = (name, body, x, y, size, extra = '') => {
  writeFileSync(join(work, 'cap', `${name}.txt`), body);
  return `drawtext=fontfile=font.ttc:textfile=cap/${name}.txt:x=${x}:y=${y}:fontsize=${size}:fontcolor=white${extra}`;
};
const caption = (i, s) => text(`c${i}`, s.cap, '(w-text_w)/2', H - 150, 56, ':box=1:boxcolor=black@0.6:boxborderw=20');
const clip = (key, from, len, speed = 1) =>
  `[${vid[key].input}:v]trim=start=${from.toFixed(3)}:duration=${(len * speed).toFixed(3)},setpts=(PTS-STARTPTS)/${speed},fps=30`;

segs.forEach((s, i) => {
  if (s.sideBySide) {
    const ta = local('a', at('AB', '結算')) + 0.5, tb = local('b', at('AB', '結算')) + 0.5;
    lines.push(`${clip('a', ta, s.len)},crop=1280:720:0:(ih-720)/2,scale=960:540[sa${i}]`);
    lines.push(`${clip('b', tb, s.len)},crop=1280:720:0:(ih-720)/2,scale=960:540[sb${i}]`);
    lines.push(`color=c=0x15171c:s=${W}x${H}:r=30:d=${s.len}[bg${i}]`);
    lines.push(`[bg${i}][sa${i}]overlay=0:200[t${i}]`);
    lines.push(`[t${i}][sb${i}]overlay=960:200,${text(`la${i}`, '玩家 A 視角', '(960-text_w)/2', 120, 44)},${text(`lb${i}`, '玩家 B 視角', '960+(960-text_w)/2', 120, 44)},${caption(i, s)},setsar=1[s${i}]`);
    return;
  }
  const base = clip(s.key, s.from, s.len, s.speed ?? 1);
  if (s.title || s.end) {
    const parts = [`${base},${FULL},scale=${W}:${H},boxblur=24:2,eq=brightness=-0.32`,
      text(`c${i}`, s.cap, '(w-text_w)/2', s.title ? 390 : 420, s.title ? 120 : 96),
      text(`s${i}`, s.sub, '(w-text_w)/2', s.title ? 560 : 560, 48),
      'setsar=1'];
    lines.push(`${parts.join(',')}[s${i}]`);
    return;
  }
  const badge = s.speed ? `,${text(`x${i}`, `${s.speed}× 快轉`, 'w-text_w-40', 40, 44, ':box=1:boxcolor=0xff6b9d@0.9:boxborderw=12')}` : '';
  lines.push(`${base},${s.crop},scale=${W}:${H}${badge},${caption(i, s)},setsar=1[s${i}]`);
});
lines.push(`${segs.map((_, i) => `[s${i}]`).join('')}concat=n=${segs.length}:v=1:a=0,fade=t=in:st=0:d=0.6[out]`);
writeFileSync(join(work, 'graph.txt'), lines.join(';\n'));

const inputs = videos.flatMap((v) => ['-i', v.file]);
execFileSync(join(process.env.FF, 'ffmpeg'), ['-v', 'error', '-y', ...inputs, '-filter_complex_script', 'graph.txt',
  '-map', '[out]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '22', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outFile],
{ cwd: work, stdio: 'inherit' });
const total = segs.reduce((n, s) => n + s.len, 0);
console.log(`done ${outFile} (${total.toFixed(1)}s)`);
