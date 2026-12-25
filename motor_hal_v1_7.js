/* motor_hal_v1.7 — Halüsinasyon denetçisi motoru (v1.6.1 + H4, P-T3, İ/ı katlaması, denetlenmeyen öğeler; ONKAYIT_v1_7) · AI hallucination checker engine
 * Mehmet Akif Oltulu, 2026. Tüm hakları saklıdır.
 *
 * Dört denetim, tek makbuz: alıntı (D), sayı (A), kaynak kimliği biçimi (B, çevrimdışı), yer tutucu (C).
 * Hüküm tanımları: ONKAYIT_HALUSINASYON_v1.md §3. Sayı aritmetiği BigInt kesirdir; yuvarlama yalnız
 * tanımdaki yerlerde ve yarıya çift kuralıyla yapılır. Konumlar kod noktası cinsindendir.
 */
(function (kok) {
'use strict';
const SURUM = 'motor_hal_v1.7';

// ------------------------------------------------------------------ kesir
function ebob(a, b) { if (a < 0n) a = -a; if (b < 0n) b = -b; while (b) { const t = a % b; a = b; b = t; } return a; }
function K(p, q) { if (q === undefined) q = 1n; if (q === 0n) throw new Error('payda 0'); if (q < 0n) { p = -p; q = -q; } const g = ebob(p, q) || 1n; return [p / g, q / g]; }
const kTop = (a, b) => K(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
const kCik = (a, b) => K(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
const kCarp = (a, b) => K(a[0] * b[0], a[1] * b[1]);
const kBol = (a, b) => (b[0] === 0n ? null : K(a[0] * b[1], a[1] * b[0]));
const kKars = (a, b) => { const x = a[0] * b[1], y = b[0] * a[1]; return x < y ? -1 : x > y ? 1 : 0; };
const kEsit = (a, b) => a[0] === b[0] && a[1] === b[1];
const kYazi = (a) => (a[1] === 1n ? String(a[0]) : a[0] + '/' + a[1]);
const SIFIR = [0n, 1n], YUZ = [100n, 1n];
function yuvarla(a, d) { // yarıya çift, d ondalık
  const s = 10n ** BigInt(d), x = a[0] * s, q = a[1];
  let n = x / q, r = x % q;
  if (r !== 0n && x < 0n) { n -= 1n; r += q; }
  const iki = 2n * r;
  if (iki > q || (iki === q && n % 2n !== 0n)) n += 1n;
  return K(n, s);
}
function ondalik(a, d) { // a, 10^-d'nin tam katı olmalı
  let n = a[0] * 10n ** BigInt(d) / a[1]; const neg = n < 0n; if (neg) n = -n;
  const t = n.toString().padStart(d + 1, '0');
  return (neg ? '-' : '') + t.slice(0, t.length - d) + (d > 0 ? '.' + t.slice(t.length - d) : '');
}
function ciftTam(x) { // IEEE double'ın tam değeri
  if (x === 0) return SIFIR;
  const v = new DataView(new ArrayBuffer(8)); v.setFloat64(0, x);
  const hi = v.getUint32(0), lo = v.getUint32(4), us = (hi >>> 20) & 0x7ff;
  let m = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo), e;
  if (us === 0) e = -1074; else { m |= 1n << 52n; e = us - 1075; }
  const isr = (hi >>> 31) ? -1n : 1n;
  return e >= 0 ? K(isr * m * (1n << BigInt(e)), 1n) : K(isr * m, 1n << BigInt(-e));
}
const pyRound4 = (metin) => ondalik(yuvarla(ciftTam(Number(metin.replace(',', '.'))), 4), 4);

// ------------------------------------------------------------------ metin
const BOSLUK = /[\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+/gu;
function N(s) {
  return s.normalize('NFC').replace(/[“”„‟«»″]/gu, '"').replace(/[‘’‚‛′]/gu, "'").replace(/[–—−]/gu, '-').replace(BOSLUK, ' ').trim();
}
const katG = (t) => t.toLowerCase().replace(/i\u0307/gu, 'i'); // D3 genel katlama
const katT = (t) => t.replace(/I/gu, 'ı').replace(/İ/gu, 'i').toLowerCase(); // D3 Türkçe katlama (I → ı, İ → i)
function kpHarita(s) { // UTF-16 indisi → kod noktası indisi
  const m = new Int32Array(s.length + 1); let k = 0;
  for (let i = 0; i < s.length; i++) {
    m[i] = k; const c = s.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) { const d = s.charCodeAt(i + 1); if (d >= 0xDC00 && d <= 0xDFFF) { m[i + 1] = k; i++; } }
    k++;
  }
  m[s.length] = k; return m;
}
function kp(s) { return Array.from(s); }
function lev(a, b) { // kod noktası düzenleme uzaklığı
  const x = kp(a), y = kp(b); let o = new Array(y.length + 1); for (let j = 0; j <= y.length; j++) o[j] = j;
  for (let i = 1; i <= x.length; i++) {
    const n = new Array(y.length + 1); n[0] = i;
    for (let j = 1; j <= y.length; j++) n[j] = Math.min(o[j] + 1, n[j - 1] + 1, o[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    o = n;
  }
  return o[y.length];
}
function satirlar(s) { // [başlangıç UTF-16, satır] ; "\n" ile bölünür
  const r = []; let b = 0;
  for (let i = 0; i <= s.length; i++) if (i === s.length || s[i] === '\n') { r.push([b, s.slice(b, i)]); b = i + 1; }
  return r;
}

// ------------------------------------------------------------------ D. alıntı
const SATIR = '\\r?\\n(?!\\r?\\n)|\\r(?!\\n)'; // tipografik tırnakta tek satır sonu serbest, boş satır keser
const TIRNAK = [/"([^"\n]{1,2000})"/gu, new RegExp('“((?:[^”\\r\\n]|' + SATIR + '){1,2000})”', 'gu'), new RegExp('„((?:[^“”\\r\\n]|' + SATIR + '){1,2000})[“”]', 'gu'), new RegExp('«((?:[^»\\r\\n]|' + SATIR + '){1,2000})»', 'gu')];
function alintilar(cevap) {
  const out = [];
  for (const re of TIRNAK) { re.lastIndex = 0; let m; while ((m = re.exec(cevap))) out.push([m.index, m.index + m[0].length, m.index + 1, m[1]]); }
  for (const [b, st] of satirlar(cevap)) {
    if (st[0] !== '>') continue;
    let ic = st.slice(1); if (ic[0] === ' ' || ic[0] === '\t') ic = ic.slice(1);
    if (ic.endsWith('\r')) ic = ic.slice(0, -1);
    if (ic.length) out.push([b, b + st.length, b + st.length - (st.endsWith('\r') ? 1 : 0) - ic.length, ic]);
  }
  out.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const tek = []; for (const a of out) if (!tek.length || tek[tek.length - 1][0] !== a[0] || tek[tek.length - 1][1] !== a[1]) tek.push(a);
  return tek;
}
const NOKTALAMA = /^[.,;:!?"'()\[\]{}<>…]+|[.,;:!?"'()\[\]{}<>…]+$/gu;
const sade = (t) => t.replace(NOKTALAMA, '');
function enYakin(nq, ns) { // puan: noktalaması atılmış kelime örtüşmesi; eşitlikte en küçük uzaklık, sonra en erken
  const Q = nq.split(' ').map(sade), W0 = ns.split(' '), W = W0.map(sade), w = Q.length, gerek = new Map();
  for (const t of Q) gerek.set(t, (gerek.get(t) || 0) + 1);
  if (W.length <= w) { const m = W0.join(' '); return { metin: m, uzaklik: lev(nq, m) }; }
  const var_ = new Map(); let skor = 0;
  const ekle = (t, d) => { const g = gerek.get(t) || 0, h = var_.get(t) || 0; var_.set(t, h + d); if (g) skor += Math.min(h + d, g) - Math.min(h, g); };
  for (let i = 0; i < w; i++) ekle(W[i], 1);
  let en = skor; const adaylar = [0];
  for (let i = w; i < W.length; i++) { ekle(W[i], 1); ekle(W[i - w], -1); const b = i - w + 1; if (skor > en) { en = skor; adaylar.length = 0; adaylar.push(b); } else if (skor === en) adaylar.push(b); }
  let enM = null, enD = Infinity;
  for (const b of adaylar.slice(0, 200)) { const m = W0.slice(b, b + w).join(' '), d = lev(nq, m); if (d < enD) { enD = d; enM = m; } }
  return { metin: enM, uzaklik: enD };
}
const katlaB = (t, f) => f(t).replace(/[^\p{L}\p{N} ]/gu, ' ').split(' ').filter(Boolean).join(' ');
const katlaVar = (q, s) => [katG, katT].some((f) => { const a = katlaB(q, f); return !!a && (' ' + katlaB(s, f) + ' ').includes(' ' + a + ' '); }); // D3
function denetleAlinti(cevap, kaynak, hc) {
  const ns = N(kaynak), hs = kpHarita(ns), r = [];
  for (const [b, e, , ic] of alintilar(cevap)) {
    const nq = N(ic), kel = nq ? nq.split(' ').length : 0, kayit = { konum: [hc[b], hc[e]], metin: nq, kelime: kel };
    if (kel < 3) { kayit.hukum = 'KISA_TIRNAK'; kayit.kaynak_konum = null; kayit.en_yakin = null; }
    else {
      const i = ns.indexOf(nq);
      if (i >= 0) { kayit.hukum = 'ALINTI_VAR'; kayit.kaynak_konum = hs[i]; kayit.en_yakin = null; }
      else if (katlaVar(nq, ns)) { kayit.hukum = 'ALINTI_BICIM_FARKI'; kayit.kaynak_konum = null; kayit.en_yakin = null; }
      else { kayit.hukum = 'ALINTI_YOK'; kayit.kaynak_konum = null; kayit.en_yakin = enYakin(nq, ns); }
    }
    r.push(kayit);
  }
  return r;
}

// ------------------------------------------------------------------ B. kaynak kimliği
const WS = '\\t\\n\\v\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF';
const KIMLIK = [
  ['doi', new RegExp('10\\.[0-9]{4,9}(?:\\.[0-9]+)*/[^' + WS + '"\'<>\\[\\](){}]+', 'gu')],
  ['arxiv', /(?:[aA][rR][xX][iI][vV]:[ \t]?|[aA][rR][xX][iI][vV]\.[oO][rR][gG]\/(?:abs|pdf)\/)([0-9]{4}\.[0-9]{4,5}|[a-z\-]+(?:\.[A-Z]{2})?\/[0-9]{7})(v[0-9]+)?/gu],
  ['isbn', /ISBN(?:-1[03])?:?[ \t]?(97[89](?:[\- ]?[0-9]){10}|[0-9](?:[\- ]?[0-9]){8}[\- ]?[0-9Xx])(?![0-9Xx])/gu],
  ['url', new RegExp('https?://[^' + WS + '<>"\']+', 'gu')],
];
const SON_NOKTA = /[.,;:!?]+$/u;
function kimlikAralik(metin) { // [tür, başlangıç, bitiş, metin, grup]
  const r = [];
  for (const [tur, re] of KIMLIK) {
    re.lastIndex = 0; let m;
    while ((m = re.exec(metin))) { let t = m[0]; const kes = t.match(SON_NOKTA); if (kes && tur !== 'isbn') t = t.slice(0, t.length - kes[0].length); r.push([tur, m.index, m.index + t.length, t, m[1] || '']); }
  }
  return r;
}
function arxivGecerli(id, tarih) {
  const ay = Number(tarih.slice(2, 4)) * 100 + Number(tarih.slice(5, 7));
  let m = id.match(/^([0-9]{2})([0-9]{2})\.([0-9]{4,5})$/);
  if (m) {
    const yy = Number(m[1]), mm = Number(m[2]), yymm = yy * 100 + mm, hane = m[3].length;
    if (mm < 1 || mm > 12) return [false, 'ay 01-12 disinda'];
    if (yymm < 704) return [false, 'yeni bicim 0704 oncesinde yok'];
    if (yymm > ay) return [false, 'makbuz tarihinden sonraki ay'];
    if ((yymm <= 1412 && hane !== 4) || (yymm >= 1501 && hane !== 5)) return [false, 'sira numarasi hane sayisi donemle uyusmuyor'];
    if (/^0+$/.test(m[3])) return [false, 'sira numarasi sifir'];
    return [true, 'bicim gecerli'];
  }
  m = id.match(/^[a-z\-]+(?:\.[A-Z]{2})?\/([0-9]{2})([0-9]{2})([0-9]{3})$/);
  if (m) {
    const yy = Number(m[1]), mm = Number(m[2]);
    if (mm < 1 || mm > 12) return [false, 'ay 01-12 disinda'];
    const ok = yy >= 91 ? (yy > 91 || mm >= 8) : (yy < 7 || (yy === 7 && mm <= 3));
    if (!ok) return [false, 'eski bicim yalniz 9108-0703'];
    if (m[3] === '000') return [false, 'sira numarasi sifir'];
    return [true, 'bicim gecerli'];
  }
  return [false, 'bicim taninmadi'];
}
function isbnGecerli(ham) {
  const s = ham.replace(/[\- ]/gu, '').toUpperCase();
  if (/^[0-9]{9}[0-9X]$/u.test(s)) { let t = 0; for (let i = 0; i < 10; i++) t += (10 - i) * (s[i] === 'X' ? 10 : Number(s[i])); return [s, t % 11 === 0 ? [true, 'ISBN-10 denetim hanesi tutuyor'] : [false, 'ISBN-10 denetim hanesi tutmuyor']]; }
  if (/^97[89][0-9]{10}$/u.test(s)) { let t = 0; for (let i = 0; i < 13; i++) t += Number(s[i]) * (i % 2 ? 3 : 1); return [s, t % 10 === 0 ? [true, 'ISBN-13 denetim hanesi tutuyor'] : [false, 'ISBN-13 denetim hanesi tutmuyor']]; }
  return [s, [false, 'ISBN uzunlugu ya da on eki gecersiz']];
}
function denetleKimlik(cevap, ayar, hc) {
  const r = [];
  for (const [tur, b, e, t, g] of kimlikAralik(cevap)) {
    let kimlik = t, sonuc;
    if (tur === 'arxiv') { kimlik = g; sonuc = arxivGecerli(g, ayar.tarih); }
    else if (tur === 'isbn') { const [s, v] = isbnGecerli(g); kimlik = s; sonuc = v; }
    else if (tur === 'doi') { kimlik = t.toLowerCase(); sonuc = [true, 'bicim gecerli; varlik sorgusu gerekir']; }
    else sonuc = [true, 'bicim gecerli; varlik sorgusu gerekir'];
    r.push({ tur, metin: t, kimlik, konum: [hc[b], hc[e]], hukum: sonuc[0] ? 'KIMLIK_BICIM_GECERLI' : 'KIMLIK_BICIM_GECERSIZ', neden: sonuc[1] });
  }
  r.sort((p, q) => p.konum[0] - q.konum[0] || p.konum[1] - q.konum[1] || (p.tur < q.tur ? -1 : p.tur > q.tur ? 1 : 0));
  return r;
}

// ------------------------------------------------------------------ A. sayı
const DISLA = [/(?<![0-9])[0-9]{4}-[0-9]{2}-[0-9]{2}(?![0-9])/gu, /(?<![0-9])[0-9]{1,2}[./\-][0-9]{1,2}[./\-][0-9]{2,4}(?![0-9])/gu,
  /(?<![0-9])[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?![0-9])/gu, /\[[0-9]{1,3}(?:[,\-–][0-9]{1,3})*\]/gu];
const SAYI = {
  tr: /(?<![0-9.,])([+\-−]?)([0-9]{1,3}(?:\.[0-9]{3})+(?:,[0-9]+)?|[0-9]+,[0-9]+|[0-9]+\.[0-9]+|[0-9]+)(?![0-9]|[.,][0-9])/gu,
  en: /(?<![0-9.,])([+\-−]?)([0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]+)?|[0-9]+\.[0-9]+|[0-9]+,[0-9]+|[0-9]+)(?![0-9]|[.,][0-9])/gu,
};
const HARF = /[0-9A-Za-zÀ-ɏ]/u;
const YUZDE_ON = /(?:yüzde|Yüzde|YÜZDE)[ \t]+$/u;
function sayiDeger(t, bicim) { // → [kesir, ondalık hane]
  let tam, kes = '';
  const ond = bicim === 'tr' ? ',' : '.', bin = bicim === 'tr' ? '.' : ',';
  const binlik = bicim === 'tr' ? /^[0-9]{1,3}(?:\.[0-9]{3})+(?:,[0-9]+)?$/u : /^[0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]+)?$/u;
  if (binlik.test(t)) { const [a, b] = t.split(ond); tam = a.split(bin).join(''); kes = b || ''; }
  else if (t.includes(',')) { [tam, kes] = t.split(','); }
  else if (t.includes('.')) { [tam, kes] = t.split('.'); }
  else tam = t;
  return [K(BigInt(tam + kes), 10n ** BigInt(kes.length)), kes.length];
}
function sayilar(metin, bicim) { // [{deger, hane, birim, b, e, metin}]
  const yasak = [];
  for (const re of DISLA) { re.lastIndex = 0; let m; while ((m = re.exec(metin))) yasak.push([m.index, m.index + m[0].length]); }
  for (const [, b, e] of kimlikAralik(metin)) yasak.push([b, e]);
  for (const [b, st] of satirlar(metin)) { const m = st.match(/^[ \t]*[0-9]{1,3}[.)][ \t]/u); if (m) yasak.push([b, b + m[0].length]); }
  const r = [], re = SAYI[bicim]; re.lastIndex = 0; let m;
  while ((m = re.exec(metin))) {
    let b = m.index, e = m.index + m[0].length, isr = m[1];
    if (isr && b > 0 && HARF.test(metin[b - 1])) { b += 1; isr = ''; }
    if (yasak.some(([x, y]) => b < y && x < e)) continue;
    let [deger, hane] = sayiDeger(m[2], bicim), birim = '';
    const sonra = metin.slice(e).match(/^[ \t]?%|^[ \t]+(?:[Pp]ercent|[Pp]er cent)(?![A-Za-z])/u);
    if (sonra) { birim = '%'; e += sonra[0].length; }
    else if (b > 0 && metin[b - 1] === '%') { birim = '%'; b -= 1; }
    else { const once = metin.slice(Math.max(0, b - 12), b).match(YUZDE_ON); if (once) { birim = '%'; b -= once[0].length; } }
    if (isr === '-' || isr === '−') deger = K(-deger[0], deger[1]);
    r.push({ deger, hane, birim, b, e, metin: metin.slice(b, e) });
  }
  return r;
}
function onKatlik(c) { // 10^e ≤ |c| < 10^(e+1)
  const a = [c[0] < 0n ? -c[0] : c[0], c[1]]; let e = 0;
  while (kKars(a, K(10n ** BigInt(e + 1))) >= 0) e++;
  while (kKars(a, e >= 0 ? K(10n ** BigInt(e)) : K(1n, 10n ** BigInt(-e))) < 0) e--;
  return e;
}
function turetSayac(S) { // v1.6.1: M = max(5·S·(S−1), 4·S²); 4·S², (işlem, sıralı değer çifti) bileşimlerinin üst sınırı
  const S_ = BigInt(S), a = 5n * S_ * (S_ > 0n ? S_ - 1n : 0n), b = 4n * S_ * S_;
  return a > b ? a : b;
}
function sansOrani(sayac, c, d) { // min(1, sayac / 9·10^(e+d)) → 10 ondalık
  if (c[0] === 0n) return '1.0000000000';
  const G = 9n * 10n ** BigInt(onKatlik(c) + d), p = kKars(K(sayac), K(G)) >= 0 ? K(1n) : K(sayac, G);
  return ondalik(yuvarla(p, 10), 10);
}
const ISLEM_BIRIMSIZ = ['+', '-', '*', '/'], ISLEM_YUZDE = ['yd', 'oran', 'pf'];
function uygula(op, a, b) {
  switch (op) {
    case '+': return kTop(a, b); case '-': return kCik(a, b); case '*': return kCarp(a, b); case '/': return kBol(a, b);
    case 'yd': return a[0] === 0n ? null : kCarp(kBol(kCik(b, a), a), YUZ);
    case 'oran': return b[0] === 0n ? null : kCarp(kBol(a, b), YUZ);
    case 'pf': return kCik(b, a);
  }
  return null;
}
function bAraligi(op, a, lo, hi) { // f(a,b) ∈ [lo,hi] için b'nin üst küme aralığı; null = tümü/arama yok
  const sirala = (x, y) => (kKars(x, y) <= 0 ? [x, y] : [y, x]);
  const sifirIcinde = kKars(lo, SIFIR) <= 0 && kKars(hi, SIFIR) >= 0;
  switch (op) {
    case '+': return [kCik(lo, a), kCik(hi, a)];
    case '-': return [kCik(a, hi), kCik(a, lo)];
    case 'pf': return [kTop(a, lo), kTop(a, hi)];
    case '*': if (a[0] === 0n) return sifirIcinde ? 'hepsi' : null; return sirala(kBol(lo, a), kBol(hi, a));
    case '/': if (sifirIcinde) return null; if (a[0] === 0n) return null; return sirala(kBol(a, hi), kBol(a, lo));
    case 'yd': if (a[0] === 0n) return null; return sirala(kCarp(a, kTop(K(1n), kBol(lo, YUZ))), kCarp(a, kTop(K(1n), kBol(hi, YUZ))));
    case 'oran': if (sifirIcinde) return null; return sirala(kBol(kCarp(a, YUZ), hi), kBol(kCarp(a, YUZ), lo));
  }
  return null;
}
function altSinir(D, x) { let l = 0, h = D.length; while (l < h) { const m = (l + h) >> 1; if (kKars(D[m].v, x) < 0) l = m + 1; else h = m; } return l; }
function yakinIslenen(v, c, d) { // D2 (P-T3): işlenen, iddianın son yazılı hanesinde bir birim farklı mı (|C| ≥ 10)
  const s = 10n ** BigInt(d), C = c[0] * s, V = v[0] * s;
  if (C % c[1] !== 0n || V % v[1] !== 0n) return false;
  const Ci = C / c[1], Vi = V / v[1], fark = Vi - Ci, mutlak = (x) => (x < 0n ? -x : x);
  return mutlak(Ci) >= 10n && Vi !== Ci && mutlak(fark) <= 1n;
}
function turet(c, d, birim, kaynakS) { // ilk doğrulanan türetme (v1.7: yakın işlenenli adaylar sayılmaz)
  const h = K(5n, 10n ** BigInt(d + 1)), lo = kCik(c, h), hi = kTop(c, h);
  const ops = birim === '%' ? ISLEM_YUZDE : ISLEM_BIRIMSIZ;
  for (const op of ops) {
    const aBirim = op === 'pf' ? '%' : '', bBirim = aBirim;
    const A = kaynakS.filter((s) => s.birim === aBirim);
    const D = siraliTekil(kaynakS.filter((s) => s.birim === bBirim));
    for (const a of A) {
      const ar = bAraligi(op, a.deger, lo, hi); if (ar === null) continue;
      let i0 = 0, bitis = (x) => true;
      if (ar !== 'hepsi') { i0 = altSinir(D, ar[0]); bitis = (x) => kKars(x, ar[1]) <= 0; }
      for (let i = i0; i < D.length && bitis(D[i].v); i++) {
        const v = uygula(op, a.deger, D[i].v); if (v === null) continue;
        if (!kEsit(yuvarla(v, d), c)) continue;
        if (yakinIslenen(a.deger, c, d) || yakinIslenen(D[i].v, c, d)) continue; // D2
        const bk = D[i].konumlar.find((k) => k !== a.b); if (bk === undefined) continue;
        return { op, a: a.b, b: bk };
      }
    }
  }
  return null;
}
function siraliTekil(S) {
  const m = new Map();
  for (const s of S) { const k = kYazi(s.deger); if (!m.has(k)) m.set(k, { v: s.deger, konumlar: [] }); m.get(k).konumlar.push(s.b); }
  return Array.from(m.values()).sort((x, y) => kKars(x.v, y.v));
}
const DURAK = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'these', 'those', 'are', 'was', 'were', 'has', 'have', 'had', 'its', 'his', 'her', 'their', 'our', 'your', 'than', 'then', 'also', 'into', 'over', 'about', 'out', 'all', 'any', 'more', 'most', 'some', 'each', 'other', 'which', 'who', 'whom', 'will', 'would', 'can', 'could', 'may', 'might', 'not', 'but', 'yet', 'nor', 'per', 'there', 'here', 'been', 'being', 'such', 'only', 'just', 'very', 'both', 'bir', 'için', 'ile', 'olan', 'olarak', 'daha', 'gibi', 'kadar', 'veya', 'ama', 'fakat', 'ancak', 'çok', 'her']);
const SOZCUK_RE = /[A-Za-z\u00C0-\u024F]+/gu;
const YAZI_SAYI = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000, dozen: 12 };
const ESIK = '0.0500000000';
function baglamYanlar(cp, b, e) { // D1/D3: [sonraki, önceki] uygun sözcük, özgün yazımıyla (yoksa null); konumlar kod noktası
  const uygun = (w) => Array.from(w).length >= 3 && !DURAK.has(katG(w)) && !DURAK.has(katT(w));
  const sonra = cp.slice(e, e + 40).join(''); let m, wA = null; SOZCUK_RE.lastIndex = 0;
  while ((m = SOZCUK_RE.exec(sonra))) if (uygun(m[0])) { wA = m[0]; break; }
  const once = cp.slice(Math.max(0, b - 40), b).join(''), hepsi = []; SOZCUK_RE.lastIndex = 0;
  while ((m = SOZCUK_RE.exec(once))) hepsi.push(m[0]);
  let wB = null; for (let i = hepsi.length - 1; i >= 0; i--) if (uygun(hepsi[i])) { wB = hepsi[i]; break; }
  return [wA, wB];
}
function baglamSozcuk(cp, b, e) { const [wA, wB] = baglamYanlar(cp, b, e); return wA ? [katG(wA), 'sonra'] : wB ? [katG(wB), 'once'] : null; }
function kokSoz(w) { const c = Array.from(w), L = c.length; return L >= 6 ? c.slice(0, 5).join('') : L >= 4 ? c.slice(0, L - 1).join('') : w; }
function bicimFarki(c, S, cevap, kaynak, hk, govdeMetin) { // ilk tutan biçim sınıfı ya da null; konumlar kod noktası
  const v = c.deger, tam = v[1] === 1n;
  if (tam) for (const w of Object.keys(YAZI_SAYI)) {
    if (BigInt(YAZI_SAYI[w]) !== v[0]) continue;
    const m = new RegExp('(?<![A-Za-z])' + w.split('').map((ch) => '[' + ch + ch.toUpperCase() + ']').join('') + '(?![A-Za-z])', 'u').exec(kaynak);
    if (m) return { tur: 'bicim', alt: 'yazi_sayi', sozcuk: w, kaynak: [hk[m.index]] };
  }
  if (tam && c.hane === 0 && v[0] >= 1n && v[0] <= 12n && /^[ \t]?[AaPp]\.?[Mm]\.?(?![A-Za-z])/u.test(cevap.slice(c.e))) {
    const n = Number(v[0]), adaylar = [n, n + 12].concat(n === 12 ? [0] : []);
    for (const H of adaylar) { const m = new RegExp('(?<![0-9])' + H + ':[0-9]{1,2}(?![0-9])', 'u').exec(kaynak); if (m) return { tur: 'bicim', alt: 'saat', saat: H, kaynak: [hk[m.index]] }; }
  }
  for (const re of DISLA.slice(0, 3)) {
    re.lastIndex = 0; let m;
    while ((m = re.exec(kaynak))) {
      const ic = new RegExp('(?<![0-9])' + govdeMetin.replace(/[.]/g, '\\.') + '(?![0-9])', 'u').exec(m[0]);
      if (ic) return { tur: 'bicim', alt: 'tarih_saat_icinde', kaynak: [hk[m.index + ic.index]] };
    }
  }
  if (/^[0-9]{3}0$/u.test(govdeMetin) && cevap[c.e] === 's' && !/[A-Za-z]/u.test(cevap[c.e + 1] || '')) {
    const d0 = BigInt(govdeMetin), s = S.find((x) => x.birim === '' && x.deger[1] === 1n && x.deger[0] >= d0 && x.deger[0] <= d0 + 9n);
    if (s) return { tur: 'bicim', alt: 'onyil', kaynak: [hk[s.b]] };
  }
  return null;
}
function denetleSayi(cevap, kaynak, ayar, hc, hk) {
  const C = sayilar(cevap, ayar.bicim), S = sayilar(kaynak, ayar.bicim);
  const tekil = new Set(S.map((s) => s.birim + kYazi(s.deger))).size;
  const cp = Array.from(cevap), kcp = Array.from(kaynak), r = [];
  for (const c of C) {
    const kayit = { metin: c.metin, deger: kYazi(c.deger), birim: c.birim, hane: c.hane, konum: [hc[c.b], hc[c.e]] };
    const govdeMetin = (c.metin.match(/[0-9][0-9.,]*[0-9]|[0-9]/u) || [''])[0];
    if (/^(?:[ \t]|-)words?(?![A-Za-z])/u.test(cevap.slice(c.e)) || /[Oo]ut of[ \t]+$/u.test(cevap.slice(Math.max(0, c.b - 12), c.b))) {
      kayit.hukum = 'SAYI_META'; kayit.dayanak = { tur: 'meta', alt: /^(?:[ \t]|-)words?/u.test(cevap.slice(c.e)) ? 'sozcuk_sayisi' : 'olcek' }; kayit.p = null; r.push(kayit); continue;
    }
    const esler = S.filter((s) => s.birim === c.birim && kEsit(s.deger, c.deger));
    if (esler.length) {
      const [wA, wB] = baglamYanlar(cp, hc[c.b], hc[c.e]); // D1 (H4) + D3
      const kucuk = c.deger[1] === 1n && c.deger[0] >= 0n && c.deger[0] <= 10n, W = kucuk ? 30 : 60;
      const adaylar = kucuk ? (wA ? [[wA, 'sonra']] : wB ? [[wB, 'once']] : []) : [wA ? [wA, 'sonra'] : null, wB ? [wB, 'once'] : null].filter(Boolean);
      const tutar = (w, s) => { const pen = kcp.slice(Math.max(0, hk[s.b] - W), hk[s.e] + W).join(''); return !!pen && [katG, katT].some((f) => f(pen).includes(kokSoz(f(w)))); };
      let tanik = null, bsec = null;
      for (const [w, yon] of adaylar) { const s = esler.find((x) => tutar(w, x)); if (s) { tanik = s; bsec = [w, yon]; break; } }
      if (!bsec) bsec = wA ? [wA, 'sonra'] : wB ? [wB, 'once'] : null;
      const s0 = tanik || esler[0];
      kayit.hukum = tanik ? 'SAYI_KAYNAKTA' : 'SAYI_DEGER_VAR';
      kayit.dayanak = { tur: 'esit', kaynak: [hk[s0.b]], baglam: bsec ? { sozcuk: katG(bsec[0]), yon: bsec[1], kok: kokSoz(katG(bsec[0])), pencere: W } : null }; kayit.p = null; r.push(kayit); continue;
    }
    const yv = S.find((s) => s.birim === c.birim && kEsit(yuvarla(s.deger, c.hane), c.deger));
    const pY = yv ? sansOrani(BigInt(tekil), c.deger, c.hane) : null;
    if (yv && pY < ESIK) { kayit.hukum = 'SAYI_YUVARLANMIS'; kayit.dayanak = { tur: 'yuvarlama', kaynak: [hk[yv.b]] }; kayit.p = pY; r.push(kayit); continue; }
    const t = turet(c.deger, c.hane, c.birim, S), pT = t ? sansOrani(turetSayac(tekil), c.deger, c.hane) : null;
    if (t && pT < ESIK) { kayit.hukum = 'SAYI_TURETILEBILIR'; kayit.dayanak = { tur: 'islem', islem: t.op, kaynak: [hk[t.a], hk[t.b]] }; kayit.p = pT; r.push(kayit); continue; }
    const bf = bicimFarki(c, S, cevap, kaynak, hk, govdeMetin);
    if (bf) { kayit.hukum = 'SAYI_BICIM_FARKI'; kayit.dayanak = bf; kayit.p = null; r.push(kayit); continue; }
    if (yv) { kayit.hukum = 'SAYI_ZAYIF'; kayit.dayanak = { tur: 'yuvarlama', kaynak: [hk[yv.b]] }; kayit.p = pY; }
    else if (t) { kayit.hukum = 'SAYI_ZAYIF'; kayit.dayanak = { tur: 'islem', islem: t.op, kaynak: [hk[t.a], hk[t.b]] }; kayit.p = pT; }
    else { kayit.hukum = 'SAYI_DAYANAKSIZ'; kayit.dayanak = null; kayit.p = null; }
    r.push(kayit);
  }
  return { sayilar: r, kaynak_sayi_adedi: S.length, kaynak_tekil_deger: tekil };
}

