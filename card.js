// ভোটার ফটো কার্ড — ভোটারের সাইট ও অ্যাডমিনের প্রিভিউ দুটোই এটা দিয়ে আঁকে
import { toBn } from './phon.js';
export const THEMES = [
  { name: 'গোলাপি', accent: '#d3135f', disc: '#00a37a' }, { name: 'সবুজ', accent: '#00755a', disc: '#7a35cc' },
  { name: 'নীল', accent: '#1f3fbf', disc: '#e0447f' }, { name: 'বেগুনি', accent: '#6b2bb8', disc: '#0a94c9' }];
const FONT = '"Anek Bangla","Noto Sans Bengali","Hind Siliguri",sans-serif', INK = '#17124a', NAVY = '#1f2a8c';
export const wardText = w => (w || []).map(toBn).join(', ');
// ফাঁকা রাখলে যে লেখাগুলো নিজে থেকে বসে
export const defaults = c => ({
  headline: `${c.union || ''} ইউনিয়ন পরিষদ নির্বাচন`.trim(),
  subline: c.post === 'chairman' ? '' : c.wards?.length ? `${wardText(c.wards)} নং ওয়ার্ড` : '',
  postline: c.post === 'member' ? `${wardText(c.wards)} নং ওয়ার্ডের মেম্বার পদপ্রার্থী` : c.post === 'reserved' ? `সংরক্ষিত মহিলা মেম্বার পদপ্রার্থী (ওয়ার্ড ${wardText(c.wards)})` : 'চেয়ারম্যান পদপ্রার্থী',
  slogan: 'আপনার মূল্যবান ভোট দিয়ে জয়যুক্ত করুন' });
export const filled = c => { const d = defaults(c), o = { ...c }; for (const k in d) o[k] = (c[k] || '').trim() || d[k]; return o; };

