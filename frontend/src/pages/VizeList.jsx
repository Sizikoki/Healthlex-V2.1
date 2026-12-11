import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '@/firebase/config';
import { getVisibleVizeQuizzes, getVizeDurum } from '@/utils/vizeAccess';
import { VIZE_DESTE_SIRASI } from '@/data/vizeQuizzes';
import {
  LORA,
  KAGIT,
  BUTON_MAVI,
  BUTON_LACIVERT,
  KagitBasligi,
  Baloncuk,
  IconChevron,
  IconGift,
  IconParts,
  IconSave,
} from '@/pages/VizeParts';

// /vize: vize testlerinin listesi. Giriş yapmış kullanıcıda her kartın durumu
// user_vize/{uid} belgesinden tek okumayla gelir.
// Testler `deste` alanına göre gruplanır; her deste bir başlık altında listelenir.
// Tek deste varken başlık açık durur, birden fazla deste olunca açılır-kapanır olur.

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E'];

export const VizeList = () => {
  const quizzes = useMemo(() => getVisibleVizeQuizzes(), []);
  const anyPublished = quizzes.some((q) => q.yayinda);

  const desteler = useMemo(() => {
    const map = new Map();
    quizzes.forEach((q) => {
      if (!map.has(q.deste)) map.set(q.deste, []);
      map.get(q.deste).push(q);
    });
    const sira = (ad) => {
      const i = VIZE_DESTE_SIRASI.indexOf(ad);
      return i === -1 ? VIZE_DESTE_SIRASI.length : i;
    };
    return [...map.entries()]
      .map(([ad, testler]) => ({ ad, testler }))
      .sort((a, b) => sira(a.ad) - sira(b.ad));
  }, [quizzes]);

  const [acikDesteler, setAcikDesteler] = useState(() =>
    desteler.length > 0 ? [desteler[0].ad] : []
  );
  const toggleDeste = (ad) =>
    setAcikDesteler((prev) =>
      prev.includes(ad) ? prev.filter((x) => x !== ad) : [...prev, ad]
    );

  const [authState, setAuthState] = useState({ user: null, loading: true });
  const [kayitlar, setKayitlar] = useState(null); // quizzes haritası
  const [kayitLoading, setKayitLoading] = useState(true);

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
    const prevTitle = document.title;
    document.title = 'Vize Testleri | HealthLexMed';

    let meta = document.querySelector('meta[name="robots"]');
    const hadMeta = Boolean(meta);
    const prevContent = meta ? meta.getAttribute('content') : null;
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'robots');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', anyPublished ? 'index, follow' : 'noindex, nofollow');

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
  }, [anyPublished]);

  useEffect(() => {
    let cancelled = false;
    if (authState.loading) return undefined;
    if (!uid || quizzes.length === 0) {
      setKayitLoading(false);
      return undefined;
    }
    setKayitLoading(true);
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'user_vize', uid));
        if (cancelled) return;
        setKayitlar(snap.exists() ? snap.data()?.quizzes || {} : {});
      } catch (err) {
        console.warn('[vize] liste ilerlemesi okunamadı:', err);
        if (!cancelled) setKayitlar(null);
      } finally {
        if (!cancelled) setKayitLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authState.loading, uid, quizzes.length]);

  const statusLoading = authState.loading || (uid && kayitLoading);

  const durumOku = (quiz) =>
    uid && kayitlar ? getVizeDurum(quiz.sorular, kayitlar[quiz.slug]) : null;

  const renderStatus = (quiz) => {
    if (statusLoading) {
      return <span className="inline-block h-[20px] w-[140px] rounded-full bg-[#eef2f9] animate-pulse" />;
    }
    if (!uid) {
      return (
        <span className="font-semibold text-[13px] leading-[1.45] text-[#64748b]">
          İlk soru herkese açık. Kalanlar ücretsiz hesapla.
        </span>
      );
    }
    const d = durumOku(quiz);
    if (!d) return null;
    const { durum, cevaplanan, toplam, bestScore } = d;

    if (durum === 'bitti') {
      return (
        <span className="inline-flex items-center px-[10px] py-[3px] rounded-full text-[13px] font-extrabold bg-[#dcfce7] text-[#166534]">
          Bitti
        </span>
      );
    }
    if (durum === 'devam') {
      return (
        <span className="inline-flex items-center gap-[8px] font-bold text-[13px] text-[#9a3412]">
          <span className="w-[72px] h-[6px] rounded-full bg-[#fde7d3] overflow-hidden" aria-hidden="true">
            <span
              className="block h-full bg-[#ea580c] rounded-full"
              style={{ width: `${Math.round((cevaplanan / toplam) * 100)}%` }}
            />
          </span>
          {cevaplanan}/{toplam} cevaplandı
        </span>
      );
    }
    return (
      <span className="font-semibold text-[13px] text-[#64748b]">
        {bestScore !== null ? `Önceki en iyi sonucun ${bestScore}/${toplam}` : 'Henüz başlamadın'}
      </span>
    );
  };

  const buttonLabel = (quiz) => {
    if (!uid) return 'İlk soruyu çöz';
    const d = durumOku(quiz);
    if (!d) return 'Başla';
    if (d.durum === 'bitti') return 'Sonucu gör';
    if (d.durum === 'devam') return 'Devam et';
    return 'Başla';
  };

  const renderCard = (quiz) => {
    const d = durumOku(quiz);
    const ilk = quiz.sorular[0];
    return (
      <article key={quiz.slug} className={`${KAGIT} overflow-hidden`}>
        <KagitBasligi
          baslik={quiz.baslik}
          altBaslik={quiz.altBaslik}
          soruSayisi={quiz.sorular.length}
          video={quiz.video}
          puan={d && d.bestScore !== null ? d.bestScore : null}
        />

        <div className="px-[18px] pb-[20px] pt-[2px] sm:px-[24px] sm:pb-[24px] flex flex-col gap-[16px]">
          {/* İlk sorunun önizlemesi: kâğıdın ilk satırları */}
          {ilk && (
            <Link
              to={`/vize/${quiz.slug}`}
              className="group block rounded-[10px] -mx-[6px] px-[6px] py-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb]"
              aria-label={`İlk soruyu çöz: ${ilk.soru}`}
            >
              <span className="flex gap-[10px] items-start">
                <span aria-hidden="true" className={`shrink-0 ${LORA} font-bold text-[22px] leading-[1.15] text-[#0f1b33]`}>
                  1.
                </span>
                <span className="font-bold text-[15px] leading-[1.45] text-[#0f1b33] group-hover:text-[#1d4ed8]">
                  {ilk.soru}
                </span>
              </span>
              <span aria-hidden="true" className="mt-[10px] ml-[28px] flex flex-wrap gap-[8px]">
                {ilk.siklar.map((sik, i) => (
                  <span key={i} className="inline-flex items-center gap-[6px]">
                    <Baloncuk harf={OPTION_LETTERS[i]} />
                  </span>
                ))}
              </span>
            </Link>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-[12px] pt-[14px] border-t border-dashed border-[#cbd5e1]">
            <div className="min-h-[24px] flex items-center">{renderStatus(quiz)}</div>
            <Link to={`/vize/${quiz.slug}`} className={`w-full sm:w-auto ${BUTON_MAVI} pr-[14px]`}>
              {buttonLabel(quiz)}
              <IconChevron dir="right" />
            </Link>
          </div>
        </div>
      </article>
    );
  };

  const bilgiler = [
    { Icon: IconGift, metin: 'İlk soru herkese açık, kayıt istemez.' },
    { Icon: IconParts, metin: 'Her cevaptan sonra açıklama ve terimin parçaları gelir.' },
    { Icon: IconSave, metin: 'Ücretsiz hesapla ilerlemen kaydedilir, kaldığın yerden devam edersin.' },
  ];

  return (
    <main className="w-full max-w-[720px] mx-auto px-4 pt-6 pb-12 sm:pt-10 sm:pb-16 font-['Nunito',sans-serif]">
      <div className="flex flex-col gap-[10px] mb-[22px]">
        <h1 className={`m-0 ${LORA} font-bold text-[30px] sm:text-[36px] leading-[1.15] text-[#0f1b33]`}>
          Vize Testleri
        </h1>
        <p className="m-0 font-normal text-[15px] sm:text-[16px] leading-[1.6] text-[#475569] max-w-[60ch]">
          Konu anlatımı videolarındaki konular için vize tarzı sorular. Vizedeki gibi beş şık, tek doğru
          cevap.
        </p>
        <ul className="m-0 mt-[6px] p-0 list-none flex flex-col gap-[10px]">
          {bilgiler.map(({ Icon, metin }) => (
            <li key={metin} className="flex items-start gap-[10px] font-semibold text-[14px] leading-[1.5] text-[#334155]">
              <Icon className="shrink-0 mt-[1px] text-[#0f766e]" />
              {metin}
            </li>
          ))}
        </ul>
      </div>

      {quizzes.length === 0 ? (
        <div className={`${KAGIT} p-[24px] flex flex-col gap-[12px]`}>
          <p className="m-0 font-bold text-[16px] text-[#0f1b33]">Vize testleri çok yakında burada.</p>
          <Link to="/rehber" className={`self-start ${BUTON_LACIVERT}`}>
            Rehbere göz at
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-[26px]">
          {desteler.map(({ ad, testler }) => {
            const tekDeste = desteler.length <= 1;
            const acik = tekDeste || acikDesteler.includes(ad);
            const biten = uid && kayitlar
              ? testler.filter((q) => getVizeDurum(q.sorular, kayitlar[q.slug]).durum === 'bitti').length
              : null;
            const panelId = `deste-${ad.replace(/\s+/g, '-').toLowerCase()}`;
            const altSatir = `${testler.length} test${biten !== null ? `, ${biten} tanesi bitti` : ''}`;

            return (
              <section key={ad} className="flex flex-col gap-[12px]">
                {tekDeste ? (
                  <div className="flex items-baseline justify-between gap-[12px]">
                    <h2 className={`m-0 ${LORA} font-bold text-[20px] leading-[1.3] text-[#0f1b33]`}>{ad}</h2>
                    <span className="font-semibold text-[13px] text-[#64748b]">{altSatir}</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => toggleDeste(ad)}
                    aria-expanded={acik}
                    aria-controls={panelId}
                    className="w-full min-h-[52px] flex items-center justify-between gap-[12px] border-b-[1.5px] border-[#0f1b33] pb-[8px] text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2 rounded-[4px]"
                  >
                    <span className="flex flex-col gap-[2px]">
                      <span className={`${LORA} font-bold text-[20px] leading-[1.3] text-[#0f1b33]`}>{ad}</span>
                      <span className="font-semibold text-[13px] text-[#64748b]">{altSatir}</span>
                    </span>
                    <IconChevron
                      dir="right"
                      className={`shrink-0 text-[#475569] transition-transform ${acik ? 'rotate-90' : ''}`}
                    />
                  </button>
                )}
                {acik && (
                  <div id={panelId} className="flex flex-col gap-[16px]">
                    {testler.map(renderCard)}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
};
