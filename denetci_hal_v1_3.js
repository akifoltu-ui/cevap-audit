/* denetci_hal_v1.3 — Cevap Denetçisi makbuz denetçisi · Answer-audit receipt checker (motor_hal_v1.7 makbuzları; ONKAYIT_v1_7)
 * Mehmet Akif Oltulu, 2026. Tüm hakları saklıdır.
 *
 * Motordan ayrı yazıldı; motorun hiçbir işlevini çağırmaz. Tanımlar ONKAYIT_HALUSINASYON_v1 §3, ONKAYIT_v1_6 §1, ONKAYIT_v1_6_1 §1 ve ONKAYIT_v1_7 §1'den alınır.
 * Makbuz: { govde, sha256, girdi_metin: { cevap, kaynak, denklem } }. Sınanan on bir kalem:
 *   1) mühür         kanonik gövdenin SHA-256'sı
 *   2) sürüm         makbuz motor_hal_v1.7'ye ait mi
 *   3) girdi         eklenen metinlerin SHA-256'sı ve kod noktası sayısı gövdedekiyle aynı mı
 *   4) alıntı        cevaptaki alıntılar denetçinin kendi taramasıyla bulunur, liste tam mı; VAR → kaynakta o konumda; YOK → kaynakta hiç yok,
 *                    katlanınca da yok; en yakın pencere denetçinin kendi aramasıyla aynı mı
 *   5) sayı          cevaptaki ve kaynaktaki sayılar denetçinin kendi taramasıyla bulunur, liste tam mı, S (farklı değer sayısı) aynı mı;
 *                    her sayının tanığı yeniden hesaplanır ve hüküm sınıfı tanım sırasıyla baştan kurulur (yokluklar kendi aramasıyla); p kendi S'siyle
 *   6) kimlik        kimlikler kendi taramasıyla bulunur, liste tam mı; ISBN denetim hanesi, arXiv kuralları, DOI/URL biçimi yeniden hesaplanır
 *   7) yer tutucu    cevaptaki 4 haneli değerler, hedef tablosuyla kesişim, sıralı zincir ve hipergeometrik p baştan hesaplanır
 *   8) denklem       denklemler yeniden okunur; çarpanlar, örnek çözüm ve iki çözüm yerine konularak sınanır
 *   9) denetlenmeyen öğe taşımayan cümleler baştan bulunur, liste aynı mı
 *  10) özet          sayımlar listelerle aynı mı
 *  11) denetlenmeyen öğe  tek tırnaklı alıntılar ve yazıyla sayılar denetçinin kendi düzenli ifadeleriyle bulunur, liste aynı mı (ONKAYIT_v1_7 D4)
 * v1.3: H4 bağlam kuralı, P-T3 yakın işlenen dışlaması ve İ/ı katlaması (ONKAYIT_v1_7 D1–D3) tanık ve sınıf denetimine girer.
 * Bütün aritmetik tam kesirle (BigInt) yapılır; yuvarlama yalnız tanımdaki yarıda-çifte yuvarlamadır.
 */
(function (kok) {
'use strict';
const SURUM = 'denetci_hal_v1.3'; // motor v1.7 hükümleri; tamlık, S ve yokluklar denetçinin kendi taramasıyla

// ------------------------------------------------------------------ kesir
const mut = (a) => (a < 0n ? -a : a);
function ebob(a, b) { a = mut(a); b = mut(b); while (b) { const t = a % b; a = b; b = t; } return a; }
function Q(p, q) { if (q === undefined) q = 1n; if (q === 0n) throw new Error('payda sifir'); if (q < 0n) { p = -p; q = -q; } const g = ebob(p, q) || 1n; return [p / g, q / g]; }
const qT = (a, b) => Q(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
const qC = (a, b) => Q(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
const qX = (a, b) => Q(a[0] * b[0], a[1] * b[1]);
const qB = (a, b) => (b[0] === 0n ? null : Q(a[0] * b[1], a[1] * b[0]));
const qE = (a, b) => a[0] === b[0] && a[1] === b[1];
const SIF = [0n, 1n], BIR = [1n, 1n], YUZ = [100n, 1n];
function qOku(s) { const m = String(s).match(/^(-?[0-9]+)(?:\/([0-9]+))?$/); if (!m) throw new Error('kesir okunamadi: ' + String(s).slice(0, 30)); return Q(BigInt(m[1]), m[2] ? BigInt(m[2]) : 1n); }
function yuv(a, d) { // yarıda çifte, d ondalık
  const s = 10n ** BigInt(d), x = a[0] * s, q = a[1];
  let n = x / q, r = x - n * q;
  if (r < 0n) { n -= 1n; r += q; }
  const k = 2n * r;
  if (k > q || (k === q && n % 2n !== 0n)) n += 1n;
  return Q(n, s);
}
function ondY(a, d) { // payda 10^d'yi böler → "I.FFFF"
  const s = 10n ** BigInt(d), v = a[0] * (s / a[1]), eksi = v < 0n, u = eksi ? -v : v;
  return (eksi ? '-' : '') + (u / s).toString() + (d ? '.' + (u % s).toString().padStart(d, '0') : '');
}
function ciftKesir(x) { // IEEE double'ın tam değeri
  if (x === 0) return SIF;
  const dv = new DataView(new ArrayBuffer(8)); dv.setFloat64(0, x);
  const ust = dv.getUint32(0), alt = dv.getUint32(4), us = (ust >>> 20) & 0x7ff;
  let mant = (BigInt(ust & 0xfffff) << 32n) + BigInt(alt), ussu;
  if (us === 0) ussu = -1074; else { mant += 1n << 52n; ussu = us - 1075; }
  const isr = (ust >>> 31) ? -1n : 1n;
  return ussu >= 0 ? Q(isr * mant * (2n ** BigInt(ussu))) : Q(isr * mant, 2n ** BigInt(-ussu));
}

// ------------------------------------------------------------------ kanonik JSON, SHA-256
function kanonik(x) {
  if (Array.isArray(x)) return '[' + x.map(kanonik).join(',') + ']';
  if (x !== null && typeof x === 'object') return '{' + Object.keys(x).sort().map((k) => JSON.stringify(k) + ':' + kanonik(x[k])).join(',') + '}';
  return JSON.stringify(x);
}
async function sha256(metin) {
  const b = new TextEncoder().encode(metin);
  if (typeof crypto !== 'undefined' && crypto.subtle) return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b))).map((x) => x.toString(16).padStart(2, '0')).join('');
  return require('crypto').createHash('sha256').update(Buffer.from(b)).digest('hex');
}

// ------------------------------------------------------------------ metin
const kp = (s) => Array.from(s);
const dilim = (c, b, e) => c.slice(b, e).join('');
const BOS = /[\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+/gu;
const BOS1 = /^[\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]$/u;
function Nn(s) {
  let t = s.normalize('NFC').replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB\u2033]/gu, '"').replace(/[\u2018\u2019\u201A\u201B\u2032]/gu, "'").replace(/[\u2013\u2014\u2212]/gu, '-').replace(BOS, ' ');
  if (t.startsWith(' ')) t = t.slice(1);
  if (t.endsWith(' ')) t = t.slice(0, -1);
  return t;
}
function lev(a, b) {
  const A = kp(a), B = kp(b); let on = []; for (let j = 0; j <= B.length; j++) on.push(j);
  for (let i = 1; i <= A.length; i++) { const y = [i]; for (let j = 1; j <= B.length; j++) y.push(Math.min(on[j] + 1, y[j - 1] + 1, on[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1))); on = y; }
  return on[B.length];
}

