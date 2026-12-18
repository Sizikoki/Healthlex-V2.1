import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, setDoc, deleteField, increment, serverTimestamp, onSnapshot } from 'firebase/firestore';
import { auth, db } from '@/firebase/config';
import { VIZE_QUIZZES, VIZE_SLUG_ALIASES } from '@/data/vizeQuizzes';
import { MorphemeBadge } from '@/pages/Guide/components/MorphemeBadge';
import { checkIsPro, isMorphemeUnlocked } from '@/utils/planAccess';
import { getVisibleVizeQuizzes } from '@/utils/vizeAccess';
import { REHBER_BOLUMLERI, TIP_ADI, TIP_SIRASI, parcalariTopla } from '@/utils/vizeReview';
import { trackEvent } from '@/services/analytics';
import {
  LORA,
  KAGIT,
  BUTON,
  BUTON_MAVI,
  BUTON_LACIVERT,
  BUTON_CIZGI,
  KagitBasligi,
  Baloncuk,
  CevapKagidi,
  IconCheck,
  IconX,
  IconChevron,
  IconLock,
} from '@/pages/VizeParts';

// İlerleme kaydı: Firestore user_vize/{uid} → { userId, quizzes: { "<slug>": {...} }, updatedAt }
// quizzes[slug] = { answers: { "<soru kodu>": şık indeksi }, current: "<soru kodu>",
//                   lastScore, bestScore, attempts, completedAt, updatedAt }
// Cevaplar soru koduna (kod) göre tutulur; soru sırası değişse de kayıt bozulmaz.
//
// Misafir: giriş yapmamış kullanıcı yalnızca 1. soruyu çözebilir. Cevabı sessionStorage'da
// tutulur; kayıt/giriş sonrası bu sayfaya dönünce hesabına aktarılır.

const PART_TYPE_MAP = {
  on_ek: 'prefix',
  kok: 'root',
  son_ek: 'suffix',
};

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'];
const MISAFIR_KEY = 'hlx_vize_misafir';

const soruKodu = (soru, idx) => soru.kod || `q${idx + 1}`;

