import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, setDoc, deleteField, increment, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '@/firebase/config';
import { VIZE_QUIZZES, VIZE_SLUG_ALIASES } from '@/data/vizeQuizzes';
import { MorphemeBadge } from '@/pages/Guide/components/MorphemeBadge';

// İlerleme kaydı: Firestore user_vize/{uid} → { userId, quizzes: { "<slug>": {...} }, updatedAt }
// quizzes[slug] = { answers: { "<soru kodu>": şık indeksi }, current: "<soru kodu>",
//                   lastScore, bestScore, attempts, completedAt, updatedAt }
// Cevaplar soru koduna (kod) göre tutulur; soru sırası değişse de kayıt bozulmaz.

const PART_TYPE_MAP = {
  on_ek: 'prefix',
  kok: 'root',
  son_ek: 'suffix',
};

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'];

const soruKodu = (soru, idx) => soru.kod || `q${idx + 1}`;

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

  const uid = authState.user?.uid || null;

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

  // Kayıtlı ilerlemeyi hesaptan yükle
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
        if (saved) {
          const kayitli = {};
          const savedAnswers = saved.answers || {};
          kodlar.forEach((kod, idx) => {
            const val = savedAnswers[kod];
            if (Number.isInteger(val) && val >= 0 && val < sorular[idx].siklar.length) {
              kayitli[kod] = val;
            }
          });
          setAnswers(kayitli);
          setBestScore(Number.isFinite(saved.bestScore) ? saved.bestScore : null);
          const allAnswered = kodlar.every((kod) => kayitli[kod] !== undefined);
          setCompleted(Boolean(saved.completedAt) && allAnswered);
          if (allAnswered && saved.completedAt) {
            setIsFinished(true);
          } else {
            const savedIdx = kodlar.indexOf(saved.current);
            const firstEmpty = kodlar.findIndex((kod) => kayitli[kod] === undefined);
            setCurrentIndex(savedIdx >= 0 ? savedIdx : Math.max(firstEmpty, 0));
          }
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

  const goTo = (idx) => {
    if (idx < 0 || idx >= sorular.length) return;
    setCurrentIndex(idx);
    setIsFinished(false);
    saveProgress({ current: kodlar[idx] });
  };

  const handleSelectOption = (optionIndex) => {
    if (hasAnswered) return;
    setAnswers((prev) => ({ ...prev, [currentKod]: optionIndex }));
    saveProgress({ answers: { [currentKod]: optionIndex }, current: currentKod });
  };

  const handleFinish = () => {
    setIsFinished(true);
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
  };

  const loadingCard = (
    <div className="rounded-[16px] border border-[#cbd5e1] bg-white shadow-[0_8px_24px_rgba(15,27,51,0.08)] p-10 flex flex-col items-center justify-center gap-3">
      <div className="w-8 h-8 border-4 border-[#0f766e]/20 border-t-[#0f766e] rounded-full animate-spin" />
      <span className="text-[13px] font-semibold text-[#64748b]">Yükleniyor...</span>
    </div>
  );

  const headerBand = (
    <div className="bg-[#0f1b33] px-[18px] py-[16px] sm:px-[24px] sm:py-[18px] flex flex-col gap-[6px]">
      <div className="flex items-center justify-between gap-[10px] flex-wrap">
        <h1 className="m-0 font-extrabold text-[17px] sm:text-[18px] leading-[1.3] text-white">
          {quiz.baslik}
        </h1>
        <span className="inline-flex items-center px-[10px] py-[3px] rounded-full text-[12px] font-extrabold tracking-[0.02em] bg-[#5eead4]/15 text-[#5eead4] border border-[#5eead4]/40">
          {sorular.length} soru
        </span>
      </div>
      <p className="m-0 font-medium text-[14px] sm:text-[15px] leading-[1.45] text-[#cbd5e1]">
        {quiz.altBaslik}
      </p>
      {quiz.video && (
        <p className="m-0 font-semibold text-[12px] sm:text-[13px] leading-[1.4] text-[#94a3b8]">
          📺 {quiz.video} videosunun soruları
        </p>
      )}
    </div>
  );

  const navButtonBase =
    "inline-flex items-center justify-center min-h-[48px] px-[18px] py-[12px] rounded-[11px] font-['Nunito',sans-serif] text-[15px] leading-[1.3] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2";

  return (
    <main className="w-full max-w-[720px] mx-auto px-4 pt-8 pb-12 sm:pt-10 sm:pb-16 font-['Nunito',sans-serif]">
      {authState.loading || (uid && progressLoading) ? (
        loadingCard
      ) : !authState.user ? (
        <div className="rounded-[16px] overflow-hidden border border-[#cbd5e1] bg-white shadow-[0_8px_24px_rgba(15,27,51,0.08)]">
          {headerBand}

          <div className="p-[20px] sm:p-[28px] flex flex-col gap-[16px]">
            <h2 className="m-0 font-['Lora',serif] font-bold text-[22px] sm:text-[24px] leading-[1.3] text-[#0f1b33]">
              Vize sorularını çözmek için ücretsiz hesap aç
            </h2>
            <p className="m-0 font-normal text-[15px] leading-[1.55] text-[#475569]">
              Kayıt ücretsiz, kart bilgisi istemez. Kayıttan sonra doğrudan bu sayfaya dönersin.
            </p>
            <div className="flex flex-col sm:flex-row sm:items-center gap-[12px] pt-[4px]">
              <Link
                to={`/register?redirect=${redirectParam}`}
                className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-[22px] py-[12px] rounded-[11px] bg-[#2563eb] text-white font-['Nunito',sans-serif] font-extrabold text-[15px] leading-[1.3] text-center hover:bg-[#1d4ed8] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2"
              >
                Ücretsiz kayıt ol
              </Link>
              <Link
                to={`/login?redirect=${redirectParam}`}
                className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-[20px] py-[12px] rounded-[11px] border-[1.5px] border-[#d5dfed] bg-white text-[#0f1b33] font-['Nunito',sans-serif] font-bold text-[15px] leading-[1.3] text-center hover:border-[#2563eb] hover:bg-[#f0f6ff] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2"
              >
                Zaten hesabım var
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-[16px] overflow-hidden border border-[#cbd5e1] bg-white shadow-[0_8px_24px_rgba(15,27,51,0.08)]">
          {headerBand}

          {/* Kart Gövdesi */}
          <div className="p-[18px] sm:p-[24px] flex flex-col gap-[16px]">
            {saveError && (
              <p
                role="status"
                className="m-0 rounded-[10px] bg-[#fff7ed] border border-[#fdba74] px-[12px] py-[8px] font-semibold text-[13px] leading-[1.45] text-[#9a3412]"
              >
                İlerlemen şu an kaydedilemedi. İnternet bağlantını kontrol et; bağlantı gelince
                kaldığın yer yeniden kaydedilir.
              </p>
            )}

            {!isFinished ? (
              <>
                {/* İlerleme Çubuğu (her soru bir bölme; dokununca o soruya gider) */}
                <div className="flex items-center justify-between gap-[12px]">
                  <div
                    className="flex-1 min-w-0 flex items-center gap-[2px]"
                    role="list"
                    aria-label="Soru ilerlemesi"
                  >
                    {sorular.map((s, idx) => {
                      const cevap = answers[kodlar[idx]];
                      let segClass = 'bg-[#cbd5e1] hover:bg-[#94a3b8]';
                      let segLabel = `Soru ${idx + 1}: boş`;

                      if (idx === currentIndex) {
                        segClass = 'bg-[#0f766e]';
                        segLabel = `Soru ${idx + 1}: şu anki soru`;
                      } else if (cevap !== undefined) {
                        const ok = cevap === s.dogru;
                        segClass = ok ? 'bg-[#16a34a]' : 'bg-[#dc2626]';
                        segLabel = ok ? `Soru ${idx + 1}: doğru` : `Soru ${idx + 1}: yanlış`;
                      }

                      return (
                        <span key={kodlar[idx]} role="listitem" className="flex-1 min-w-[3px] flex">
                          <button
                            type="button"
                            onClick={() => goTo(idx)}
                            aria-label={`${segLabel}. Bu soruya git`}
                            aria-current={idx === currentIndex ? 'step' : undefined}
                            className="w-full py-[6px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] rounded-full"
                          >
                            <span
                              className={`block w-full h-[8px] rounded-full transition-colors duration-200 ${segClass}`}
                            />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                  <span className="shrink-0 font-bold text-[12px] text-[#64748b]">
                    {currentIndex + 1} / {sorular.length}
                  </span>
                </div>

                {/* Soru Türü Rozeti */}
                <div className="flex items-center justify-between gap-[10px] flex-wrap">
                  {currentSoru.kaynak === 'site' ? (
                    <span className="inline-flex items-center px-[12px] py-[4px] rounded-full text-[12px] sm:text-[13px] font-extrabold bg-[#ccfbf1] text-[#0f766e] border border-[#5eead4]">
                      Sadece sitede
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-[11px] py-[4px] rounded-full text-[12px] sm:text-[13px] font-bold bg-[#eef2f9] text-[#334155] border border-[#d6e0f0]">
                      Videoda çözdük
                    </span>
                  )}
                  <span className="font-semibold text-[12px] text-[#64748b]">
                    {cevaplanan} cevaplandı · ilerlemen hesabına kaydediliyor
                  </span>
                </div>

                {/* Soru Metni */}
                <div className="flex flex-col gap-[10px]">
                  <p className="m-0 font-extrabold text-[17px] sm:text-[18px] leading-[1.4] text-[#0f1b33]">
                    {currentSoru.soru}
                  </p>
                </div>

                {/* 5 Şık (Tam Genişlik, Min 48px, Karıştırma Yok; cevaplanan soru kilitli) */}
                <div className="flex flex-col gap-[10px]">
                  {currentSoru.siklar.map((sik, idx) => {
                    const isCorrectOption = idx === currentSoru.dogru;
                    const isSelected = idx === selectedOption;

                    let buttonClasses =
                      'border-[#d5dfed] bg-white text-[#0f1b33] hover:border-[#2563eb] hover:bg-[#f0f6ff] cursor-pointer';

                    if (hasAnswered) {
                      if (isCorrectOption) {
                        buttonClasses =
                          'border-[#16a34a] bg-[#f0fdf4] text-[#14532d] cursor-default';
                      } else if (isSelected) {
                        buttonClasses =
                          'border-[#dc2626] bg-[#fef2f2] text-[#7f1d1d] cursor-default';
                      } else {
                        buttonClasses =
                          'border-[#e2e8f0] bg-[#f8fafc] text-[#64748b] cursor-default';
                      }
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={hasAnswered}
                        onClick={() => handleSelectOption(idx)}
                        className={`w-full min-h-[48px] px-[16px] py-[12px] rounded-[12px] border-[1.5px] font-['Nunito',sans-serif] font-bold text-[15px] sm:text-[16px] leading-[1.4] text-left flex items-center justify-between gap-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2 ${buttonClasses}`}
                      >
                        <span>
                          {OPTION_LETTERS[idx]}) {sik}
                        </span>
                        {hasAnswered && isCorrectOption && (
                          <svg
                            width="20"
                            height="20"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="#16a34a"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                            className="shrink-0"
                          >
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                        )}
                        {hasAnswered && isSelected && !isCorrectOption && (
                          <svg
                            width="20"
                            height="20"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="#dc2626"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                            className="shrink-0"
                          >
                            <path d="M18 6 6 18" />
                            <path d="m6 6 12 12" />
                          </svg>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Geri Bildirim Alanı */}
                <div aria-live="polite">
                  {hasAnswered && (
                    <div
                      className={`rounded-[12px] p-[14px] sm:p-[16px] border-l-[4px] flex flex-col gap-[10px] ${
                        isCurrentCorrect
                          ? 'bg-[#f0fdf4] border-[#16a34a]'
                          : 'bg-[#fef2f2] border-[#dc2626]'
                      }`}
                    >
                      <p
                        className={`m-0 font-extrabold text-[15px] leading-[1.35] ${
                          isCurrentCorrect ? 'text-[#16a34a]' : 'text-[#dc2626]'
                        }`}
                      >
                        {isCurrentCorrect
                          ? 'Doğru!'
                          : `Doğrusu: ${OPTION_LETTERS[currentSoru.dogru]}) ${currentSoru.siklar[currentSoru.dogru]}`}
                      </p>

                      <p className="m-0 font-normal text-[14px] sm:text-[15px] leading-[1.55] text-[#1e293b]">
                        {currentSoru.aciklama}
                      </p>

                      {Array.isArray(currentSoru.parcalar) &&
                        currentSoru.parcalar.length > 0 && (
                          <div className="flex flex-wrap items-center gap-x-[12px] gap-y-[8px] pt-[2px]">
                            {currentSoru.parcalar.map(([metin, tur, anlam], pIdx) => (
                              <span
                                key={`${metin}-${pIdx}`}
                                className="inline-flex items-center gap-[6px]"
                              >
                                <MorphemeBadge
                                  text={metin}
                                  type={PART_TYPE_MAP[tur] || 'root'}
                                  linkable={false}
                                  className="text-[13px]"
                                />
                                <span className="font-semibold text-[13px] sm:text-[14px] text-[#334155]">
                                  {anlam}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                    </div>
                  )}
                </div>

                {/* Önceki / Sonraki (cevapsız da geçilebilir) */}
                <div className="flex items-center justify-between gap-[12px]">
                  <button
                    type="button"
                    onClick={() => goTo(currentIndex - 1)}
                    disabled={currentIndex === 0}
                    className={`${navButtonBase} font-bold border-[1.5px] border-[#d5dfed] bg-white text-[#0f1b33] hover:border-[#2563eb] hover:bg-[#f0f6ff] disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:border-[#d5dfed] disabled:hover:bg-white cursor-pointer`}
                  >
                    ← Önceki
                  </button>
                  <button
                    type="button"
                    onClick={handleNext}
                    className={`${navButtonBase} font-extrabold cursor-pointer ${
                      hasAnswered || isLastQuestion
                        ? 'bg-[#2563eb] text-white hover:bg-[#1d4ed8]'
                        : 'border-[1.5px] border-[#d5dfed] bg-white text-[#0f1b33] hover:border-[#2563eb] hover:bg-[#f0f6ff]'
                    }`}
                  >
                    {isLastQuestion ? 'Sonucu gör →' : hasAnswered ? 'Sonraki soru →' : 'Boş geç →'}
                  </button>
                </div>
              </>
            ) : (
              /* Bitiş Ekranı */
              <div className="flex flex-col gap-[14px]" aria-live="polite">
                <div className="flex flex-col gap-[8px]">
                  <h2 className="m-0 font-['Lora',serif] font-bold text-[24px] sm:text-[26px] leading-[1.25] text-[#0f1b33]">
                    Sonuç: {dogru}/{sorular.length} doğru
                  </h2>
                  <p className="m-0 font-bold text-[15px] sm:text-[16px] leading-[1.55] text-[#0f766e]">
                    Sadece sitedeki sorularda: {siteDogru}/{siteSayisi} doğru
                  </p>
                  {bestScore !== null && bosSayisi === 0 && (
                    <p className="m-0 font-semibold text-[14px] leading-[1.5] text-[#475569]">
                      En iyi sonucun: {bestScore}/{sorular.length}
                    </p>
                  )}
                </div>

                {bosSayisi > 0 && (
                  <div className="rounded-[12px] bg-[#fff7ed] border border-[#fdba74] p-[14px] flex flex-col gap-[10px]">
                    <p className="m-0 font-bold text-[15px] leading-[1.45] text-[#9a3412]">
                      {bosSayisi} soru boş kaldı.
                    </p>
                    <button
                      type="button"
                      onClick={() => goTo(ilkBosIndex)}
                      className={`${navButtonBase} self-start font-extrabold bg-[#2563eb] text-white hover:bg-[#1d4ed8] cursor-pointer`}
                    >
                      Boş sorulara dön →
                    </button>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-[12px] pt-[4px]">
                  <Link
                    to="/rehber"
                    className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-[20px] py-[12px] rounded-[11px] bg-[#0f1b33] text-white font-['Nunito',sans-serif] font-extrabold text-[15px] leading-[1.3] text-center hover:bg-[#1b2d52] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2"
                  >
                    Rehberde konuyu tekrar et →
                  </Link>
                  <Link
                    to={`/games?from=vize-${slug}`}
                    className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-[20px] py-[12px] rounded-[11px] bg-[#2563eb] text-white font-['Nunito',sans-serif] font-extrabold text-[15px] leading-[1.3] text-center hover:bg-[#1d4ed8] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2"
                  >
                    Oyunlarla pekiştir →
                  </Link>
                  <button
                    type="button"
                    onClick={() => goTo(0)}
                    className="inline-flex items-center justify-center min-h-[44px] px-[12px] font-['Nunito',sans-serif] font-bold text-[14px] text-[#0f766e] hover:text-[#0f1b33] underline underline-offset-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2 cursor-pointer"
                  >
                    Cevaplarımı gözden geçir
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex items-center justify-center min-h-[44px] px-[12px] font-['Nunito',sans-serif] font-bold text-[14px] text-[#0f766e] hover:text-[#0f1b33] underline underline-offset-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2 cursor-pointer"
                  >
                    Tekrar çöz
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
};
