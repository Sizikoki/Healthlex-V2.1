import { VIZE_QUIZZES } from '@/data/vizeQuizzes';

// Vize testlerinin görünürlüğü.
// - Her testte `yayinda` bayrağı var. false iken giriş noktaları (/vize listesi,
//   rehber kartı, oyunlar kartı) gizlidir ve test sayfası noindex kalır.
// - Önizleme: herhangi bir sayfaya ?onizleme=1 ile girilirse bu tarayıcıda gizli
//   testler de görünür (localStorage). ?onizleme=0 önizlemeyi kapatır.

const PREVIEW_KEY = 'hlx_vize_onizleme';

export const isVizePreview = () => {
  try {
    const param = new URLSearchParams(window.location.search).get('onizleme');
    if (param === '1') localStorage.setItem(PREVIEW_KEY, '1');
    if (param === '0') localStorage.removeItem(PREVIEW_KEY);
    return localStorage.getItem(PREVIEW_KEY) === '1';
  } catch (e) {
    return false;
  }
};

export const isVizePublished = (slug) => Boolean(VIZE_QUIZZES[slug]?.yayinda);

export const isVizeVisible = (slug) =>
  Boolean(VIZE_QUIZZES[slug]) && (isVizePublished(slug) || isVizePreview());

export const getVisibleVizeQuizzes = () => {
  const preview = isVizePreview();
  return Object.entries(VIZE_QUIZZES)
    .filter(([, quiz]) => quiz.yayinda || preview)
    .map(([slug, quiz]) => ({
      slug,
      baslik: quiz.baslik,
      altBaslik: quiz.altBaslik,
      deste: quiz.deste || 'Diğer',
      video: quiz.video || null,
      yayinda: Boolean(quiz.yayinda),
      sorular: Array.isArray(quiz.sorular) ? quiz.sorular : [],
    }));
};

const soruKodu = (soru, idx) => soru.kod || `q${idx + 1}`;

// user_vize/{uid} belgesindeki quizzes[slug] kaydından kart durumunu çıkarır.
// Dönüş: { durum: 'yok' | 'devam' | 'bitti', cevaplanan, toplam, bestScore }
export const getVizeDurum = (sorular, saved) => {
  const toplam = sorular.length;
  const bestScore = saved && Number.isFinite(saved.bestScore) ? saved.bestScore : null;
  if (!saved) return { durum: 'yok', cevaplanan: 0, toplam, bestScore };

  const answers = saved.answers || {};
  const cevaplanan = sorular.filter((s, idx) => {
    const val = answers[soruKodu(s, idx)];
    return Number.isInteger(val) && val >= 0 && val < s.siklar.length;
  }).length;

  if (saved.completedAt && cevaplanan === toplam && toplam > 0) {
    return { durum: 'bitti', cevaplanan, toplam, bestScore };
  }
  if (cevaplanan > 0) return { durum: 'devam', cevaplanan, toplam, bestScore };
  return { durum: 'yok', cevaplanan: 0, toplam, bestScore };
};