const misafirCevabiOku = (slug) => {
  try {
    const raw = sessionStorage.getItem(MISAFIR_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && data.slug === slug ? data : null;
  } catch (e) {
    return null;
  }
};

const misafirCevabiYaz = (slug, kod, val) => {
  try {
    sessionStorage.setItem(MISAFIR_KEY, JSON.stringify({ slug, kod, val }));
  } catch (e) {
    /* sessionStorage kapalıysa sessizce geç */
  }
};

const misafirCevabiSil = () => {
  try {
    sessionStorage.removeItem(MISAFIR_KEY);
  } catch (e) {
    /* yok say */
  }
};

// Sonuç ekranından karta / rehbere gidip dönünce sayfa aynı yerden açılsın.
const KONUM_KEY = 'hlx_vize_konum';

const konumuKaydet = (slug) => {
  try {
    sessionStorage.setItem(KONUM_KEY, JSON.stringify({ slug, y: window.scrollY, t: Date.now() }));
  } catch (e) {
    /* yok say */
  }
};

const konumuAl = (slug) => {
  try {
    const raw = sessionStorage.getItem(KONUM_KEY);
    sessionStorage.removeItem(KONUM_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    // Yalnız aynı test ve son 2 saat
    if (!data || data.slug !== slug || Date.now() - data.t > 2 * 60 * 60 * 1000) return null;
    return Number.isFinite(data.y) ? data.y : null;
  } catch (e) {
    return null;
  }
};

// Öğretmenin kırmızı kalemle çizdiği halka: yanlış sorunun numarası
const KalemHalkasi = () => (
  <svg
    width="46"
    height="40"
    viewBox="0 0 46 40"
    aria-hidden="true"
    className="absolute left-[-1px] top-[-1px] pointer-events-none"
  >
    <path
      d="M30 5 C 41 7, 44 19, 38 29 C 32 38, 13 38, 6 29 C 0 21, 4 9, 15 5 C 21 3, 28 3, 33 6"
      fill="none"
      stroke="#dc2626"
      strokeWidth="1.7"
      strokeLinecap="round"
      opacity="0.85"
    />
  </svg>
);

const IconKitap = ({ className = '' }) => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
    <path d="M2 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H2z" />
    <path d="M22 4h-7a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h8z" />
  </svg>
);

const IconAsagi = ({ acik }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={`transition-transform duration-200 motion-reduce:transition-none ${acik ? 'rotate-180' : ''}`}
  >
    <path d="m6 9 6 6 6-6" />
  </svg>
);

const ROZET_STIL = {
  prefix: 'border-[#bfe5cb] bg-[#e7f6ec] text-[#166534]',
  root: 'border-[#c7d6fb] bg-[#e8efff] text-[#1e40af]',
  suffix: 'border-[#f3d3ad] bg-[#fdf1e3] text-[#9a3f07]',
};

export const VizeQuiz = () => {
  const { slug } = useParams();
  const { search } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const quiz = VIZE_QUIZZES[slug];
  const aliasSlug = VIZE_SLUG_ALIASES[slug];

  const [authState, setAuthState] = useState({ user: null, loading: true });
  const [progressLoading, setProgressLoading] = useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState({}); // { kod: şık indeksi }
  const [isFinished, setIsFinished] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [bestScore, setBestScore] = useState(null);
  const [saveError, setSaveError] = useState(false);
  const [kayitKutusu, setKayitKutusu] = useState(false); // misafir için kayıt çağrısı
  const [isPro, setIsPro] = useState(false);
  const [tumKayitlar, setTumKayitlar] = useState({}); // user_vize quizzes: sonraki test önerisi için
  const [acikAciklama, setAcikAciklama] = useState({}); // { kod: true }
  const [sifirlaSor, setSifirlaSor] = useState(false);
  const soruRef = useRef(null);
  const kayitRef = useRef(null);
  const yanlislarRef = useRef(null);
  const parcalarRef = useRef(null);
  const konumGeriAlindi = useRef(false);
  const sifirlaRef = useRef(null);
  const sifirlayaKaydir = useRef(false);

  const uid = authState.user?.uid || null;
  const misafir = !authState.loading && !authState.user;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setAuthState({
        user: currentUser && !currentUser.isAnonymous ? currentUser : null,
        loading: false,
      });
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!quiz) return undefined;

    const prevTitle = document.title;
    document.title = `${quiz.baslik} · Vize Soruları | HealthLexMed`;

    let meta = document.querySelector('meta[name="robots"]');
    const hadMeta = Boolean(meta);
    const prevContent = meta ? meta.getAttribute('content') : null;

    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'robots');
      document.head.appendChild(meta);
    }
    // Yayında değilken arama motorlarına kapalı; yayın bayrağı açılınca indekslenir.
    meta.setAttribute('content', quiz.yayinda ? 'index, follow' : 'noindex, nofollow');

    return () => {
      document.title = prevTitle;
      if (hadMeta) {
        if (prevContent !== null) {
          meta.setAttribute('content', prevContent);
        } else {
          meta.removeAttribute('content');
        }
      } else if (meta.parentNode) {
        meta.parentNode.removeChild(meta);
      }
    };
  }, [quiz]);

  const sorular = useMemo(
    () => (quiz && Array.isArray(quiz.sorular) ? quiz.sorular : []),
    [quiz]
  );
  const kodlar = useMemo(() => sorular.map(soruKodu), [sorular]);

  // Misafirin önceki cevabını (aynı oturumda) geri getir
  useEffect(() => {
    if (!misafir || kodlar.length === 0) return;
    const m = misafirCevabiOku(slug);
    if (m && m.kod === kodlar[0] && Number.isInteger(m.val)) {
      setAnswers({ [m.kod]: m.val });
    }
  }, [misafir, slug, kodlar]);

  // Kayıtlı ilerlemeyi hesaptan yükle (misafir cevabı varsa hesaba aktar)
  useEffect(() => {
    let cancelled = false;
    if (authState.loading) return undefined;
    if (!uid || sorular.length === 0) {
      setProgressLoading(false);
      return undefined;
    }
    setProgressLoading(true);
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'user_vize', uid));
        if (cancelled) return;
        setTumKayitlar(snap.exists() ? snap.data()?.quizzes || {} : {});
        const saved = snap.exists() ? snap.data()?.quizzes?.[slug] : null;
        const kayitli = {};
        const savedAnswers = saved?.answers || {};
        kodlar.forEach((kod, idx) => {
          const val = savedAnswers[kod];
          if (Number.isInteger(val) && val >= 0 && val < sorular[idx].siklar.length) {
            kayitli[kod] = val;
          }
        });

        // Misafirken çözülen 1. soru: hesapta cevabı yoksa aktar
        const m = misafirCevabiOku(slug);
        let aktarildi = false;
        if (
          m &&
          m.kod === kodlar[0] &&
          kayitli[m.kod] === undefined &&
          !saved?.completedAt &&
          Number.isInteger(m.val) &&
          m.val >= 0 &&
          m.val < sorular[0].siklar.length
        ) {
          kayitli[m.kod] = m.val;
          aktarildi = true;
        }
        misafirCevabiSil();

        setAnswers(kayitli);
        setBestScore(Number.isFinite(saved?.bestScore) ? saved.bestScore : null);
        const allAnswered = kodlar.every((kod) => kayitli[kod] !== undefined);
        setCompleted(Boolean(saved?.completedAt) && allAnswered);

        if (saved && allAnswered && saved.completedAt) {
          setIsFinished(true);
        } else if (aktarildi) {
          // Aktarılan cevabı kaydet ve 2. soruya geç
          const sonraki = sorular.length > 1 ? 1 : 0;
          setCurrentIndex(sonraki);
          setDoc(
            doc(db, 'user_vize', uid),
            {
              userId: uid,
              quizzes: {
                [slug]: {
                  answers: { [m.kod]: m.val },
                  current: kodlar[sonraki],
                  updatedAt: serverTimestamp(),
                },
              },
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          ).catch((err) => console.warn('[vize] misafir cevabı aktarılamadı:', err));
        } else if (saved) {
          const savedIdx = kodlar.indexOf(saved.current);
          const firstEmpty = kodlar.findIndex((kod) => kayitli[kod] === undefined);
          setCurrentIndex(savedIdx >= 0 ? savedIdx : Math.max(firstEmpty, 0));
        }
      } catch (err) {
        console.warn('[vize] ilerleme okunamadı:', err);
      } finally {
        if (!cancelled) setProgressLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authState.loading, uid, slug, sorular, kodlar]);

  // Plan durumu (kilitli morfem gösterimi için): users/{uid} canlı okunur
  useEffect(() => {
    if (!uid) {
      setIsPro(false);
      return undefined;
    }
    let unsub = null;
    try {
      unsub = onSnapshot(
        doc(db, 'users', uid),
        (snap) => setIsPro(snap.exists() ? checkIsPro(snap.data()) : false),
        () => setIsPro(false)
      );
    } catch (e) {
      setIsPro(false);
    }
    return () => {
      if (unsub) unsub();
    };
  }, [uid]);

  // Karttan / rehberden dönüşte sonuç ekranındaki konuma geri git (bir kez)
  useEffect(() => {
    if (konumGeriAlindi.current || progressLoading || !isFinished) return;
    konumGeriAlindi.current = true;
    const y = konumuAl(slug);
    if (y !== null) {
      requestAnimationFrame(() => window.scrollTo({ top: y, left: 0, behavior: 'instant' }));
    }
  }, [progressLoading, isFinished, slug]);

  // Kart oturumu sonundaki "Testi tekrar çöz" → ?tekrar=1: onay kutusunu aç
  useEffect(() => {
    if (progressLoading || searchParams.get('tekrar') !== '1') return;
    if (isFinished) {
      sifirlayaKaydir.current = true;
      setSifirlaSor(true);
    }
    const next = new URLSearchParams(searchParams);
    next.delete('tekrar');
    setSearchParams(next, { replace: true });
  }, [progressLoading, isFinished, searchParams, setSearchParams]);

  // ?tekrar=1 ile gelindiyse onay kutusu sayfanın altında: görünür yere getir
  useEffect(() => {
    if (!sifirlaSor || !sifirlayaKaydir.current) return;
    sifirlayaKaydir.current = false;
    requestAnimationFrame(() => {
      if (sifirlaRef.current) {
        sifirlaRef.current.scrollIntoView({ behavior: 'instant', block: 'center' });
        sifirlaRef.current.focus({ preventScroll: true });
      }
    });
  }, [sifirlaSor]);

  const saveProgress = useCallback(
    async (patch) => {
      if (!uid) return;
      try {
        await setDoc(
          doc(db, 'user_vize', uid),
          {
            userId: uid,
            quizzes: { [slug]: { ...patch, updatedAt: serverTimestamp() } },
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        setSaveError(false);
      } catch (err) {
        console.warn('[vize] ilerleme kaydedilemedi:', err);
        setSaveError(true);
      }
    },
    [uid, slug]
  );

  if (aliasSlug) {
    return <Navigate to={`/vize/${aliasSlug}${search}`} replace />;
  }

  if (!quiz || sorular.length === 0) {
    return <Navigate to="/" replace />;
  }

  const currentSoru = sorular[currentIndex];
  const currentKod = kodlar[currentIndex];
  const selectedOption = answers[currentKod] !== undefined ? answers[currentKod] : null;
  const hasAnswered = selectedOption !== null;
  const isCurrentCorrect = hasAnswered && selectedOption === currentSoru.dogru;
  const isLastQuestion = currentIndex === sorular.length - 1;

  const dogru = sorular.filter((s, i) => answers[kodlar[i]] === s.dogru).length;
  const cevaplanan = kodlar.filter((kod) => answers[kod] !== undefined).length;
  const bosSayisi = sorular.length - cevaplanan;
  const ilkBosIndex = kodlar.findIndex((kod) => answers[kod] === undefined);
  const siteSayisi = sorular.filter((s) => s.kaynak === 'site').length;
  const siteDogru = sorular.filter(
    (s, i) => s.kaynak === 'site' && answers[kodlar[i]] === s.dogru
  ).length;
  const redirectParam = encodeURIComponent(`/vize/${slug}`);
  const adSoyad = authState.user
    ? authState.user.displayName || (authState.user.email || '').split('@')[0]
    : '';

  const soruyaKaydir = () => {
    if (soruRef.current && soruRef.current.getBoundingClientRect().top < 0) {
      soruRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const kayitKutusunuAc = () => {
    setKayitKutusu(true);
    requestAnimationFrame(() => {
      if (kayitRef.current) {
        kayitRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        kayitRef.current.focus({ preventScroll: true });
      }
    });
  };

  const goTo = (idx) => {
    if (idx < 0 || idx >= sorular.length) return;
    if (misafir && idx > 0) {
      kayitKutusunuAc();
      return;
    }
    setCurrentIndex(idx);
    setIsFinished(false);
    saveProgress({ current: kodlar[idx] });
    soruyaKaydir();
  };

  const handleSelectOption = (optionIndex) => {
    if (hasAnswered) return;
    setAnswers((prev) => ({ ...prev, [currentKod]: optionIndex }));
    if (misafir) {
      misafirCevabiYaz(slug, currentKod, optionIndex);
      setKayitKutusu(true);
      return;
    }
    saveProgress({ answers: { [currentKod]: optionIndex }, current: currentKod });
  };

  const handleFinish = () => {
    setIsFinished(true);
    soruyaKaydir();
    if (bosSayisi === 0 && !completed) {
      const yeniEnIyi = bestScore === null ? dogru : Math.max(bestScore, dogru);
      setCompleted(true);
      setBestScore(yeniEnIyi);
      saveProgress({
        lastScore: dogru,
        bestScore: yeniEnIyi,
        attempts: increment(1),
        completedAt: serverTimestamp(),
      });
    }
  };

  const handleNext = () => {
    if (misafir) {
      kayitKutusunuAc();
      return;
    }
    if (isLastQuestion) {
      handleFinish();
    } else {
      goTo(currentIndex + 1);
    }
  };

  // Yeni deneme: cevaplar silinir; son puan, en iyi puan ve deneme sayısı kalır.
  const handleReset = () => {
    setSifirlaSor(false);
    setAcikAciklama({});
    setCurrentIndex(0);
    setAnswers({});
    setIsFinished(false);
    setCompleted(false);
    saveProgress({ answers: deleteField(), current: kodlar[0], completedAt: deleteField() });
    soruyaKaydir();
  };

  const hucreler = sorular.map((s, idx) => {
    const cevap = answers[kodlar[idx]];
    let durum = 'bos';
    if (misafir && idx > 0) durum = 'kilitli';
    else if (cevap !== undefined) durum = cevap === s.dogru ? 'dogru' : 'yanlis';
    return { kod: kodlar[idx], durum, aktif: !isFinished && idx === currentIndex };
  });

  if (authState.loading || (uid && progressLoading)) {
    return (
      <main className="w-full max-w-[720px] mx-auto px-4 pt-6 pb-12 sm:pt-10 sm:pb-16 font-['Nunito',sans-serif]">
        <div className={`${KAGIT} p-10 flex flex-col items-center justify-center gap-3`}>
          <div className="w-8 h-8 border-4 border-[#0f766e]/20 border-t-[#0f766e] rounded-full animate-spin" />
          <span className="text-[13px] font-semibold text-[#64748b]">Kâğıdın hazırlanıyor...</span>
        </div>
      </main>
    );
  }

  // ---------- Soru ekranı ----------
  const soruEkrani = (
    <>
      {/* Soru numarası ve türü */}
      <div className="flex items-center justify-between gap-[10px] flex-wrap">
        <span className="font-bold text-[13px] text-[#64748b]">
          {currentIndex + 1}. soru, toplam {sorular.length}
        </span>
        {currentSoru.kaynak === 'site' ? (
          <span className="inline-flex items-center px-[10px] py-[3px] rounded-full text-[12px] font-extrabold bg-[#ccfbf1] text-[#0f766e]">
            Sadece sitede
          </span>
        ) : (
          <span className="inline-flex items-center px-[10px] py-[3px] rounded-full text-[12px] font-bold bg-[#eef2f9] text-[#334155]">
            Videoda çözdük
          </span>
        )}
      </div>

      {/* Soru metni: basılı vize kâğıdı gibi numara solda */}
      <div className="flex gap-[12px] items-start">
        <span
          aria-hidden="true"
          className={`shrink-0 ${LORA} font-bold text-[26px] sm:text-[28px] leading-[1.1] text-[#0f1b33] min-w-[30px]`}
        >
          {currentIndex + 1}.
        </span>
        <h2 className="m-0 pt-[3px] font-extrabold text-[17px] sm:text-[18px] leading-[1.45] text-[#0f1b33]">
          <span className="sr-only">Soru {currentIndex + 1}: </span>
          {currentSoru.soru}
        </h2>
      </div>

      {/* Şıklar: optik form baloncukları */}
      <div className="flex flex-col gap-[8px]" role="group" aria-label="Şıklar">
        {currentSoru.siklar.map((sik, idx) => {
          const isCorrectOption = idx === currentSoru.dogru;
          const isSelected = idx === selectedOption;

          let satir = 'border-[#e2e8f0] bg-white text-[#0f1b33] hover:border-[#2563eb] hover:bg-[#f0f6ff] cursor-pointer';
          let baloncuk = 'bos';
          let ek = null;

          if (hasAnswered) {
            if (isCorrectOption) {
              satir = 'border-[#16a34a] bg-[#f0fdf4] text-[#14532d] cursor-default';
              baloncuk = 'dogru';
              ek = (
                <>
                  <IconCheck className="shrink-0 text-[#16a34a]" />
                  <span className="sr-only">(doğru cevap)</span>
                </>
              );
            } else if (isSelected) {
              satir = 'border-[#dc2626] bg-[#fef2f2] text-[#7f1d1d] cursor-default';
              baloncuk = 'yanlis';
              ek = (
                <>
                  <IconX className="shrink-0 text-[#dc2626]" />
                  <span className="sr-only">(senin cevabın)</span>
                </>
              );
            } else {
              satir = 'border-transparent bg-transparent text-[#94a3b8] cursor-default';
              baloncuk = 'soluk';
            }
          }

          return (
            <button
              key={idx}
              type="button"
              disabled={hasAnswered}
              onClick={() => handleSelectOption(idx)}
              className={`group w-full min-h-[52px] px-[10px] py-[10px] rounded-[12px] border-[1.5px] font-['Nunito',sans-serif] font-bold text-[15px] sm:text-[16px] leading-[1.4] text-left flex items-center gap-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2 ${satir}`}
            >
              <Baloncuk harf={OPTION_LETTERS[idx]} durum={baloncuk} />
              <span className="flex-1">{sik}</span>
              {ek}
            </button>
          );
        })}
      </div>

      {/* Geri bildirim */}
      <div aria-live="polite">
        {hasAnswered && (
          <div
            className={`rounded-[12px] p-[14px] sm:p-[16px] border-l-[4px] flex flex-col gap-[10px] ${
              isCurrentCorrect ? 'bg-[#f0fdf4] border-[#16a34a]' : 'bg-[#fef2f2] border-[#dc2626]'
            }`}
          >
            <p
              className={`m-0 font-extrabold text-[15px] leading-[1.35] ${
                isCurrentCorrect ? 'text-[#15803d]' : 'text-[#b91c1c]'
              }`}
            >
              {isCurrentCorrect
                ? 'Doğru!'
                : `Doğrusu ${OPTION_LETTERS[currentSoru.dogru]}: ${currentSoru.siklar[currentSoru.dogru]}`}
            </p>

            {Array.isArray(currentSoru.parcalar) && currentSoru.parcalar.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-[12px] gap-y-[8px]">
                {currentSoru.parcalar.map(([metin, tur, anlam], pIdx) => (
                  <span key={`${metin}-${pIdx}`} className="inline-flex items-center gap-[6px]">
                    <MorphemeBadge
                      text={metin}
                      type={PART_TYPE_MAP[tur] || 'root'}
                      linkable={false}
                      className="text-[13px]"
                    />
                    <span className="font-semibold text-[13px] sm:text-[14px] text-[#334155]">{anlam}</span>
                  </span>
                ))}
              </div>
            )}

            <p className="m-0 font-normal text-[14px] sm:text-[15px] leading-[1.6] text-[#1e293b]">
              {currentSoru.aciklama}
            </p>
          </div>
        )}
      </div>

      {/* Misafir: kayıt çağrısı */}
      {misafir && kayitKutusu && (
        <div
          ref={kayitRef}
          tabIndex={-1}
          className="rounded-[12px] border-[1.5px] border-[#0f1b33] bg-[#f5f7fb] p-[16px] sm:p-[20px] flex flex-col gap-[10px] focus:outline-none"
        >
          <h3 className={`m-0 ${LORA} font-bold text-[19px] sm:text-[21px] leading-[1.3] text-[#0f1b33]`}>
            Kalan {sorular.length - 1} soru için ücretsiz hesap aç
          </h3>
          <p className="m-0 font-normal text-[14px] sm:text-[15px] leading-[1.55] text-[#475569]">
            Kart bilgisi istemez. Kayıttan sonra bu kâğıda dönersin; {hasAnswered ? 'bu cevabın da' : 'ilerlemen'} hesabına
            kaydedilir.
          </p>
          <div className="flex flex-col sm:flex-row gap-[10px] pt-[4px]">
            <Link to={`/register?redirect=${redirectParam}`} className={`w-full sm:w-auto ${BUTON_MAVI}`}>
              Ücretsiz kayıt ol
            </Link>
            <Link to={`/login?redirect=${redirectParam}`} className={`w-full sm:w-auto ${BUTON_CIZGI}`}>
              Zaten hesabım var
            </Link>
          </div>
        </div>
      )}

      {/* Önceki / Sonraki (cevapsız da geçilebilir) */}
      <div className="flex items-center justify-between gap-[12px]">
        <button
          type="button"
          onClick={() => goTo(currentIndex - 1)}
          disabled={currentIndex === 0}
          className={`${BUTON_CIZGI} px-[14px] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-[#d5dfed] disabled:hover:bg-white`}
        >
          <IconChevron dir="left" />
          Önceki
        </button>
        {misafir ? (
          <button type="button" onClick={handleNext} className={`${BUTON_MAVI} pr-[14px]`}>
            <IconLock size={16} />
            Sonraki soru
          </button>
        ) : (
          <button
            type="button"
            onClick={handleNext}
            className={`${hasAnswered || isLastQuestion ? BUTON_MAVI : BUTON_CIZGI} pr-[14px]`}
          >
            {isLastQuestion ? 'Kâğıdı teslim et' : hasAnswered ? 'Sonraki soru' : 'Boş geç'}
            <IconChevron dir="right" />
          </button>
        )}
      </div>
    </>
  );

  // ---------- Sonuç ekranı ----------
  const oran = Math.round((dogru / sorular.length) * 100);
  const videoluTest = siteSayisi > 0 && siteSayisi < sorular.length;

  // Yanlış ve boş sorular (sorudaki sırasıyla)
  const incelenecek = sorular
    .map((s, idx) => {
      const cevap = answers[kodlar[idx]];
      if (cevap === s.dogru) return null;
      return { soru: s, idx, kod: kodlar[idx], cevap, bos: cevap === undefined };
    })
    .filter(Boolean);
  const yanlisSayisi = incelenecek.filter((r) => !r.bos).length;

  // Yanlış soruların parçaları (kütüphanede olanlar kart çalışmasına girer)
  const parcalar = parcalariTopla(incelenecek.filter((r) => !r.bos).map((r) => r.soru));
  const kutuphanedekiler = parcalar.filter((p) => p.slug);
  const acikParcalar = kutuphanedekiler.filter((p) => isMorphemeUnlocked(p.type, p.slug, isPro, Boolean(uid)));
  const kilitliParcalar = kutuphanedekiler.filter((p) => !isMorphemeUnlocked(p.type, p.slug, isPro, Boolean(uid)));
  const kartAdresi = `/flashcards/morphemes?set=${encodeURIComponent(
    acikParcalar.map((p) => `${p.type}:${p.slug}`).join(',')
  )}&vize=${encodeURIComponent(slug)}`;

  // Tam puanda sonraki test: daha önce hiç bitirilmemiş ilk görünür test
  const sonrakiTest = getVisibleVizeQuizzes().find((q) => {
    if (q.slug === slug) return false;
    const kayit = tumKayitlar[q.slug];
    return !(kayit && (kayit.completedAt || Number.isFinite(kayit.bestScore)));
  });

  const asagiKaydir = (ref) => {
    if (ref.current) ref.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const aciklamaDegistir = (kod) => setAcikAciklama((prev) => ({ ...prev, [kod]: !prev[kod] }));

  const kartaGit = () => {
    konumuKaydet(slug);
    trackEvent('vize_review_cards_click', { quiz: slug, cards: acikParcalar.length });
  };

  const rehbereGit = (bolum) => {
    konumuKaydet(slug);
    trackEvent('vize_review_guide_click', { quiz: slug, section: bolum });
  };

  const linkStil = `${BUTON} min-h-[44px] px-[2px] font-bold text-[14px] text-[#0f766e] hover:text-[#0f1b33] underline underline-offset-4`;

  const sonucEkrani = (
    <div className="flex flex-col gap-[22px]" aria-live="polite">
      <div className="flex items-center gap-[16px]">
        <div className="shrink-0 flex flex-col items-center justify-center w-[96px] h-[96px] rounded-full border-[3px] border-double border-[#0f1b33]">
          <span className={`${LORA} font-bold text-[34px] leading-none text-[#0f1b33]`}>{dogru}</span>
          <span className="font-bold text-[12px] leading-[1.4] text-[#64748b]">/ {sorular.length}</span>
        </div>
        <div className="flex flex-col gap-[4px] min-w-0">
          <h2 className={`m-0 ${LORA} font-bold text-[22px] sm:text-[24px] leading-[1.25] text-[#0f1b33]`}>
            {dogru} doğru, %{oran}
          </h2>
          {videoluTest && (
            <p className="m-0 font-bold text-[14px] sm:text-[15px] leading-[1.5] text-[#0f766e]">
              Videoda çözülmeyen sorularda {siteDogru}/{siteSayisi} doğru
            </p>
          )}
          {bestScore !== null && bosSayisi === 0 && (
            <p className="m-0 font-semibold text-[13px] sm:text-[14px] leading-[1.5] text-[#64748b]">
              En iyi sonucun {bestScore}/{sorular.length}
            </p>
          )}
        </div>
      </div>

      {bosSayisi > 0 && (
        <div className="rounded-[12px] bg-[#fff7ed] border border-[#fdba74] p-[14px] flex flex-col gap-[10px]">
          <p className="m-0 font-bold text-[15px] leading-[1.45] text-[#9a3412]">
            {bosSayisi} soru boş kaldı. Hepsini cevaplayınca sonucun kaydedilir.
          </p>
          <button
            type="button"
            onClick={() => goTo(ilkBosIndex)}
            className={`${BUTON_MAVI} self-start pr-[14px]`}
          >
            Boş sorulara dön
            <IconChevron dir="right" />
          </button>
        </div>
      )}

      {incelenecek.length === 0 ? (
        <>
          <section className="border-t-[1.5px] border-[#0f1b33] pt-[14px] flex flex-col gap-[6px]">
            <h2 className={`m-0 ${LORA} font-bold text-[19px] leading-[1.3] text-[#0f1b33]`}>
              Bu testte tüm soruları doğru yanıtladın
            </h2>
            <p className="m-0 font-normal text-[15px] leading-[1.55] text-[#475569]">
              {sonrakiTest
                ? `Şimdi ${sonrakiTest.baslik} testiyle devam edebilirsin.`
                : 'Diğer testleri inceleyebilir veya istediğin testi yeniden çözebilirsin.'}
            </p>
          </section>
          <div className="flex flex-col sm:flex-row sm:flex-wrap gap-[10px]">
            {sonrakiTest ? (
              <Link to={`/vize/${sonrakiTest.slug}`} className={`w-full sm:w-auto ${BUTON_MAVI}`}>
                {sonrakiTest.baslik} testine geç
              </Link>
            ) : (
              <Link to="/vize" className={`w-full sm:w-auto ${BUTON_MAVI}`}>
                Diğer testleri gör
              </Link>
            )}
            <Link to="/flashcards/morphemes" className={`w-full sm:w-auto ${BUTON_CIZGI}`}>
              Morfem kartlarıyla çalış
            </Link>
          </div>
        </>
      ) : (
        <>
          {/* Kısa yönlendirme */}
          <div className="rounded-[12px] bg-[#f5f7fb] px-[14px] pt-[14px] pb-[8px] flex flex-col gap-[6px]">
            <p className={`m-0 ${LORA} font-bold text-[17px] leading-[1.35] text-[#0f1b33]`}>
              {incelenecek.length} soruyu tekrar inceleyebilirsin
            </p>
            <p className="m-0 font-normal text-[14px] leading-[1.5] text-[#475569]">
              {parcalar.length > 0
                ? 'Önce yanlışlarının açıklamasına bak, sonra o sorulardaki parçalarla çalış.'
                : 'Yanlışlarının açıklamasına ve rehberdeki ilgili bölüme bak.'}
            </p>
            <div className="flex flex-wrap items-center gap-x-[16px] gap-y-[4px] pt-[6px]">
              <button
                type="button"
                onClick={() => asagiKaydir(yanlislarRef)}
                className={`${BUTON} min-h-[44px] px-[16px] py-[10px] rounded-[10px] font-extrabold text-[14px] bg-[#0f1b33] text-white hover:bg-[#1b2d52]`}
              >
                Yanlışlarını incele
              </button>
              {parcalar.length > 0 && (
                <button type="button" onClick={() => asagiKaydir(parcalarRef)} className={linkStil}>
                  İlgili parçalarla çalış
                </button>
              )}
            </div>
          </div>

          {/* Yanlış ve boş sorular */}
          <section ref={yanlislarRef} className="flex flex-col scroll-mt-[90px]" aria-labelledby="yanlislar-baslik">
            <div className="flex items-baseline justify-between gap-[10px] pb-[10px] border-b-[1.5px] border-[#0f1b33]">
              <h2 id="yanlislar-baslik" className={`m-0 ${LORA} font-bold text-[19px] leading-[1.3] text-[#0f1b33]`}>
                {yanlisSayisi > 0 ? 'Yanlış yaptıkların' : 'Boş bıraktıkların'}
              </h2>
              <span className="font-bold text-[13px] text-[#b91c1c]">{incelenecek.length} soru</span>
            </div>

            <ol className="m-0 p-0 list-none">
              {incelenecek.map(({ soru: s, idx, kod, cevap, bos }) => {
                const acik = Boolean(acikAciklama[kod]);
                const panelId = `aciklama-${kod}`;
                return (
                  <li key={kod} className="flex gap-[10px] py-[16px] border-b border-dashed border-[#cbd5e1]">
                    <div className="relative shrink-0 w-[44px] h-[38px] flex items-center justify-center">
                      <KalemHalkasi />
                      <span className={`${LORA} font-bold text-[19px] text-[#b91c1c]`}>
                        <span className="sr-only">Soru </span>
                        {idx + 1}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col gap-[9px]">
                      <p className="m-0 pt-[6px] font-extrabold text-[15px] sm:text-[16px] leading-[1.45] text-[#0f1b33]">
                        {s.soru}
                      </p>
                      {s.kaynak === 'video' && (
                        <span className="self-start px-[9px] py-[2px] rounded-full bg-[#eef2f9] font-bold text-[12px] text-[#334155]">
                          Videoda çözdük
                        </span>
                      )}
                      {bos ? (
                        <div className="flex flex-wrap items-center gap-x-[12px] gap-y-[4px]">
                          <span className="font-semibold text-[14px] text-[#64748b]">Boş bıraktın.</span>
                          <button type="button" onClick={() => goTo(idx)} className={linkStil}>
                            Soruya dön
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-[9px]">
                            <span aria-hidden="true" className="shrink-0 w-[24px] h-[24px] rounded-full bg-[#dc2626] text-white font-extrabold text-[12px] flex items-center justify-center">
                              {OPTION_LETTERS[cevap]}
                            </span>
                            <span className="text-[14px] leading-[1.4] text-[#7f1d1d]">
                              <span className="font-semibold text-[#64748b]">Senin cevabın: </span>
                              <span className="font-bold">{s.siklar[cevap]}</span>
                            </span>
                          </div>
                          <div className="flex items-center gap-[9px]">
                            <span aria-hidden="true" className="shrink-0 w-[24px] h-[24px] rounded-full bg-[#16a34a] text-white font-extrabold text-[12px] flex items-center justify-center">
                              {OPTION_LETTERS[s.dogru]}
                            </span>
                            <span className="text-[14px] leading-[1.4] text-[#14532d]">
                              <span className="font-semibold text-[#64748b]">Doğrusu: </span>
                              <span className="font-extrabold">{s.siklar[s.dogru]}</span>
                            </span>
                          </div>
                          {s.rehber && REHBER_BOLUMLERI[s.rehber] && (
                            <Link
                              to={`/rehber#${s.rehber}`}
                              onClick={() => rehbereGit(s.rehber)}
                              className="self-start min-h-[40px] inline-flex items-center gap-[7px] font-bold text-[14px] text-[#0f1b33] no-underline"
                            >
                              <IconKitap className="shrink-0 text-[#0f766e]" />
                              <span>
                                Rehberde oku:{' '}
                                <span className="underline underline-offset-4 text-[#0f766e]">{REHBER_BOLUMLERI[s.rehber]}</span>
                              </span>
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => aciklamaDegistir(kod)}
                            aria-expanded={acik}
                            aria-controls={panelId}
                            className="self-start min-h-[44px] -mb-[6px] -ml-[2px] px-[2px] bg-transparent border-0 cursor-pointer font-['Nunito',sans-serif] font-extrabold text-[14px] text-[#0f766e] hover:text-[#0f1b33] inline-flex items-center gap-[6px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] rounded-[6px]"
                          >
                            {acik ? 'Açıklamayı gizle' : 'Açıklamayı göster'}
                            <IconAsagi acik={acik} />
                          </button>
                          {acik && (
                            <div id={panelId} className="rounded-[10px] bg-[#f5f7fb] px-[13px] py-[12px] flex flex-col gap-[10px]">
                              {Array.isArray(s.parcalar) && s.parcalar.length > 0 && (
                                <div className="flex flex-wrap items-center gap-x-[12px] gap-y-[8px]">
                                  {s.parcalar.map(([metin, tur, anlam], pIdx) => (
                                    <span key={`${metin}-${pIdx}`} className="inline-flex items-center gap-[6px]">
                                      <MorphemeBadge
                                        text={metin}
                                        type={PART_TYPE_MAP[tur] || 'root'}
                                        linkable={false}
                                        className="text-[13px]"
                                      />
                                      <span className="font-semibold text-[13px] text-[#334155]">{anlam}</span>
                                    </span>
                                  ))}
                                </div>
                              )}
                              <p className="m-0 font-normal text-[14px] sm:text-[15px] leading-[1.6] text-[#1e293b]">
                                {s.aciklama}
                              </p>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          {/* Yanlış soruların parçaları */}
          {parcalar.length > 0 && (
            <section
              ref={parcalarRef}
              aria-labelledby="parcalar-baslik"
              className="scroll-mt-[90px] rounded-[12px] border-[1.5px] border-[#0f1b33] px-[16px] pt-[16px] pb-[18px] flex flex-col gap-[14px]"
            >
              <div className="flex flex-col gap-[4px]">
                <h2 id="parcalar-baslik" className={`m-0 ${LORA} font-bold text-[19px] leading-[1.3] text-[#0f1b33]`}>
                  Bu parçaları tekrar et
                </h2>
                <p className="m-0 font-normal text-[14px] leading-[1.5] text-[#475569]">
                  Yanlış yaptığın sorulardaki ön ek, kök ve son ekler. Birine dokun, anlamını ve geçtiği terimleri gör.
                </p>
              </div>
              <div className="grid grid-cols-[58px_minmax(0,1fr)] gap-x-[10px] gap-y-[12px] items-start">
                {TIP_SIRASI.filter((tip) => parcalar.some((p) => p.type === tip)).map((tip) => (
                  <React.Fragment key={tip}>
                    <span className="pt-[5px] font-bold text-[13px] text-[#64748b]">{TIP_ADI[tip]}</span>
                    <div className="flex flex-wrap gap-[8px]">
                      {parcalar
                        .filter((p) => p.type === tip)
                        .map((p) => {
                          const kilitli = p.slug && !isMorphemeUnlocked(p.type, p.slug, isPro, Boolean(uid));
                          const icerik = (
                            <>
                              <span className="font-mono font-bold">{p.metin}</span>
                              <span className="font-['Nunito',sans-serif] font-semibold text-[#334155]">{p.anlam}</span>
                              {p.adet > 1 && (
                                <span className="font-['Nunito',sans-serif] font-extrabold text-[12px] text-[#b91c1c]">
                                  {p.adet} soruda
                                </span>
                              )}
                              {kilitli && (
                                <>
                                  <IconLock size={13} className="text-[#64748b]" />
                                  <span className="sr-only">(Pro ile açılır)</span>
                                </>
                              )}
                            </>
                          );
                          const kutu = `inline-flex flex-wrap items-center gap-x-[6px] px-[10px] py-[4px] rounded-[8px] border text-[14px] leading-[1.45] ${ROZET_STIL[p.type]}`;
                          return p.slug ? (
                            <Link
                              key={`${p.type}-${p.metin}`}
                              to={`/morphemes/${p.slug}`}
                              onClick={() => konumuKaydet(slug)}
                              className={`${kutu} no-underline hover:brightness-95`}
                            >
                              {icerik}
                            </Link>
                          ) : (
                            <span key={`${p.type}-${p.metin}`} className={kutu}>
                              {icerik}
                            </span>
                          );
                        })}
                    </div>
                  </React.Fragment>
                ))}
              </div>
              {acikParcalar.length > 0 && (
                <div className="flex flex-col gap-[8px] pt-[4px]">
                  <Link to={kartAdresi} onClick={kartaGit} className={`w-full ${BUTON_MAVI}`}>
                    {kilitliParcalar.length > 0
                      ? `Açık ${acikParcalar.length} parçayla çalış`
                      : `Bu ${acikParcalar.length} parçayla kart çalış`}
                  </Link>
                  {kilitliParcalar.length > 0 && (
                    <p className="m-0 font-normal text-[13px] leading-[1.5] text-[#64748b]">
                      İlgili {kutuphanedekiler.length} parçadan {acikParcalar.length} tanesi hesabında açık.{' '}
                      {kilitliParcalar.map((p) => p.metin).join(', ')} {kilitliParcalar.length === 1 ? 'kartı' : 'kartları'} Pro'da açılır.
                    </p>
                  )}
                </div>
              )}
              {acikParcalar.length === 0 && kilitliParcalar.length > 0 && (
                <Link
                  to={`/pricing?from=vize-review&returnTo=${encodeURIComponent(`/vize/${slug}`)}`}
                  className={`w-full ${BUTON_CIZGI}`}
                >
                  Bu parçaların kartları Pro'da: Pro'yu incele
                </Link>
              )}
            </section>
          )}

          <div className="flex flex-col gap-[10px]">
            <Link to="/rehber" onClick={() => rehbereGit('genel')} className={`w-full sm:w-auto sm:self-start ${BUTON_CIZGI}`}>
              Rehberde konuyu tekrar et
            </Link>
          </div>
        </>
      )}

      {/* Alt bağlantılar ve yeni deneme onayı */}
      {sifirlaSor ? (
        <div ref={sifirlaRef} tabIndex={-1} role="alertdialog" aria-labelledby="sifirla-baslik" className="focus:outline-none rounded-[12px] border-[1.5px] border-[#0f1b33] bg-white p-[14px] flex flex-col gap-[10px]">
          <p id="sifirla-baslik" className="m-0 font-bold text-[15px] leading-[1.45] text-[#0f1b33]">
            Testi baştan çözmek istiyor musun? Önceki cevapların silinir, en iyi puanın kalır.
          </p>
          <div className="flex flex-col sm:flex-row gap-[10px]">
            <button type="button" onClick={handleReset} className={`w-full sm:w-auto ${BUTON_LACIVERT}`}>
              Baştan çöz
            </button>
            <button type="button" onClick={() => setSifirlaSor(false)} className={`w-full sm:w-auto ${BUTON_CIZGI}`}>
              Vazgeç
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-x-[14px]">
          <button type="button" onClick={() => goTo(0)} className={linkStil}>
            Cevaplarımı gözden geçir
          </button>
          <button type="button" onClick={() => setSifirlaSor(true)} className={linkStil}>
            Tekrar çöz
          </button>
          {incelenecek.length > 0 && (
            <Link to="/games" className={linkStil}>
              Oyunlarla pekiştir
            </Link>
          )}
        </div>
      )}
    </div>
  );

  return (
    <main className="w-full max-w-[720px] mx-auto px-4 pt-6 pb-12 sm:pt-10 sm:pb-16 font-['Nunito',sans-serif] flex flex-col gap-[16px]">
      <nav aria-label="Konum" className="font-semibold text-[13px] text-[#64748b]">
        <Link to="/vize" className="hover:text-[#0f1b33] underline-offset-4 hover:underline">
          Vize testleri
        </Link>
        <span aria-hidden="true" className="mx-[6px]">/</span>
        <span className="text-[#0f1b33]">{quiz.baslik}</span>
      </nav>

      <article className={`${KAGIT} overflow-hidden`}>
        <KagitBasligi
          as="h1"
          baslik={quiz.baslik}
          altBaslik={isFinished ? quiz.altBaslik : null}
          soruSayisi={sorular.length}
          video={quiz.video}
          adSoyad={adSoyad}
          puan={isFinished && bosSayisi === 0 ? dogru : completed ? bestScore : null}
        />

        <div ref={soruRef} className="px-[18px] pb-[20px] pt-[4px] sm:px-[24px] sm:pb-[24px] flex flex-col gap-[16px] scroll-mt-[90px]">
          {saveError && (
            <p
              role="status"
              className="m-0 rounded-[10px] bg-[#fff7ed] border border-[#fdba74] px-[12px] py-[8px] font-semibold text-[13px] leading-[1.45] text-[#9a3412]"
            >
              İlerlemen şu an kaydedilemedi. İnternet bağlantını kontrol et; bağlantı gelince kaldığın
              yer yeniden kaydedilir.
            </p>
          )}

          {isFinished ? sonucEkrani : soruEkrani}
        </div>
      </article>

      <div className={`${KAGIT} px-[16px] py-[18px] sm:px-[24px] sm:py-[22px]`}>
        <CevapKagidi
          hucreler={hucreler}
          onSec={goTo}
          baslik={isFinished ? 'Cevap kâğıdın' : 'Cevap kâğıdı'}
        />
        <p className="m-0 mt-[12px] font-semibold text-[12px] leading-[1.5] text-[#64748b]">
          {misafir
            ? 'İlk soru herkese açık. Diğer sorular ücretsiz hesapla açılır.'
            : 'Bir numaraya dokun, o soruya git. Cevapların hesabına kaydediliyor.'}
        </p>
      </div>
    </main>
  );
};
