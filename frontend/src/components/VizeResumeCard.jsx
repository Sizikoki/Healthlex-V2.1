import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck } from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '@/firebase/config';
import { getVisibleVizeQuizzes, getVizeDurum } from '@/utils/vizeAccess';

/**
 * Panelim'deki "yarım kalan vize testi" kartı.
 * Yalnızca görünür (yayında ya da önizlemede) bir testte kullanıcı başlayıp bitirmediyse
 * görünür; yoksa hiçbir şey çizmez. Birden fazla yarım test varsa en son çalışılanı gösterir.
 * Veri: user_vize/{uid} belgesi, tek okuma.
 */
export const VizeResumeCard = () => {
  const quizzes = useMemo(() => getVisibleVizeQuizzes(), []);
  const [uid, setUid] = useState(null);
  const [kayitlar, setKayitlar] = useState(null);

  useEffect(() => {
    if (quizzes.length === 0) return undefined;
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUid(u && !u.isAnonymous ? u.uid : null);
    });
    return () => unsubscribe();
  }, [quizzes.length]);

  useEffect(() => {
    let cancelled = false;
    if (!uid) return undefined;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'user_vize', uid));
        if (!cancelled) setKayitlar(snap.exists() ? snap.data()?.quizzes || {} : {});
      } catch (err) {
        console.warn('[vize] panel kartı ilerlemeyi okuyamadı:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uid]);

  const yarim = useMemo(() => {
    if (!kayitlar) return [];
    const zaman = (k) => (k?.updatedAt?.toMillis ? k.updatedAt.toMillis() : 0);
    return quizzes
      .map((q) => ({ q, ...getVizeDurum(q.sorular, kayitlar[q.slug]), t: zaman(kayitlar[q.slug]) }))
      .filter((x) => x.durum === 'devam')
      .sort((a, b) => b.t - a.t);
  }, [kayitlar, quizzes]);

  if (yarim.length === 0) return null;

  const { q, cevaplanan, toplam } = yarim[0];
  const digerSayisi = yarim.length - 1;
  const yuzde = toplam > 0 ? Math.round((cevaplanan / toplam) * 100) : 0;

  return (
    <div className="bg-white dark:bg-card border border-[#e5e9f2] dark:border-border rounded-[16px] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left shadow-xs">
      <div className="flex items-start gap-4 min-w-0 flex-1">
        <div className="w-11 h-11 shrink-0 rounded-xl bg-[#2563eb]/10 text-[#2563eb] flex items-center justify-center">
          <ClipboardCheck className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1.5 min-w-0 flex-1">
          <span className="font-extrabold text-[11px] leading-none tracking-[0.14em] text-[#6b7a90] dark:text-muted-foreground uppercase">
            Yarım kalan vize testi
          </span>
          <span className="font-semibold text-[17px] leading-snug text-[#0f1b33] dark:text-foreground">
            {q.baslik} · {cevaplanan}/{toplam}
          </span>
          <div
            className="h-[6px] w-full max-w-[320px] rounded-full bg-[#e5e9f2] overflow-hidden"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={toplam}
            aria-valuenow={cevaplanan}
            aria-label={`${toplam} sorunun ${cevaplanan} tanesi cevaplandı`}
          >
            <div className="h-full rounded-full bg-[#2563eb]" style={{ width: `${yuzde}%` }} />
          </div>
          {digerSayisi > 0 && (
            <Link
              to="/vize"
              className="self-start text-[13px] font-semibold text-[#2563eb] hover:underline"
            >
              +{digerSayisi} yarım test daha · tümünü gör
            </Link>
          )}
        </div>
      </div>
      <Link
        to={`/vize/${q.slug}`}
        className="shrink-0 text-center bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-bold text-[14px] py-3 px-5 rounded-[12px] transition-colors"
      >
        Devam et →
      </Link>
    </div>
  );
};

export default VizeResumeCard;
