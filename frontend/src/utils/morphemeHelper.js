import { PREFIXES, ROOTS, SUFFIXES, getMorphemeSlug, MORPHEME_SLUG_ALIASES } from '@/data/morphemesData';
import { getAllTerms } from '@/data/medicalTerms';

export const CATEGORY_NAMES = {
  // Roots Systems
  musculoskeletal: { tr: 'Kas-İskelet Sistemi', en: 'Musculoskeletal System' },
  cardiovascular: { tr: 'Dolaşım ve Hematoloji', en: 'Cardiovascular & Blood' },
  digestive: { tr: 'Sindirim Sistemi', en: 'Digestive System' },
  respiratory: { tr: 'Solunum Sistemi', en: 'Respiratory System' },
  nervous_endocrine: { tr: 'Sinir & Endokrin Sistemi', en: 'Nervous & Endocrine' },
  genitourinary: { tr: 'Ürogenital Sistem', en: 'Genitourinary System' },
  special_senses: { tr: 'Duyu Organları (Göz & Kulak)', en: 'Special Senses (Eye & Ear)' },
  integumentary: { tr: 'Deri ve Örtü Sistemi', en: 'Integumentary System' },
  general: { tr: 'Genel & Hücresel', en: 'General & Cellular' },
  position: { tr: 'Yön ve Konum', en: 'Position & Direction' },

  // Prefix Categories
  numbers_quantities: { tr: 'Sayısal & Nicel', en: 'Numbers & Quantities' },
  position_direction: { tr: 'Yön, Konum & Zaman', en: 'Position, Direction & Time' },
  negation_absence: { tr: 'Yokluk & Karşıtlık', en: 'Negation & Absence' },
  size_degree: { tr: 'Büyüklük & Derece', en: 'Size & Degree' },
  colors: { tr: 'Renkler', en: 'Colors' },
  specialty: { tr: 'Özel & Çeşitli', en: 'Specialty & Misc' },

  // Suffix Types
  surgical: { tr: 'Cerrahi Son Ekler', en: 'Surgical Suffixes' },
  diagnostic: { tr: 'Teşhis & Patolojik', en: 'Diagnostic & Pathological' },
  general_suffix: { tr: 'Genel & Tanımlayıcı Son Ekler', en: 'General & Descriptive Suffixes' },
  adjective: { tr: 'Sıfatlaştıran & İlişkin', en: 'Adjective & Relational' },
  noun: { tr: 'İsim, Küçültme & Özel', en: 'Noun & Specialty' },
};

/**
 * Returns a standardized array of all morphemes with slugs and variants.
 */
export function getAllMorphemes() {
  const list = [];
  const filterVariants = (explicitVariants, raw) =>
    (explicitVariants || raw.split(/[/;]/).map(v => v.trim()))
      .filter(v => v.replace(/[-_/;]/g, '').trim().length > 1);

  PREFIXES.forEach((p, idx) => {
    const raw = p.prefix || '';
    list.push({
      id: `p_${idx}`,
      type: 'prefix',
      typeNameTr: 'Ön Ek (Prefix)',
      typeNameEn: 'Prefix',
      displayTerm: p.prefix,
      slug: getMorphemeSlug(p, raw),
      variants: filterVariants(p.variants, raw),
      meaningTr: p.meaningTr,
      meaningEn: p.meaningEn,
      category: p.category,
      example: p.example,
      breakdown: p.breakdown,
      description: p.description,
    });
  });

  ROOTS.forEach((r, idx) => {
    const raw = r.root || '';
    const rawParts = raw.split('/').map(s => s.replace(/[-_]/g, '').trim().toLowerCase()).filter(Boolean);
    const variants = filterVariants(r.variants, raw);
    if (rawParts.length === 2) {
      const combined = `${rawParts[0]}${rawParts[1]}`;
      if (!variants.includes(combined)) {
        variants.push(combined);
      }
    }
    list.push({
      id: `r_${idx}`,
      type: 'root',
      typeNameTr: 'Kök / Birleştirme Formu (Root)',
      typeNameEn: 'Combining Form / Root',
      displayTerm: r.root,
      slug: getMorphemeSlug(r, raw),
      variants,
      meaningTr: r.meaningTr,
      meaningEn: r.meaningEn,
      category: r.system,
      example: r.example,
      breakdown: r.breakdown,
      description: r.description,
    });
  });

  SUFFIXES.forEach((s, idx) => {
    const raw = s.suffix || '';
    list.push({
      id: `s_${idx}`,
      type: 'suffix',
      typeNameTr: 'Son Ek (Suffix)',
      typeNameEn: 'Suffix',
      displayTerm: s.suffix,
      slug: getMorphemeSlug(s, raw),
      variants: filterVariants(s.variants, raw),
      meaningTr: s.meaningTr,
      meaningEn: s.meaningEn,
      category: s.type,
      example: s.example,
      breakdown: s.breakdown,
      description: s.description,
    });
  });

  return list;
}

/**
 * Finds a single morpheme by its slug or variant.
 */