// ------------------------------------------------------------------ C. yer tutucu
const YT = /(?<![0-9.,])0[.,][0-9]{3,6}(?![0-9])/gu;
function binom(n, k) { if (k < 0n || k > n) return 0n; if (k > n - k) k = n - k; let r = 1n; for (let i = 1n; i <= k; i++) r = r * (n - k + i) / i; return r; }
function hiperUst(k, K_, n, Nt) { // P(X ≥ k), X ~ Hiper(Nt, K_, n)
  let pay = 0n; const ust = K_ < n ? K_ : n;
  for (let x = k; x <= ust; x++) pay += binom(K_, x) * binom(Nt - K_, n - x);
  return K(pay, binom(Nt, n));
}
function enUzunSirali(cift) {
  if (!cift.length) return 0;
  const c = cift.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]); let en = 1, sur = 1;
  for (let i = 1; i < c.length; i++) { if (c[i][1] > c[i - 1][1] && c[i][0] === c[i - 1][0] + 1) { sur++; en = Math.max(en, sur); } else sur = 1; }
  return en;
}
function denetleYerTutucu(cevap, hedef) {
  const deg = []; YT.lastIndex = 0; let m;
  while ((m = YT.exec(cevap))) deg.push(pyRound4(m[0]));
  if (!deg.length) return { sayi_adedi: 0, farkli: 0, bulgular: [], hukum: 'YER_TUTUCU_YOK' };
  const konum = new Map(); deg.forEach((v, i) => { if (!konum.has(v)) konum.set(v, i); });
  const kume = new Set(deg), bul = [];
  for (const ad of Object.keys(hedef)) {
    const dizi = hedef[ad], dk = new Set(dizi);
    const ortak = Array.from(kume).filter((v) => dk.has(v)).sort();
    if (ortak.length < 2) continue;
    const zincir = enUzunSirali(ortak.map((v) => [dizi.indexOf(v), konum.get(v)]));
    const p = hiperUst(BigInt(ortak.length), BigInt(dk.size), BigInt(Math.min(kume.size, 10000)), 10000n);
    bul.push({ hedef: ad, ortak, zincir, p: ondalik(yuvarla(p, 10), 10) });
  }
  const hukum = bul.some((b) => b.zincir >= 3) ? 'YER_TUTUCU_SIRALI' : bul.length ? 'YER_TUTUCU_DAGINIK' : 'YER_TUTUCU_YOK';
  return { sayi_adedi: deg.length, farkli: kume.size, bulgular: bul, hukum };
}

