import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, setDoc, deleteField, increment, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '@/firebase/config';
import { VIZE_QUIZZES, VIZE_SLUG_ALIASES } from '@/data/vizeQuizzes';
import { MorphemeBadge } from '@/pages/Guide/components/MorphemeBadge';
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

export const VizeQuiz = () => {
  const { slug } = useParams();
  const { search } = useLocation();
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
  const soruRef = useRef(null);
  const kayitRef = useRef(null);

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

  const handleReset = () => {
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
  const sonucEkrani = (
    <div className="flex flex-col gap-[18px]" aria-live="polite">
      <div className="flex items-center gap-[16px]">
        <div className="shrink-0 flex flex-col items-center justify-center w-[96px] h-[96px] rounded-full border-[3px] border-double border-[#0f1b33]">
          <span className={`${LORA} font-bold text-[34px] leading-none text-[#0f1b33]`}>{dogru}</span>
          <span className="font-bold text-[12px] leading-[1.4] text-[#64748b]">/ {sorular.length}</span>
        </div>
        <div className="flex flex-col gap-[4px] min-w-0">
          <h2 className={`m-0 ${LORA} font-bold text-[22px] sm:text-[24px] leading-[1.25] text-[#0f1b33]`}>
            {dogru} doğru, %{oran}
          </h2>
          <p className="m-0 font-bold text-[14px] sm:text-[15px] leading-[1.5] text-[#0f766e]">
            Sadece sitedeki sorularda {siteDogru}/{siteSayisi}
          </p>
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

      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-[10px]">
        <Link to="/rehber" className={`w-full sm:w-auto ${BUTON_LACIVERT}`}>
          Rehberde konuyu tekrar et
        </Link>
        <Link to={`/games?from=vize-${slug}`} className={`w-full sm:w-auto ${BUTON_MAVI}`}>
          Oyunlarla pekiştir
        </Link>
      </div>
      <div className="flex flex-wrap gap-x-[8px]">
        <button
          type="button"
          onClick={() => goTo(0)}
          className={`${BUTON} min-h-[44px] px-[8px] font-bold text-[14px] text-[#0f766e] hover:text-[#0f1b33] underline underline-offset-4`}
        >
          Cevaplarımı gözden geçir
        </button>
        <button
          type="button"
          onClick={handleReset}
          className={`${BUTON} min-h-[44px] px-[8px] font-bold text-[14px] text-[#0f766e] hover:text-[#0f1b33] underline underline-offset-4`}
        >
          Tekrar çöz
        </button>
      </div>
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