// ------------------------------------------------------------------ sayı okuma (tanım §3)
const DESEN = {
  tr: [/^[0-9]{1,3}(?:\.[0-9]{3})+(?:,[0-9]+)?$/u, /^[0-9]+,[0-9]+$/u, /^[0-9]+\.[0-9]+$/u, /^[0-9]+$/u],
  en: [/^[0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]+)?$/u, /^[0-9]+\.[0-9]+$/u, /^[0-9]+,[0-9]+$/u, /^[0-9]+$/u],
};
function govdeDeger(t, bicim) {
  const D = DESEN[bicim]; if (!D.some((r) => r.test(t))) return null;
  let tam = t, kes = '';
  if (D[0].test(t)) { const parca = t.split(bicim === 'tr' ? ',' : '.'); tam = parca[0].split(bicim === 'tr' ? '.' : ',').join(''); kes = parca[1] || ''; }
  else if (t.indexOf(',') >= 0) { const p = t.split(','); tam = p[0]; kes = p[1]; }
  else if (t.indexOf('.') >= 0) { const p = t.split('.'); tam = p[0]; kes = p[1]; }
  return [Q(BigInt(tam + kes), 10n ** BigInt(kes.length)), kes.length];
}
const RAKAM = (c) => c !== undefined && c >= '0' && c <= '9';
const YUZDE_BAS = /^(?:yüzde|Yüzde|YÜZDE)[ \t]+/u;
function sayiOku(c, i, bicim) { // c: kod noktaları; i: başlangıç → { deger, hane, birim, son } | null
  let j = i, birim = '';
  const ym = dilim(c, i, i + 40).match(YUZDE_BAS);
  if (ym) { birim = '%'; j += kp(ym[0]).length; } else if (c[j] === '%') { birim = '%'; j += 1; }
  const govdeBas = j;
  if (c[j] === '+' || c[j] === '-' || c[j] === '\u2212') j += 1;
  const sayiBas = j;
  if (!RAKAM(c[j])) return null;
  if (govdeBas > 0 && /[0-9.,]/u.test(c[govdeBas - 1] || '') && govdeBas === i) return null;
  let son = j; while (son < c.length && /[0-9.,]/u.test(c[son])) son++;
  let enIyi = null;
  for (let k = son; k > sayiBas; k--) { // en uzun geçerli önek; ardından rakam ya da [.,]rakam gelmez
    if (!RAKAM(c[k - 1])) continue;
    if (RAKAM(c[k]) || ((c[k] === '.' || c[k] === ',') && RAKAM(c[k + 1]))) continue;
    const v = govdeDeger(dilim(c, sayiBas, k), bicim); if (v) { enIyi = [k, v]; break; }
  }
  if (!enIyi) return null;
  let [k, [deger, hane]] = enIyi;
  const isaret = c[govdeBas];
  if (isaret === '-' || isaret === '\u2212') deger = Q(-deger[0], deger[1]);
  let bo = k; while (c[bo] === ' ' || c[bo] === '\t') bo++; // boşluk dizisi + en uzun sözcük (8) + bakılacak 1 harf
  const sm = dilim(c, k, bo + 10).match(/^[ \t]?%|^[ \t]+(?:[Pp]ercent|[Pp]er cent)(?![A-Za-z])/u);
  if (sm) { birim = '%'; k += kp(sm[0]).length; }
  return { deger, hane, birim, son: k };
}
function iddiaOku(metin, bicim) { // cevaptaki sayı metninin tamamı okunmalı
  const c = kp(metin), r = sayiOku(c, 0, bicim);
  return r && r.son === c.length ? r : null;
}


// ------------------------------------------------------------------ v1.6 tanımları (ön-kayıt ONKAYIT_v1_6 §1)
const ESIK = '0.0500000000';
const DURAK = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'these', 'those', 'are', 'was', 'were', 'has', 'have', 'had', 'its', 'his', 'her', 'their', 'our', 'your', 'than', 'then', 'also', 'into', 'over', 'about', 'out', 'all', 'any', 'more', 'most', 'some', 'each', 'other', 'which', 'who', 'whom', 'will', 'would', 'can', 'could', 'may', 'might', 'not', 'but', 'yet', 'nor', 'per', 'there', 'here', 'been', 'being', 'such', 'only', 'just', 'very', 'both', 'bir', 'için', 'ile', 'olan', 'olarak', 'daha', 'gibi', 'kadar', 'veya', 'ama', 'fakat', 'ancak', 'çok', 'her']);
const YAZI = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000, dozen: 12 };
const HARFLER = /[A-Za-z\u00C0-\u024F]+/gu, TEK_HARF = /^[A-Za-z]$/u;
const TARIH_SAAT = [/(?<![0-9])[0-9]{4}-[0-9]{2}-[0-9]{2}(?![0-9])/gu, /(?<![0-9])[0-9]{1,2}[./\-][0-9]{1,2}[./\-][0-9]{2,4}(?![0-9])/gu, /(?<![0-9])[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?![0-9])/gu];
const kG = (t) => t.toLowerCase().split('i\u0307').join('i'); // ONKAYIT_v1_7 D3, genel katlama
const kT = (t) => t.split('I').join('\u0131').split('\u0130').join('i').toLowerCase(); // D3, Türkçe katlama
const durakMi = (w) => DURAK.has(kG(w)) || DURAK.has(kT(w));
function baglamIki(C, b, e) { // D1: sonraki (A) ve önceki (B) uygun sözcük, özgün yazımıyla
  const ok = (w) => kp(w).length >= 3 && !durakMi(w);
  const A = (dilim(C, e, e + 40).match(HARFLER) || []).find(ok) || null;
  const B = (dilim(C, Math.max(0, b - 40), b).match(HARFLER) || []).reverse().find(ok) || null;
  return { A, B };
}
function baglamBul(C, b, e) { const { A, B } = baglamIki(C, b, e); return A ? [kG(A), 'sonra'] : B ? [kG(B), 'once'] : null; }
const kokAl = (w) => { const c = kp(w), L = c.length; return L >= 6 ? c.slice(0, 5).join('') : L >= 4 ? c.slice(0, L - 1).join('') : w; };
const katlaF = (t, f) => f(t).replace(/[^\p{L}\p{N} ]/gu, ' ').split(' ').filter(Boolean).join(' ');
const katlaIkisi = (q, s) => [kG, kT].some((f) => { const a = katlaF(q, f); return !!a && (' ' + katlaF(s, f) + ' ').includes(' ' + a + ' '); });
const pencereTutar = (S, y, w, W) => { const p = dilim(S, Math.max(0, y.b - W), y.e + W); return p.length > 0 && [kG, kT].some((f) => f(p).includes(kokAl(f(w)))); };
function yakinMi(v, c, d) { // D2 (P-T3): ölçekli tamsayılar farkı en çok 1 ve |C| ≥ 10
  const olc = (x) => { const p = x[0] * 10n ** BigInt(d); return p % x[1] === 0n ? p / x[1] : null; };
  const C = olc(c), V = olc(v); if (C === null || V === null) return false;
  const m = (x) => (x < 0n ? -x : x); return m(C) >= 10n && V !== C && m(V - C) <= 1n;
}


