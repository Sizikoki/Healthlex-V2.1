const fs = require('fs');
const path = require('path');
const Module = require('module');
const { pathToFileURL } = require('url');
const admin = require('firebase-admin');

// Node 24 Module.registerHooks ile "@/..." alias'larını doğrudan frontend/src altına yönlendir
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
  }
});

// Sitenin kendi kaynak dosyalarını doğrudan import et
const { getAllTerms } = require('../../frontend/src/data/medicalTerms.js');
const { buildTermGroups } = require('../../frontend/src/data/groupOrder.js');
const { getTermSlug, parseRootsToMorphemes, getRelatedTerms } = require('../../frontend/src/utils/termHelper.js');
const { getAllMorphemes } = require('../../frontend/src/utils/morphemeHelper.js');
const { translations } = require('../../frontend/src/i18n/translations.js');

// Study.jsx içindeki CATEGORIES dizisi ("all" hariç)
const CATEGORIES = [
  { id: 'all', key: 'allCategories', name: 'Tüm Terimler', nameEn: 'All Terms' },
  { id: 'skull_bones', key: 'skullBones', name: 'Kafatası Kemikleri', system: 'movement', subcategory: 'skull_bones' },
  { id: 'face_bones', key: 'faceBones', name: 'Yüz Kemikleri', system: 'movement', subcategory: 'face_bones' },
  { id: 'trunk_bones', key: 'trunkBones', name: 'Gövde Kemikleri', system: 'movement', subcategory: 'trunk_bones' },
  { id: 'upper_extremity_bones', key: 'upperExtremityBones', name: 'Üst Ekstremite Kemikleri', system: 'movement', subcategory: 'upper_extremity_bones' },
  { id: 'upper_extremity_joints', key: 'upperExtremityJoints', name: 'Üst Ekstremite Eklemleri', system: 'movement', subcategory: 'upper_extremity_joints' },
  { id: 'lower_extremity_bones', key: 'lowerExtremityBones', name: 'Alt Ekstremite Kemikleri', system: 'movement', subcategory: 'lower_extremity_bones' },
  { id: 'lower_extremity_joints', key: 'lowerExtremityJoints', name: 'Alt Ekstremite Eklemleri', system: 'movement', subcategory: 'lower_extremity_joints' },
  { id: 'spine_joints', key: 'spineJoints', name: 'Omurga Eklemleri', system: 'movement', subcategory: 'spine_joints' },
  { id: 'head_and_neck_joints', key: 'headAndNeckJoints', name: 'Kafa ve Boyun Eklemleri', system: 'movement', subcategory: 'head_and_neck_joints' },
  { id: 'head_and_neck_muscles', key: 'headAndNeckMuscles', name: 'Baş ve Boyun Kasları', system: 'movement', subcategory: 'head_and_neck_muscles' },
  { id: 'trunk_muscles', key: 'trunkMuscles', name: 'Gövde Kasları', system: 'movement', subcategory: 'trunk_muscles' },
  { id: 'upper_extremity_muscles', key: 'upperExtremityMuscles', name: 'Üst Ekstremite Kasları', system: 'movement', subcategory: 'upper_extremity_muscles' },
  { id: 'muscle_structures', key: 'muscleStructures', name: 'Kas ve Kasla İlişkili Yapılar', system: 'movement', subcategory: 'muscle_structures' },
  { id: 'bone_structures', key: 'boneStructures', name: 'Kemik / İskelet Yapıları', system: 'movement', subcategory: 'bone_structures' },
  { id: 'movement_terms', key: 'movementTerms', name: 'Hareket Terimleri', category: 'movement_terms' },
  { id: 'anatomic_direction', key: 'anatomicDirection', name: 'Anatomik Yön Terimleri', system: 'movement', subcategory: 'anatomic_direction' },
];

function csvRow(fields) {
  return fields
    .map(val => {
      const str = val === null || val === undefined ? '' : String(val);
      const singleLine = str.replace(/\r?\n/g, ' ');
      return `"${singleLine.replace(/"/g, '""')}"`;
    })
    .join(';');
}

