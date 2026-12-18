import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { ArrowRight, ClipboardCheck, Copy, RotateCcw } from 'lucide-react';
import { auth, db } from '@/firebase/config';
import { useReview } from '@/hooks/useReview';
import { formatDueLabel } from '@/utils/reviewScheduler';
import { getVisibleVizeQuizzes, getVizeDurum } from '@/utils/vizeAccess';
import { hasStudiedOnDevice } from '@/utils/storage';
import { trackEvent } from '@/services/analytics';

const zaman = (k) => (k?.updatedAt?.toMillis ? k.updatedAt.toMillis() : 0);

const bitisZamani = (k) => {
  if (k?.completedAt?.toMillis) return k.completedAt.toMillis();
  if (k?.updatedAt?.toMillis) return k.updatedAt.toMillis();
  return 0;
};

const devamSoruNumarasi = (q, kayit) => {
  const sorular = q.sorular || [];
  if (sorular.length === 0) return 1;
  const kodlar = sorular.map((s, i) => s.kod || `q${i + 1}`);
  let idx = kodlar.indexOf(kayit?.current);
  if (idx < 0) {
    const answers = kayit?.answers || {};
    const firstEmpty = kodlar.findIndex((kod, i) => {
      const val = answers[kod];
      return !(Number.isInteger(val) && val >= 0 && val < sorular[i].siklar.length);
    });
    idx = Math.max(firstEmpty, 0);
  }
  return idx + 1;
};

