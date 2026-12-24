import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '@/context/LanguageContext';
import { getUser, getUserTrialState, formatTurkishName } from '@/utils/storage';
import { auth, db } from '@/firebase/config';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { openPaddleCheckout, getPriceIdForPlan, PADDLE_PRICE_ID, IS_PAYMENT_ACTIVE } from '@/services/paddle';
import { changePlan } from '@/services/subscriptionService';
import { checkIsPro, isLegacyBasic, getPreviewRole } from '@/utils/planAccess';
import { updateCanonicalUrl } from '@/utils/seo';
import { toast } from 'sonner';
import { saveReturnTo, clearReturnTo } from '@/utils/returnTo';
import { CATEGORY_COUNT } from '@/data/categories';
import { getInitialTermCount, roundDownToTen } from '@/services/termCountService';

const TERM_COUNT = `${roundDownToTen(getInitialTermCount())}+`;

const TRANSLATIONS = {
  tr: {
    nav1: 'Panelim',
    nav2: 'Çalışma / Sözlük',
    nav3: 'Morfemler',
    nav4: 'Oyunlar',
    nav6: 'Tarifeler',
    trial: 'Deneme',
    trialUpper: '3 GÜNLÜK DENEME',
    daysLeft: 'gün kaldı',
    currentPlan: 'MEVCUT PLAN',
    title: "Yanlış yaptığın terim, öğrenene kadar önüne gelsin.",
    sub: "Pro'da oyunlar sınırsız, hata defteri açık, tüm terimler aralıklı tekrarda. 3 gün ücretsiz dene.",
    titleVisitor: "Yanlış yaptığın terim, öğrenene kadar önüne gelsin.",
    subVisitor: "Pro'da oyunlar sınırsız, hata defteri açık, tüm terimler aralıklı tekrarda. 3 gün ücretsiz dene.",
    trialNote: "Deneme için kart bilgisi gerekir. Bugün ₺0 çekilir. 3 gün içinde iptal edersen ücret alınmaz, etmezsen yıllık ücret çekilir.",
    lifeNote: "Deneme yok. Bugün tek seferlik ₺5.990 çekilir, yenileme ücreti yoktur.",
    tabNames: ['Pro', 'Ömür Boyu'],
    monthly: 'Aylık',
    yearly: 'Yıllık',
    compare: 'ÖZELLİKLER',
    pFree: 'ÜCRETSİZ',
    pPro: 'PRO',
    pLife: 'ÖMÜR BOYU',
    cancel: "İstediğin an iptal",
    vat: 'Fiyatlara KDV dahil',
    secure: '256-bit güvenli ödeme',
    perMo: '/ ay',
    perYr: '/ yıl',
    perOnce: 'tek ödeme',
    free: '₺0',
    plans: [
      {
        name: 'Pro',
        tag: "Sınırsız oyun, hata defteri, tüm terimlerde tekrar.",
        badge: 'Lansman fiyatı',
        mo: null,
        yrp: '₺2.000',
        noteYr: '3 gün ücretsiz · Sonra ₺2.000/yıl (₺167/ay)',
        noteMo: 'Sadece yıllık · ₺167/ay',
        cta: '3 Gün Ücretsiz Dene',
        feats: [
          ['✓', "Sınırsız Eşleştirme, Quiz ve Morfem Yapıcı (ücretsizde haftada 5'er)"],
          ['✓', "Hata defteri: oyunda yanlış yaptığın terimler otomatik tekrara girer"],
          ['✓', "Tüm terimlerde favori + aralıklı tekrar (ücretsizde 20 terim)"],
          ['✓', "540+ morfemin tamamı (ücretsizde 50)"],
          ['✓', `${TERM_COUNT} terim, ${CATEGORY_COUNT} kategori ve vize testleri (ücretsizde de açık)`],
          ['✓', "Gelecek modüller dahil"]
        ]
      },
      {
        name: 'Ömür Boyu',
        tag: 'Bir kez öde süresiz kullan.',
        badge: 'Lansman fiyatı',
        once: '₺5.990',
        note: 'Tek ödeme · Deneme süresi yoktur (Doğrudan satın alma)',
        cta: 'Ömür Boyu Satın Al',
        feats: [
          ['✓', "Pro'daki her şey"],
          ['✓', "Yıllık yenileme yok, tek ödeme"],
          ['✓', "Gelecek modüller dahil"]
        ]
      }
    ],
    rows: [
      ["Terimler", `${TERM_COUNT} · ${CATEGORY_COUNT} kategori`, `${TERM_COUNT} · ${CATEGORY_COUNT} kategori`, `${TERM_COUNT} · ${CATEGORY_COUNT} kategori`],
      ["Vize testleri", "Açık", "Açık", "Açık"],
      ['Morfem kütüphanesi', '50', '540+ (Tümü)', '540+ (Tümü)'],
      ['Flashcard · Eşleştirme', 'Flashcard sınırsız · Eşleştirme haftada 5', 'Sınırsız', 'Sınırsız'],
      ['Quiz · Morfem Yapıcı', "Haftada 5'er hak", "Sınırsız", "Sınırsız"],
      ['İlerleme takibi', 'Açık', 'Açık', 'Açık'],
      ['Favoriler + aralıklı tekrar', '20 terim', 'Tüm terimler', 'Tüm terimler'],
      ['Hata defteri (oyun yanlışları)', '–', '✓', '✓'],
      ['Gelecek modüller dahil', '–', '✓', '✓'],
      ['3 Gün Ücretsiz Deneme (₺0)', '–', '✓', '– (Doğrudan Satın Alma)'],
      ['Faturalandırma', 'Ücretsiz', 'Yıllık', 'Tek Seferlik (Süresiz)']
    ]
  },
  en: {
    nav1: 'Dashboard',
    nav2: 'Study / Glossary',
    nav3: 'Morphemes',
    nav4: 'Games',
    nav6: 'Pricing',
    trial: 'Trial',
    trialUpper: '3-DAY TRIAL',
    daysLeft: 'days left',
    currentPlan: 'CURRENT PLAN',
    title: "Terms you miss keep coming back until you learn them.",
    sub: "Pro gives you unlimited games, the mistake notebook and spaced repetition on every term. Try it free for 3 days.",
    titleVisitor: "Terms you miss keep coming back until you learn them.",
    subVisitor: "Pro gives you unlimited games, the mistake notebook and spaced repetition on every term. Try it free for 3 days.",
    trialNote: "A card is required for the trial. ₺0 today. Cancel within 3 days and you pay nothing; otherwise the yearly fee is charged.",
    lifeNote: "No trial. A one-time ₺5,990 is charged today, with no renewal fee.",
    tabNames: ['Pro', 'Lifetime'],
    monthly: 'Monthly',
    yearly: 'Yearly',
    compare: 'FEATURES',
    pFree: 'FREE',
    pPro: 'PRO',
    pLife: 'LIFETIME',
    cancel: "Cancel anytime",
    vat: 'VAT included',
    secure: '256-bit secure payment',
    perMo: '/ mo',
    perYr: '/ yr',
    perOnce: 'one-time',
    free: '₺0',
    plans: [
      {
        name: 'Pro',
        tag: "Unlimited games, mistake notebook, review on every term.",
        badge: 'Launch price',
        mo: null,
        yrp: '₺2,000',
        noteYr: '3 days free · Then ₺2,000/yr (₺167/mo)',
        noteMo: 'Yearly only · ₺167/mo',
        cta: 'Start 3-Day Free Trial',
        feats: [
          ['✓', "Unlimited Matching, Quiz and Morpheme Builder (5 per week each on Free)"],
          ['✓', "Mistake notebook: terms you miss in games enter review automatically"],
          ['✓', "Favorites + spaced repetition on every term (20 terms on Free)"],
          ['✓', "All 540+ morphemes (50 on Free)"],
          ['✓', `${TERM_COUNT} terms, ${CATEGORY_COUNT} categories and exam tests (also on Free)`],
          ['✓', "Future modules included"]
        ]
      },
      {
        name: 'Lifetime',
        tag: 'Pay once, use forever.',
        badge: 'Launch price',
        once: '₺5,990',
        note: 'One payment · No trial period (Direct purchase)',
        cta: 'Buy Lifetime Plan',
        feats: [
          ['✓', "Everything in Pro"],
          ['✓', "No yearly renewal, one payment"],
          ['✓', "Future modules included"]
        ]
      }
    ],
    rows: [
      ["Terms", `${TERM_COUNT} · ${CATEGORY_COUNT} categories`, `${TERM_COUNT} · ${CATEGORY_COUNT} categories`, `${TERM_COUNT} · ${CATEGORY_COUNT} categories`],
      ["Exam tests", "Open", "Open", "Open"],
      ['Morpheme library', '50', '540+ (All)', '540+ (All)'],
      ['Flashcard · Matching', 'Unlimited Flashcards · Match 5/week', 'Unlimited', 'Unlimited'],
      ['Quiz · Morpheme Builder', '5 plays/week each', "Unlimited", "Unlimited"],
      ['Progress tracking', 'On', 'Unlocked', 'Unlocked'],
      ['Favorites + spaced repetition', '20 terms', 'All terms', 'All terms'],
      ['Mistake notebook (game mistakes)', '–', '✓', '✓'],
      ['Future modules included', '–', '✓', '✓'],
      ['3-Day Free Trial (₺0)', '–', '✓', '– (Direct Purchase)'],
      ['Billing', 'Free', 'Yearly', 'One-time (Lifetime)']
    ]
  }
};

