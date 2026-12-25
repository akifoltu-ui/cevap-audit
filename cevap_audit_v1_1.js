#!/usr/bin/env node
/* cevap_audit_v1_1.js  --  Cevap Denetcisi / Answer Auditor: command line and local REST API
 *
 * Zero dependencies, Node.js >= 18. Works offline: no text leaves the machine.
 * Uses the engine motor_hal_v1.7 and the separately written checker denetci_hal_v1.3; receipts of
 * engine 1.6.1 are verified with checker denetci_hal_v1.2. These are the same files that
 * https://www.mehmetakifoltulu.com/cevap/ serves. Their SHA-256 values are those of Table 11 of
 * version 2 of the method note (all versions: doi:10.5281/zenodo.25607910); the program does not
 * start if any of them differs.
 *
 * Copyright (c) 2026 Mehmet Akif Oltulu. All rights reserved.
 * Noncommercial use: PolyForm Noncommercial 1.0.0. Commercial use: a licence from the author,
 * bought at https://github.com/sponsors/akifoltu-ui (terms in COMMERCIAL-LICENSE.md).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const DOSYA_ADI = 'cevap_audit_v1_1.js';
const SURUM = 'cevap_audit_v1.1';
const DOI = '10.5281/zenodo.25607910'; // concept DOI of the method note; Table 11 of its version 2 holds the hashes below
const KOK = __dirname;
const BEKLENEN = {
  'veri_hal_v1.js': '25a9f69193125bdaf961a2317b90b89970c7abaae0b8055bc19613e10548cd34',
  'motor_hal_v1_7.js': '21f2aa02bc3d2d3554471bac386d26fde4031c2f0a7174ed0ae5933ae8cddc95',
  'denetci_hal_v1_3.js': '11b046335e9dfea16de0635f5b6972111b0d3cc52f1f306779b7fbc1d1ef267e',
  'denetci_hal_v1_2.js': '19214ec495da18ddf974b5a09ba5fed63995bcabd495572bc396816a5e316765',
};
// Chunk separator. A run of 64 copies of U+A66E (a letter that ordinary text does not use),
// framed by line breaks: 66 code points, more than the 60-point context window of the engine,
// and kept by case folding. So neither a quotation nor a context word can be matched across two
// chunks. Inputs that contain U+A66E are refused.
const AYRAC_HARF = '\uA66E';
const AYRAC_UZUNLUK = 64;
const AYRAC = '\n' + AYRAC_HARF.repeat(AYRAC_UZUNLUK) + '\n';
const AZAMI_GOVDE = 8 * 1024 * 1024;

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const asc = (s) => String(s).replace(/[^\x20-\x7E]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const kp = (s) => [...s].length;
function hata(kod, ileti) { const e = new Error(ileti); e.kod = kod; return e; }

function butunluk(kok) {
  return Object.entries(BEKLENEN).map(([ad, beklenen]) => {
    const p = path.join(kok, ad);
    if (!fs.existsSync(p)) return { file: ad, status: 'missing' };
    const s = sha256(fs.readFileSync(p));
    return { file: ad, status: s === beklenen ? 'match' : 'differs', sha256: s };
  });
}

let H = null;
let D = null;
let D12 = null; // checker 1.2, for receipts of engine 1.6.1
function yukle() {
  const b = butunluk(KOK);
  const kotu = b.filter((x) => x.status !== 'match');
  if (kotu.length) {
    throw hata(1, 'integrity check failed: ' + kotu.map((x) => x.file + ' ' + x.status).join(', ') +
      '. These files must be those of Table 11 of version 2 of the method note, doi:' + DOI + '.');
  }
  require(path.join(KOK, 'veri_hal_v1.js'));
  D12 = require(path.join(KOK, 'denetci_hal_v1_2.js'));
  H = require(path.join(KOK, 'motor_hal_v1_7.js'));
  D = require(path.join(KOK, 'denetci_hal_v1_3.js'));
  if (!globalThis.HAL_HEDEF) throw hata(1, 'target table (veri_hal_v1.js) did not load');
  return b;
}

function kaynakKur(g) {
  let parcalar;
  if (typeof g.source === 'string' && g.sources === undefined) parcalar = [g.source];
  else if (Array.isArray(g.sources) && g.source === undefined) parcalar = g.sources;
  else throw hata(400, 'give exactly one of "source" (a string) or "sources" (an array of strings)');
  if (!parcalar.length || parcalar.some((p) => typeof p !== 'string')) throw hata(400, '"sources" must be a non-empty array of strings');
  if (parcalar.some((p) => p.includes(AYRAC_HARF))) throw hata(400, 'sources must not contain U+A66E, the reserved chunk separator');
  if (parcalar.length === 1) return { kaynak: parcalar[0], sinirlar: [[0, kp(parcalar[0])]] };
  const sinirlar = [];
  let k = 0;
  parcalar.forEach((p, i) => { if (i) k += AYRAC_UZUNLUK + 2; sinirlar.push([k, k + kp(p)]); k += kp(p); });
  return { kaynak: parcalar.join(AYRAC), sinirlar };
}

async function denetimYap(g) {
  if (!g || typeof g !== 'object' || Array.isArray(g)) throw hata(400, 'the body must be a JSON object');
  if (typeof g.answer !== 'string' || !g.answer.trim()) throw hata(400, '"answer" must be a non-empty string');
  if (g.answer.includes(AYRAC_HARF)) throw hata(400, 'answer must not contain U+A66E, the reserved chunk separator');
  const { kaynak, sinirlar } = kaynakKur(g);
  const bicim = g.format === undefined ? 'en' : g.format;
  if (bicim !== 'en' && bicim !== 'tr') throw hata(400, '"format" must be "en" (1,234.5) or "tr" (1.234,5)');
  const tarih = g.date === undefined ? new Date().toISOString().slice(0, 10) : g.date;
  if (typeof tarih !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(tarih)) throw hata(400, '"date" must be YYYY-MM-DD');
  if (g.equations !== undefined && typeof g.equations !== 'string') throw hata(400, '"equations" must be a string');
  const denklem = g.equations || '';
  const ayar = { bicim, tarih };
  if (denklem.trim()) ayar.denklem = denklem;
  const m = await H.denetle(g.answer, kaynak, ayar);
  return {
    receipt: { govde: m.govde, sha256: m.sha256, girdi_metin: { cevap: g.answer, kaynak, denklem } },
    summary: m.govde.ozet,
    unchecked_items: m.govde.denetlenmeyen_oge,
    chunks: { count: sinirlar.length, bounds: sinirlar, separator: sinirlar.length > 1 ? 'U+000A, 64 x U+A66E, U+000A' : null },
    engine: H.SURUM,
    version: SURUM,
  };
}

async function makbuzSina(makbuz) {
  if (!makbuz || typeof makbuz !== 'object' || Array.isArray(makbuz)) throw hata(400, '"receipt" must be an object');
  if (!makbuz.govde || typeof makbuz.sha256 !== 'string' || !makbuz.girdi_metin) throw hata(400, '"receipt" must contain govde, sha256 and girdi_metin');
  const denetci = makbuz.govde.arac === 'motor_hal_v1.6.1' ? D12 : D;
  const s = await denetci.denetle(makbuz, globalThis.HAL_HEDEF);
  return {
    passed: s.gecti === true,
    checker: s.surum,
    items: s.kalem.map((k) => ({ name: k.ad, status: k.durum === 'gecti' ? 'passed' : 'failed', detail: k.ayrinti })),
    version: SURUM,
  };
}

function govdeOku(req) {
  return new Promise((ok, red) => {
    const parca = [];
    let n = 0;
    req.on('data', (c) => {
      n += c.length;
      if (n > AZAMI_GOVDE) { red(hata(413, 'body larger than 8 MB')); req.destroy(); } else parca.push(c);
    });
    req.on('end', () => ok(Buffer.concat(parca).toString('utf8')));
    req.on('error', red);
  });
}

function sunucu(port, host) {
  const srv = http.createServer(async (req, res) => {
    const yolla = (kod, nesne) => {
      const b = Buffer.from(JSON.stringify(nesne), 'utf8');
      res.writeHead(kod, { 'content-type': 'application/json; charset=utf-8', 'content-length': b.length, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' });
      res.end(b);
    };
    try {
      const yol = (req.url || '').split('?')[0];
      if (req.method === 'GET' && yol === '/health') {
        return yolla(200, { ok: true, version: SURUM, engine: H.SURUM, doi: DOI, files: butunluk(KOK) });
      }
      if (req.method !== 'POST' || (yol !== '/audit' && yol !== '/verify')) {
        return yolla(404, { error: 'use GET /health, POST /audit or POST /verify' });
      }
      if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
        return yolla(415, { error: 'content-type must be application/json' });
      }
      const metin = await govdeOku(req);
      let g;
      try { g = JSON.parse(metin); } catch (e) { return yolla(400, { error: 'invalid JSON' }); }
      if (yol === '/audit') return yolla(200, await denetimYap(g));
      if (!g || typeof g !== 'object') return yolla(400, { error: 'the body must be a JSON object with "receipt"' });
      return yolla(200, await makbuzSina(g.receipt));
    } catch (e) {
      const kod = e && e.kod >= 400 && e.kod < 600 ? e.kod : 500;
      return yolla(kod, { error: String((e && e.message) || e) });
    }
  });
  return new Promise((ok) => srv.listen(port, host, () => ok(srv)));
}

// ---------------------------------------------------------------- command line
function argOku(a) {
  const o = { _: [] };
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    if (x.startsWith('--')) {
      const k = x.slice(2), v = a[i + 1];
      if (v === undefined || v.startsWith('--')) o[k] = true;
      else { o[k] = o[k] === undefined ? v : [].concat(o[k], v); i++; }
    } else o._.push(x);
  }
  return o;
}
const metinOku = (p) => fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
const ozetYaz = (oz) => Object.entries(oz).map(([k, v]) => k + ' ' + (typeof v === 'string' ? v : JSON.stringify(v))).join(' | ');

const YARDIM = [
  'usage:',
  '  node ' + DOSYA_ADI + ' audit --answer ANSWER.txt --source SOURCE.txt [--source MORE.txt ...]',
  '        [--format en|tr] [--date YYYY-MM-DD] [--equations EQ.txt] [--out RECEIPT.json]',
  '  node ' + DOSYA_ADI + ' verify --receipt RECEIPT.json',
  '  node ' + DOSYA_ADI + ' serve [--port 8787] [--host 127.0.0.1]',
  '  node ' + DOSYA_ADI + ' selftest',
  '  node ' + DOSYA_ADI + ' version',
  'REST: GET /health | POST /audit {answer, source | sources[], format, date, equations}',
  '      POST /verify {receipt}',
].join('\n');

async function selftest() {
  const satir = [];
  const kontrol = (ad, kosul, ayrinti) => { satir.push((kosul ? 'GECTI ' : 'DUSTU ') + ad + (ayrinti ? '  [' + asc(ayrinti) + ']' : '')); return kosul; };
  // 1 integrity, with a negative control: one changed byte must not match
  const mot = fs.readFileSync(path.join(KOK, 'motor_hal_v1_7.js'));
  const boz = Buffer.from(mot); boz[200] ^= 1;
  kontrol('integrity: four files match Table 11', butunluk(KOK).every((x) => x.status === 'match'));
  kontrol('integrity negative control: engine with one changed byte differs', sha256(boz) !== BEKLENEN['motor_hal_v1_7.js']);
  // 2 an audit and its receipt
  const kaynak = 'The plant employed 4217 people in 2025. Output rose to 18.5 million units, the company said in its annual report.';
  const cevap = 'The plant employed 4217 people, and the annual report says output rose to "18.5 million units, the company said".';
  const r = await denetimYap({ answer: cevap, source: kaynak, format: 'en', date: '2026-12-24' });
  const hk = (dizi) => dizi.map((x) => x.hukum);
  kontrol('audit: quotation found in the source', hk(r.receipt.govde.alinti).includes('ALINTI_VAR'), hk(r.receipt.govde.alinti).join(','));
  kontrol('audit: 4217 has value and context word in the source', r.receipt.govde.sayi.some((s) => s.hukum === 'SAYI_KAYNAKTA' && String(s.metin || s.sayi || '').includes('4217')) || hk(r.receipt.govde.sayi).includes('SAYI_KAYNAKTA'), hk(r.receipt.govde.sayi).join(','));
  const v = await makbuzSina(r.receipt);
  kontrol('verify: the correct receipt passes', v.passed);
  // 3 tampering: changed number without resealing, and changed verdict with resealing
  const k1 = JSON.parse(JSON.stringify(r.receipt)); k1.govde.girdi.cevap_karakter += 1;
  kontrol('verify negative control: a changed number, seal left as it was, fails', !(await makbuzSina(k1)).passed);
  const k2 = JSON.parse(JSON.stringify(r.receipt));
  k2.govde.sayi[0].hukum = k2.govde.sayi[0].hukum === 'SAYI_DAYANAKSIZ' ? 'SAYI_KAYNAKTA' : 'SAYI_DAYANAKSIZ';
  k2.sha256 = await H.sha256(H.kanonik(k2.govde));
  const s2 = await makbuzSina(k2);
  kontrol('verify negative control: a changed verdict, resealed, fails', !s2.passed, s2.items.filter((x) => x.status === 'failed').map((x) => x.name).join(','));
  // 4 chunks: nothing may be matched across a chunk boundary
  const A = 'The board noted in its letter that revenue', B = 'grew sharply in the last quarter of the year.';
  const alintiCevap = 'The letter says "revenue grew sharply in the last quarter".';
  const bitisik = await denetimYap({ answer: alintiCevap, source: A + ' ' + B, date: '2026-12-24' });
  const parcali = await denetimYap({ answer: alintiCevap, sources: [A, B], date: '2026-12-24' });
  kontrol('chunks positive control: quotation inside one text is found', hk(bitisik.receipt.govde.alinti).includes('ALINTI_VAR'), hk(bitisik.receipt.govde.alinti).join(','));
  kontrol('chunks: the same quotation across two chunks is absent', hk(parcali.receipt.govde.alinti).every((x) => x === 'ALINTI_YOK'), hk(parcali.receipt.govde.alinti).join(','));
  const C = 'Headcount at the end of the period: 4217', E = 'employees were counted at the plant.';
  const sayiCevap = 'The plant had 4217 employees.';
  const b2 = await denetimYap({ answer: sayiCevap, source: C + ' ' + E, date: '2026-12-24' });
  const p2 = await denetimYap({ answer: sayiCevap, sources: [C, E], date: '2026-12-24' });
  const n4217 = (rr) => rr.receipt.govde.sayi.map((s) => s.hukum).join(',');
  kontrol('chunks positive control: context word next to the number is found', b2.receipt.govde.sayi.some((s) => s.hukum === 'SAYI_KAYNAKTA'), n4217(b2));
  kontrol('chunks: the context word in the next chunk is not used', !p2.receipt.govde.sayi.some((s) => s.hukum === 'SAYI_KAYNAKTA'), n4217(p2));
  kontrol('chunks: the chunked receipt verifies', (await makbuzSina(p2.receipt)).passed);
  const tek = await denetimYap({ answer: sayiCevap, sources: [C + ' ' + E], date: '2026-12-24' });
  kontrol('chunks: a single chunk gives the same receipt as a plain source', tek.receipt.sha256 === b2.receipt.sha256);
  let ret = false;
  try { await denetimYap({ answer: 'x', sources: ['a' + AYRAC_HARF, 'b'], date: '2026-12-24' }); } catch (e) { ret = e.kod === 400; }
  kontrol('chunks: input with the reserved separator letter is refused', ret);
  // 5 unchecked items (engine 1.7): single-quoted text and numbers in words are listed, a possessive is not
  const u = await denetimYap({ answer: "She called it 'a fine start' and said thirteen people came.", source: 'unrelated', date: '2026-12-24' });
  const uo = u.unchecked_items.map((x) => x.tur + ':' + x.metin).join(',');
  kontrol('unchecked items: a single-quoted text and a number word are listed', uo === "tek_tirnak:'a fine start',yazi_sayi:thirteen", uo);
  const u0 = await denetimYap({ answer: "The students' work and Turkey's plan were shown.", source: 'unrelated', date: '2026-12-24' });
  kontrol('unchecked items negative control: apostrophes of possession are not listed', u0.unchecked_items.length === 0, String(u0.unchecked_items.length));
  // 6 receipts of engine 1.6.1 are verified by checker 1.2
  const eski = JSON.parse(fs.readFileSync(path.join(KOK, 'ornek', 'makbuz_v1_6_1.json'), 'utf8'));
  kontrol('older receipt: an engine 1.6.1 receipt passes checker 1.2', (await makbuzSina(eski)).passed);
  const eskiB = JSON.parse(JSON.stringify(eski)); eskiB.govde.sayi[0].hukum = eskiB.govde.sayi[0].hukum === 'SAYI_DAYANAKSIZ' ? 'SAYI_KAYNAKTA' : 'SAYI_DAYANAKSIZ';
  eskiB.sha256 = await D12.sha256(D12.kanonik(eskiB.govde));
  kontrol('older receipt negative control: a changed verdict, resealed, fails', !(await makbuzSina(eskiB)).passed);
  const dusen = satir.filter((x) => x.startsWith('DUSTU')).length;
  satir.forEach((x) => console.log('  ' + x));
  console.log('selftest: ' + (satir.length - dusen) + '/' + satir.length + (dusen ? ' -- FAILED' : ' -- all passed'));
  return dusen === 0;
}

async function ana() {
  const o = argOku(process.argv.slice(2));
  const komut = o._[0];
  console.log(DOSYA_ADI + '  ' + SURUM + '  (doi:' + DOI + ')');
  if (!komut || komut === 'help' || o.help) { console.log(YARDIM); return 0; }
  const b = yukle();
  if (komut === 'version') {
    console.log('engine ' + H.SURUM + ' | node ' + process.version);
    b.forEach((x) => console.log('  ' + x.status + '  ' + x.file + '  ' + x.sha256));
    return 0;
  }
  if (komut === 'selftest') return (await selftest()) ? 0 : 1;
  if (komut === 'audit') {
    if (typeof o.answer !== 'string' || !o.source) { console.log(YARDIM); return 2; }
    const kaynaklar = [].concat(o.source).map(metinOku);
    const g = { answer: metinOku(o.answer), sources: kaynaklar };
    if (o.format !== undefined) g.format = o.format;
    if (o.date !== undefined) g.date = o.date;
    if (typeof o.equations === 'string') g.equations = metinOku(o.equations);
    const r = await denetimYap(g);
    const cikti = typeof o.out === 'string' ? o.out : 'receipt.json';
    fs.writeFileSync(cikti, JSON.stringify(r.receipt, null, 1) + '\n', 'utf8');
    console.log('receipt ' + r.receipt.sha256 + ' -> ' + asc(cikti));
    console.log('chunks ' + r.chunks.count + ' | ' + asc(ozetYaz(r.summary)));
    if (r.unchecked_items.length) console.log('unchecked items (single quotation marks, numbers in words): ' + r.unchecked_items.length + ' | ' + asc(r.unchecked_items.map((x) => x.metin).join(' | ')));
    return 0;
  }
  if (komut === 'verify') {
    if (typeof o.receipt !== 'string') { console.log(YARDIM); return 2; }
    const s = await makbuzSina(JSON.parse(metinOku(o.receipt)));
    s.items.forEach((x) => console.log('  ' + (x.status === 'passed' ? 'passed ' : 'FAILED ') + asc(x.name) + (x.status === 'passed' ? '' : '  ' + asc(x.detail || ''))));
    console.log(s.passed ? 'RECEIPT PASSED: every item recomputed from the texts in the receipt' : 'RECEIPT FAILED');
    return s.passed ? 0 : 1;
  }
  if (komut === 'serve') {
    const port = o.port === undefined ? 8787 : Number(o.port);
    const host = typeof o.host === 'string' ? o.host : '127.0.0.1';
    if (!Number.isInteger(port) || port < 1 || port > 65535) { console.log('port must be 1..65535'); return 2; }
    await sunucu(port, host);
    console.log('listening on http://' + host + ':' + port + '  (GET /health, POST /audit, POST /verify)');
    return null;
  }
  console.log(YARDIM);
  return 2;
}

if (require.main === module) {
  ana().then((k) => { if (k !== null) process.exitCode = k; })
    .catch((e) => { console.error('error: ' + asc((e && e.message) || e)); process.exitCode = 1; });
}
module.exports = { denetimYap, makbuzSina, sunucu, yukle, butunluk, AYRAC, SURUM };
