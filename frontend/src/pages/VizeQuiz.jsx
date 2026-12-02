import React, { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/firebase/config';
import { VIZE_QUIZZES } from '@/data/vizeQuizzes';
import { MorphemeBadge } from '@/pages/Guide/components/MorphemeBadge';

const PART_TYPE_MAP = {
  on_ek: 'prefix',
  kok: 'root',
  son_ek: 'suffix',
};

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'];

export const VizeQuiz = () => {
  const { slug } = useParams();
  const quiz = VIZE_QUIZZES[slug];

  const [authState, setAuthState] = useState({ user: null, loading: true });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [isFinished, setIsFinished] = useState(false);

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
    document.title = 'Konu Anlatımı 1 Vize Soruları | HealthLexMed';

    let meta = document.querySelector('meta[name="robots"]');
    const hadMeta = Boolean(meta);
    const prevContent = meta ? meta.getAttribute('content') : null;

    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'robots');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', 'noindex, nofollow');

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

  if (!quiz || !Array.isArray(quiz.sorular) || quiz.sorular.length === 0) {
    return <Navigate to="/" replace />;
  }

  const sorular = quiz.sorular;
  const currentSoru = sorular[currentIndex];
  const hasAnswered = selectedOption !== null;
  const isCurrentCorrect = hasAnswered && selectedOption === currentSoru.dogru;
  const isLastQuestion = currentIndex === sorular.length - 1;

  const handleSelectOption = (optionIndex) => {
    if (hasAnswered) return;
    setSelectedOption(optionIndex);
    setAnswers((prev) => [
      ...prev,
      {
        selected: optionIndex,
        isCorrect: optionIndex === currentSoru.dogru,
        kaynak: currentSoru.kaynak,
      },
    ]);
  };

  const handleNext = () => {
    if (!hasAnswered) return;
    if (isLastQuestion) {
      setIsFinished(true);
    } else {
      setCurrentIndex((prev) => prev + 1);
      setSelectedOption(null);
    }
  };

  const handleReset = () => {
    setCurrentIndex(0);
    setSelectedOption(null);
    setAnswers([]);
    setIsFinished(false);
  };

  const dogru = answers.filter((a) => a.isCorrect).length;
  const siteSorular = sorular.filter((s) => s.kaynak === 'site');
  const siteSayisi = siteSorular.length;
  const siteDogru = answers.filter((a) => a.kaynak === 'site' && a.isCorrect).length;
  const redirectParam = encodeURIComponent(`/vize/${slug}`);

  return (
    <main className="w-full max-w-[720px] mx-auto px-4 pt-8 pb-12 sm:pt-10 sm:pb-16 font-['Nunito',sans-serif]">
      {authState.loading ? (
        <div className="rounded-[16px] border border-[#cbd5e1] bg-white shadow-[0_8px_24px_rgba(15,27,51,0.08)] p-10 flex flex-col items-center justify-center gap-3">
          <div className="w-8 h-8 border-4 border-[#0f766e]/20 border-t-[#0f766e] rounded-full animate-spin" />
          <span className="text-[13px] font-semibold text-[#64748b]">Yükleniyor...</span>
        </div>
      ) : !authState.user ? (
        <div className="rounded-[16px] overflow-hidden border border-[#cbd5e1] bg-white shadow-[0_8px_24px_rgba(15,27,51,0.08)]">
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
          </div>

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
          {/* Üst Başlık Bandı */}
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
          </div>

          {/* Kart Gövdesi */}
          <div className="p-[18px] sm:p-[24px] flex flex-col gap-[16px]">
            {!isFinished ? (
              <>
                {/* İlerleme Noktaları */}
                <div className="flex items-center justify-between gap-[12px]">
                  <div
                    className="flex items-center gap-[8px]"
                    role="list"
                    aria-label="Soru ilerlemesi"
                  >
                    {sorular.map((_, idx) => {
                      const pastAnswer = answers[idx];
                      let dotClass = 'w-[10px] h-[10px] bg-[#cbd5e1]';
                      let dotLabel = `Soru ${idx + 1}`;

                      if (pastAnswer) {
                        dotClass = pastAnswer.isCorrect
                          ? 'w-[10px] h-[10px] bg-[#16a34a]'
                          : 'w-[10px] h-[10px] bg-[#dc2626]';
                        dotLabel = pastAnswer.isCorrect
                          ? `Soru ${idx + 1}: doğru`
                          : `Soru ${idx + 1}: yanlış`;
                      } else if (idx === currentIndex) {
                        dotClass = 'w-[24px] h-[10px] bg-[#0f766e]';
                        dotLabel = `Soru ${idx + 1}: şu anki soru`;
                      }

                      return (
                        <span
                          key={idx}
                          role="listitem"
                          aria-label={dotLabel}
                          className={`rounded-full transition-all duration-200 ${dotClass}`}
                        />
                      );
                    })}
                  </div>
                  <span className="font-bold text-[12px] text-[#64748b]">
                    {currentIndex + 1} / {sorular.length}
                  </span>
                </div>

                {/* Soru Türü Rozeti */}
                <div>
                  {currentSoru.kaynak === 'site' ? (
                    <span className="inline-flex items-center px-[12px] py-[4px] rounded-full text-[12px] sm:text-[13px] font-extrabold bg-[#ccfbf1] text-[#0f766e] border border-[#5eead4]">
                      Sadece sitede
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-[11px] py-[4px] rounded-full text-[12px] sm:text-[13px] font-bold bg-[#eef2f9] text-[#334155] border border-[#d6e0f0]">
                      Videoda çözdük
                    </span>
                  )}
                </div>

                {/* Soru Metni */}
                <div className="flex flex-col gap-[10px]">
                  <p className="m-0 font-extrabold text-[17px] sm:text-[18px] leading-[1.4] text-[#0f1b33]">
                    {currentSoru.soru}
                  </p>
                </div>

                {/* 5 Şık (Tam Genişlik, Min 48px, Karıştırma Yok) */}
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

                {/* Sonraki Soru / Sonucu Gör Butonu */}
                {hasAnswered && (
                  <div>
                    <button
                      type="button"
                      onClick={handleNext}
                      className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-[22px] py-[12px] rounded-[11px] bg-[#2563eb] text-white font-['Nunito',sans-serif] font-extrabold text-[15px] leading-[1.3] hover:bg-[#1d4ed8] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2 cursor-pointer"
                    >
                      {isLastQuestion ? 'Sonucu gör →' : 'Sonraki soru →'}
                    </button>
                  </div>
                )}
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
                </div>

                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-[12px] pt-[4px]">
                  <Link
                    to="/rehber"
                    className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-[20px] py-[12px] rounded-[11px] bg-[#0f1b33] text-white font-['Nunito',sans-serif] font-extrabold text-[15px] leading-[1.3] text-center hover:bg-[#1b2d52] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2"
                  >
                    Rehberde konuyu tekrar et →
                  </Link>
                  <Link
                    to="/games?from=vize-ka1"
                    className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-[20px] py-[12px] rounded-[11px] bg-[#2563eb] text-white font-['Nunito',sans-serif] font-extrabold text-[15px] leading-[1.3] text-center hover:bg-[#1d4ed8] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2"
                  >
                    Oyunlarla pekiştir →
                  </Link>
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