export const PanelAnaKart = ({ isTr = true }) => {
  const review = useReview();
  const quizzes = useMemo(() => getVisibleVizeQuizzes(), []);

  const [authReady, setAuthReady] = useState(false);
  const [uid, setUid] = useState(null);
  const [vizeKayitlar, setVizeKayitlar] = useState({});
  const [vizeLoaded, setVizeLoaded] = useState(false);
  const [hasLearned, setHasLearned] = useState(false);
  const [progressLoaded, setProgressLoaded] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUid(u && !u.isAnonymous ? u.uid : null);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!authReady) return undefined;
    if (!uid) {
      setVizeKayitlar({});
      setVizeLoaded(true);
      setHasLearned(false);
      setProgressLoaded(true);
      return undefined;
    }

    let cancelled = false;
    setVizeLoaded(false);
    setProgressLoaded(false);

    getDoc(doc(db, 'user_vize', uid))
      .then((snap) => {
        if (!cancelled) {
          setVizeKayitlar(snap.exists() ? snap.data()?.quizzes || {} : {});
          setVizeLoaded(true);
        }
      })
      .catch((err) => {
        console.warn('[panel] user_vize okunamadı:', err);
        if (!cancelled) {
          setVizeKayitlar({});
          setVizeLoaded(true);
        }
      });

    getDocs(query(collection(db, 'user_progress'), where('userId', '==', uid), limit(1)))
      .then((snap) => {
        if (!cancelled) {
          setHasLearned(!snap.empty);
          setProgressLoaded(true);
        }
      })
      .catch((err) => {
        console.warn('[panel] user_progress okunamadı:', err);
        if (!cancelled) {
          setHasLearned(false);
          setProgressLoaded(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, uid]);

  const vizeDurum = useMemo(() => {
    const durumlar = quizzes.map((q) => {
      const kayit = vizeKayitlar[q.slug];
      return {
        q,
        kayit,
        ...getVizeDurum(q.sorular, kayit),
        t: zaman(kayit),
        bt: bitisZamani(kayit),
      };
    });
    const yarimTestler = durumlar.filter((x) => x.durum === 'devam').sort((a, b) => b.t - a.t);
    const bitmisTestler = durumlar.filter((x) => x.durum === 'bitti').sort((a, b) => b.bt - a.bt);
    const ilkBosTest = durumlar.find((x) => x.durum === 'yok') || null;
    const hicTestKaydiYok = durumlar.every((x) => x.durum === 'yok');
    const tumTestlerBitti = durumlar.length > 0 && durumlar.every((x) => x.durum === 'bitti');
    return { yarimTestler, bitmisTestler, ilkBosTest, hicTestKaydiYok, tumTestlerBitti };
  }, [quizzes, vizeKayitlar]);

  const ready = review.loaded && authReady && vizeLoaded && progressLoaded;
  if (!ready) {
    return (
      <div
        aria-hidden="true"
        className="bg-[#0f1b33] dark:bg-[#0b1426] dark:border dark:border-[#1e2e4a] rounded-[18px] min-h-[210px] sm:min-h-[230px] shadow-md animate-pulse"
      />
    );
  }

  const { yarimTestler, bitmisTestler, ilkBosTest, hicTestKaydiYok, tumTestlerBitti } = vizeDurum;

  let state = 'devam';
  if (review.dueTodayCount > 0) {
    state = 'tekrar';
  } else if (yarimTestler.length > 0) {
    state = 'yarim_test';
  } else if (!hasLearned && review.visibleCount === 0 && hicTestKaydiYok && !hasStudiedOnDevice(uid)) {
    state = 'ilk';
  } else if (ilkBosTest) {
    state = 'sira_test';
  }

  let Icon = ArrowRight;
  let etiket = '';
  let baslik = '';
  let altMetin = '';
  let dugmeMetin = '';
  let dugmeTo = '/flashcards';
  let sagSayi = null;
  let sagEtiket = '';
  let ilerleme = null;

  if (state === 'tekrar') {
    Icon = RotateCcw;
    etiket = 'BUGÜN SIRADA';
    baslik = `Bugün ${review.dueTodayCount} terim seni bekliyor`;
    sagSayi = review.dueTodayCount;
    sagEtiket = 'bugün';
    altMetin =
      review.isPaid && review.mistakeCount > 0
        ? `Tekrar listende ${review.visibleCount} terim var (${review.mistakeCount} tanesi hata defterinden). Birkaç dakika sürer.`
        : `Tekrar listende ${review.visibleCount} terim var. Birkaç dakika sürer.`;
    dugmeMetin = 'Bugünkü tekrarını yap →';
    dugmeTo = '/tekrar';
  } else if (state === 'yarim_test') {
    const aktif = yarimTestler[0];
    const numara = devamSoruNumarasi(aktif.q, aktif.kayit);
    Icon = ClipboardCheck;
    etiket = 'YARIM KALAN TEST';
    baslik = `${aktif.q.baslik} testine devam et`;
    altMetin = `${numara}. sorudan devam edeceksin.`;
    ilerleme = { cevaplanan: aktif.cevaplanan, toplam: aktif.toplam };
    dugmeMetin = 'Teste devam et →';
    dugmeTo = `/vize/${aktif.q.slug}`;
  } else if (state === 'ilk') {
    Icon = Copy;
    etiket = 'İLK ADIM';
    baslik = 'İlk 5 kartını çalış';
    altMetin = 'Hareket Terimleri destesiyle başla. Kartı çevir, anlamına bak; biliyorsan “Biliyorum”a dokun.';
    dugmeMetin = 'Kartlara başla →';
    dugmeTo = '/flashcards?category=movement_terms';
  } else if (state === 'sira_test') {
    const sonBiten = bitmisTestler[0] || null;
    Icon = ClipboardCheck;
    etiket = 'SIRADAKİ TEST';
    baslik = `${ilkBosTest.q.baslik} testini çöz`;
    sagSayi = ilkBosTest.toplam;
    sagEtiket = 'soru';
    altMetin =
      sonBiten && sonBiten.bestScore !== null
        ? `${sonBiten.q.baslik} testini bitirdin: ${sonBiten.bestScore}/${sonBiten.toplam}. Sıradaki test seni bekliyor.`
        : `${ilkBosTest.toplam} soruluk vize tarzı test.`;
    dugmeMetin = 'Teste başla →';
    dugmeTo = `/vize/${ilkBosTest.q.slug}`;
  } else {
    Icon = ArrowRight;
    etiket = 'DEVAM';
    baslik = 'Kartlarla çalışmaya devam et';
    altMetin = tumTestlerBitti
      ? 'Testlerin bitti, bugün tekrarı gelen terim yok. Yeni bir desteyle devam edebilirsin.'
      : 'Yeni bir desteyle devam edebilirsin.';
    dugmeMetin = 'Kartlara git →';
    dugmeTo = '/flashcards';
  }

  let ikincilMetin = null;
  let ikincilLink = null;

  if (state !== 'yarim_test' && yarimTestler.length > 0) {
    const y = yarimTestler[0];
    const diger = yarimTestler.length - 1;
    ikincilMetin = (
      <>
        <b>Yarım test:</b> {y.q.baslik} · {y.cevaplanan}/{y.toplam}
        {diger > 0 && (
          <>
            {' · '}
            <Link
              to="/vize"
              onClick={() => trackEvent('panel_secondary_click', { target: 'yarim_test' })}
              className="font-bold text-[#2563eb] hover:underline"
            >
              +{diger} test daha
            </Link>
          </>
        )}
      </>
    );
    ikincilLink = { to: `/vize/${y.q.slug}`, label: 'Devam et →', target: 'yarim_test' };
  } else if (state !== 'tekrar' && review.visibleCount > 0) {
    const siradakiMetin = review.nextDueIso
      ? formatDueLabel(review.nextDueIso, true).toLocaleLowerCase('tr-TR')
      : null;
    if (review.reviewedTodayCount > 0) {
      ikincilMetin = siradakiMetin
        ? `Bugünlük tekrarın tamam · sıradaki tekrar ${siradakiMetin}`
        : 'Bugünlük tekrarın tamam';
    } else {
      ikincilMetin = siradakiMetin
        ? `Sıradaki tekrar ${siradakiMetin} · listende ${review.visibleCount} terim`
        : `Listende ${review.visibleCount} terim var, planlı tekrar yok`;
      ikincilLink = { to: '/favorilerim', label: 'Listem →', target: 'liste' };
    }
  } else if (state === 'ilk') {
    ikincilMetin = 'Vize tarzı testler de seni bekliyor';
    ikincilLink = { to: '/vize', label: 'Testleri gör →', target: 'testler' };
  } else if (review.visibleCount === 0 && state !== 'ilk') {
    ikincilMetin = 'Tekrar listen boş. Terim kartlarındaki kalbe dokunarak ekleyebilirsin.';
    ikincilLink = { to: '/study', label: 'Terimler →', target: 'terimler' };
  }

  const yuzde =
    ilerleme && ilerleme.toplam > 0 ? Math.round((ilerleme.cevaplanan / ilerleme.toplam) * 100) : 0;

  return (
    <div className="flex flex-col gap-3" data-lang={isTr ? 'tr' : 'en'}>
      <section className="bg-[#0f1b33] dark:bg-[#0b1426] dark:border dark:border-[#1e2e4a] rounded-[18px] p-[22px_18px_18px] sm:p-7 text-white flex flex-col gap-4 shadow-md text-left">
        <div className="flex justify-between items-start gap-3">
          <div className="flex flex-col gap-2.5 min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="w-[30px] h-[30px] rounded-[9px] bg-[#5eead4]/15 grid place-items-center shrink-0">
                <Icon className="w-[17px] h-[17px] text-[#5eead4]" aria-hidden="true" />
              </span>
              <span className="font-extrabold text-[11px] tracking-[0.14em] text-[#8fb3ff] uppercase">
                {etiket}
              </span>
            </div>
            <h2 className="font-['Lora',Georgia,serif] font-semibold text-[23px] sm:text-[28px] leading-[1.25] m-0">
              {baslik}
            </h2>
            <p className="text-[14px] leading-[1.5] text-[#c3cee0] m-0">{altMetin}</p>
            {ilerleme && (
              <div className="flex flex-col gap-1.5">
                <div
                  className="h-1.5 rounded-full bg-white/15 overflow-hidden"
                  role="progressbar"
                  aria-valuenow={ilerleme.cevaplanan}
                  aria-valuemin={0}
                  aria-valuemax={ilerleme.toplam}
                >
                  <div className="h-full rounded-full bg-[#5eead4]" style={{ width: `${yuzde}%` }} />
                </div>
                <span className="text-[12px] font-bold text-[#b8c4d9]">
                  {ilerleme.cevaplanan} / {ilerleme.toplam} soru cevaplandı
                </span>
              </div>
            )}
          </div>
          {sagSayi !== null && (
            <div className="text-right shrink-0">
              <div className="font-extrabold text-[32px] sm:text-[36px] leading-none">{sagSayi}</div>
              <div className="text-[12px] font-semibold text-[#b8c4d9] mt-1">{sagEtiket}</div>
            </div>
          )}
        </div>
        <Link
          to={dugmeTo}
          onClick={() => trackEvent('panel_main_cta_click', { state })}
          className="min-h-[50px] rounded-[12px] bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-extrabold text-[15px] flex items-center justify-center transition-colors"
        >
          {dugmeMetin}
        </Link>
      </section>

      {ikincilMetin && (
        <div className="bg-white dark:bg-card border border-[#e5e9f2] dark:border-border rounded-[12px] px-3.5 py-3 flex items-center justify-between gap-2.5 text-left">
          <span className="text-[13px] leading-[1.45] text-[#3c4858] dark:text-foreground/80">
            {ikincilMetin}
          </span>
          {ikincilLink && (
            <Link
              to={ikincilLink.to}
              onClick={() => trackEvent('panel_secondary_click', { target: ikincilLink.target })}
              className="shrink-0 font-extrabold text-[13px] text-[#2563eb] hover:underline min-h-[44px] flex items-center"
            >
              {ikincilLink.label}
            </Link>
          )}
        </div>
      )}
    </div>
  );
};

export default PanelAnaKart;