// ------------------------------------------------------------------ denetlenmeyen cümleler (kapalı gösterim)
// Cümle sonu: . ! ? … ardından boşluk ya da metin sonu; ayrıca her "\n". Hiçbir denetim öğesiyle kesişmeyen cümle listelenir.
const CUMLE_SONU = new RegExp('[.!?…](?=[' + WS + ']|$)', 'gu');
function cumleler(metin) { // [başlangıç, bitiş) UTF-16
  const kes = [];
  CUMLE_SONU.lastIndex = 0; let m; while ((m = CUMLE_SONU.exec(metin))) kes.push(m.index + m[0].length);
  for (let i = 0; i < metin.length; i++) if (metin[i] === '\n') kes.push(i + 1);
  kes.push(metin.length); kes.sort((a, b) => a - b);
  const r = []; let b = 0;
  for (const e of kes) { if (e <= b) continue; let x = b, y = e; while (x < y && BOSLUK_TEK.test(metin[x])) x++; while (y > x && BOSLUK_TEK.test(metin[y - 1])) y--; if (y > x) r.push([x, y]); b = e; }
  return r;
}
const BOSLUK_TEK = new RegExp('^[' + WS + ']$', 'u');
function denetlenmeyen(cevap, hc, ogeler) {
  return cumleler(cevap).filter(([b, e]) => !ogeler.some(([x, y]) => hc[b] < y && x < hc[e])).map(([b, e]) => ({ konum: [hc[b], hc[e]], metin: cevap.slice(b, e) }));
}

