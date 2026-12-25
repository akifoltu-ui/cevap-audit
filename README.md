# Cevap Denetçisi / Answer Auditor — command line and offline REST API (v1.1)

Checks an AI answer against its source with exact rational arithmetic and seals every verdict in a
receipt (canonical JSON, SHA-256). A separately written checker rebuilds every verdict from the texts
inside the receipt. No model calls, no network at run time: texts stay on your machine.

Method note and reference package: version 2 holds the file hashes below in its Table 11
(all versions: doi:10.5281/zenodo.25607910).
Live page: https://www.mehmetakifoltulu.com/cevap/

## What green means

A quotation in double quotation marks is green when the normalised quotation occurs in the normalised
source. A number written in digits is green when the source holds a number of the same value and unit
and the stem of a word beside it in the answer occurs within 60 code points of it there; the word after
the number is tried first, then the word before; for whole numbers from 0 to 10 only the word after is
used (the word before when there is no word after), within 30 code points. Partial support is yellow with a chance bound; red means the source
gives no support. Text in single quotation marks and numbers written in words are listed in the receipt
as unchecked items. Sentence-level meaning is read by opening the position recorded in the receipt.

## Files

| File | SHA-256 |
|---|---|
| motor_hal_v1_7.js (engine) | 21f2aa02bc3d2d3554471bac386d26fde4031c2f0a7174ed0ae5933ae8cddc95 |
| denetci_hal_v1_3.js (checker) | 11b046335e9dfea16de0635f5b6972111b0d3cc52f1f306779b7fbc1d1ef267e |
| denetci_hal_v1_2.js (checker for receipts of engine 1.6.1) | 19214ec495da18ddf974b5a09ba5fed63995bcabd495572bc396816a5e316765 |
| veri_hal_v1.js (generator targets) | 25a9f69193125bdaf961a2317b90b89970c7abaae0b8055bc19613e10548cd34 |

These are the values of Table 11 of version 2 of the method note. `cevap_audit_v1_1.js` refuses to
start if any file differs. Receipts of engine 1.6.1 (version 1.0 of this package) are verified with
checker 1.2. `cevap_audit_v1_0.js` and `motor_hal_v1_6_1.js` are version 1.0, kept for the record.

## Command line (Node.js 18 or later, no installation)

```
node cevap_audit_v1_1.js selftest
node cevap_audit_v1_1.js audit --answer ornek/cevap.txt --source ornek/kaynak_1.txt --source ornek/kaynak_2.txt --out makbuz.json
node cevap_audit_v1_1.js verify --receipt makbuz.json
node cevap_audit_v1_1.js serve --port 8787
```

Options of `audit`: `--format en` (1,234.5, default) or `--format tr` (1.234,5), `--date YYYY-MM-DD`
(the date written into the receipt), `--equations FILE` (linear data and claims).

## REST API

```
GET  /health
POST /audit   {"answer": "...", "sources": ["chunk 1", "chunk 2"], "format": "en", "date": "2026-12-24"}
POST /verify  {"receipt": { ...the receipt returned by /audit... }}
```

`/audit` accepts either `source` (one text) or `sources` (a list of retrieved chunks), and returns the
receipt, the counts and `unchecked_items`. Chunks are joined with a separator of 64 copies of U+A66E
between line breaks: longer than the 60-point context window and kept by case folding, so neither a
quotation nor a context word is matched across two chunks. Inputs that contain U+A66E are refused.

## Docker

```
docker build -t cevap-audit:1.1 .
docker run --rm -p 8787:8787 cevap-audit:1.1
```

The image runs the self-test while it is built.

## Measured (24 December 2026)

- Self-test: 18 of 18 checks passed, including 5 negative controls (one changed byte in the engine;
  a changed number without resealing; a changed verdict with resealing; apostrophes of possession
  that must stay off the list of unchecked items; a changed verdict in a resealed receipt of engine
  1.6.1). With one changed byte in the engine file the program stops before any audit.
- The 2700 answers of the RAGTruth test split, one source each: 2700 of 2700 receipts are byte for byte
  those of the record of version 2 of the method note, and the checker accepted 2700 of 2700.
- The same answers with each source cut at line breaks and sentence ends into chunks (2700 answers
  with at least two chunks): the checker accepted 2700 of 2700; of 6260 items, 129 moved to a lower class
  and 0 to a higher one: 114 numbers from green to yellow (context word in another chunk), 13 quotations
  that run across a cut, and 2 numbers that a cut placed at the start of a line, where "7)" reads as a
  list marker.
- Time per audit in the build environment (one core): median 0.6 ms, 95th percentile 1.4 ms.

## Licence

Noncommercial use is free under PolyForm Noncommercial 1.0.0 (LICENSE, NOTICE).

Commercial use: buy a licence at **https://github.com/sponsors/akifoltu-ui**. It is automatic: the
licence starts with the payment and your GitHub Sponsors receipt is your proof of licence (terms in
COMMERCIAL-LICENSE.md).

Free evaluation: a company may run the package on its own systems and data for 7 days before buying,
once, with no sign-up (terms in COMMERCIAL-LICENSE.md).

Defects: report them as an issue with a receipt that shows them (a short non-confidential example is
enough); COMMERCIAL-LICENSE.md says how they are fixed or refunded.

| Tier | Price | Rights |
|---|---|---|
| Pro Commercial | USD 79, one-time | one company, up to 5 users, perpetual for the engine version current at payment (now 1.7.x) |
| Company / OEM | USD 199 per month | any number of users and servers, embedding in your products, new releases while active |
| Enterprise / OEM | USD 2,400, one-time | the Company / OEM rights for 12 months |

---

## Türkçe özet

Yapay zekâ cevabını kaynağına karşı tam kesirli aritmetikle denetler ve her hükmü makbuza mühürler;
ayrı yazılmış denetçi her hükmü makbuzdaki metinlerden yeniden kurar. Model çağrısı ve ağ yok.
Sürüm 1.1 motor 1.7 ile çalışır: rakamla yazılmış bir sayı, cevapta yanındaki sözcüklerden biri
(önce sonraki, sonra önceki) kaynakta da o değerin 60 kod noktası yakınında geçerse yeşildir; 0 ile
10 arasındaki tam sayılarda yalnız sonraki sözcük (o yoksa önceki) 30 kod noktası içinde denenir. Tek tırnak içindeki metinler ve yazıyla yazılmış sayılar
makbuzda denetlenmeyen öğe olarak listelenir. Motor 1.6.1 makbuzları denetçi 1.2 ile denetlenir.
Komutlar ve API yukarıda. Ticari lisans GitHub Sponsors'tan anında alınır; makbuz lisansın kendisidir.
Şirketler satın almadan önce paketi kendi sistemlerinde ve kendi verisiyle 7 gün ücretsiz
deneyebilir (bir kez, kayıt yok; koşullar COMMERCIAL-LICENSE.md'de).
Kusurlar depoda issue olarak, kusuru gösteren bir makbuzla bildirilir (gizli olmayan kısa bir örnek
yeter); düzeltme ya da iade kuralı COMMERCIAL-LICENSE.md'de.