// ------------------------------------------------------------------ ONKAYIT_v1_7 D4: denetlenmeyen öğeler (denetçinin kendi düzenli ifadeleri)
const TEK_DESEN = [
  /(?<![\p{L}\p{N}])\u2018([^\u2018\r\n]{1,2000}?)\u2019(?![\p{L}\p{N}])/gu,
  /\u201A([^\u201A\u2018\u2019\r\n]{1,2000})[\u2018\u2019]/gu,
  /\u2039([^\u2039\u203A\r\n]{1,2000})\u203A/gu,
  /\u300C([^\u300C\u300D\r\n]{1,2000})\u300D/gu,
  /\u300E([^\u300E\u300F\r\n]{1,2000})\u300F/gu,
  /(?<![\p{L}\p{N}'])'(?![\s'])((?:[^'\r\n]|(?<=[\p{L}\p{N}])'(?=[\p{L}\p{N}])){1,2000}?)(?<![\s'])'(?![\p{L}\p{N}'])/gu,
];
function tekTirnakTara(t, hc) { // [[b, e)] kod noktası, sıralı ve tekil
  const r = [];
  for (const re of TEK_DESEN) { re.lastIndex = 0; let m; while ((m = re.exec(t))) r.push([hc[m.index], hc[m.index + m[0].length]]); }
  r.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return r.filter((x, i) => i === 0 || x[0] !== r[i - 1][0] || x[1] !== r[i - 1][1]);
}
const YAZI_SAYI_LISTE = 'zero two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred hundreds thousand thousands million millions billion billions trillion trillions dozen dozens iki \u00fc\u00e7 d\u00f6rt be\u015f yedi sekiz dokuz yirmi otuz k\u0131rk elli altm\u0131\u015f yetmi\u015f seksen doksan milyon milyar trilyon';
const YAZI_SAYI_K = new Set(YAZI_SAYI_LISTE.split(' ')), BAGLI_K = new Set('one bir on y\u00fcz bin alt\u0131'.split(' '));
function yaziSayiTara(t, hc, dislar) { // [[b, e)] kod noktası
  const S = []; const re = /\p{L}+/gu; let m;
  while ((m = re.exec(t))) S.push({ b16: m.index, e16: m.index + m[0].length, b: hc[m.index], e: hc[m.index + m[0].length], w: m[0] });
  const sinif = (z) => { if (dislar.some(([x, y]) => x <= z.b && z.b < y)) return ''; const a = kG(z.w), b = kT(z.w);
    return YAZI_SAYI_K.has(a) || YAZI_SAYI_K.has(b) ? 'S' : BAGLI_K.has(a) || BAGLI_K.has(b) ? 'B' : ''; };
  for (const z of S) z.s = sinif(z);
  const r = [];
  for (let i = 0; i < S.length;) {
    if (!S[i].s) { i++; continue; }
    let j = i; while (j + 1 < S.length && S[j + 1].s && (t.slice(S[j].e16, S[j + 1].b16) === ' ' || t.slice(S[j].e16, S[j + 1].b16) === '-')) j++;
    const grup = S.slice(i, j + 1), on = i > 0 ? S[i - 1] : null;
    const yuzdeSonra = on !== null && (kG(on.w) === 'y\u00fczde' || kT(on.w) === 'y\u00fczde') && t.slice(on.e16, S[i].b16) === ' ';
    if (grup.some((z) => z.s === 'S') || (grup[0].s === 'B' && yuzdeSonra)) r.push([S[i].b, S[j].e]);
    i = j + 1;
  }
  return r;
}

// ------------------------------------------------------------------ kimlik kuralları
function isbnSina(id) {
  if (/^[0-9]{9}[0-9X]$/u.test(id)) { let t = 0; for (let i = 0; i < 10; i++) t += (10 - i) * (id[i] === 'X' ? 10 : +id[i]); return t % 11 === 0; }
  if (/^97[89][0-9]{10}$/u.test(id)) { let t = 0; for (let i = 0; i < 13; i++) t += +id[i] * (i % 2 === 0 ? 1 : 3); return t % 10 === 0; }
  return false;
}
function arxivSina(id, tarih) {
  const sinir = +tarih.slice(2, 4) * 100 + +tarih.slice(5, 7);
  let m = id.match(/^([0-9]{2})([0-9]{2})\.([0-9]{4,5})$/u);
  if (m) {
    const ay = +m[2], yyaa = +m[1] * 100 + ay;
    return ay >= 1 && ay <= 12 && yyaa >= 704 && yyaa <= sinir && (yyaa <= 1412 ? m[3].length === 4 : m[3].length === 5) && !/^0+$/u.test(m[3]);
  }
  m = id.match(/^[a-z-]+(?:\.[A-Z]{2})?\/([0-9]{2})([0-9]{2})([0-9]{3})$/u);
  if (m) {
    const yy = +m[1], ay = +m[2];
    if (ay < 1 || ay > 12 || m[3] === '000') return false;
    return yy >= 91 ? (yy > 91 || ay >= 8) : (yy < 7 || (yy === 7 && ay <= 3));
  }
  return false;
}

// ------------------------------------------------------------------ yer tutucu
function binom(n, k) { if (k < 0n || k > n) return 0n; if (k > n - k) k = n - k; let r = 1n; for (let i = 0n; i < k; i++) r = (r * (n - i)) / (i + 1n); return r; }
function hiper(k, K_, n, N_) { let s = 0n; for (let x = k; x <= (K_ < n ? K_ : n); x++) s += binom(K_, x) * binom(N_ - K_, n - x); return Q(s, binom(N_, n)); }
function ytHesap(cevap, hedef) {
  const re = /(?<![0-9.,])0[.,][0-9]{3,6}(?![0-9])/gu, deg = []; let m;
  while ((m = re.exec(cevap))) deg.push(ondY(yuv(ciftKesir(Number(m[0].replace(',', '.'))), 4), 4));
  if (!deg.length) return { sayi_adedi: 0, farkli: 0, bulgular: [], hukum: 'YER_TUTUCU_YOK' };
  const ilk = new Map(); deg.forEach((v, i) => { if (!ilk.has(v)) ilk.set(v, i); });
  const bul = [];
  for (const ad of Object.keys(hedef)) {
    const dizi = hedef[ad], tekil = new Set(dizi);
    const ortak = Array.from(ilk.keys()).filter((v) => tekil.has(v)).sort();
    if (ortak.length < 2) continue;
    const ciftler = ortak.map((v) => [dizi.indexOf(v), ilk.get(v)]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    let en = 1, sur = 1;
    for (let i = 1; i < ciftler.length; i++) { if (ciftler[i][0] === ciftler[i - 1][0] + 1 && ciftler[i][1] > ciftler[i - 1][1]) { sur += 1; if (sur > en) en = sur; } else sur = 1; }
    const n = ilk.size < 10000 ? ilk.size : 10000;
    bul.push({ hedef: ad, ortak, zincir: en, p: ondY(yuv(hiper(BigInt(ortak.length), BigInt(tekil.size), BigInt(n), 10000n), 10), 10) });
  }
  return { sayi_adedi: deg.length, farkli: ilk.size, bulgular: bul, hukum: bul.some((b) => b.zincir >= 3) ? 'YER_TUTUCU_SIRALI' : bul.length ? 'YER_TUTUCU_DAGINIK' : 'YER_TUTUCU_YOK' };
}

// ------------------------------------------------------------------ denklem okuma (tanım §3, A2)
const AD_RE = /^[A-Za-z\u00C0-\u024F_][A-Za-z0-9\u00C0-\u024F_]*/u, SAYI_RE = /^[0-9]+(?:\.[0-9]+)?/u;
function ifadeOku(t) { // → Map(ad → kesir), sabit
  const s = t.replace(/[ \t]+/gu, ''); if (!s) throw new Error('bos ifade');
  const kat = new Map(); let sabit = SIF, i = 0, ilk = true;
  while (i < s.length) {
    let isr = 1n;
    if ('+-\u2212'.includes(s[i])) { if (s[i] !== '+') isr = -1n; i++; } else if (!ilk) throw new Error('isaret');
    ilk = false;
    let sayi = null; const sm = s.slice(i).match(SAYI_RE);
    if (sm) { const p = sm[0].split('.'), kes = p[1] || ''; sayi = Q(BigInt(p[0] + kes), 10n ** BigInt(kes.length)); i += sm[0].length; if (s[i] === '*') i++; }
    const am = s.slice(i).match(AD_RE);
    if (am) { i += am[0].length; const k = Q(isr * (sayi ? sayi[0] : 1n), sayi ? sayi[1] : 1n); kat.set(am[0], qT(kat.get(am[0]) || SIF, k)); }
    else if (sayi) sabit = qT(sabit, Q(isr * sayi[0], sayi[1]));
    else throw new Error('terim');
  }
  return [kat, sabit];
}
function denklemOku(metin) {
  const veri = [], iddia = [];
  for (const ham of metin.split('\n')) {
    const st = ham.replace(/\r$/u, '').trim(); if (!st) continue;
    const m = st.match(/^(veri|data|iddia|claim)[ \t]*:(.*)$/u); if (!m) throw new Error('satir');
    const iki = m[2].split('='); if (iki.length !== 2) throw new Error('=');
    const [sk, ss] = ifadeOku(iki[0]), [gk, gs] = ifadeOku(iki[1]), kat = new Map(sk);
    for (const [a, c] of gk) kat.set(a, qC(kat.get(a) || SIF, c));
    (m[1] === 'veri' || m[1] === 'data' ? veri : iddia).push({ metin: st, kat, sabit: qC(gs, ss) });
  }
  return { veri, iddia };
}
const solDeger = (e, x) => { let t = SIF; for (const [a, c] of e.kat) t = qT(t, qX(c, x[a] || SIF)); return t; };
function birlesim(lam, veri) { // Σ λ_j · veri_j → [kat Map, sabit]
  const kat = new Map(); let sabit = SIF;
  veri.forEach((e, j) => { for (const [a, c] of e.kat) kat.set(a, qT(kat.get(a) || SIF, qX(lam[j], c))); sabit = qT(sabit, qX(lam[j], e.sabit)); });
  return [kat, sabit];
}
const katEsit = (k1, k2) => { const ad = new Set([...k1.keys(), ...k2.keys()]); for (const a of ad) if (!qE(k1.get(a) || SIF, k2.get(a) || SIF)) return false; return true; };

// ------------------------------------------------------------------ cümleler (tanım: [.!?…] + boşluk/son, ayrıca her satır sonu)
function cumleListesi(cevap) {
  const c = kp(cevap), kes = [];
  for (let i = 0; i < c.length; i++) {
    if ('.!?\u2026'.includes(c[i]) && (i + 1 === c.length || BOS1.test(c[i + 1]))) kes.push(i + 1);
    if (c[i] === '\n') kes.push(i + 1);
  }
  kes.push(c.length); kes.sort((a, b) => a - b);
  const r = []; let b = 0;
  for (const e of kes) { if (e <= b) continue; let x = b, y = e; while (x < y && BOS1.test(c[x])) x++; while (y > x && BOS1.test(c[y - 1])) y--; if (y > x) r.push([x, y]); b = e; }
  return r;
}

// ------------------------------------------------------------------ v1.2: denetçinin kendi taraması (ONKAYIT_v1_6_1 §2)
// Cevapta ve kaynakta bütün öğeler denetçinin kendi okumasıyla bulunur: tamlık, S ve yokluk hükümleri buna dayanır.
function cpHarita(s) { // UTF-16 indisi → kod noktası indisi
  const m = new Array(s.length + 1); let k = 0;
  for (let i = 0; i < s.length;) { const L = s.codePointAt(i) > 0xFFFF ? 2 : 1; for (let j = 0; j < L; j++) m[i + j] = k; i += L; k++; }
  m[s.length] = k; return m;
}
const BOSLUK_SINIFI = '\\t\\n\\v\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF';
const KIMLIK_DESEN = [
  ['doi', new RegExp('10\\.[0-9]{4,9}(?:\\.[0-9]+)*/[^' + BOSLUK_SINIFI + '"\'<>\\[\\](){}]+', 'gu')],
  ['arxiv', /(?:[aA][rR][xX][iI][vV]:[ \t]?|[aA][rR][xX][iI][vV]\.[oO][rR][gG]\/(?:abs|pdf)\/)([0-9]{4}\.[0-9]{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/[0-9]{7})(v[0-9]+)?/gu],
  ['isbn', /ISBN(?:-1[03])?:?[ \t]?(97[89](?:[- ]?[0-9]){10}|[0-9](?:[- ]?[0-9]){8}[- ]?[0-9Xx])(?![0-9Xx])/gu],
  ['url', new RegExp('https?://[^' + BOSLUK_SINIFI + '<>"\']+', 'gu')],
];
function kimlikTara(t) { // [{tur, b, e}] UTF-16; isbn dışında sondaki noktalama atılır
  const r = [];
  for (const [tur, re] of KIMLIK_DESEN) {
    re.lastIndex = 0; let m;
    while ((m = re.exec(t))) { let n = m[0].length; if (tur !== 'isbn') { const s = m[0].match(/[.,;:!?]+$/u); if (s) n -= s[0].length; } r.push({ tur, b: m.index, e: m.index + n }); }
  }
  return r;
}
const satirBol = (t) => { const r = []; let b = 0; for (const st of t.split('\n')) { r.push([b, st]); b += st.length + 1; } return r; };
const TEK_SATIR = '\\r?\\n(?!\\r?\\n)|\\r(?!\\n)';
const TIRNAK_DESEN = [/"([^"\n]{1,2000})"/gu, new RegExp('\u201C((?:[^\u201D\\r\\n]|' + TEK_SATIR + '){1,2000})\u201D', 'gu'),
  new RegExp('\u201E((?:[^\u201C\u201D\\r\\n]|' + TEK_SATIR + '){1,2000})[\u201C\u201D]', 'gu'), new RegExp('\u00AB((?:[^\u00BB\\r\\n]|' + TEK_SATIR + '){1,2000})\u00BB', 'gu')];