// ------------------------------------------------------------------ A2. denklem kipi (veri bu değeri belirliyor mu?)
// Satır: "veri: <doğrusal ifade> = <doğrusal ifade>" | "iddia: <doğrusal ifade> = <sayı>" (data:/claim: da olur).
// Sayılar noktalı ondalıkla yazılır; adlar harf ya da _ ile başlar. Bütün hesap tam kesirle.
const AD = /^[A-Za-zÀ-ɏ_][A-Za-z0-9À-ɏ_]*/u, SAYI_D = /^[0-9]+(?:\.[0-9]+)?/u;
function ifade(t, adlar) { // → {katsayi: Map(ad→kesir), sabit: kesir}
  const k = new Map(); let sabit = SIFIR, i = 0; t = t.replace(/[ \t]+/gu, '');
  if (!t.length) throw new Error('bos ifade');
  while (i < t.length) {
    let isr = 1n; if (t[i] === '+' || t[i] === '-' || t[i] === '−') { if (t[i] !== '+') isr = -1n; i++; } else if (i > 0) throw new Error('isaret bekleniyor: ' + t.slice(i, i + 12));
    let kat = null; const sm = t.slice(i).match(SAYI_D);
    if (sm) { const [a, b = ''] = sm[0].split('.'); kat = K(BigInt(a + b), 10n ** BigInt(b.length)); i += sm[0].length; if (t[i] === '*') i++; }
    const am = t.slice(i).match(AD);
    if (am) { const ad = am[0]; i += ad.length; if (!adlar.includes(ad)) adlar.push(ad); const c = K(isr * (kat ? kat[0] : 1n), kat ? kat[1] : 1n); k.set(ad, kTop(k.get(ad) || SIFIR, c)); }
    else if (kat) sabit = kTop(sabit, K(isr * kat[0], kat[1]));
    else throw new Error('terim okunamadi: ' + t.slice(i, i + 12));
  }
  return { katsayi: k, sabit };
}
function denklemOku(metin) {
  const veri = [], iddia = [], adlar = [];
  for (const [, st0] of satirlar(metin)) {
    const st = st0.replace(/\r$/u, '').trim(); if (!st) continue;
    const m = st.match(/^(veri|data|iddia|claim)[ \t]*:(.*)$/u); if (!m) throw new Error('satir veri: ya da iddia: ile baslamali: ' + st.slice(0, 30));
    const parca = m[2].split('='); if (parca.length !== 2) throw new Error('tek = olmali: ' + st.slice(0, 30));
    const sol = ifade(parca[0], adlar), sag = ifade(parca[1], adlar);
    const kat = new Map(sol.katsayi); for (const [a, c] of sag.katsayi) kat.set(a, kCik(kat.get(a) || SIFIR, c));
    const sabit = kCik(sag.sabit, sol.sabit); // Σ kat·x = sabit
    (m[1] === 'veri' || m[1] === 'data' ? veri : iddia).push({ metin: st, kat, sabit });
  }
  return { veri, iddia, adlar };
}
function denetleDenklem(metin) { // her hüküm bir tanıkla: çarpanlar (zorunlu/çelişik/tutarsız) ya da iki çözüm (belirsiz)
  const { veri, iddia, adlar } = denklemOku(metin), n = adlar.length, m = veri.length;
  const satir = (e) => adlar.map((a) => e.kat.get(a) || SIFIR);
  const birim = (j) => Array.from({ length: m }, (_, i) => (i === j ? K(1n) : SIFIR));
  const R = [], C = [], P = []; let tutarsiz = null;
  veri.forEach((e, j) => {
    let r = [...satir(e), e.sabit], c = birim(j);
    for (let i = 0; i < R.length; i++) { const f = r[P[i]]; if (f[0] !== 0n) { r = r.map((x, k) => kCik(x, kCarp(f, R[i][k]))); c = c.map((x, k) => kCik(x, kCarp(f, C[i][k]))); } }
    const p = r.findIndex((x, k) => k < n && x[0] !== 0n);
    if (p < 0) { if (r[n][0] !== 0n && !tutarsiz) tutarsiz = c; return; }
    const pv = r[p]; r = r.map((x) => kBol(x, pv)); c = c.map((x) => kBol(x, pv));
    for (let i = 0; i < R.length; i++) { const f = R[i][p]; if (f[0] !== 0n) { R[i] = R[i].map((x, k) => kCik(x, kCarp(f, r[k]))); C[i] = C[i].map((x, k) => kCik(x, kCarp(f, c[k]))); } }
    R.push(r); C.push(c); P.push(p);
  });
  const x0 = adlar.map(() => SIFIR); R.forEach((r, i) => { x0[P[i]] = r[n]; });
  const coz = (x) => { const o = {}; adlar.forEach((a, i) => { o[a] = kYazi(x[i]); }); return o; };
  const degerIn = (a, x) => a.reduce((t, c, i) => kTop(t, kCarp(c, x[i])), SIFIR);
  const sonuc = iddia.map((e) => {
    const kayit = { metin: e.metin, iddia_deger: kYazi(e.sabit), hukum: null, belirlenen: null, carpanlar: null, cozum1: null, cozum2: null, deger1: null, deger2: null };
    if (tutarsiz) { kayit.hukum = 'INCONSISTENT'; return kayit; }
    const a0 = satir(e); let a = a0.slice(), w = SIFIR, lam = Array.from({ length: m }, () => SIFIR);
    R.forEach((r, i) => { const f = a[P[i]]; if (f[0] !== 0n) { a = a.map((x, k) => kCik(x, kCarp(f, r[k]))); w = kTop(w, kCarp(f, r[n])); lam = lam.map((x, k) => kTop(x, kCarp(f, C[i][k]))); } });
    const serbest = a.findIndex((x) => x[0] !== 0n);
    if (serbest < 0) { kayit.hukum = kEsit(w, e.sabit) ? 'ENTAILED' : 'CONTRADICTED'; kayit.belirlenen = kYazi(w); kayit.carpanlar = lam.map(kYazi); return kayit; }
    const x1 = x0.slice(); x1[serbest] = kTop(x1[serbest], K(1n)); R.forEach((r, i) => { x1[P[i]] = kCik(x1[P[i]], r[serbest]); });
    kayit.hukum = 'UNDETERMINED'; kayit.cozum1 = coz(x0); kayit.cozum2 = coz(x1); kayit.deger1 = kYazi(degerIn(a0, x0)); kayit.deger2 = kYazi(degerIn(a0, x1));
    return kayit;
  });
  return { adlar, veri: veri.map((e) => e.metin), iddia_satiri: iddia.length, tutarli: !tutarsiz, ornek_cozum: tutarsiz ? null : coz(x0), tutarsizlik_carpanlari: tutarsiz ? tutarsiz.map(kYazi) : null, iddialar: sonuc };
}