export const loadImg = src => new Promise(res => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
export const fontsReady = () => Promise.race([Promise.all(['600', '800'].map(w => document.fonts.load(`${w} 40px "Anek Bangla"`, 'মাজপাড়া নির্বাচন ১২৩'))), new Promise(r => setTimeout(r, 4000))]).catch(() => {});

function cutout(img) {                                             // কোণাগুলো স্বচ্ছ কি না
  try { const c = document.createElement('canvas'); c.width = c.height = 24; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 24, 24); return g.getImageData(0, 0, 1, 1).data[3] < 40 && g.getImageData(23, 0, 1, 1).data[3] < 40; } catch { return false; }
}
export function drawCard(cv, cand, v, { photo, symbol } = {}) {
  const c = filled(cand), T = THEMES[c.theme] || THEMES[0], W = 540, H = 940, Z = 2;
  cv.width = W * Z; cv.height = H * Z;
  const g = cv.getContext('2d'); g.scale(Z, Z); g.textBaseline = 'alphabetic';
  const font = (s, w = 800) => { g.font = `${w} ${s}px ${FONT}`; };
  const rect = (x, y, w, h, f, r = 0) => { g.fillStyle = f; g.beginPath(); r ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); g.fill(); };
  const disc = (x, y, r, f) => { g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const fit = (t, x, y, max, s, w = 800, color = INK, align = 'left', min = 13) => { t = String(t || ''); font(s, w); while (s > min && g.measureText(t).width > max) font(--s, w); g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y, max); return s; };
  const contain = (img, x, y, w, h, bottom) => { const k = Math.min(w / img.width, h / img.height), a = img.width * k, b = img.height * k; g.drawImage(img, x + (w - a) / 2, bottom ? y + h - b : y + (h - b) / 2, a, b); };

  rect(0, 0, W, H, '#ffffff');
  // শিরোনাম
  rect(0, 0, W, 92, NAVY);
  if (c.subline) { fit(c.headline, W / 2, 42, W - 40, 28, 800, '#fff', 'center'); fit(c.subline, W / 2, 75, W - 40, 23, 800, '#ffd9e8', 'center'); }
  else fit(c.headline, W / 2, 57, W - 40, 30, 800, '#fff', 'center');
  // প্রার্থীর ছবি ও প্রতীক
  g.save(); g.beginPath(); g.rect(0, 92, W, 372); g.clip();
  rect(0, 92, W, 372, '#d3efff');
  disc(W - 154, 326, 186, T.disc);
  if (photo && !cutout(photo)) {
    g.save(); disc(W - 154, 292, 146, '#fff'); g.beginPath(); g.arc(W - 154, 292, 138, 0, 7); g.clip();
    const k = Math.max(276 / photo.width, 276 / photo.height), a = photo.width * k, b = photo.height * k;
    g.drawImage(photo, W - 154 - a / 2, 154 - Math.max(0, b - 276) * .15, a, b); g.restore();
  } else if (photo) contain(photo, W - 310, 134, 306, 330, true);
  else { disc(W - 154, 262, 62, '#ffffff'); g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(W - 154, 470, 128, 122, 0, 0, 7); g.fill(); fit('প্রার্থীর ছবি', W - 154, 432, 180, 18, 700, INK, 'center'); }
  ['#d3135f', '#1f3fbf', '#00a37a', '#7a35cc', '#0a94c9'].forEach((f, j) => { for (let i = j; i < 15; i += 5) { g.fillStyle = f; g.beginPath(); g.moveTo(i * 36, 92); g.lineTo(i * 36 + 36, 92); g.lineTo(i * 36 + 18, 128); g.fill(); } });
  g.restore();
  disc(114, 236, 88, T.accent); disc(114, 236, 80, '#fff');
  if (symbol) contain(symbol, 60, 182, 108, 108); else fit('প্রতীক', 114, 246, 120, 26, 800, INK, 'center');
  if (c.symbol) { fit(c.symbol, 26, 384, 206, 48, 800, T.accent); fit('মার্কায় ভোট দিন', 26, 420, 206, 26); }
  // প্রার্থীর নাম
  rect(0, 464, W, 154, T.accent);
  fit(c.postline, 28, 497, W - 56, 21, 700, '#fff');
  fit(c.name, 28, 555, W - 56, 46, 800, '#fff');
  fit(c.slogan, 28, 595, W - 56, 21, 600, '#fff');
  // ভোটার
  rect(414, 636, 98, 78, NAVY, 12);
  fit('ক্রমিক নং', 463, 660, 86, 15, 700, '#fff', 'center'); fit(toBn(v.serial), 463, 700, 86, 38, 800, '#fff', 'center');
  fit(v.name, 28, 672, 372, 31); fit(`${v.husband ? 'স্বামী' : 'পিতা'}: ${v.father}`, 28, 702, 372, 19, 600);
  const tile = (x, y, bg, l, t) => { rect(x, y, 236, 62, bg, 10); fit(l, x + 14, y + 24, 208, 15, 600, '#3f3a6b'); fit(t, x + 14, y + 49, 208, 20); };
  tile(28, 730, '#ffdcea', 'ভোটার নম্বর', toBn(v.voterNo)); tile(276, 730, '#d3f5e6', 'ইউনিয়ন ও ওয়ার্ড', `${c.union}, ওয়ার্ড ${toBn(v.ward)}`);
  tile(28, 802, '#e8dfff', 'ভোটার এলাকা', `${v.area} (${toBn(v.areaCode)})`); tile(276, 802, '#d3efff', 'ভোটের তারিখ', toBn(v.voteDate) || 'পরে জানানো হবে');
  g.strokeStyle = NAVY; g.lineWidth = 2; g.beginPath(); g.roundRect(28, 876, 484, 46, 10); g.stroke();
  fit(`ভোটকেন্দ্র: ${v.center || 'পরে জানানো হবে'}`, 42, 906, 456, 20, 700);
}
