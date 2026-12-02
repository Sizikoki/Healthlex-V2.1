import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '@/firebase/config';
import { getVisibleVizeQuizzes, getVizeDurum } from '@/utils/vizeAccess';
import { VIZE_DESTE_SIRASI } from '@/data/vizeQuizzes';

// /vize: vize testlerinin listesi. Giriş yapmış kullanıcıda her kartın durumu
// user_vize/{uid} belgesinden tek okumayla gelir.
// Testler `deste` alanına göre gruplanır. Tek deste varken düz liste gösterilir;
// birden fazla deste olunca her deste açılır-kapanır bir başlık olur.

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

  const renderStatus = (quiz) => {
    if (statusLoading) {
      return (
        <span className="inline-block h-[22px] w-[120px] rounded-full bg-[#eef2f9] animate-pulse" />
      );
    }
    if (!uid) {
      return (
        <span className="font-semibold text-[13px] text-[#64748b]">
          İlerlemeni kaydetmek için ücretsiz hesapla çöz
        </span>
      );
    }
    if (kayitlar === null) return null;

    const { durum, cevaplanan, toplam, bestScore } = getVizeDurum(
      quiz.sorular,
      kayitlar[quiz.slug]
    );

    if (durum === 'bitti') {
      return (
        <span className="inline-flex items-center px-[11px] py-[4px] rounded-full text-[13px] font-extrabold bg-[#dcfce7] text-[#166534] border border-[#86efac]">
          Bitti{bestScore !== null ? ` · en iyi ${bestScore}/${toplam}` : ''}
        </span>
      );
    }
    if (durum === 'devam') {
      return (
        <span className="inline-flex items-center px-[11px] py-[4px] rounded-full text-[13px] font-extrabold bg-[#fff7ed] text-[#9a3412] border border-[#fdba74]">
          {cevaplanan}/{toplam} · devam et
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-[8px] flex-wrap">
        <span className="inline-flex items-center px-[11px] py-[4px] rounded-full text-[13px] font-bold bg-[#eef2f9] text-[#334155] border border-[#d6e0f0]">
          Başlamadın
        </span>
        {bestScore !== null && (
          <span className="font-semibold text-[13px] text-[#64748b]">
            Önceki en iyi: {bestScore}/{toplam}
          </span>
        )}
      </span>
    );
  };

  const buttonLabel = (quiz) => {
    if (!uid || kayitlar === null) return 'Başla →';
    const { durum } = getVizeDurum(quiz.sorular, kayitlar[quiz.slug]);
    if (durum === 'bitti') return 'Sonucu gör →';
    if (durum === 'devam') return 'Devam et →';
    return 'Başla →';
  };

  const renderCard = (quiz) => (
    <div
      key={quiz.slug}
      className="rounded-[16px] overflow-hidden border border-[#cbd5e1] bg-white shadow-[0_8px_24px_rgba(15,27,51,0.08)]"
    >
      <div className="bg-[#0f1b33] px-[18px] py-[14px] sm:px-[22px] flex items-center justify-between gap-[10px] flex-wrap">
        <h2 className="m-0 font-extrabold text-[17px] sm:text-[18px] leading-[1.3] text-white">
          {quiz.baslik}
        </h2>
        <span className="inline-flex items-center px-[10px] py-[3px] rounded-full text-[12px] font-extrabold bg-[#5eead4]/15 text-[#5eead4] border border-[#5eead4]/40">
          {quiz.sorular.length} soru
        </span>
      </div>
      <div className="p-[18px] sm:p-[22px] flex flex-col gap-[14px]">
        <div className="flex flex-col gap-[4px]">
          <p className="m-0 font-medium text-[15px] leading-[1.5] text-[#334155]">
            {quiz.altBaslik}
          </p>
          {quiz.video && (
            <p className="m-0 font-semibold text-[13px] leading-[1.4] text-[#64748b]">
              📺 {quiz.video} videosunun soruları
            </p>
          )}
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-[12px]">
          <div className="min-h-[26px] flex items-center">{renderStatus(quiz)}</div>
          <Link
            to={`/vize/${quiz.slug}`}
            className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-[22px] py-[12px] rounded-[11px] bg-[#2563eb] text-white font-extrabold text-[15px] leading-[1.3] text-center hover:bg-[#1d4ed8] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2"
          >
            {buttonLabel(quiz)}
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <main className="w-full max-w-[720px] mx-auto px-4 pt-8 pb-12 sm:pt-10 sm:pb-16 font-['Nunito',sans-serif]">
      <div className="flex flex-col gap-[8px] mb-[20px]">
        <h1 className="m-0 font-['Lora',serif] font-bold text-[26px] sm:text-[32px] leading-[1.2] text-[#0f1b33]">
          Vize Testleri
        </h1>
        <p className="m-0 font-normal text-[15px] sm:text-[16px] leading-[1.6] text-[#475569]">
          Konu anlatımı videolarındaki konular için vize tarzı sorular. İlerlemen hesabına
          kaydedilir; kaldığın yerden devam edersin.
        </p>
      </div>

      {quizzes.length === 0 ? (
        <div className="rounded-[16px] border border-[#cbd5e1] bg-white p-[24px] flex flex-col gap-[12px]">
          <p className="m-0 font-bold text-[16px] text-[#0f1b33]">Vize testleri çok yakında burada.</p>
          <Link
            to="/rehber"
            className="self-start inline-flex items-center justify-center min-h-[48px] px-[20px] py-[12px] rounded-[11px] bg-[#0f1b33] text-white font-extrabold text-[15px] hover:bg-[#1b2d52] transition-colors"
          >
            Rehbere göz at →
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-[14px]">
          {desteler.length <= 1
            ? quizzes.map(renderCard)
            : desteler.map(({ ad, testler }) => {
                const acik = acikDesteler.includes(ad);
                const biten =
                  uid && kayitlar
                    ? testler.filter(
                        (q) => getVizeDurum(q.sorular, kayitlar[q.slug]).durum === 'bitti'
                      ).length
                    : null;
                const panelId = `deste-${ad.replace(/\s+/g, '-').toLowerCase()}`;
                return (
                  <section key={ad} className="flex flex-col gap-[12px]">
                    <button
                      type="button"
                      onClick={() => toggleDeste(ad)}
                      aria-expanded={acik}
                      aria-controls={panelId}
                      className="w-full min-h-[56px] flex items-center justify-between gap-[12px] rounded-[14px] border border-[#cbd5e1] bg-[#f8fafc] px-[16px] py-[12px] text-left hover:border-[#2563eb] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2 cursor-pointer"
                    >
                      <span className="flex flex-col gap-[2px]">
                        <span className="font-extrabold text-[17px] leading-[1.3] text-[#0f1b33]">{ad}</span>
                        <span className="font-semibold text-[13px] text-[#64748b]">
                          {testler.length} test
                          {biten !== null ? ` · ${biten}/${testler.length} bitti` : ''}
                        </span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={`shrink-0 text-[#475569] text-[18px] transition-transform ${acik ? 'rotate-180' : ''}`}
                      >
                        ▾
                      </span>
                    </button>
                    {acik && (
                      <div id={panelId} className="flex flex-col gap-[14px]">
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