// ------------------------------------------------------------------ makbuz
function kanonik(x) {
  if (Array.isArray(x)) return '[' + x.map(kanonik).join(',') + ']';
  if (x !== null && typeof x === 'object') return '{' + Object.keys(x).sort().map((k) => JSON.stringify(k) + ':' + kanonik(x[k])).join(',') + '}';
  return JSON.stringify(x);
}
async function sha256(metin) {
  const b = new TextEncoder().encode(metin);
  if (typeof crypto !== 'undefined' && crypto.subtle) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', b)); let s = ''; for (const x of h) s += x.toString(16).padStart(2, '0'); return s; }
  return require('crypto').createHash('sha256').update(Buffer.from(b)).digest('hex');
}
function say(dizi, alan) { const r = {}; for (const x of dizi) r[x[alan]] = (r[x[alan]] || 0) + 1; return r; }

// ------------------------------------------------------------------ D4. denetlenmeyen öğeler (ONKAYIT_v1_7 §1 D4)
const d4BosK = new RegExp('[' + WS + ']', 'u');
const d4LN = (ch) => ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
const d4Harf = (ch) => ch !== undefined && /\p{L}/u.test(ch);
const d4Bos = (ch) => ch !== undefined && d4BosK.test(ch);
const TEK_TIRNAK_TUR = [ // [açılış, kapanışlar, açılış koşulu, kapanış koşulu, içerikte yasak]
  ['\u2018', ['\u2019'], (cp, i) => !d4LN(cp[i - 1]), (cp, j) => !d4LN(cp[j + 1]), ['\u2018']],
  ['\u201A', ['\u2018', '\u2019'], () => true, () => true, ['\u201A', '\u2018', '\u2019']],
  ['\u2039', ['\u203A'], () => true, () => true, ['\u2039', '\u203A']],
  ['\u300C', ['\u300D'], () => true, () => true, ['\u300C', '\u300D']],
  ['\u300E', ['\u300F'], () => true, () => true, ['\u300E', '\u300F']],
  ["'", ["'"], (cp, i) => !d4LN(cp[i - 1]) && cp[i - 1] !== "'" && cp[i + 1] !== undefined && !d4Bos(cp[i + 1]) && cp[i + 1] !== "'",
    (cp, j) => !d4Bos(cp[j - 1]) && cp[j - 1] !== "'" && !d4LN(cp[j + 1]) && cp[j + 1] !== "'", []],
];
function tekTirnaklar(cp) { // [[b, e)] kod noktası, sıralı ve tekil
  const out = [];
  for (const [ac, kap, acK, kapK, yasak] of TEK_TIRNAK_TUR) {
    let i = 0;
    while (i < cp.length) {
      if (cp[i] !== ac || !acK(cp, i)) { i++; continue; }
      let j = i + 1, bul = -1;
      while (j < cp.length && j - i - 1 <= 2000) {
        const ch = cp[j];
        if (ch === '\n' || ch === '\r') break;
        if (kap.includes(ch) && j > i + 1 && kapK(cp, j)) { bul = j; break; }
        if (ac === "'" && ch === "'") { if (d4LN(cp[j - 1]) && d4LN(cp[j + 1])) { j++; continue; } break; }
        if (yasak.includes(ch)) break;
        j++;
      }
      if (bul >= 0) { out.push([i, bul + 1]); i = bul + 1; } else i++;
    }
  }
  out.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  return out.filter((x, k) => k === 0 || x[0] !== out[k - 1][0] || x[1] !== out[k - 1][1]);
}
const SAYI_SOZ = new Set(['zero', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen',
  'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety', 'hundred', 'hundreds', 'thousand',
  'thousands', 'million', 'millions', 'billion', 'billions', 'trillion', 'trillions', 'dozen', 'dozens', 'iki', '\u00fc\u00e7', 'd\u00f6rt', 'be\u015f', 'yedi', 'sekiz', 'dokuz',
  'yirmi', 'otuz', 'k\u0131rk', 'elli', 'altm\u0131\u015f', 'yetmi\u015f', 'seksen', 'doksan', 'milyon', 'milyar', 'trilyon']);
