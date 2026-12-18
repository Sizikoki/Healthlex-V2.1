import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '@/firebase/config';
import { checkIsPro } from '@/utils/planAccess';
import { getUserTrialState } from '@/utils/storage';
import { trackEvent } from '@/services/analytics';
import { updateCanonicalUrl } from '@/utils/seo';
import { readReturnTo, clearReturnTo, describeReturnTarget } from '@/utils/returnTo';

const LORA = "font-['Lora',Georgia,serif]";

const BADGE_LABELS = {
  free: 'Ücretsiz',
  pro: 'Pro',
  trial: 'Pro deneme',
  lifetime: 'Ömür Boyu',
};

const FREE_FEATURES = [
  'Sınırsız terim kartı',
  '50 morfem (ön ek, kök, son ek)',
  '20 terimlik favori ve tekrar listesi',
  'Tüm vize testleri',
];

const CheckIcon = ({ className = '', size = 18 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

const QUICK_LINKS = [
  {
    to: '/rehber',
    label: 'Rehber',
    event: 'welcome_guide_click',
    icon: (
      <>
        <path d="M2 5a2 2 0 0 1 2-2h6v18H4a2 2 0 0 1-2-2z" />
        <path d="M22 5a2 2 0 0 0-2-2h-6v18h6a2 2 0 0 0 2-2z" />
      </>
    ),
  },
  {
    to: '/morphemes',
    label: 'Morfemler',
    event: 'welcome_morphemes_click',
    icon: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </>
    ),
  },
  {
    to: '/favorilerim',
    label: 'Favoriler',
    event: 'welcome_favorites_click',
    icon: (
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" />
    ),
  },
];

/**
 * Plan tespiti yalnız Firestore kullanıcı belgesinden yapılır (URL veya localStorage'a güvenilmez).
 * Mevcut yardımcılar: Ömür Boyu (isLifetime / planType), deneme (getUserTrialState), Pro (checkIsPro).
 */
const resolvePlan = (userDoc) => {
  if (!userDoc) return { accountType: null, trialEndText: '' };

  if (userDoc.isLifetime === true || userDoc.planType === 'lifetime') {
    return { accountType: 'lifetime', trialEndText: '' };
  }

  if (checkIsPro(userDoc)) {
    const trial = getUserTrialState(userDoc);
    if (trial.hasTrial && trial.isActive && trial.endDate) {
      const trialEndText = trial.endDate.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
      return { accountType: 'trial', trialEndText, cancelScheduled: !!trial.cancelScheduled };
    }
    return { accountType: 'pro', trialEndText: '' };
  }

  return { accountType: 'free', trialEndText: '' };
};

const Skeleton = ({ className = '' }) => (
  <div className={`animate-pulse rounded-[14px] bg-[#e2e8f0] dark:bg-muted ${className}`} aria-hidden="true" />
);

export const Welcome = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // undefined: oturum yükleniyor · null: oturum yok · object: Firebase kullanıcısı
  const [authUser, setAuthUser] = useState(undefined);
  // undefined: belge yükleniyor · null: okunamadı · object: belge verisi
  const [userDoc, setUserDoc] = useState(undefined);
  // Pro'ya geçmeden önce kullanıcının bulunduğu sayfa (Pricing'de ?returnTo= ile kaydedilir, 4c)
  const [returnTo] = useState(() => readReturnTo());

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    updateCanonicalUrl('https://www.healthlexmed.com/welcome');
  }, []);

  // ?plan=... parametresine güvenilmez; varsa adres çubuğundan temizlenir
  useEffect(() => {
    if (searchParams.has('plan')) {
      const next = new URLSearchParams(searchParams);
      next.delete('plan');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Firebase oturumu + kullanıcı belgesi (onSnapshot)
  useEffect(() => {
    let unsubDoc = null;
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (unsubDoc) {
        unsubDoc();
        unsubDoc = null;
      }

      if (!user || user.isAnonymous) {
        setAuthUser(null);
        setUserDoc(undefined);
        return;
      }

      setAuthUser(user);
      setUserDoc(undefined);
      try {
        unsubDoc = onSnapshot(
          doc(db, 'users', user.uid),
          (snap) => setUserDoc(snap.exists() ? snap.data() : {}),
          (e) => {
            console.warn('[Welcome] Could not fetch user data:', e);
            setUserDoc(null);
          }
        );
      } catch (e) {
        console.warn('[Welcome] Could not setup snapshot listener:', e);
        setUserDoc(null);
      }
    });

    return () => {
      unsubAuth();
      if (unsubDoc) unsubDoc();
    };
  }, []);

  // Oturum yoksa kayıt sayfasına yönlendir (yalnız oturum durumu yüklendikten sonra)
  useEffect(() => {
    if (authUser === null) {
      navigate('/register', { replace: true });
    }
  }, [authUser, navigate]);

  const { accountType, trialEndText, cancelScheduled } = useMemo(() => resolvePlan(userDoc), [userDoc]);
  const planLoading = userDoc === undefined;
  const isFree = accountType === 'free';

  const firstName = useMemo(() => {
    const raw = authUser?.displayName || userDoc?.name || userDoc?.displayName || '';
    const first = raw.trim().split(/\s+/)[0] || '';
    return first ? first.charAt(0).toLocaleUpperCase('tr-TR') + first.slice(1) : '';
  }, [authUser, userDoc]);

  const track = (eventName) => {
    trackEvent(eventName, accountType ? { account_type: accountType } : {});
  };

  // Oturum durumu yüklenene kadar (veya yönlendirme sırasında) iskelet
  if (!authUser) {
    return (
      <div className="flex-1 bg-[#f5f7fb] dark:bg-background">
        <div className="mx-auto w-full max-w-[480px] px-5 pt-7 pb-12 flex flex-col gap-7">
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 bg-[#f5f7fb] dark:bg-background text-[#0f1b33] dark:text-foreground">
      {/* Üst çubuk: plan rozeti */}
      <div className="bg-white dark:bg-card border-b border-[#e2e8f0] dark:border-border">
        <div className="mx-auto w-full max-w-[480px] px-5 py-3.5 flex items-center justify-between">
          <span className="text-[12px] font-extrabold tracking-[0.6px] text-[#526075] dark:text-muted-foreground">
            HOŞ GELDİN
          </span>
          {planLoading ? (
            <span className="h-6 w-20 rounded-full bg-[#e2e8f0] dark:bg-muted animate-pulse" aria-hidden="true" />
          ) : accountType === 'free' ? (
            <span className="text-[12px] font-bold border border-[#cbd5e1] dark:border-border rounded-full px-2.5 py-1">
              {BADGE_LABELS.free}
            </span>
          ) : accountType ? (
            <span className="text-[12px] font-extrabold text-white bg-[#0f766e] rounded-full px-2.5 py-1">
              {BADGE_LABELS[accountType]}
            </span>
          ) : null}
        </div>
      </div>

      <main className="mx-auto w-full max-w-[480px] px-5 pt-7 pb-12 flex flex-col gap-7 text-left">
        {/* Başlık */}
        <section className="flex flex-col gap-2.5">
          <h1 className={`m-0 ${LORA} font-bold text-[30px] leading-[1.2]`}>
            {firstName ? `Hesabın hazır, ${firstName}.` : 'Hesabın hazır.'}
          </h1>
          <p className="m-0 text-[17px] leading-[1.5] text-[#1e293b] dark:text-foreground/90">
            İlk kartlarına bakalım: terimi parçalarından çöz.
          </p>
          {isFree && (
            <p className="m-0 flex items-center gap-2 text-[14px] font-semibold text-[#0b5f5c] dark:text-teal-300">
              <CheckIcon size={16} className="text-[#0f766e] dark:text-teal-300 shrink-0" />
              Ücretsiz hesabın süresiz; kart bilgisi gerekmez.
            </p>
          )}
        </section>

        {/* Plan kutusu (Pro / deneme / Ömür Boyu) */}
        {planLoading ? (
          <Skeleton className="h-[92px] w-full" />
        ) : (
          accountType &&
          accountType !== 'free' && (
            <section className="flex gap-3.5 items-start px-[18px] py-4 rounded-[14px] bg-[#0f1b33] dark:bg-[#0b1426] dark:border dark:border-[#1e2e4a] text-white">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#5eead4"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="flex-none mt-0.5"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="m8 12 3 3 5-6" />
              </svg>
              <div className="flex flex-col gap-1">
                {accountType === 'pro' && (
                  <>
                    <span className="font-extrabold text-[16px]">Pro planın aktif.</span>
                    <span className="text-[14px] leading-[1.5] text-[#cbd5e1]">
                      Tüm morfemler, sınırsız favori ve oyunlar hak sınırı olmadan açık. Oyunlarda yanlış yaptığın
                      terimler otomatik olarak tekrar listene girer.
                    </span>
                  </>
                )}
                {accountType === 'trial' && (
                  <>
                    <span className="font-extrabold text-[16px]">
                      Pro denemen aktif · {trialEndText} tarihine kadar.
                    </span>
                    <span className="text-[14px] leading-[1.5] text-[#cbd5e1]">
                      {cancelScheduled
                        ? 'Aboneliği iptal ettin; deneme bitince sona erer, kartından ücret alınmaz.'
                        : "Deneme bitince yıllık Pro ücreti kartından otomatik tahsil edilir. İstemezsen bitişten önce Hesabım'dan iptal edebilirsin."}
                    </span>
                    <Link
                      to="/profile"
                      className="text-[14px] font-extrabold text-[#5eead4] hover:text-[#99f6e4] no-underline pt-1"
                    >
                      Aboneliği yönet →
                    </Link>
                  </>
                )}
                {accountType === 'lifetime' && (
                  <>
                    <span className="font-extrabold text-[16px]">Ömür Boyu planın aktif.</span>
                    <span className="text-[14px] leading-[1.5] text-[#cbd5e1]">
                      Tüm özellikler ve gelecekteki güncellemeler ek ücret olmadan açık.
                    </span>
                  </>
                )}
                {returnTo && (
                  <Link
                    to={returnTo}
                    onClick={() => {
                      clearReturnTo();
                      trackEvent('welcome_return_click', {
                        account_type: accountType,
                        return_page: describeReturnTarget(returnTo),
                      });
                    }}
                    className="mt-2.5 inline-flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl bg-white hover:bg-[#f0fdfa] text-[#0f1b33] hover:text-[#0f1b33] font-extrabold text-[15px] no-underline transition-colors"
                  >
                    Kaldığın yere dön: {describeReturnTarget(returnTo)} →
                  </Link>
                )}
              </div>
            </section>
          )
        )}

        {/* Örnek kart + ana düğme */}
        <section className="flex flex-col gap-3.5">
          <div
            className="bg-white dark:bg-card border border-[#e2e8f0] dark:border-border rounded-[14px] p-5 flex flex-col gap-3.5"
            aria-label="Örnek kart"
          >
            <div className="flex justify-between items-baseline gap-3">
              <span className="text-[12px] font-bold tracking-[0.6px] text-[#526075] dark:text-muted-foreground">
                HAREKET TERİMLERİ · 19 KART
              </span>
              <span className="text-[12px] text-[#526075] dark:text-muted-foreground shrink-0">Örnek kart</span>
            </div>
            <div className={`${LORA} text-[28px] font-bold text-center pt-1.5`}>Abductio</div>
            <div className="text-center text-[13px] text-[#526075] dark:text-muted-foreground">
              Anlamını tahmin et, sonra kartı çevir
            </div>
            <div className="border-t border-dashed border-[#cbd5e1] dark:border-border pt-3 flex flex-col gap-2 items-center">
              <span className="text-[11px] font-bold tracking-[0.6px] text-[#526075] dark:text-muted-foreground">
                KARTIN ARKASINDA
              </span>
              <div className="flex justify-center gap-1.5 flex-wrap items-center">
                <span className="px-2.5 py-1.5 rounded-lg bg-[#dcfce7] text-[#166534] font-bold text-[14px]">
                  ab- <span className="font-semibold">(uzaklaştırmak)</span>
                </span>
                <span className="font-bold text-[#526075] dark:text-muted-foreground">+</span>
                <span className="px-2.5 py-1.5 rounded-lg bg-[#dbeafe] text-[#1d4ed8] font-bold text-[14px]">
                  ducere <span className="font-semibold">(götürmek)</span>
                </span>
              </div>
              <span className="text-[14px] text-[#1e293b] dark:text-foreground/90 text-center">
                Vücut orta hattından uzaklaştırma hareketi
              </span>
            </div>
          </div>

          <Link
            to="/flashcards?category=movement_terms"
            onClick={() => track('welcome_cards_click')}
            className="flex items-center justify-center gap-2.5 min-h-[54px] rounded-xl bg-[#0f766e] hover:bg-[#0b5f5c] text-white hover:text-white font-extrabold text-[17px] no-underline transition-colors"
          >
            Kartlarla çalışmaya başla
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M5 12h14" />
              <path d="m13 6 6 6-6 6" />
            </svg>
          </Link>
          <p className="m-0 text-[14px] leading-[1.5] text-[#475569] dark:text-muted-foreground text-center">
            Terimi gör, anlamını tahmin et; kartı çevirince parçaları ve anlamı görürsün.
          </p>
        </section>

        {/* Vize kutusu */}
        <Link
          to="/vize"
          onClick={() => track('welcome_tests_click')}
          className="flex items-center gap-3.5 p-[18px] border-[1.5px] border-[#0f1b33] dark:border-border rounded-[14px] bg-white dark:bg-card text-[#0f1b33] dark:text-foreground no-underline hover:bg-[#f8fafc] dark:hover:bg-muted transition-colors"
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="shrink-0"
          >
            <path d="M9 4h6" />
            <rect x="5" y="4" width="14" height="17" rx="2" />
            <path d="m9 12 2 2 4-4" />
            <path d="M9 17h6" />
          </svg>
          <span className="flex flex-col gap-0.5 flex-1">
            <span className="font-extrabold text-[16px]">Vize veya finale mi hazırlanıyorsun?</span>
            <span className="text-[14px] font-bold text-[#0f766e] dark:text-teal-300">Testlere git →</span>
          </span>
        </Link>

        {/* Ücretsiz hesap özellikleri */}
        {isFree && (
          <section className="flex flex-col gap-3">
            <h2 className={`m-0 ${LORA} text-[20px] font-bold`}>Ücretsiz hesabında</h2>
            <ul className="list-none m-0 p-0 flex flex-col border-t border-[#e2e8f0] dark:border-border">
              {FREE_FEATURES.map((item) => (
                <li
                  key={item}
                  className="flex gap-3 items-center py-3 border-b border-[#e2e8f0] dark:border-border text-[15px]"
                >
                  <CheckIcon className="text-[#0f766e] dark:text-teal-300 shrink-0" />
                  {item}
                </li>
              ))}
            </ul>
            <p className="m-0 text-[13px] leading-[1.5] text-[#475569] dark:text-muted-foreground">
              Eşleştirme, Quiz ve Morfem Yapıcı'da haftada 5'er hak; Pazartesi yenilenir.
            </p>
          </section>
        )}

        {/* Hızlı bağlantılar */}
        <nav aria-label="Hızlı bağlantılar" className="grid grid-cols-3 gap-2.5">
          {QUICK_LINKS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => track(item.event)}
              className="flex flex-col items-center gap-2 py-3.5 px-1.5 border border-[#e2e8f0] dark:border-border rounded-xl bg-white dark:bg-card text-[#0f1b33] dark:text-foreground no-underline font-bold text-[14px] hover:bg-[#f8fafc] dark:hover:bg-muted transition-colors"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {item.icon}
              </svg>
              {item.label}
            </Link>
          ))}
        </nav>

        {/* Pro tanıtımı (yalnız ücretsiz) */}
        {isFree && (
          <section className="flex flex-col gap-2.5 p-5 rounded-[14px] bg-[#0f1b33] dark:bg-[#0b1426] dark:border dark:border-[#1e2e4a] text-white">
            <span className="text-[12px] font-extrabold tracking-[0.8px] text-[#5eead4]">PRO İLE</span>
            <p className={`m-0 ${LORA} text-[19px] font-bold leading-[1.35]`}>
              Oyunlarda yanlış yaptığın terimler otomatik olarak tekrar listene girer.
            </p>
            <p className="m-0 text-[14px] leading-[1.5] text-[#cbd5e1]">
              Tüm morfemler, sınırsız favori ve oyunlarda hak sınırı yok.
            </p>
            <Link
              to="/pricing"
              onClick={() => track('welcome_pro_click')}
              className="text-[15px] font-extrabold text-[#5eead4] hover:text-[#99f6e4] no-underline pt-1"
            >
              Pro'yu incele →
            </Link>
          </section>
        )}
      </main>
    </div>
  );
};

export default Welcome;
