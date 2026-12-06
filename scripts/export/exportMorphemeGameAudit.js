const fs = require('fs');
const path = require('path');
const Module = require('module');
const { pathToFileURL } = require('url');

// Node 24 Module.registerHooks ile "@/..." alias'larını yönlendir
// MorphemeGameFable.jsx JSX içerdiği için stub olarak sadece DEFAULT_QUESTIONS sağla
Module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      let target = path.resolve(__dirname, '../../frontend/src', specifier.slice(2));
      if (!fs.existsSync(target) && fs.existsSync(target + '.js')) {
        target += '.js';
      } else if (!fs.existsSync(target) && fs.existsSync(target + '.jsx')) {
        target += '.jsx';
      }
      return nextResolve(pathToFileURL(target).href, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith('MorphemeGameFable.jsx')) {
      return {
        format: 'module',
        shortCircuit: true,
        source: 'export const DEFAULT_QUESTIONS = [];'
      };
    }
    return nextLoad(url, context);
  }
});

// Oyunun kendi fonksiyonlarını doğrudan import et
const { getAllTerms } = require('../../frontend/src/data/medicalTerms.js');
const {
  parseTermToMorphemes,
  getTermMorphemes,
  getPrimaryLatinTerm,
  normalizeLatinStem,
} = require('../../frontend/src/utils/morphemeAdapter.js');
const { parseRootsToMorphemes } = require('../../frontend/src/utils/termHelper.js');

const EXTRA_STEMS = {
  pars: 'part',
  partis: 'part',
  minus: 'minor',
  minoris: 'minor',
  majus: 'major',
  majoris: 'major',
  sinuum: 'sin',
  sinus: 'sin',
  os: 'os',
  ossis: 'os',
  ossa: 'os',
  ossium: 'os',
};

function getStem(w) {
  const clean = (w || '').toLowerCase().replace(/^[^\w\u00C0-\u017F]+|[^\w\u00C0-\u017F]+$/g, '');
  if (!clean) return '';
  if (EXTRA_STEMS[clean]) return EXTRA_STEMS[clean];
  return normalizeLatinStem(clean);
}

function csvRow(fields) {
  return fields
    .map((val) => {
      const str = val === null || val === undefined ? '' : String(val);
      const singleLine = str.replace(/\r?\n/g, ' ');
      return `"${singleLine.replace(/"/g, '""')}"`;
    })
    .join(';');
}