const BAGLI_SOZ = new Set(['one', 'bir', 'on', 'y\u00fcz', 'bin', 'alt\u0131']);
function yaziSayilar(cp, dislar) { // [[b, e)] kod noktası
  const T = []; let i = 0;
  while (i < cp.length) { if (d4Harf(cp[i])) { let j = i; while (j < cp.length && d4Harf(cp[j])) j++; T.push({ b: i, e: j, t: cp.slice(i, j).join('') }); i = j; } else i++; }
  const icinde = (b) => dislar.some(([x, y]) => x <= b && b < y);
  for (const x of T) { const a = katG(x.t), b = katT(x.t); x.k = icinde(x.b) ? '' : (SAYI_SOZ.has(a) || SAYI_SOZ.has(b)) ? 'S' : (BAGLI_SOZ.has(a) || BAGLI_SOZ.has(b)) ? 'B' : ''; }
  const out = []; let k = 0;
  while (k < T.length) {
    if (!T[k].k) { k++; continue; }
    let m = k; while (m + 1 < T.length && T[m + 1].k && ['-', ' '].includes(cp.slice(T[m].e, T[m + 1].b).join(''))) m++;
    const run = T.slice(k, m + 1), on = k > 0 ? T[k - 1] : null;
    const yuzde = !!on && (katG(on.t) === 'y\u00fczde' || katT(on.t) === 'y\u00fczde') && cp.slice(on.e, T[k].b).join('') === ' ';
    if (run.some((x) => x.k === 'S') || (run[0].k === 'B' && yuzde)) out.push([T[k].b, T[m].e]);
    k = m + 1;
  }
  return out;
}
function denetlenmeyenOge(cevap, hc) { // D4: [{tur, konum, metin}]
  const cp = Array.from(cevap), Q = alintilar(cevap).map(([b, e]) => [hc[b], hc[e]]);
  const icte = (b, e) => Q.some(([x, y]) => x <= b && e <= y);
  const U1 = tekTirnaklar(cp).filter(([b, e]) => !icte(b, e));
  const U2 = yaziSayilar(cp, Q.concat(U1));
  const r = U1.map(([b, e]) => ({ tur: 'tek_tirnak', konum: [b, e], metin: cp.slice(b, e).join('') }))
    .concat(U2.map(([b, e]) => ({ tur: 'yazi_sayi', konum: [b, e], metin: cp.slice(b, e).join('') })));
  r.sort((p, q) => p.konum[0] - q.konum[0] || p.konum[1] - q.konum[1] || (p.tur < q.tur ? -1 : p.tur > q.tur ? 1 : 0));
  return r;
}

