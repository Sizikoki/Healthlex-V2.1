import { auth } from '@/firebase/config';

export const MAX_GUEST_MORPHEMES = 24;
export const MAX_FREE_USER_MORPHEMES = 50;

export const UNLOCKED_GAMES = [
  'flashcards',
  'match'
];

export const LOCKED_GAMES = [
  'quiz',
  'morpheme'
];

export const PAST_DUE_GRACE_PERIOD_MS = 5 * 24 * 60 * 60 * 1000; // 5 tam gün ek süre

/**
 * Kullanıcının ödeme gecikmesi durumunu ve 5 günlük ek süresini kontrol eder
 */
export const getPastDueState = (userData) => {
  if (!userData) return { isPastDue: false, isWithinGracePeriod: false, daysLeft: 0 };
  const status = (userData.subscriptionStatus || '').toLowerCase();
  if (status !== 'past_due') return { isPastDue: false, isWithinGracePeriod: false, daysLeft: 0 };

  const pastDueSince = userData.pastDueSince ? new Date(userData.pastDueSince).getTime() : Date.now();
  const elapsed = Math.max(0, Date.now() - pastDueSince);
  const remainingMs = Math.max(0, PAST_DUE_GRACE_PERIOD_MS - elapsed);
  const isWithinGracePeriod = remainingMs > 0;
  const daysLeft = Math.ceil(remainingMs / (24 * 60 * 60 * 1000));

  return {
    isPastDue: true,
    isWithinGracePeriod,
    daysLeft,
    pastDueSince
  };
};

/**
 * Kaldırılmış eski Temel plan kaydı taşıyan hesabı tespit eder.
 * Bu hesaplar Pro SAYILMAZ; ücretsiz kayıtlı kullanıcı gibi davranır.
 */
export const isLegacyBasic = (userData) => {
  if (!userData) return false;
  if (userData.isLifetime === true) return false;

  const planStr = (userData.plan || '').toLowerCase();
  const status = (userData.subscriptionStatus || '').toLowerCase();

  return (
    userData.isBasic === true ||
    userData.planType === 'basic' ||
    status === 'basic' ||
    planStr.includes('basic') ||
    planStr.includes('temel')
  );
};

/**
 * Kullanıcının Pro (Tam erişim) durumunda olup olmadığını belirler
 */
export const checkIsPro = (userData) => {
  if (!userData) return false;

  // Ömür boyu VIP
  if (userData.isLifetime === true) return true;

  // Eski Temel plan kaydı Pro sayılmaz
  if (isLegacyBasic(userData)) return false;

  const status = (userData.subscriptionStatus || '').toLowerCase();

  // Kart gecikmesi (past_due) - 5 günlük ek süre kuralı
  if (status === 'past_due') {
    const { isWithinGracePeriod } = getPastDueState(userData);
    return isWithinGracePeriod && userData.isPro === true;
  }

  // İptal edilmiş veya süresi bitmiş
  if (status === 'canceled' || status === 'free') return false;

  // Paddle deneme (trialing) veya aktif (active) abonelik
  if (status === 'active' || status === 'pro' || status === 'trialing') {
    return true;
  }

  if (userData.isPro === true) return true;
  return false;
};

/**
 * Ücretsiz/misafir morfem kotası, gruplara (Ön Ek / Kök / Son Ek) dağıtılır.
 * Toplamlar MAX_GUEST_MORPHEMES (24) ve MAX_FREE_USER_MORPHEMES (50) ile aynıdır.
 */
export const MORPHEME_TYPE_QUOTAS = {
  guest: { prefix: 8, root: 8, suffix: 8 },
  free: { prefix: 17, root: 17, suffix: 16 },
};

/**
 * Ücretsiz açılan morfemler (slug), en sık kullanılandan başlayarak sıralı.
 * Misafire her listenin ilk 8'i, ücretsiz hesaba ilk 17 / 17 / 16'sı açılır.
 * Kaynak: rehber, vize soruları ve videolarda en çok geçenler + temel terminoloji çekirdeği (8 Aralık 2026).
 */
export const FREE_MORPHEME_ORDER = {
  prefix: [
    'endo', 'peri', 'epi', 'hypo', 'hyper', 'sub', 'tachy', 'brady',
    'a', 'an', 'micro', 'macro', 'inter', 'intra', 'poly', 'bi', 'hemi',
  ],
  root: [
    'cardi', 'gastr', 'oste', 'arthr', 'neur', 'hepat', 'nephr', 'my',
    'enter', 'dermat', 'cyt', 'haem', 'angi', 'pneumon', 'encephal', 'chondr', 'rhin',
  ],
  suffix: [
    'itis', 'logy', 'algia', 'pathy', 'megaly', 'ectomy', 'scopy', 'oma',
    'tomy', 'plasty', 'gram', 'graphy', 'osis', 'emia', 'scope', 'logist',
  ],
};

/**
 * Morfemin kullanıcı için açık olup olmadığını kontrol eder.
 * type: 'prefix' | 'root' | 'suffix'; slug: morfemin adresi (getMorphemeSlug)
 * - Pro/Ömür Boyu: tüm morfemler açık
 * - Kayıtlı ücretsiz kullanıcı: FREE_MORPHEME_ORDER listelerinin ilk 17 / 17 / 16'sı (toplam 50)
 * - Misafir: her listenin ilk 8'i (toplam 24)
 * Morfem listesi (/morphemes) ve morfem kartları (/flashcards/morphemes) aynı kuralı kullanır.
 */
export const isMorphemeUnlocked = (type, slug, isPro, isLoggedIn = false) => {
  if (isPro) return true;
  const quota = (isLoggedIn ? MORPHEME_TYPE_QUOTAS.free : MORPHEME_TYPE_QUOTAS.guest)[type] || 0;
  const rank = (FREE_MORPHEME_ORDER[type] || []).indexOf(slug);
  return rank >= 0 && rank < quota;
};

/**
 * Kullanıcının herhangi bir ücretli plana (Pro veya Ömür Boyu) sahip olup olmadığını kontrol eder.
 * Giriş yapmamış misafirler veya hesap oluşturup henüz bir plan satın almamış (ücretsiz) kullanıcılar false döner.
 */
export const checkHasPaidPlan = (userData) => {
  if (!userData) return false;
  const preview = getPreviewRole();
  if (preview === 'pro') return true;
  return checkIsPro(userData) || userData.isLifetime === true;
};

/**
 * Test / Preview rolü:
 * Geliştirme/test kolaylığı sağlamak için URL parametresi (?previewRole=pro/trial/lifetime/expired) veya localStorage'dan okunur.
 * GÜVENLİK KURALI:
 * Canlı / üretim ortamında (production build veya canlı domain) TAMAMEN devre dışıdır, her zaman null döner.
 * Yalnızca localhost ortamında geliştirme/test amaçlı çalışır.
 */
export const getPreviewRole = () => {
  if (typeof window === 'undefined') return null;

  // 1. Production build ortamında kesinlikle devre dışı
  if (process.env.NODE_ENV === 'production') return null;

  // 2. Canlı domain / IP kontrolü (yalnızca yerel geliştirme ortamında izin verilir)
  try {
    const hostname = window.location.hostname;
    const isLocalhost =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '[::1]' ||
      hostname === '0.0.0.0';

    if (!isLocalhost) return null;

    const urlPreviewRole = new URLSearchParams(window.location.search).get('previewRole');
    if (urlPreviewRole) return urlPreviewRole;

    if (auth?.currentUser && !auth.currentUser.isAnonymous) return null;

    return localStorage.getItem('healthlex_preview_role') || null;
  } catch (e) {
    return null;
  }
};