function main() {
  const allTerms = getAllTerms();

  // Tüm terimlerdeki tekil kelimelerin haritası (TAM_KELIME tespiti için: word -> Set<termId>)
  const wordToTermIds = new Map();
  allTerms.forEach((t) => {
    const prim = getPrimaryLatinTerm(t.term || '').toLowerCase().trim();
    if (!prim) return;
    const words = prim
      .split(/\s+/)
      .map((w) => w.replace(/^[^\w\u00C0-\u017F]+|[^\w\u00C0-\u017F]+$/g, ''))
      .filter(Boolean);
    words.forEach((w) => {
      if (!wordToTermIds.has(w)) wordToTermIds.set(w, new Set());
      wordToTermIds.get(w).add(t.id);
    });
  });

  // Oyuna giren terimler: parseTermToMorphemes(term) !== null (yani >= 2 parça)
  // Ayrıca elenen 1 parçalı terimleri de istatistik olarak raporlamak için ayırıyoruz
  const inGameTerms = allTerms.filter((t) => parseTermToMorphemes(t) !== null);
  const excludedSinglePartTerms = allTerms.filter((t) => {
    const m = getTermMorphemes(t);
    return m.length === 1;
  });

  const flagCounts = {
    BIREBIR_YOK: 0,
    TAM_KELIME: 0,
    HEPSI_KOK: 0,
    TEK_PARCA: 0,
    ANLAM_YOK: 0,
    TIP_YOK: 0,
    KAPSAMA_EKSIK: 0,
  };

  const flagExamples = {
    BIREBIR_YOK: [],
    TAM_KELIME: [],
    HEPSI_KOK: [],
    TEK_PARCA: [],
    ANLAM_YOK: [],
    TIP_YOK: [],
    KAPSAMA_EKSIK: [],
  };

  let zeroFlagCount = 0;
  let zeroFlagWithoutTipYokCount = 0;

  const header = [
    'id',
    'term',
    'category',
    'roots',
    'parca_sayisi',
    'parcalar',
    'on_ek_var',
    'son_ek_var',
    'birebir_yok',
    'kapsanmayan',
    'bayraklar',
  ];

  const csvLines = [csvRow(header)];

  inGameTerms.forEach((term) => {
    const gameParts = parseTermToMorphemes(term); // Oyunun kendi parça çıkarma fonksiyonu
    const rawParsed = parseRootsToMorphemes(term.roots); // Ham roots ayrıştırması (morphemeType ve ham meaning kontrolü için)
    const primTerm = getPrimaryLatinTerm(term.term || '');
    const termLower = primTerm.toLowerCase();
    const categoryVal = term.subcategory || term.category || '';

    const parcaSayisi = gameParts.length;

    // parcalar (metin|tür|anlam, " / " ile ayrılmış)
    // Ham anlam boşsa getTermMorphemes rawText'i anlam olarak kopyaladığı için gerçek anlamı (rawParsed[i].meaning) gösteriyoruz
    const parcalarStr = gameParts
      .map((gp, i) => {
        const rawMeaning = rawParsed[i]?.meaning ?? '';
        const displayMeaning = rawMeaning.trim() ? (gp.meaning?.tr || rawMeaning) : '';
        return `${gp.text}|${gp.partType || ''}|${displayMeaning}`;
      })
      .join(' / ');

    const onEkVar = gameParts.some((p) => p.partType === 'prefix');
    const sonEkVar = gameParts.some((p) => p.partType === 'suffix');

    // 1. BIREBIR_YOK: parça terimde aynen geçmiyor (büyük/küçük harf duyarsız; baş/son tireler temizlenerek)
    const birebirYokList = [];
    gameParts.forEach((p) => {
      const cleanPart = (p.text || '').toLowerCase().replace(/^-+|-+$/g, '').trim();
      if (cleanPart && !termLower.includes(cleanPart)) {
        birebirYokList.push(p.text);
      }
    });

    // 2. TAM_KELIME: parça boşluk içeriyor ya da başka bir terimin tam kelimesi (ör. "os palatinum", "occipitalis")
    const hasTamKelime = gameParts.some((p) => {
      const raw = (p.text || '').trim();
      if (raw.startsWith('-') || raw.endsWith('-')) return false;
      const lower = raw.toLowerCase();
      if (/\s/.test(lower)) return true;
      const matchingTermIds = wordToTermIds.get(lower);
      if (matchingTermIds) {
        // Başka bir terimin tam kelimesi (veya birden çok terimde geçen tam kelime)
        if (matchingTermIds.size > 1 || !matchingTermIds.has(term.id)) return true;
      }
      return false;
    });

    // 3. HEPSI_KOK: ön ek ve son ek yok, bütün parçalar kök
    const isHepsiKok = !onEkVar && !sonEkVar && gameParts.every((p) => p.partType === 'root');

    // 4. TEK_PARCA: oyunda kurulacak tek parça var
    const isTekParca = parcaSayisi === 1;

    // 5. ANLAM_YOK: parçanın anlamı boş
    const hasAnlamYok = rawParsed.some((rp) => !rp.meaning || !rp.meaning.trim());

    // 6. TIP_YOK: parçanın türü kütüphaneden (parseRootsToMorphemes -> morphemeType) belirlenemiyor (getTermMorphemes fallback ile 'root' atıyor)
    const hasTipYok = rawParsed.some((rp) => !rp.morphemeType);

    // 7. KAPSAMA_EKSIK & kapsanmayan: parçaların karşılamadığı terim harfleri/kelimeleri
    const partSubWords = [];
    const partStems = [];
    gameParts.forEach((p) => {
      const clean = (p.text || '').toLowerCase().replace(/^-+|-+$/g, '').trim();
      if (!clean) return;
      clean.split(/[\s/-]+/).filter(Boolean).forEach((sw) => {
        partSubWords.push(sw);
        const st = getStem(sw);
        if (st) partStems.push(st);
        if (sw.length >= 4) partStems.push(sw.slice(0, 4));
      });
    });

    const termWords = primTerm.split(/\s+/).filter(Boolean);
    const completelyUncoveredWords = [];
    const uncoveredDisplayParts = [];
    let totalAlphaChars = 0;
    let stemCoveredChars = 0;

    termWords.forEach((tw) => {
      const cleanTw = tw.replace(/^[^\w\u00C0-\u017F]+|[^\w\u00C0-\u017F]+$/g, '');
      const lowerTw = cleanTw.toLowerCase();
      if (!lowerTw) return;
      totalAlphaChars += lowerTw.length;

      const covLit = new Array(lowerTw.length).fill(false);
      const covStem = new Array(lowerTw.length).fill(false);

      partSubWords.forEach((psw) => {
        let idx = lowerTw.indexOf(psw);
        while (idx !== -1) {
          for (let k = idx; k < idx + psw.length; k++) {
            covLit[k] = true;
            covStem[k] = true;
          }
          idx = lowerTw.indexOf(psw, idx + 1);
        }
      });

      const twStem = getStem(lowerTw);
      partStems.forEach((pst) => {
        if (pst.length >= 2) {
          let idx = lowerTw.indexOf(pst);
          while (idx !== -1) {
            for (let k = idx; k < idx + pst.length; k++) covStem[k] = true;
            idx = lowerTw.indexOf(pst, idx + 1);
          }
        }
        if (twStem && pst.length >= 2 && (twStem === pst || twStem.includes(pst) || pst.includes(twStem))) {
          const len = Math.min(lowerTw.length, Math.max(twStem.length, pst.length));
          for (let k = 0; k < len; k++) covStem[k] = true;
        }
      });

      const stemCount = covStem.filter(Boolean).length;
      const litCount = covLit.filter(Boolean).length;
      stemCoveredChars += stemCount;

      if (stemCount === 0) {
        completelyUncoveredWords.push(cleanTw);
        uncoveredDisplayParts.push(cleanTw);
      } else if (litCount < lowerTw.length) {
        let buf = '';
        for (let k = 0; k < lowerTw.length; k++) {
          if (!covLit[k]) buf += cleanTw[k];
          else if (buf) {
            uncoveredDisplayParts.push(buf);
            buf = '';
          }
        }
        if (buf) uncoveredDisplayParts.push(buf);
      }
    });

    const isKapsamaEksik =
      completelyUncoveredWords.length > 0 ||
      (totalAlphaChars > 0 && stemCoveredChars / totalAlphaChars < 0.7);

    const flags = [];
    if (birebirYokList.length > 0) flags.push('BIREBIR_YOK');
    if (hasTamKelime) flags.push('TAM_KELIME');
    if (isHepsiKok) flags.push('HEPSI_KOK');
    if (isTekParca) flags.push('TEK_PARCA');
    if (hasAnlamYok) flags.push('ANLAM_YOK');
    if (hasTipYok) flags.push('TIP_YOK');
    if (isKapsamaEksik) flags.push('KAPSAMA_EKSIK');

    if (flags.length === 0) zeroFlagCount++;
    if (flags.filter((f) => f !== 'TIP_YOK').length === 0) zeroFlagWithoutTipYokCount++;

    const rowData = {
      id: term.id,
      term: term.term,
      category: categoryVal,
      roots: term.roots || '',
      parca_sayisi: parcaSayisi,
      parcalar: parcalarStr,
      on_ek_var: onEkVar ? 'EVET' : 'HAYIR',
      son_ek_var: sonEkVar ? 'EVET' : 'HAYIR',
      birebir_yok: birebirYokList.join(', '),
      kapsanmayan: uncoveredDisplayParts.join(', '),
      bayraklar: flags.join(', '),
    };

    flags.forEach((f) => {
      flagCounts[f]++;
      if (flagExamples[f].length < 5) {
        flagExamples[f].push(rowData);
      }
    });

    csvLines.push(
      csvRow([
        rowData.id,
        rowData.term,
        rowData.category,
        rowData.roots,
        rowData.parca_sayisi,
        rowData.parcalar,
        rowData.on_ek_var,
        rowData.son_ek_var,
        rowData.birebir_yok,
        rowData.kapsanmayan,
        rowData.bayraklar,
      ])
    );
  });

  // Tek parçalı olduğu için parseTermToMorphemes tarafından elenen 72 terimden 5 örnek
  const excludedTekParcaExamples = excludedSinglePartTerms.slice(0, 5).map((t) => {
    const gp = getTermMorphemes(t);
    return {
      id: t.id,
      term: t.term,
      category: t.subcategory || t.category || '',
      roots: t.roots,
      parca_sayisi: gp.length,
      parcalar: gp.map((p) => `${p.text}|${p.partType}|${p.meaning?.tr || ''}`).join(' / '),
    };
  });

  const outDir = path.resolve(__dirname, '../../data_archive/exports');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'morfem_yapici_denetim.csv');
  fs.writeFileSync(outPath, '\uFEFF' + csvLines.join('\n') + '\n', 'utf8');

  console.log(
    JSON.stringify(
      {
        totalTermsInBundle: allTerms.length,
        inGameTermsCount: inGameTerms.length,
        excludedSinglePartCount: excludedSinglePartTerms.length,
        flagCounts,
        zeroFlagCount,
        zeroFlagWithoutTipYokCount,
        flagExamples,
        excludedTekParcaExamples,
      },
      null,
      2
    )
  );
}

main();