function denetleGovde(cevap, kaynak, ayar, girdiOzet) {
  if (!ayar || (ayar.bicim !== 'tr' && ayar.bicim !== 'en') || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(ayar.tarih || '')) throw new Error('ayar: bicim tr|en ve tarih YYYY-AA-GG gerekli');
  const hedef = kok.HAL_HEDEF; if (!hedef) throw new Error('hedef tablosu (veri_hal_v1.js) yuklenmedi');
  const hc = kpHarita(cevap), hk = kpHarita(kaynak);
  const alinti = denetleAlinti(cevap, kaynak, hc), sayi = denetleSayi(cevap, kaynak, ayar, hc, hk);
  const kimlik = denetleKimlik(cevap, ayar, hc), yer = denetleYerTutucu(cevap, hedef), dOge = denetlenmeyenOge(cevap, hc);
  const g = {
    arac: SURUM, tanim: 'ONKAYIT_HALUSINASYON_v1 bolum 3 + ONKAYIT_v1_7', tarih: ayar.tarih, bicim: ayar.bicim,
    girdi: Object.assign({ cevap_karakter: hc[cevap.length], kaynak_karakter: hk[kaynak.length] }, girdiOzet || {}),
    alinti, sayi: sayi.sayilar, kaynak_sayi_adedi: sayi.kaynak_sayi_adedi, kaynak_tekil_deger: sayi.kaynak_tekil_deger,
    kimlik, yer_tutucu: yer,
    denetlenmeyen: denetlenmeyen(cevap, hc, [...alinti, ...sayi.sayilar, ...kimlik].map((x) => x.konum)),
    denetlenmeyen_oge: dOge,
    ozet: { alinti: say(alinti, 'hukum'), sayi: say(sayi.sayilar, 'hukum'), kimlik: say(kimlik, 'hukum'), yer_tutucu: yer.hukum, denetlenmeyen_oge: say(dOge, 'tur') },
    sinir: 'Bu makbuz tanimli dort ozelligi baglar: alintinin kaynakta gecmesi, sayinin kaynaktaki dayanagi, kimligin bicimi ve uretec izi.',
  };
  if (typeof ayar.denklem === 'string' && ayar.denklem.trim()) g.denklem = denetleDenklem(ayar.denklem);
  return g;
}
async function denetle(cevap, kaynak, ayar) {
  const ozet = { cevap_sha256: await sha256(cevap), kaynak_sha256: await sha256(kaynak) };
  if (typeof ayar.denklem === 'string' && ayar.denklem.trim()) ozet.denklem_sha256 = await sha256(ayar.denklem);
  const govde = denetleGovde(cevap, kaynak, ayar, ozet);
  return { govde, sha256: await sha256(kanonik(govde)) };
}

const HAL = { SURUM, denetle, denetleGovde, denetleDenklem, kanonik, sha256, N, pyRound4, yuvarla, ondalik, K, hiperUst, arxivGecerli, isbnGecerli, alintilar, sayilar };
kok.HAL = HAL;
if (typeof module !== 'undefined' && module.exports) module.exports = HAL;
})(typeof globalThis !== 'undefined' ? globalThis : this);