function normalizeAsciiLower(str) {
  return (str || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');
}

async function fetchFirestoreTerms() {
  const serviceAccountPath = path.resolve(__dirname, '../../data_archive/serviceAccountKey.json');
  const serviceAccount = require(serviceAccountPath);
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
  }
  const db = admin.firestore();
  const snapshot = await db.collection('terms').get();
  const map = new Map();
  snapshot.forEach(doc => {
    const data = doc.data();
    const idKey = data.id !== undefined ? Number(data.id) : Number(doc.id);
    map.set(idKey, { docId: doc.id, ...data });
  });
  return { totalDocs: snapshot.size, map };
}

async function main() {
  const allTerms = getAllTerms();
  const allMorphemes = getAllMorphemes();
  const { totalDocs: fsTotalCount, map: fsTermsMap } = await fetchFirestoreTerms();

  // Mükerrer terim kontrolü (büyük/küçük harf duyarsız)
  const termNameCounts = new Map();
  allTerms.forEach(t => {
    const key = (t.term || '').trim().toLocaleLowerCase('tr-TR');
    if (key) {
      termNameCounts.set(key, (termNameCounts.get(key) || 0) + 1);
    }
  });

  // Satır sırası: CATEGORIES sırası -> buildTermGroups grup sırası -> grup içindeki terim sırası
  const orderedRows = [];
  const assignedTermIds = new Set();
  const categoryStats = [];

  const studyCategories = CATEGORIES.filter(c => c.id !== 'all');
  for (const cat of studyCategories) {
    const trCategoryName = (translations?.tr && translations.tr[cat.key]) ? translations.tr[cat.key] : cat.name;
    const catTerms = allTerms.filter(t => {
      if (cat.category) return t.category === cat.category;
      if (cat.subcategory) return t.subcategory === cat.subcategory;
      return false;
    });

    categoryStats.push({ id: cat.id, name: trCategoryName, count: catTerms.length });

    const groups = buildTermGroups(catTerms, cat.id, 'Diğer Yapılar');
    if (groups && groups.length > 0) {
      for (const grp of groups) {
        for (const term of grp.terms) {
          assignedTermIds.add(term.id);
          orderedRows.push({
            categoryName: trCategoryName,
            categoryKey: cat.id,
            groupName: grp.name || 'Diğer Yapılar',
            term
          });
        }
      }
    } else {
      for (const term of catTerms) {
        assignedTermIds.add(term.id);
        orderedRows.push({
          categoryName: trCategoryName,
          categoryKey: cat.id,
          groupName: (term.group && term.group.trim()) ? term.group.trim() : 'Diğer Yapılar',
          term
        });
      }
    }
  }

  // Hiçbir kategoriye düşmeyen terimler varsa en sona "KATEGORİSİZ" olarak ekle
  const uncategorizedTerms = allTerms.filter(t => !assignedTermIds.has(t.id));
  if (uncategorizedTerms.length > 0) {
    categoryStats.push({ id: 'KATEGORİSİZ', name: 'KATEGORİSİZ', count: uncategorizedTerms.length });
    for (const term of uncategorizedTerms) {
      orderedRows.push({
        categoryName: 'KATEGORİSİZ',
        categoryKey: 'KATEGORİSİZ',
        groupName: (term.group && term.group.trim()) ? term.group.trim() : 'Diğer Yapılar',
        term
      });
    }
  }

  // Morfem başına bağlı terim sayısı sayacı
  const morphemeTermMatchSet = new Map();
  allMorphemes.forEach(m => morphemeTermMatchSet.set(m.id, new Set()));

  // Uyarı sayaçları
  const warningCounts = {
    TEK_PARCA: 0,
    TERIMDE_YOK: 0,
    KAPSAMA_EKSIK: 0,
    KUTUPHANEDE_YOK: 0,
    ANLAM_YOK: 0,
    ROOTS_BOS: 0,
    TUR_SUPHELI: 0,
    AMERIKAN_YAZIM: 0,
    MUKERRER: 0,
    BUYUK_HARF: 0
  };

  const TYPE_LABELS = {
    prefix: 'ön ek',
    root: 'kök',
    suffix: 'son ek'
  };

  let fsBothCount = 0;
  const onlyInLocalIds = [];
  let fieldDiffTermCount = 0;
  const fieldDiffCountsByName = { term: 0, english: 0, turkishDefinition: 0, roots: 0, subcategory: 0, group: 0 };

  const csvLines = [];
  const header = [
    'SiraNo', 'Kategori', 'KategoriAnahtari', 'Grup', 'ID', 'URL', 'Terim',
    'English', 'TurkishShort', 'TurkishDefinition', 'EnglishDefinition',
    'Roots', 'MorfemAnalizi', 'ParcaSayisi', 'KutuphaneEslesmeleri',
    'EslesmeyenParcalar', 'IliskiliYapilar', 'IliskiliSecimNedeni',
    'System', 'Subcategory', 'FirestoreFarki', 'Uyarilar'
  ];
  csvLines.push(csvRow(header));

  orderedRows.forEach((rowObj, idx) => {
    const { categoryName, categoryKey, groupName, term } = rowObj;
    const siraNo = idx + 1;
    const slug = getTermSlug(term.term);
    const url = `https://www.healthlexmed.com/study/${slug}`;
    const english = term.english || term.turkish || '';
    const turkishShort = term.turkishShort || '';
    const turkishDefinition = term.turkishDefinition || term.definition || '';
    const englishDefinition = term.englishDefinition || '';
    const roots = term.roots || '';

    const parsed = parseRootsToMorphemes(roots);
    const parcaSayisi = parsed.length;

    // MorfemAnalizi: "parça [tür] (anlam)" biçiminde, " + " ile birleşik
    const morfemAnalizi = parsed.map(p => {
      const tur = p.morphemeType ? (TYPE_LABELS[p.morphemeType] || 'yok') : 'yok';
      return `${p.root} [${tur}] (${p.meaning || ''})`;
    }).join(' + ');

    // KutuphaneEslesmeleri & EslesmeyenParcalar
    const eslesenler = [];
    const eslesmeyenler = [];
    parsed.forEach(p => {
      if (p.morphemeSlug) {
        eslesenler.push(`${p.root} → /morphemes/${p.morphemeSlug}`);
        const matchedMorph = allMorphemes.find(
          m => m.slug === p.morphemeSlug && m.displayTerm === p.morphemeName && m.type === p.morphemeType
        );
        if (matchedMorph && morphemeTermMatchSet.has(matchedMorph.id)) {
          morphemeTermMatchSet.get(matchedMorph.id).add(term.id);
        }
      } else {
        eslesmeyenler.push(p.root);
      }
    });

    // İlişkili Yapılar
    const related = getRelatedTerms(term, 6);
    const iliskiliYapilar = related.map(r => `${r.id} – ${r.term}`).join(' | ');
    const iliskiliSecimNedeni = related.map(r =>
      (r.subcategory && r.subcategory === term.subcategory) ? 'subcategory' : 'system'
    ).join(' | ');

    // Firestore Farkı
    const fsDoc = fsTermsMap.get(Number(term.id));
    let firestoreFarki = '';
    if (!fsDoc) {
      firestoreFarki = 'FS_YOK';
      onlyInLocalIds.push(term.id);
    } else {
      fsBothCount++;
      const diffs = [];
      const compareFields = ['term', 'english', 'turkishDefinition', 'roots', 'subcategory', 'group'];
      compareFields.forEach(f => {
        const localVal = String(term[f] || '').trim();
        const remoteVal = String(fsDoc[f] || '').trim();
        if (localVal !== remoteVal) {
          diffs.push(f);
          fieldDiffCountsByName[f]++;
        }
      });
      if (diffs.length > 0) {
        fieldDiffTermCount++;
        firestoreFarki = diffs.join(', ');
      }
    }

    // Uyarılar
    const warnings = [];
    const termStr = (term.term || '').trim();
    const termLower = normalizeAsciiLower(termStr);
    const engLower = normalizeAsciiLower(english);
    const termWords = termLower.split(/[\s(),/-]+/).filter(Boolean);

    // 1. ROOTS_BOS
    if (!roots.trim()) {
      warnings.push('ROOTS_BOS');
    }

    // 2. TEK_PARCA: tek parça var ve bu parça terimin bir kelimesinin tamamı
    if (parcaSayisi === 1) {
      const singleClean = normalizeAsciiLower(parsed[0].root).replace(/[-_/;]/g, '').trim();
      if (singleClean && (termWords.includes(singleClean) || singleClean === termLower)) {
        warnings.push('TEK_PARCA');
      }
    }

    // 3. TERIMDE_YOK: parça (tire ve bağlantı ünlüsü atılmış hâliyle) Latince terimde de İngilizce adda da geçmiyor
    if (parcaSayisi > 0) {
      const anyMissingInTermAndEng = parsed.some(p => {
        const candidates = p.root.split(/[/,]/).map(c => normalizeAsciiLower(c).replace(/[-_]/g, '').trim()).filter(Boolean);
        if (candidates.length === 0) return false;
        const matched = candidates.some(cand => {
          const withoutConnVowel = cand.replace(/[oiaeu]+$/, '');
          const stem = withoutConnVowel.length >= 2 ? withoutConnVowel : cand;
          return (
            termLower.includes(cand) ||
            engLower.includes(cand) ||
            termLower.includes(stem) ||
            engLower.includes(stem)
          );
        });
        return !matched;
      });
      if (anyMissingInTermAndEng) {
        warnings.push('TERIMDE_YOK');
      }
    }

    // 4. KAPSAMA_EKSIK: tek kelimelik terimde parçalar terimin harflerinin %70'inden azını karşılıyor
    const isSingleWordTerm = termStr.length > 0 && !/\s/.test(termStr);
    if (isSingleWordTerm && parcaSayisi > 0) {
      const tClean = termLower.replace(/[^a-z]/g, '');
      if (tClean.length > 0) {
        const covered = new Array(tClean.length).fill(false);
        for (const p of parsed) {
          const cands = p.root.split(/[/,]/).map(c => normalizeAsciiLower(c).replace(/[^a-z]/g, '')).filter(Boolean);
          for (const c of cands) {
            const withoutConnVowel = c.replace(/[oiaeu]+$/, '');
            const stem = withoutConnVowel.length >= 2 ? withoutConnVowel : c;
            const forms = [c, stem];
            for (const f of forms) {
              if (!f) continue;
              const matchIdx = tClean.indexOf(f);
              if (matchIdx !== -1) {
                for (let k = matchIdx; k < matchIdx + f.length; k++) covered[k] = true;
                break;
              }
            }
          }
        }
        const coverageRatio = covered.filter(Boolean).length / tClean.length;
        if (coverageRatio < 0.70) {
          warnings.push('KAPSAMA_EKSIK');
        }
      }
    }

    // 5. KUTUPHANEDE_YOK: en az bir parça kütüphanede eşleşmedi
    if (parsed.some(p => !p.morphemeSlug)) {
      warnings.push('KUTUPHANEDE_YOK');
    }

    // 6. ANLAM_YOK: parçanın parantez içinde anlamı yok
    if (parsed.some(p => !p.meaning || !p.meaning.trim())) {
      warnings.push('ANLAM_YOK');
    }

    // 7. TUR_SUPHELI: kütüphane türü "son ek" olan parça ilk sırada ya da türü "ön ek" olan parça son sırada
    if (parcaSayisi > 0) {
      const firstType = parsed[0].morphemeType;
      const lastType = parsed[parcaSayisi - 1].morphemeType;
      if (firstType === 'suffix' || lastType === 'prefix') {
        warnings.push('TUR_SUPHELI');
      }
    }

    // 8. AMERIKAN_YAZIM: roots veya terimde esophag, hem-/hemo-, ped- (çocuk anlamında) gibi Amerikan yazımı var
    const combinedText = `${termStr} ${roots}`;
    const hasEsophag = /(?<![oO])[eE]sophag/.test(combinedText);
    const hasHem = /(?:^|[\s+(/])hem(?:o|at|ato)?-/i.test(combinedText);
    const hasPedChild = /\bped(?:o|i)?-?\s*\([^)]*çocuk/i.test(roots);
    if (hasEsophag || hasHem || hasPedChild) {
      warnings.push('AMERIKAN_YAZIM');
    }

    // 9. MUKERRER: aynı terim (büyük/küçük harf duyarsız) birden fazla ID'de var
    const normTermKey = termStr.toLocaleLowerCase('tr-TR');
    if (normTermKey && (termNameCounts.get(normTermKey) || 0) > 1) {
      warnings.push('MUKERRER');
    }

    // 10. BUYUK_HARF: "(" işaretinden sonraki ilk harf küçük (terim veya english alanında)
    if (/\([a-zğüşıöç]/.test(termStr) || /\([a-zğüşıöç]/.test(english)) {
      warnings.push('BUYUK_HARF');
    }

    warnings.forEach(w => {
      if (warningCounts[w] !== undefined) warningCounts[w]++;
    });

    csvLines.push(csvRow([
      siraNo,
      categoryName,
      categoryKey,
      groupName,
      term.id,
      url,
      termStr,
      english,
      turkishShort,
      turkishDefinition,
      englishDefinition,
      roots,
      morfemAnalizi,
      parcaSayisi,
      eslesenler.join(' | '),
      eslesmeyenler.join(' | '),
      iliskiliYapilar,
      iliskiliSecimNedeni,
      term.system || '',
      term.subcategory || '',
      firestoreFarki,
      warnings.join(', ')
    ]));
  });

  // Sadece Firestore'da olan ID'ler
  const localIdSet = new Set(allTerms.map(t => Number(t.id)));
  const onlyInFirestoreIds = [];
  for (const fsId of fsTermsMap.keys()) {
    if (!localIdSet.has(Number(fsId))) {
      onlyInFirestoreIds.push(fsId);
    }
  }

  // ÇIKTI 1 yazımı
  const outDir = path.resolve(__dirname, '../../data_archive/exports');
  fs.mkdirSync(outDir, { recursive: true });
  const termsCsvPath = path.join(outDir, 'terimler_denetim.csv');
  fs.writeFileSync(termsCsvPath, '\uFEFF' + csvLines.join('\n') + '\n', 'utf8');

  // ÇIKTI 2: morfem_kutuphanesi.csv
  // Sütunlar: id; tur; displayTerm; slug; variants; meaningTr; meaningEn; category; BagliTerimSayisi
  const morphLines = [];
  morphLines.push(csvRow([
    'id', 'tur', 'displayTerm', 'slug', 'variants', 'meaningTr', 'meaningEn', 'category', 'BagliTerimSayisi'
  ]));

  allMorphemes.forEach(m => {
    const turTr = TYPE_LABELS[m.type] || m.type;
    const bagliCount = morphemeTermMatchSet.get(m.id)?.size || 0;
    morphLines.push(csvRow([
      m.id,
      turTr,
      m.displayTerm || '',
      m.slug || '',
      (m.variants || []).join(' | '),
      m.meaningTr || '',
      m.meaningEn || '',
      m.category || '',
      bagliCount
    ]));
  });

  const morphCsvPath = path.join(outDir, 'morfem_kutuphanesi.csv');
  fs.writeFileSync(morphCsvPath, '\uFEFF' + morphLines.join('\n') + '\n', 'utf8');

  const termsStat = fs.statSync(termsCsvPath);
  const morphStat = fs.statSync(morphCsvPath);

  console.log(JSON.stringify({
    totalLocalTerms: allTerms.length,
    totalExportedRows: orderedRows.length,
    categoryStats,
    firestoreComparison: {
      firestoreTotal: fsTotalCount,
      inBoth: fsBothCount,
      onlyInLocalIds,
      onlyInFirestoreIds,
      fieldDiffTermCount,
      fieldDiffCountsByName
    },
    warningCounts,
    files: {
      terimler_denetim: {
        path: 'data_archive/exports/terimler_denetim.csv',
        bytes: termsStat.size,
        lines: csvLines.length
      },
      morfem_kutuphanesi: {
        path: 'data_archive/exports/morfem_kutuphanesi.csv',
        bytes: morphStat.size,
        lines: morphLines.length
      }
    }
  }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