export const PricingView = () => {
  const navigate = useNavigate();
  const { currentLanguage } = useLanguage();
  const [mobileTab, setMobileTab] = useState(0); // 0: Pro, 1: Ömür Boyu
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const previewRole = getPreviewRole();
  const [userData, setUserData] = useState(null);
  const [isUserPro, setIsUserPro] = useState(previewRole === 'pro');

  const isTr = currentLanguage === 'tr';
  const yr = true;
  const t = TRANSLATIONS[isTr ? 'tr' : 'en'];

  const [currentUser, setCurrentUser] = useState(() => {
    if (previewRole) {
      return { uid: 'preview-uid', email: 'dr.kaya@healthlexmed.com', displayName: 'Dr. Ahmet Kaya' };
    }
    return auth?.currentUser || getUser();
  });

  useEffect(() => {
    updateCanonicalUrl('https://www.healthlexmed.com/pricing');
  }, []);

  // Ödeme sonrası "kaldığın yere dön": ?returnTo= güvenliyse oturuma kaydedilir (4c).
  // Parametresiz gelişte eski kayıt silinir; kayıt/giriş dönüşündeki (?checkout= ya da seçili plan) kayıt korunur.
  // Bu efekt, aşağıdaki otomatik checkout efektinden önce çalışmalı (healthlex_selected_plan orada siliniyor).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawReturnTo = params.get('returnTo');
    if (rawReturnTo) {
      saveReturnTo(rawReturnTo);
      return;
    }
    let pendingPlan = null;
    try {
      pendingPlan = sessionStorage.getItem('healthlex_selected_plan');
    } catch (e) {}
    if (!params.has('checkout') && !pendingPlan) {
      clearReturnTo();
    }
  }, []);

  useEffect(() => {
    if (previewRole) return;
    const unsub = onAuthStateChanged(auth, (usr) => {
      setCurrentUser(usr || getUser());
    });
    return () => unsub();
  }, [previewRole]);
  const userUid = currentUser?.uid;
  const trialState = getUserTrialState(currentUser);
  const trialDaysLeft = trialState.daysLeft;

  // Plan ve Pro Durumu Kontrolü (Firestore canlı dinleme + localStorage fallback)
  useEffect(() => {
    if (previewRole) {
      setUserData({ isPro: previewRole === 'pro' });
      return;
    }
    const uid = userUid || auth?.currentUser?.uid;
    if (!uid) {
      const localUser = getUser();
      setUserData(localUser);
      setIsUserPro(checkIsPro(localUser));
      return;
    }

    try {
      const userDocRef = doc(db, 'users', uid);
      const unsub = onSnapshot(userDocRef, (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          setUserData(data);
          setIsUserPro(checkIsPro(data));
        } else {
          const local = getUser();
          setUserData(local);
          setIsUserPro(checkIsPro(local));
        }
      }, (err) => {
        console.warn('[Pricing] Could not read user pro status:', err);
        const local = getUser();
        setUserData(local);
        setIsUserPro(checkIsPro(local));
      });
      return () => unsub();
    } catch (e) {
      console.warn('[Pricing] Firestore snapshot error:', e);
    }
  }, [previewRole, userUid]);

  // Kullanıcının mevcut planının tespiti (subscriptionStatus, plan, isLifetime, isPro)
  const userCurrentPlan = useMemo(() => {
    const data = userData || (currentUser?.uid ? currentUser : null) || getUser() || {};
    
    // 1. Ömür Boyu VIP (tek seferlik ödeme, süresiz tam erişim)
    const isLifetime = data.isLifetime === true || 
      data.planType === 'lifetime' || 
      (data.plan || '').toLowerCase().includes('lifetime') || 
      (data.plan || '').toLowerCase().includes('ömür');
    if (isLifetime) return 'lifetime';

    // Eski Temel plan kaydı: aktif ücretli plan sayılmaz
    if (isLegacyBasic(data)) return null;

    const subStatus = (data.subscriptionStatus || '').toLowerCase();
    const isProFlag = data.isPro === true || data.planType === 'pro' || (data.plan || '').toLowerCase().includes('pro');

    // Aktif abonelik kontrolü
    const hasActiveSubscription = subStatus === 'active' || subStatus === 'trialing' || subStatus === 'past_due' || isProFlag;
    if (!hasActiveSubscription || subStatus === 'canceled' || subStatus === 'free') {
      return null;
    }

    if (isProFlag) return 'pro';
    if ((data.plan || '').toLowerCase().includes('pro')) return 'pro';

    return null;
  }, [userData, currentUser]);

  const selPlan = t.plans[mobileTab] || t.plans[0];
  const isMobPro = mobileTab === 0;
  const isMobLife = mobileTab === 1;

  let mobPrice = selPlan.yrp;
  let mobPer = t.perYr;
  let mobNote = selPlan.noteYr;

  if (isMobLife) {
    mobPrice = selPlan.once;
    mobPer = t.perOnce;
    mobNote = selPlan.note;
  } else if (isMobPro) {
    mobPrice = selPlan.yrp;
    mobPer = t.perYr;
    mobNote = selPlan.noteYr;
  }

  const isCurrentMobilePlan =
    (mobileTab === 0 && userCurrentPlan === 'pro') ||
    (mobileTab === 1 && userCurrentPlan === 'lifetime');

  const handlePlanClick = async (planIndex) => {
    const clickedPlanKey = planIndex === 0 ? 'pro' : 'lifetime';

    if (userCurrentPlan === 'lifetime') {
      toast.info(isTr ? 'Zaten Ömür Boyu VIP üyeliğin bulunmaktadır.' : 'You already have Lifetime VIP access.');
      return;
    }

    if (userCurrentPlan === clickedPlanKey) {
      // Zaten bu planda, tekrar satın almaya izin verme
      navigate('/dashboard');
      return;
    }

    // Auth Guard — Oturumu olmayan misafir kullanıcılar için
    if (!currentUser) {
      try {
        sessionStorage.setItem('healthlex_selected_plan', clickedPlanKey);
      } catch (e) {}
      const loginMsg = isTr
        ? 'İşleme devam etmek için lütfen önce ücretsiz hesap oluştur veya giriş yap.'
        : 'Please create a free account or sign in to continue.';
      toast.info(loginMsg, { duration: 4000 });
      navigate(`/register?plan=${clickedPlanKey}&redirect=${encodeURIComponent('/pricing')}`);
      return;
    }

    if (!IS_PAYMENT_ACTIVE) {
      toast.info(isTr ? 'Ödeme sistemi yakında aktif olacak.' : 'Payment system coming soon.');
      return;
    }

    // Kullanıcının mevcut aktif aboneliği varsa → merkezi changePlan servisi
    const hasActiveSub = !!(userData?.paddleSubscriptionId);
    if (hasActiveSub && userCurrentPlan && clickedPlanKey !== userCurrentPlan) {
      if (clickedPlanKey === 'lifetime' && userData?.paddleSubscriptionId) {
        const confirmed = window.confirm(
          isTr
            ? 'Mevcut yıllık aboneliğin ANINDA iptal edilecek ve Ömür Boyu satın alma ekranı açılacak. Kalan süren için iade yapılmayacak. Onaylıyor musun?'
            : 'Your current subscription will be cancelled immediately and the Lifetime checkout will open. No refund for unused time. Proceed?'
        );
        if (!confirmed) return;
      }

      setCheckoutLoading(true);
      try {
        // auth.currentUser — Pricing'de firebaseUser state yok, doğrudan auth.currentUser kullanılır
        const firebaseUser = auth.currentUser;
        const result = await changePlan({
          firebaseUser,
          firestoreData: userData,
          targetPlanKey: clickedPlanKey,
          currentPlanKey: userCurrentPlan,
          isTr
        });

        if (result.success && !result.requiresCheckout) {
          toast.success(
            isTr
              ? 'Planın başarıyla değiştirildi 🎉'
              : 'Your plan has been updated successfully 🎉'
          );
        } else if (!result.success && result.error) {
          toast.error(result.error);
        }
        // requiresCheckout = true → openPaddleCheckout servis içinde zaten açıldı
      } catch (err) {
        console.error('[Pricing] Plan change error:', err);
        toast.error(isTr ? 'Beklenmeyen bir hata oluştu.' : 'An unexpected error occurred.');
      } finally {
        setCheckoutLoading(false);
      }
      return;
    }

    // Yeni kullanıcı (abonelik yok) veya ilk kez satın alma → doğrudan checkout
    const planTitle = clickedPlanKey === 'pro'
      ? 'Annual Pro Membership'
      : 'Lifetime Membership';

    setCheckoutLoading(true);
    try {
      await openPaddleCheckout({
        priceId: getPriceIdForPlan(clickedPlanKey),
        customerEmail: currentUser?.email || undefined,
        customData: {
          plan: planTitle,
          planId: clickedPlanKey,
          billingPeriod: clickedPlanKey === 'lifetime' ? 'lifetime' : 'yearly',
          userId: currentUser?.uid || 'unknown'
        }
      });
    } catch (err) {
      console.error('Checkout error:', err);
    } finally {
      setCheckoutLoading(false);
    }
  };


  // Kayıt sonrası seçili planla gelindiğinde otomatik checkout başlatma
  useEffect(() => {
    if (!currentUser || checkoutLoading) return;
    const params = new URLSearchParams(window.location.search);
    let planToCheckout = params.get('checkout');
    if (!planToCheckout) {
      try {
        planToCheckout = sessionStorage.getItem('healthlex_selected_plan');
      } catch (e) {}
    }

    if (planToCheckout && ['pro', 'lifetime'].includes(planToCheckout)) {
      try {
        sessionStorage.removeItem('healthlex_selected_plan');
      } catch (e) {}

      if (params.has('checkout')) {
        params.delete('checkout');
        const remaining = params.toString();
        const newUrl = window.location.pathname + (remaining ? `?${remaining}` : '');
        window.history.replaceState({}, '', newUrl);
      }

      const planIndex = planToCheckout === 'lifetime' ? 1 : 0;
      setTimeout(() => {
        handlePlanClick(planIndex);
      }, 400);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser]);

  return (
    <div className="min-h-screen bg-background text-foreground antialiased transition-colors flex flex-col justify-between">
      {/* ==================================================================== */}
      {/* 1) MOBİL GÖRÜNÜM (lg:hidden): 2 SEÇENEK TABLI & TEK KART TASARIMI */}
      {/* ==================================================================== */}
      <div className="w-full flex lg:hidden flex-col gap-4 max-w-md mx-auto px-4 py-6 pb-44">
        {/* Mobil Üst Başlık Kartı (Dark Banner) */}
        <div className="bg-[#0f1b33] dark:bg-slate-900 text-white rounded-2xl p-5 shadow-sm flex flex-col gap-3">
          <div className="flex items-center justify-end">
            {currentUser ? (
              <button
                onClick={() => navigate('/dashboard')}
                className="text-xs font-bold text-white/90 hover:text-white underline cursor-pointer"
              >
                {isTr ? 'Panelim' : 'Dashboard'}
              </button>
            ) : (
              <button
                onClick={() => navigate('/login')}
                className="text-xs font-bold text-white/90 hover:text-white underline cursor-pointer"
              >
                {isTr ? 'Giriş yap' : 'Log in'}
              </button>
            )}
          </div>

          <div>
            <h1 className="m-0 font-serif font-semibold text-2xl leading-snug text-white">
              {t.titleVisitor}
            </h1>
            <p className="m-0 text-xs sm:text-sm text-slate-300 leading-relaxed mt-2">
              {t.subVisitor}
            </p>
          </div>
        </div>

        {/* 2 Segmentli Plan Tab Seçici ([Pro] [Ömür]) */}
        <div className="flex bg-card border border-border rounded-xl p-1 font-bold text-xs shadow-xs select-none">
          {t.tabNames.map((name, idx) => {
            const isSelected = mobileTab === idx;
            return (
              <button
                key={idx}
                onClick={() => setMobileTab(idx)}
                className={`flex-1 py-2.5 rounded-lg text-center transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-[#0f1b33] dark:bg-primary text-white shadow-xs font-extrabold'
                    : 'text-muted-foreground hover:text-foreground font-semibold'
                }`}
              >
                {name}
              </button>
            );
          })}
        </div>

        {/* Seçili Plan Kartı */}
        <div
          className={`bg-card border rounded-2xl p-5 sm:p-6 flex flex-col gap-4 relative shadow-sm transition-all ${
            isMobPro ? 'border-primary ring-2 ring-primary/20' : 'border-border'
          }`}
        >
          {/* Rozet */}
          {isCurrentMobilePlan ? (
            <span className="absolute -top-3 left-5 bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-extrabold text-[10px] tracking-wider py-1 px-3 rounded-md shadow-xs">
              {isTr ? 'MEVCUT PLANIN' : 'CURRENT PLAN'}
            </span>
          ) : (
            selPlan.badge && (
              <span
                className={`absolute -top-3 left-5 text-white font-extrabold text-[10px] tracking-wider py-1 px-3 rounded-md shadow-xs ${
                  isMobLife ? 'bg-gradient-to-r from-blue-600 to-indigo-600' : 'bg-orange-500'
                }`}
              >
                {selPlan.badge}
              </span>
            )
          )}

          <div>
            <div className="font-extrabold text-lg sm:text-xl text-foreground">{selPlan.name}</div>
            <div className="font-normal text-xs sm:text-sm leading-snug text-muted-foreground mt-1">
              {selPlan.tag}
            </div>
          </div>

          {/* Fiyat Alanı */}
          <div className="flex flex-col gap-1">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="font-extrabold text-3xl sm:text-4xl text-foreground tracking-tight">
                {mobPrice}
              </span>
              {mobPer && <span className="font-semibold text-xs sm:text-sm text-muted-foreground">{mobPer}</span>}
            </div>
            <span className="text-xs text-muted-foreground">{mobNote}</span>
          </div>

          {/* Özellik Listesi */}
          <div className="flex flex-col gap-2.5 border-t border-border/80 pt-4">
            {selPlan.feats.map((f, fIdx) => {
              const isChecked = f[0] === '✓';
              return (
                <div
                  key={fIdx}
                  className={`flex gap-2.5 items-start text-xs sm:text-sm leading-snug font-medium ${
                    isChecked ? 'text-foreground' : 'text-muted-foreground/60'
                  }`}
                >
                  <span
                    className={`font-extrabold flex-none ${
                      isChecked ? 'text-primary' : 'text-muted-foreground/40'
                    }`}
                  >
                    {f[0]}
                  </span>
                  <span>{f[1]}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Karşılaştırma Tablosu (Mobil & Tablet) */}
        <div className="w-full bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
          <div className="grid grid-cols-[1.35fr_1fr_1fr_1fr] sm:grid-cols-[1.4fr_1fr_1fr_1fr] gap-x-1.5 sm:gap-x-3 p-3 sm:p-5 border-b border-border font-extrabold text-[11px] sm:text-sm tracking-wider text-muted-foreground uppercase bg-muted/30 items-center">
            <span className="col-span-1">{t.compare}</span>
            <span className="text-center">{t.pFree}</span>
            <span className="text-center text-primary font-black">{t.pPro}</span>
            <span className="text-center">{t.pLife}</span>
          </div>

          <div className="divide-y divide-border/60">
            {t.rows.map((r, rIdx) => (
              <div
                key={rIdx}
                className="grid grid-cols-[1.35fr_1fr_1fr_1fr] sm:grid-cols-[1.4fr_1fr_1fr_1fr] gap-x-1.5 sm:gap-x-3 p-3 sm:p-5 text-[12px] sm:text-[15px] leading-snug font-semibold text-foreground items-center hover:bg-muted/20 transition-colors"
              >
                <span className="col-span-1 text-muted-foreground font-medium break-words">{r[0]}</span>
                <span className="text-center text-muted-foreground font-semibold break-words">{r[1]}</span>
                <span className="text-center text-primary font-bold break-words">{r[2]}</span>
                <span className="text-center text-foreground font-bold break-words">{r[3]}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Hazırlayan & İletişim Kutusu */}
        <div className="w-full bg-card border border-border rounded-xl px-4 py-3 text-xs text-muted-foreground leading-relaxed text-center">
          {isTr
            ? "HealthLexMed'i fizyoterapist Sıddık Çiçek hazırlıyor. Ödeme ya da üyelikle ilgili sorun için: "
            : "HealthLexMed is built by physiotherapist Sıddık Çiçek. Questions about payment or membership: "}
          <a
            href="mailto:help@healthlexmed.com"
            className="text-primary font-medium hover:underline break-all"
          >
            help@healthlexmed.com
          </a>
        </div>

        {/* Güven Rozeti */}
        <div className="text-center font-semibold text-xs text-muted-foreground py-1">
          ✓ {t.cancel} · ✓ {t.vat} · 🔒 {t.secure}
        </div>

        {/* Mobil Alt Yapışkan CTA Alanı */}
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-card/95 backdrop-blur-md border-t border-border p-3 sm:p-4 shadow-lg lg:hidden flex flex-col gap-2">
          {(() => {
            const isMobLifetimeLocked = userCurrentPlan === 'lifetime' && mobileTab === 0;
            const showMobNote = !isCurrentMobilePlan && !isMobLifetimeLocked;

            return (
              <>
                <button
                  onClick={() => handlePlanClick(mobileTab)}
                  disabled={checkoutLoading || isCurrentMobilePlan || isMobLifetimeLocked}
                  className={`w-full text-center font-bold text-sm sm:text-base py-3 px-4 rounded-xl transition-all shadow-sm ${
                    isCurrentMobilePlan
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 cursor-not-allowed opacity-90'
                      : isMobLifetimeLocked
                      ? 'bg-muted text-muted-foreground border border-border cursor-not-allowed opacity-75'
                      : isMobPro
                      ? 'bg-gradient-to-r from-[#2b7fff] to-[#5aa9ff] hover:from-[#2563eb] hover:to-[#3b82f6] text-white shadow-md cursor-pointer'
                      : 'bg-primary text-primary-foreground cursor-pointer'
                  }`}
                >
                  {isCurrentMobilePlan
                    ? (isTr ? 'Mevcut Planın' : 'Current Plan')
                    : isMobLifetimeLocked
                    ? (isTr ? 'Zaten Ömür Boyu Erişimin Var' : 'Already Have Lifetime Access')
                    : `${selPlan.cta} →`}
                </button>
                {showMobNote && (
                  <p className="m-0 text-xs text-muted-foreground text-center leading-snug">
                    {isMobPro ? t.trialNote : t.lifeNote}
                  </p>
                )}
              </>
            );
          })()}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* 2) MASAÜSTÜ GÖRÜNÜM (hidden lg:flex): 2'Lİ GENİŞ KART IZGARASI & TABLO */}
      {/* ==================================================================== */}
      <div className="hidden lg:flex w-full max-w-6xl xl:max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 flex-col gap-12 items-center flex-1">
        
        {/* Başlık */}
        <div className="text-center flex flex-col gap-3.5 items-center max-w-4xl w-full">
          <h1 className="m-0 font-serif font-semibold text-3xl sm:text-4xl lg:text-[44px] leading-tight text-foreground">
            {t.title}
          </h1>
          <p className="m-0 text-base sm:text-lg leading-relaxed text-muted-foreground max-w-3xl">
            {t.sub}
          </p>
        </div>

        {/* 2 Plan Kartı */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 xl:gap-8 w-full max-w-4xl items-stretch">
          {t.plans.map((p, idx) => {
            const isPro = idx === 0;
            const isLife = idx === 1;

            let price = p.yrp;
            let per = t.perYr;
            let note = p.noteYr;

            if (isLife) {
              price = p.once;
              per = t.perOnce;
              note = p.note;
            } else if (isPro) {
              price = p.yrp;
              per = t.perYr;
              note = p.noteYr;
            }

            const isCardCurrentPlan =
              (idx === 0 && userCurrentPlan === 'pro') ||
              (idx === 1 && userCurrentPlan === 'lifetime');

            const isCardLifetimeLocked = userCurrentPlan === 'lifetime' && idx === 0;

            return (
              <div
                key={idx}
                className={`bg-card border rounded-2xl p-6 xl:p-8 2xl:p-9 flex flex-col gap-5 relative shadow-sm transition-all duration-200 ${
                  isPro
                    ? 'border-primary ring-2 ring-primary/20 shadow-md lg:-translate-y-1'
                    : 'border-border hover:border-border/80'
                }`}
              >
                {/* Rozetler */}
                {isCardCurrentPlan ? (
                  <span className="absolute -top-3 left-6 bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-extrabold text-[11px] tracking-wide py-1 px-3.5 rounded-full shadow-xs">
                    {isTr ? 'MEVCUT PLANIN' : 'CURRENT PLAN'}
                  </span>
                ) : (
                  p.badge && (
                    <span className={`absolute -top-3 left-6 text-white font-extrabold text-[11px] tracking-wide py-1 px-3.5 rounded-full shadow-xs ${
                      isLife ? 'bg-gradient-to-r from-blue-600 to-indigo-600' : 'bg-amber-500'
                    }`}>
                      {p.badge}
                    </span>
                  )
                )}

                <div>
                  <div className="font-extrabold text-[17px] xl:text-[19px] text-foreground">{p.name}</div>
                  <div className="font-normal text-[13.5px] xl:text-[14.5px] leading-snug text-muted-foreground mt-1 min-h-[40px]">
                    {p.tag}
                  </div>
                </div>

                {/* Fiyat Alanı */}
                <div className="flex flex-col gap-1">
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-extrabold text-3xl sm:text-4xl xl:text-[42px] text-foreground tracking-tight">
                      {price}
                    </span>
                    {per && <span className="font-semibold text-sm xl:text-base text-muted-foreground">{per}</span>}
                  </div>
                  <span className="text-xs xl:text-sm text-muted-foreground">{note}</span>
                </div>

                {/* Buton */}
                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => handlePlanClick(idx)}
                    disabled={checkoutLoading || isCardCurrentPlan || isCardLifetimeLocked}
                    className={`w-full text-center font-bold text-[14px] xl:text-[15px] py-3.5 px-4 rounded-xl transition-all shadow-xs ${
                      isCardCurrentPlan
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 cursor-not-allowed opacity-90'
                      : isCardLifetimeLocked
                        ? 'bg-muted text-muted-foreground border border-border cursor-not-allowed opacity-75'
                        : isPro
                        ? 'bg-gradient-to-r from-[#2b7fff] to-[#5aa9ff] hover:from-[#2563eb] hover:to-[#3b82f6] text-white shadow-md hover:shadow-lg cursor-pointer'
                        : 'bg-primary text-primary-foreground hover:opacity-90 cursor-pointer'
                    }`}
                  >
                    {isCardCurrentPlan
                      ? (isTr ? 'Mevcut Planın' : 'Current Plan')
                      : isCardLifetimeLocked
                      ? (isTr ? 'Zaten Ömür Boyu Erişimin Var' : 'Already Have Lifetime Access')
                      : p.cta}
                  </button>
                  {!isCardCurrentPlan && !isCardLifetimeLocked && (
                    <p className="m-0 text-xs text-muted-foreground leading-relaxed text-center">
                      {isPro ? t.trialNote : t.lifeNote}
                    </p>
                  )}
                </div>

                {/* Özellik Maddeleri */}
                <div className="flex flex-col gap-3 border-t border-border/80 pt-5 mt-auto">
                  {p.feats.map((f, fIdx) => {
                    const isChecked = f[0] === '✓';
                    return (
                      <div
                        key={fIdx}
                        className={`flex gap-3 items-start text-[13.5px] xl:text-[14.5px] leading-snug font-medium ${
                          isChecked ? 'text-foreground' : 'text-muted-foreground/60'
                        }`}
                      >
                        <span
                          className={`font-extrabold flex-none ${
                            isChecked ? 'text-primary' : 'text-muted-foreground/40'
                          }`}
                        >
                          {f[0]}
                        </span>
                        <span>{f[1]}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Karşılaştırma Tablosu */}
        <div className="w-full max-w-4xl bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
          <div className="grid grid-cols-[1.35fr_1fr_1fr_1fr] sm:grid-cols-[1.4fr_1fr_1fr_1fr] gap-x-1.5 sm:gap-x-3 p-3 sm:p-5 xl:p-6 2xl:p-7 border-b border-border font-extrabold text-[11px] sm:text-sm tracking-wider text-muted-foreground uppercase bg-muted/30 items-center">
            <span className="col-span-1">{t.compare}</span>
            <span className="text-center">{t.pFree}</span>
            <span className="text-center text-primary font-black">{t.pPro}</span>
            <span className="text-center">{t.pLife}</span>
          </div>

          <div className="divide-y divide-border/60">
            {t.rows.map((r, rIdx) => (
              <div
                key={rIdx}
                className="grid grid-cols-[1.35fr_1fr_1fr_1fr] sm:grid-cols-[1.4fr_1fr_1fr_1fr] gap-x-1.5 sm:gap-x-3 p-3 sm:p-5 xl:p-6 text-[12px] sm:text-[15px] xl:text-[16px] leading-snug font-semibold text-foreground items-center hover:bg-muted/20 transition-colors"
              >
                <span className="col-span-1 text-muted-foreground font-medium break-words">{r[0]}</span>
                <span className="text-center text-muted-foreground font-semibold break-words">{r[1]}</span>
                <span className="text-center text-primary font-bold break-words">{r[2]}</span>
                <span className="text-center text-foreground font-bold break-words">{r[3]}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Hazırlayan & İletişim Kutusu */}
        <div className="w-full max-w-4xl bg-card border border-border rounded-xl px-5 py-3.5 text-sm text-muted-foreground leading-relaxed text-center">
          {isTr
            ? "HealthLexMed'i fizyoterapist Sıddık Çiçek hazırlıyor. Ödeme ya da üyelikle ilgili sorun için: "
            : "HealthLexMed is built by physiotherapist Sıddık Çiçek. Questions about payment or membership: "}
          <a
            href="mailto:help@healthlexmed.com"
            className="text-primary font-medium hover:underline"
          >
            help@healthlexmed.com
          </a>
        </div>

        {/* Güven Rozetleri */}
        <div className="flex flex-wrap gap-8 sm:gap-12 xl:gap-16 items-center justify-center font-semibold text-sm sm:text-base text-muted-foreground py-2">
          <span className="flex items-center gap-2">
            <span className="text-emerald-500 font-bold">✓</span> {t.cancel}
          </span>
          <span className="flex items-center gap-2">
            <span className="text-emerald-500 font-bold">✓</span> {t.vat}
          </span>
          <span className="flex items-center gap-2.5">
            <span>🔒 {t.secure}</span>
            <span className="border border-border bg-card rounded px-2 py-0.5 font-bold text-xs text-foreground">
              VISA
            </span>
            <span className="border border-border bg-card rounded px-2 py-0.5 font-bold text-xs text-foreground">
              MC
            </span>
          </span>
        </div>
      </div>
    </div>
  );
};

export const Pricing = PricingView;
export default PricingView;