export function findMorphemeBySlug(slug) {
  if (!slug) return null;
  let raw = slug;
  try { raw = decodeURIComponent(slug); } catch (e) { /* bozuk adres: olduğu gibi kullan */ }
  raw = raw.toLowerCase().trim();
  const all = getAllMorphemes();

  // 0. Açık adres eşleşmesi (ör. "ad-son-eki", "bio")
  let found = all.find(m => m.slug === raw);
  if (found) return found;

  // 0b. Eski adresler (silinen / yazımı değişen morfemler)
  const alias = MORPHEME_SLUG_ALIASES[raw];
  if (alias) {
    found = all.find(m => m.slug === alias);
    if (found) return found;
  }

  const clean = raw.replace(/[-_]/g, '').trim();

  // 1. Direct slug match
  found = all.find(m => m.slug === clean);
  if (found) return found;

  // 2. Variant match (ignore single-character variants)
  found = all.find(m => {
    const cleanVariants = (m.variants || [])
      .map(v => v.replace(/[-_]/g, '').trim().toLowerCase())
      .filter(v => v.length > 1);
    return cleanVariants.includes(clean);
  });

  return found || null;
}

/*
 * Ortak roots parçası → morfem eşleştirme çekirdeği.
 * termHelper.parseRootsToMorphemes ve findRelatedTermsForMorpheme aynı kuralı kullanır,
 * böylece terim sayfasındaki morfem rozetleri ile morfem sayfasındaki terim listesi hep aynıdır.
 * Kural (değişmedi): parçanın sonunda tire → yalnız ön ekler, başında tire → yalnız son ekler,
 * tiresiz → tüm morfemler; slug eşitliği ya da 2+ harfli temizlenmiş varyant eşitliği;
 * birden çok aday varsa getAllMorphemes() sırasındaki ilk morfem.
 * Önbellek yalnız bu dosyanın içinde kullanılır, dışarıya verilmez.
 */
let _matchLookup = null;

function getMatchLookup() {
  if (_matchLookup) return _matchLookup;
  const all = getAllMorphemes();
  const pools = { all: new Map(), prefix: new Map(), suffix: new Map() };
  const addKey = (map, key, m) => {
    if (key && !map.has(key)) map.set(key, m);
  };
  all.forEach(m => {
    const keys = [m.slug];
    (m.variants || []).forEach(v => {
      const cv = v.replace(/[-_/;]/g, '').trim().toLowerCase();
      if (cv.length > 1) keys.push(cv);
    });
    keys.forEach(k => {
      addKey(pools.all, k, m);
      if (m.type === 'prefix') addKey(pools.prefix, k, m);
      if (m.type === 'suffix') addKey(pools.suffix, k, m);
    });
  });
  _matchLookup = pools;
  return pools;
}

/**
 * Tek bir roots parçasını ("-io (eylem, işlem)") ayrıştırır ve eşleşen morfemi bulur.
 */
export function matchRootPartToMorpheme(part) {
  const match = part.match(/^([^(]+)(?:\(([^)]+)\))?/);
  const rootRaw = match ? match[1].trim() : part;
  const meaning = match && match[2] ? match[2].trim() : '';
  const cleanRoot = rootRaw.replace(/[-_/;]/g, '').trim().toLowerCase();

  const pools = getMatchLookup();
  let pool = pools.all;
  if (rootRaw.endsWith('-') && !rootRaw.startsWith('-')) {
    pool = pools.prefix;
  } else if (rootRaw.startsWith('-') && !rootRaw.endsWith('-')) {
    pool = pools.suffix;
  }

  return { rootRaw, meaning, matchedMorpheme: pool.get(cleanRoot) || null };
}

/* Morfem slug'ı → o morfemi roots alanında taşıyan terimler (ilk çağrıda kurulur). */
let _termIndex = null;
let _termIndexSize = -1;

function getTermIndex() {
  const allTerms = getAllTerms();
  if (_termIndex && _termIndexSize === allTerms.length) return _termIndex;
  const index = new Map();
  allTerms.forEach(t => {
    if (!t.roots || typeof t.roots !== 'string') return;
    const seen = new Set();
    t.roots.split('+').map(p => p.trim()).filter(Boolean).forEach(part => {
      const { matchedMorpheme } = matchRootPartToMorpheme(part);
      if (!matchedMorpheme || seen.has(matchedMorpheme.slug)) return;
      seen.add(matchedMorpheme.slug);
      if (!index.has(matchedMorpheme.slug)) index.set(matchedMorpheme.slug, []);
      index.get(matchedMorpheme.slug).push(t);
    });
  });
  index.forEach(list => list.sort((a, b) => (a.term || '').localeCompare(b.term || '', 'tr-TR')));
  _termIndex = index;
  _termIndexSize = allTerms.length;
  return index;
}

/**
 * Bu morfemi roots analizinde taşıyan tüm terimler (alfabetik).
 * Tanım ve ad alanlarında metin araması yapılmaz.
 */
export function findRelatedTermsForMorpheme(morpheme) {
  if (!morpheme || !morpheme.slug) return [];
  const list = getTermIndex().get(morpheme.slug);
  return list ? [...list] : [];
}

/**
 * Finds related morphemes in the same category.
 */
export function getRelatedMorphemes(morpheme, limit = 6) {
  if (!morpheme) return [];
  const all = getAllMorphemes();
  return all
    .filter(m => m.id !== morpheme.id && m.category === morpheme.category)
    .slice(0, limit);
}