function alintiTara(t) { // [[b, e]] UTF-16, sıralı ve tekil
  const r = [];
  for (const re of TIRNAK_DESEN) { re.lastIndex = 0; let m; while ((m = re.exec(t))) r.push([m.index, m.index + m[0].length]); }
  for (const [b, st] of satirBol(t)) {
    if (st[0] !== '>') continue;
    let ic = st.slice(1); if (ic[0] === ' ' || ic[0] === '\t') ic = ic.slice(1); if (ic.endsWith('\r')) ic = ic.slice(0, -1);
    if (ic.length) r.push([b, b + st.length]);
  }
  r.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  return r.filter((x, i) => i === 0 || x[0] !== r[i - 1][0] || x[1] !== r[i - 1][1]);
}
const DISLA_DESEN = [/(?<![0-9])[0-9]{4}-[0-9]{2}-[0-9]{2}(?![0-9])/gu, /(?<![0-9])[0-9]{1,2}[./-][0-9]{1,2}[./-][0-9]{2,4}(?![0-9])/gu,
  /(?<![0-9])[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?![0-9])/gu, /\[[0-9]{1,3}(?:[,\-\u2013][0-9]{1,3})*\]/gu];
const SAYI_DESEN = {
  tr: /(?<![0-9.,])([+\-\u2212]?)([0-9]{1,3}(?:\.[0-9]{3})+(?:,[0-9]+)?|[0-9]+,[0-9]+|[0-9]+\.[0-9]+|[0-9]+)(?![0-9]|[.,][0-9])/gu,
  en: /(?<![0-9.,])([+\-\u2212]?)([0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]+)?|[0-9]+\.[0-9]+|[0-9]+,[0-9]+|[0-9]+)(?![0-9]|[.,][0-9])/gu,
};
const ONDE_HARF = /[0-9A-Za-z\u00C0-\u024F]/u;
function sayiTara(t, bicim) { // [{b, e, deger, hane, birim}] UTF-16
  const yasak = [];
  for (const re of DISLA_DESEN) { re.lastIndex = 0; let m; while ((m = re.exec(t))) yasak.push([m.index, m.index + m[0].length]); }
  for (const k of kimlikTara(t)) yasak.push([k.b, k.e]);
  for (const [b, st] of satirBol(t)) { const m = st.match(/^[ \t]*[0-9]{1,3}[.)][ \t]/u); if (m) yasak.push([b, b + m[0].length]); }
  const r = [], re = SAYI_DESEN[bicim]; re.lastIndex = 0; let m;
  while ((m = re.exec(t))) {
    let b = m.index, e = m.index + m[0].length, isr = m[1];
    if (isr && b > 0 && ONDE_HARF.test(t[b - 1])) { b += 1; isr = ''; }
    if (yasak.some(([x, y]) => b < y && x < e)) continue;
    const gd = govdeDeger(m[2], bicim); if (!gd) throw new Error('sayi govdesi okunamadi');
    let [deger, hane] = gd, birim = '';
    const sonra = t.slice(e, e + 40).match(/^[ \t]?%|^[ \t]+(?:[Pp]ercent|[Pp]er cent)(?![A-Za-z])/u);
    if (sonra) { birim = '%'; e += sonra[0].length; }
    else if (b > 0 && t[b - 1] === '%') { birim = '%'; b -= 1; }
    else { const once = t.slice(Math.max(0, b - 12), b).match(/(?:yüzde|Yüzde|YÜZDE)[ \t]+$/u); if (once) { birim = '%'; b -= once[0].length; } }
    if (isr === '-' || isr === '\u2212') deger = Q(-deger[0], deger[1]);
    r.push({ b, e, deger, hane, birim });
  }
  return r;
}
const qK = (a, b) => { const x = a[0] * b[1], y = b[0] * a[1]; return x < y ? -1 : x > y ? 1 : 0; };
const qYaz = (a) => a[0] + '/' + a[1];
const turetM = (S) => { const s = BigInt(S), a = 5n * s * (s > 0n ? s - 1n : 0n), b = 4n * s * s; return a > b ? a : b; }; // v1.6.1
function islemVarMi(c, d, birim, KS, ISLEM) { // tek adım işlemle (ONKAYIT_HALUSINASYON_v1 §3, ONKAYIT_v1_6 §1) c elde edilir mi
  const h = Q(5n, 10n ** BigInt(d + 1)), lo = qC(c, h), hi = qT(c, h), sifirIcinde = qK(lo, SIF) <= 0 && qK(hi, SIF) >= 0;
  const sirali = (u, w) => (qK(u, w) <= 0 ? [u, w] : [w, u]);
  for (const op of (birim === '%' ? ['yd', 'oran', 'pf'] : ['+', '-', '*', '/'])) {
    const ub = op === 'pf' ? '%' : '', say = new Map();
    for (const s of KS) if (s.birim === ub) { const k = qYaz(s.deger); if (!say.has(k)) say.set(k, { v: s.deger, n: 0 }); say.get(k).n++; }
    const V = Array.from(say.values()).sort((x, y) => qK(x.v, y.v));
    const ilk = (x) => { let l = 0, u = V.length; while (l < u) { const o = (l + u) >> 1; if (qK(V[o].v, x) < 0) l = o + 1; else u = o; } return l; };
    for (const A of V) {
      const a = A.v; let ar = null;
      if (op === '+') ar = [qC(lo, a), qC(hi, a)];
      else if (op === '-') ar = [qC(a, hi), qC(a, lo)];
      else if (op === 'pf') ar = [qT(a, lo), qT(a, hi)];
      else if (op === '*') ar = a[0] === 0n ? (sifirIcinde ? 'hepsi' : null) : sirali(qB(lo, a), qB(hi, a));
      else if (op === '/') ar = sifirIcinde || a[0] === 0n ? null : sirali(qB(a, hi), qB(a, lo));
      else if (op === 'yd') ar = a[0] === 0n ? null : sirali(qX(a, qT(BIR, qB(lo, YUZ))), qX(a, qT(BIR, qB(hi, YUZ))));
      else if (op === 'oran') ar = sifirIcinde ? null : sirali(qB(qX(a, YUZ), hi), qB(qX(a, YUZ), lo));
      if (ar === null) continue;
      for (let i = ar === 'hepsi' ? 0 : ilk(ar[0]); i < V.length && (ar === 'hepsi' || qK(V[i].v, ar[1]) <= 0); i++) {
        if (V[i] === A && A.n < 2) continue; // iki işlenen kaynakta iki ayrı konumda olmalı
        const v = ISLEM[op](a, V[i].v); if (v && qE(yuv(v, d), c) && !yakinMi(a, c, d) && !yakinMi(V[i].v, c, d)) return true; // D2
      }
    }
  }
  return false;
}
function bicimVarMi(x, deger, C, kaynak, KS) { // biçim farkı sınıflarından biri tutuyor mu (ONKAYIT_v1_6 §1 madde 5)
  const tam = deger[1] === 1n, body = (x.metin.match(/[0-9][0-9.,]*[0-9]|[0-9]/u) || [''])[0];
  if (tam) for (const w of Object.keys(YAZI)) if (BigInt(YAZI[w]) === deger[0] && new RegExp('(?<![A-Za-z])' + w.split('').map((h) => '[' + h + h.toUpperCase() + ']').join('') + '(?![A-Za-z])', 'u').test(kaynak)) return true;
  if (tam && x.hane === 0 && deger[0] >= 1n && deger[0] <= 12n && /^[ \t]?[AaPp]\.?[Mm]\.?(?![A-Za-z])/u.test(dilim(C, x.konum[1], x.konum[1] + 8))) {
    const n = Number(deger[0]);
    for (const H of [n, n + 12].concat(n === 12 ? [0] : [])) if (new RegExp('(?<![0-9])' + H + ':[0-9]{1,2}(?![0-9])', 'u').test(kaynak)) return true;
  }
  for (const re of TARIH_SAAT) {
    re.lastIndex = 0; let m;
    while ((m = re.exec(kaynak))) if (new RegExp('(?<![0-9])' + body.replace(/[.]/g, '\\.') + '(?![0-9])', 'u').test(m[0])) return true;
  }
  if (/^[0-9]{3}0$/u.test(body) && C[x.konum[1]] === 's' && !/[A-Za-z]/u.test(C[x.konum[1] + 1] || '')) {
    const d0 = BigInt(body); if (KS.some((s) => s.birim === '' && s.deger[1] === 1n && s.deger[0] >= d0 && s.deger[0] <= d0 + 9n)) return true;
  }
  return false;
}
function enYakinPencere(nq, ns) { // tanım: noktalaması atılmış kelime örtüşmesi en büyük, eşitlikte en küçük uzaklık, sonra en erken (ilk 200 aday)
  const kirp = (t) => t.replace(/^[.,;:!?"'()\[\]{}<>\u2026]+|[.,;:!?"'()\[\]{}<>\u2026]+$/gu, '');
  const Qw = nq.split(' ').map(kirp), W0 = ns.split(' '), W = W0.map(kirp), w = Qw.length;
  if (W.length <= w) { const m = W0.join(' '); return { metin: m, uzaklik: lev(nq, m) }; }
  const gerek = new Map(); for (const t of Qw) gerek.set(t, (gerek.get(t) || 0) + 1);
  const skorla = (b) => { const say = new Map(); let s = 0; for (let i = b; i < b + w; i++) { const t = W[i], g = gerek.get(t) || 0, h = say.get(t) || 0; if (h < g) s++; say.set(t, h + 1); } return s; };
  let en = -1, adaylar = [];
  for (let b = 0; b + w <= W.length; b++) { const s = skorla(b); if (s > en) { en = s; adaylar = [b]; } else if (s === en) adaylar.push(b); }
  let enM = null, enD = Infinity;
  for (const b of adaylar.slice(0, 200)) { const m = W0.slice(b, b + w).join(' '), dd = lev(nq, m); if (dd < enD) { enD = dd; enM = m; } }
  return { metin: enM, uzaklik: enD };
}

// ------------------------------------------------------------------ denetim
async function denetle(makbuz, hedef) {
  const kalem = [], ekle = (ad, durum, ayrinti) => kalem.push({ ad, durum, ayrinti });
  const g = makbuz && makbuz.govde;
  if (!g || typeof makbuz.sha256 !== 'string') { ekle('muhur', 'dustu', 'govde ya da sha256 yok'); return { surum: SURUM, gecti: false, kalem }; }
  const muhur = (await sha256(kanonik(g))) === makbuz.sha256;
  ekle('muhur', muhur ? 'gecti' : 'dustu', muhur ? makbuz.sha256 : 'kanonik govdenin SHA-256 degeri makbuzdakiyle ayni degil');
  const surumOk = g.arac === 'motor_hal_v1.7';
  ekle('surum', surumOk ? 'gecti' : 'dustu', surumOk ? 'motor_hal_v1.7' : 'bu denetci motor_hal_v1.7 makbuzlarini denetler; makbuzdaki arac: ' + String(g.arac));
  if (!surumOk) return { surum: SURUM, gecti: false, yalniz_muhur: muhur, kalem };
  const gm = makbuz.girdi_metin;
  if (!gm || typeof gm.cevap !== 'string' || typeof gm.kaynak !== 'string') {
    ekle('girdi', 'calismadi', 'makbuza metin eklenmemis; yeniden hesap icin cevap ve kaynak metni gerekir');
    return { surum: SURUM, gecti: false, yalniz_muhur: muhur, kalem };
  }
  const { cevap, kaynak } = gm, denklem = typeof gm.denklem === 'string' ? gm.denklem : '';
  const gi = g.girdi || {};
  const girdiOk = (await sha256(cevap)) === gi.cevap_sha256 && (await sha256(kaynak)) === gi.kaynak_sha256 &&
    kp(cevap).length === gi.cevap_karakter && kp(kaynak).length === gi.kaynak_karakter &&
    (denklem.trim() ? (await sha256(denklem)) === gi.denklem_sha256 : gi.denklem_sha256 === undefined);
  ekle('girdi', girdiOk ? 'gecti' : 'dustu', girdiOk ? 'cevap, kaynak' + (denklem.trim() ? ', denklem' : '') + ': SHA-256 ve karakter sayisi ayni' : 'eklenen metin gövdedeki özetle ayni degil');
  const bicim = g.bicim, C = kp(cevap), S = kp(kaynak), nK = Nn(kaynak), nKc = kp(nK), hata = [];
  // v1.2: denetçinin kendi taraması (cevap ve kaynak), konumlar kod noktası
  const hcA = cpHarita(cevap), hcK = cpHarita(kaynak);
  const CSn = sayiTara(cevap, bicim).map((x) => Object.assign({}, x, { b: hcA[x.b], e: hcA[x.e] }));
  const KS = sayiTara(kaynak, bicim).map((x) => Object.assign({}, x, { b: hcK[x.b], e: hcK[x.e] }));
  const tekil = new Set(KS.map((x) => x.birim + qYaz(x.deger))).size;
  const AQ = alintiTara(cevap).map(([b, e]) => [hcA[b], hcA[e]]);
  const AK = kimlikTara(cevap).map((k) => ({ tur: k.tur, b: hcA[k.b], e: hcA[k.e] })).sort((p, q) => p.b - q.b || p.e - q.e || (p.tur < q.tur ? -1 : p.tur > q.tur ? 1 : 0));
  const tamMi = (L, B, ad, f) => { if (L.length !== B.length) return ad + ' listesi tam degil: makbuzda ' + L.length + ', metinde ' + B.length; for (let i = 0; i < L.length; i++) if (!f(L[i], B[i])) return ad + ' listesi tam degil: #' + (i + 1); return null; };
  const alintiTam = tamMi(g.alinti || [], AQ, 'alinti', (x, y) => Array.isArray(x.konum) && x.konum[0] === y[0] && x.konum[1] === y[1]);
  const kimlikTam = tamMi(g.kimlik || [], AK, 'kimlik', (x, y) => Array.isArray(x.konum) && x.konum[0] === y.b && x.konum[1] === y.e && x.tur === y.tur);
  const sayiTam = tamMi(g.sayi || [], CSn, 'sayi', (x, y) => Array.isArray(x.konum) && x.konum[0] === y.b && x.konum[1] === y.e) ||
    (g.kaynak_tekil_deger !== tekil ? 'kaynaktaki farkli deger sayisi (S) metinle ayni degil: makbuzda ' + g.kaynak_tekil_deger + ', metinde ' + tekil : null) ||
    (g.kaynak_sayi_adedi !== KS.length ? 'kaynak sayi adedi metinle ayni degil: makbuzda ' + g.kaynak_sayi_adedi + ', metinde ' + KS.length : null);
  const kontrol = (ad, ogeler, f) => { let ok = 0; const dus = []; ogeler.forEach((x, i) => { let r; try { r = f(x); } catch (e) { r = 'hata: ' + e.message; } if (r === true) ok++; else dus.push('#' + (i + 1) + ' ' + r); }); ekle(ad, dus.length ? 'dustu' : 'gecti', ok + '/' + ogeler.length + (dus.length ? ' · ' + dus.slice(0, 3).join(' · ') : '')); };

  // 3) alıntı
  if (alintiTam) ekle('alinti', 'dustu', alintiTam); else kontrol('alinti', g.alinti || [], (x) => {
    const t = dilim(C, x.konum[0], x.konum[1]);
    let ic;
    if (t[0] === '>') { ic = t.slice(1); if (ic[0] === ' ' || ic[0] === '\t') ic = ic.slice(1); if (ic.endsWith('\r')) ic = ic.slice(0, -1); }
    else { const tc = kp(t); ic = dilim(tc, 1, tc.length - 1); }
    if (Nn(ic) !== x.metin) return 'metin konumla uyusmuyor';
    const kel = x.metin ? x.metin.split(' ').length : 0;
    if (kel !== x.kelime) return 'kelime sayisi';
    if (x.hukum === 'KISA_TIRNAK') return kel < 3 ? true : 'kisa degil';
    if (kel < 3) return 'kisa tirnak olmaliydi';
    const var_ = nK.indexOf(x.metin) >= 0;
    if (x.hukum === 'ALINTI_VAR') return dilim(nKc, x.kaynak_konum, x.kaynak_konum + kp(x.metin).length) === x.metin ? true : 'kaynakta o konumda yok';
    const kat = katlaIkisi(x.metin, nK);
    if (x.hukum === 'ALINTI_BICIM_FARKI') return !var_ && kat && x.kaynak_konum === null ? true : 'bicim farki tanigi';
    if (x.hukum === 'ALINTI_YOK') {
      if (var_) return 'kaynakta var';
      if (kat) return 'katlaninca kaynakta var';
      const ey = enYakinPencere(x.metin, nK);
      if (!x.en_yakin || x.en_yakin.metin !== ey.metin || x.en_yakin.uzaklik !== ey.uzaklik || nK.indexOf(ey.metin) < 0) return 'en yakin pencere';
      return true;
    }
    return 'bilinmeyen hukum';
  });

  // 4) sayı
  const sans = (sayac, c, d) => {
    if (c[0] === 0n) return '1.0000000000';
    let e = 0; const a = [mut(c[0]), c[1]];
    while (a[0] >= a[1] * 10n ** BigInt(e + 1)) e++;
    while (e > -40 && a[0] * 10n ** BigInt(-e < 0 ? 0 : -e) < a[1] * (e > 0 ? 10n ** BigInt(e) : 1n)) e--;
    const G = 9n * 10n ** BigInt(e + d);
    return ondY(yuv(sayac >= G ? BIR : Q(sayac, G), 10), 10);
  };
  const ISLEM = { '+': (a, b) => qT(a, b), '-': (a, b) => qC(a, b), '*': (a, b) => qX(a, b), '/': (a, b) => qB(a, b),
    yd: (a, b) => (a[0] === 0n ? null : qX(qB(qC(b, a), a), YUZ)), oran: (a, b) => (b[0] === 0n ? null : qX(qB(a, b), YUZ)), pf: (a, b) => qC(b, a) };
  const tanikSina = (x) => {
    if (dilim(C, x.konum[0], x.konum[1]) !== x.metin) return 'metin konumla uyusmuyor';
    const o = iddiaOku(x.metin, bicim); if (!o) return 'sayi okunamadi';
    const deger = qOku(x.deger);
    if (!qE(o.deger, deger) || o.hane !== x.hane || o.birim !== x.birim) return 'deger/hane/birim';
    const sonraM = dilim(C, x.konum[1], x.konum[1] + 10), onceM = dilim(C, Math.max(0, x.konum[0] - 12), x.konum[0]);
    const kelimeM = /^(?:[ \t]|-)words?(?![A-Za-z])/u.test(sonraM), olcekM = /[Oo]ut of[ \t]+$/u.test(onceM);
    if (x.hukum === 'SAYI_META') return (kelimeM || olcekM) && x.dayanak && x.dayanak.alt === (/^(?:[ \t]|-)words?/u.test(sonraM) ? 'sozcuk_sayisi' : 'olcek') ? true : 'meta deseni';
    if (kelimeM || olcekM) return 'meta olmaliydi';
    if (x.hukum === 'SAYI_DAYANAKSIZ') return x.dayanak === null && x.p === null ? true : 'dayanak bos olmali';
    if (x.hukum === 'SAYI_BICIM_FARKI') {
      const d = x.dayanak, p = d && d.kaynak && d.kaynak[0], body = (x.metin.match(/[0-9][0-9.,]*[0-9]|[0-9]/u) || [''])[0];
      if (!d || d.tur !== 'bicim' || x.p !== null) return 'bicim tanigi';
      if (d.alt === 'yazi_sayi') { const w = d.sozcuk; return deger[1] === 1n && YAZI[w] !== undefined && BigInt(YAZI[w]) === deger[0] && dilim(S, p, p + w.length).toLowerCase() === w && !TEK_HARF.test(S[p - 1] || '') && !TEK_HARF.test(S[p + w.length] || '') ? true : 'yazi sayi'; }
      if (d.alt === 'saat') { const n = Number(deger[0]), ok = deger[1] === 1n && x.hane === 0 && n >= 1 && n <= 12 && /^[ \t]?[AaPp]\.?[Mm]\.?(?![A-Za-z])/u.test(dilim(C, x.konum[1], x.konum[1] + 8)) && [n, n + 12].concat(n === 12 ? [0] : []).includes(d.saat);
        return ok && new RegExp('^' + d.saat + ':[0-9]{1,2}(?![0-9])', 'u').test(dilim(S, p, p + 8)) && !RAKAM(S[p - 1]) ? true : 'saat'; }
      if (d.alt === 'tarih_saat_icinde') { if (dilim(S, p, p + kp(body).length) !== body || RAKAM(S[p - 1]) || RAKAM(S[p + kp(body).length])) return 'tarih ici rakam';
        const kay = kaynak; let icinde = false;
        for (const re of TARIH_SAAT) { re.lastIndex = 0; let m; while ((m = re.exec(kay))) { const b0 = kp(kay.slice(0, m.index)).length, e0 = b0 + kp(m[0]).length; if (p >= b0 && p + kp(body).length <= e0) icinde = true; } }
        return icinde ? true : 'tarih/saat deseninde degil'; }
      if (d.alt === 'onyil') { const y = sayiOku(S, p, bicim); return /^[0-9]{3}0$/u.test(body) && C[x.konum[1]] === 's' && !TEK_HARF.test(C[x.konum[1] + 1] || '') && y && y.birim === '' && y.deger[1] === 1n && y.deger[0] >= BigInt(body) && y.deger[0] <= BigInt(body) + 9n ? true : 'onyil'; }
      return 'bicim alt';
    }
    if (!x.dayanak || !Array.isArray(x.dayanak.kaynak)) return 'dayanak yok';
    const ok = x.dayanak.kaynak.map((p) => sayiOku(S, p, bicim));
    if (ok.some((y) => !y)) return 'kaynak konumunda sayi okunamadi';
    if (x.hukum === 'SAYI_KAYNAKTA' || x.hukum === 'SAYI_DEGER_VAR') {
      if (!(x.dayanak.tur === 'esit' && ok.length === 1 && qE(ok[0].deger, deger) && ok[0].birim === x.birim && x.p === null)) return 'esit degil';
      const { A, B } = baglamIki(C, x.konum[0], x.konum[1]), bg = x.dayanak.baglam; // D1 + D3
      const kucuk = deger[1] === 1n && deger[0] >= 0n && deger[0] <= 10n, W = kucuk ? 30 : 60;
      const adaylar = kucuk ? (A ? [[A, 'sonra']] : B ? [[B, 'once']] : []) : [[A, 'sonra'], [B, 'once']].filter((z) => z[0]);
      const esitK = KS.filter((y) => y.birim === x.birim && qE(y.deger, deger));
      const tutan = adaylar.find(([w]) => esitK.some((y) => pencereTutar(S, y, w, W))) || null;
      const sec = tutan || (A ? [A, 'sonra'] : B ? [B, 'once'] : null);
      if (sec === null ? bg !== null : !(bg && bg.sozcuk === kG(sec[0]) && bg.yon === sec[1] && bg.kok === kokAl(kG(sec[0])) && bg.pencere === W)) return 'baglam sozcugu';
      if (x.hukum === 'SAYI_DEGER_VAR') return true;
      if (!tutan) return 'baglamsiz yesil';
      const p0 = x.dayanak.kaynak[0]; return pencereTutar(S, { b: p0, e: ok[0].son }, sec[0], W) ? true : 'baglam kaynakta yok';
    }
    const zayif = x.hukum === 'SAYI_ZAYIF', esikOk = (pp) => (zayif ? pp >= ESIK : pp < ESIK);
    if (x.hukum === 'SAYI_YUVARLANMIS' || (zayif && x.dayanak.tur === 'yuvarlama')) {
      if (x.dayanak.tur !== 'yuvarlama' || ok.length !== 1 || ok[0].birim !== x.birim) return 'yuvarlama tanigi';
      if (!qE(yuv(ok[0].deger, x.hane), deger) || qE(ok[0].deger, deger)) return 'yuvarlama tutmuyor';
      return x.p === sans(BigInt(tekil), deger, x.hane) && esikOk(x.p) ? true : 'p';
    }
    if (x.hukum === 'SAYI_TURETILEBILIR' || (zayif && x.dayanak.tur === 'islem')) {
      const op = x.dayanak.islem, f = ISLEM[op]; if (x.dayanak.tur !== 'islem' || !f || ok.length !== 2) return 'islem tanigi';
      if (x.dayanak.kaynak[0] === x.dayanak.kaynak[1]) return 'ayni konum iki kez';
      const yuzdeIslem = ['yd', 'oran', 'pf'].includes(op);
      if ((x.birim === '%') !== yuzdeIslem) return 'islem birimle uyusmuyor';
      const beklenen = op === 'pf' ? '%' : '';
      if (ok[0].birim !== beklenen || ok[1].birim !== beklenen) return 'islenen birimi';
      const v = f(ok[0].deger, ok[1].deger); if (!v || !qE(yuv(v, x.hane), deger)) return 'islem sonucu tutmuyor';
      if (yakinMi(ok[0].deger, deger, x.hane) || yakinMi(ok[1].deger, deger, x.hane)) return 'yakin islenen (P-T3)';
      return x.p === sans(turetM(tekil), deger, x.hane) && esikOk(x.p) ? true : 'p';
    }
    return 'bilinmeyen hukum';
  };
  // v1.2: hüküm sınıfı tanım sırasıyla baştan kurulur; yokluk kısımları denetçinin kendi aramasıyla
  const sinifBekle = (x) => {
    const deger = qOku(x.deger), d = x.hane, birim = x.birim;
    const sonraM = dilim(C, x.konum[1], x.konum[1] + 10), onceM = dilim(C, Math.max(0, x.konum[0] - 12), x.konum[0]);
    if (/^(?:[ \t]|-)words?(?![A-Za-z])/u.test(sonraM) || /[Oo]ut of[ \t]+$/u.test(onceM)) return ['SAYI_META'];
    const esit = KS.filter((y) => y.birim === birim && qE(y.deger, deger));
    if (esit.length) {
      const { A, B } = baglamIki(C, x.konum[0], x.konum[1]); // D1 + D3
      const kucuk = deger[1] === 1n && deger[0] >= 0n && deger[0] <= 10n, W = kucuk ? 30 : 60;
      const adaylar = kucuk ? (A ? [A] : B ? [B] : []) : [A, B].filter(Boolean);
      return [adaylar.some((w) => esit.some((y) => pencereTutar(S, y, w, W))) ? 'SAYI_KAYNAKTA' : 'SAYI_DEGER_VAR'];
    }
    const yv = KS.some((y) => y.birim === birim && qE(yuv(y.deger, d), deger)), pY = yv ? sans(BigInt(tekil), deger, d) : null;
    if (yv && pY < ESIK) return ['SAYI_YUVARLANMIS'];
    const t = islemVarMi(deger, d, birim, KS, ISLEM), pT = t ? sans(turetM(tekil), deger, d) : null;
    if (t && pT < ESIK) return ['SAYI_TURETILEBILIR'];
    if (bicimVarMi(x, deger, C, kaynak, KS)) return ['SAYI_BICIM_FARKI'];
    if (yv) return ['SAYI_ZAYIF', 'yuvarlama'];
    if (t) return ['SAYI_ZAYIF', 'islem'];
    return ['SAYI_DAYANAKSIZ'];
  };
  if (sayiTam) ekle('sayi', 'dustu', sayiTam);
  else kontrol('sayi', g.sayi || [], (x) => {
    const r = tanikSina(x); if (r !== true) return r;
    const b = sinifBekle(x);
    if (b[0] !== x.hukum) return 'hukum sinifi: tanim sirasiyla beklenen ' + b[0];
    if (b[1] && (!x.dayanak || x.dayanak.tur !== b[1])) return 'zayif tanik turu: beklenen ' + b[1];
    return true;
  });

  // 5) kimlik
  if (kimlikTam) ekle('kimlik', 'dustu', kimlikTam); else kontrol('kimlik', g.kimlik || [], (x) => {
    if (dilim(C, x.konum[0], x.konum[1]) !== x.metin) return 'metin konumla uyusmuyor';
    let gecerli;
    if (x.tur === 'isbn') { const sade = x.metin.replace(/^ISBN(?:-1[03])?:?[ \t]?/u, '').replace(/[- ]/gu, '').toUpperCase(); if (sade !== x.kimlik) return 'kimlik'; gecerli = isbnSina(x.kimlik); }
    else if (x.tur === 'arxiv') { if (x.metin.indexOf(x.kimlik) < 0) return 'kimlik'; gecerli = arxivSina(x.kimlik, g.tarih); }
    else if (x.tur === 'doi') { if (!/^10\.[0-9]{4,9}(?:\.[0-9]+)*\/\S+$/u.test(x.metin) || x.kimlik !== x.metin.toLowerCase()) return 'doi bicimi'; gecerli = true; }
    else if (x.tur === 'url') { if (!/^https?:\/\/\S+$/u.test(x.metin) || x.kimlik !== x.metin) return 'url bicimi'; gecerli = true; }
    else return 'tur';
    return (gecerli ? 'KIMLIK_BICIM_GECERLI' : 'KIMLIK_BICIM_GECERSIZ') === x.hukum ? true : 'gecerlilik uyusmuyor';
  });

  // 6) yer tutucu
  if (hedef) {
    const yt = ytHesap(cevap, hedef), ayni = kanonik(yt) === kanonik(g.yer_tutucu);
    ekle('yer_tutucu', ayni ? 'gecti' : 'dustu', ayni ? yt.hukum + ' · ' + yt.bulgular.length + ' bulgu' : 'baştan hesap makbuzla ayni degil');
  } else ekle('yer_tutucu', 'calismadi', 'hedef tablosu yuklenmedi');

  // 7) denklem
  if (g.denklem) {
    let ok = true, neden = '';
    try {
      const { veri, iddia } = denklemOku(denklem), D = g.denklem;
      if (veri.length !== D.veri.length || iddia.length !== D.iddialar.length) throw new Error('satir sayisi');
      veri.forEach((e, j) => { if (e.metin !== D.veri[j]) throw new Error('veri satiri'); });
      const cozum = (o) => { const x = {}; for (const a of Object.keys(o)) x[a] = qOku(o[a]); return x; };
      const saglar = (x) => veri.every((e) => qE(solDeger(e, x), e.sabit));
      if (D.tutarli) { if (!D.ornek_cozum || !saglar(cozum(D.ornek_cozum))) throw new Error('ornek cozum veriyi saglamiyor'); }
      else {
        const lam = D.tutarsizlik_carpanlari.map(qOku), [kat, sabit] = birlesim(lam, veri);
        if (!katEsit(kat, new Map()) || sabit[0] === 0n) throw new Error('tutarsizlik carpanlari');
      }
      iddia.forEach((e, i) => {
        const x = D.iddialar[i];
        if (x.metin !== e.metin || !qE(qOku(x.iddia_deger), e.sabit)) throw new Error('iddia satiri');
        if (!D.tutarli) { if (x.hukum !== 'INCONSISTENT') throw new Error('hukum'); return; }
        if (x.hukum === 'ENTAILED' || x.hukum === 'CONTRADICTED') {
          const [kat, sabit] = birlesim(x.carpanlar.map(qOku), veri);
          if (!katEsit(kat, e.kat) || !qE(sabit, qOku(x.belirlenen))) throw new Error('carpanlar');
          if (qE(sabit, e.sabit) !== (x.hukum === 'ENTAILED')) throw new Error('hukum');
        } else if (x.hukum === 'UNDETERMINED') {
          const x1 = cozum(x.cozum1), x2 = cozum(x.cozum2);
          if (!saglar(x1) || !saglar(x2)) throw new Error('cozum veriyi saglamiyor');
          const v1 = solDeger(e, x1), v2 = solDeger(e, x2);
          if (qE(v1, v2) || !qE(v1, qOku(x.deger1)) || !qE(v2, qOku(x.deger2))) throw new Error('iki cozum');
        } else throw new Error('hukum');
      });
    } catch (e) { ok = false; neden = e.message; }
    ekle('denklem', ok ? 'gecti' : 'dustu', ok ? g.denklem.iddialar.length + ' iddia, her biri taniklı' : neden);
  } else if (denklem.trim()) ekle('denklem', 'dustu', 'denklem metni var, govdede denklem yok');

  // 8) denetlenmeyen
  const araliklar = [...(g.alinti || []), ...(g.sayi || []), ...(g.kimlik || [])].map((x) => x.konum);
  const beklenen = cumleListesi(cevap).filter(([b, e]) => !araliklar.some(([x, y]) => b < y && x < e)).map(([b, e]) => ({ konum: [b, e], metin: dilim(C, b, e) }));
  const dAyni = kanonik(beklenen) === kanonik(g.denetlenmeyen || []);
  ekle('denetlenmeyen', dAyni ? 'gecti' : 'dustu', dAyni ? beklenen.length + ' cumle' : 'liste baştan bulunanla ayni degil');

  // 11) denetlenmeyen öğeler (ONKAYIT_v1_7 D4)
  const hcC = cpHarita(cevap), Qd = alintiTara(cevap).map(([b, e]) => [hcC[b], hcC[e]]);
  const tekT = tekTirnakTara(cevap, hcC).filter(([b, e]) => !Qd.some(([x, y]) => x <= b && e <= y));
  const yaziT = yaziSayiTara(cevap, hcC, Qd.concat(tekT));
  const oBek = tekT.map(([b, e]) => ({ tur: 'tek_tirnak', konum: [b, e], metin: dilim(C, b, e) })).concat(yaziT.map(([b, e]) => ({ tur: 'yazi_sayi', konum: [b, e], metin: dilim(C, b, e) })));
  oBek.sort((p, q) => p.konum[0] - q.konum[0] || p.konum[1] - q.konum[1] || (p.tur < q.tur ? -1 : p.tur > q.tur ? 1 : 0));
  const oAyni = kanonik(oBek) === kanonik(g.denetlenmeyen_oge === undefined ? null : g.denetlenmeyen_oge);
  ekle('denetlenmeyen_oge', oAyni ? 'gecti' : 'dustu', oAyni ? oBek.length + ' oge' : 'liste baştan bulunanla ayni degil');

  // 9) özet
  const say = (l) => { const o = {}; for (const x of l) o[x.hukum] = (o[x.hukum] || 0) + 1; return o; };
  const oz = g.ozet || {}, ozOk = kanonik(oz.alinti) === kanonik(say(g.alinti || [])) && kanonik(oz.sayi) === kanonik(say(g.sayi || [])) &&
    kanonik(oz.kimlik) === kanonik(say(g.kimlik || [])) && oz.yer_tutucu === (g.yer_tutucu || {}).hukum &&
    kanonik(oz.denetlenmeyen_oge) === kanonik(((l) => { const o = {}; for (const x of l) o[x.tur] = (o[x.tur] || 0) + 1; return o; })(g.denetlenmeyen_oge || []));
  ekle('ozet', ozOk ? 'gecti' : 'dustu', ozOk ? 'sayimlar listelerle ayni' : 'ozet listelerle ayni degil');

  return { surum: SURUM, gecti: kalem.every((k) => k.durum === 'gecti'), kalem };
}

const HAL_DENETCI = { SURUM, denetle, kanonik, sha256 };
kok.HAL_DENETCI = HAL_DENETCI;
if (typeof module !== 'undefined' && module.exports) module.exports = HAL_DENETCI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
