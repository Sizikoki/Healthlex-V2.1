import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, RotateCw, ChevronRight, Check, X, Shield, Lock, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { PREFIXES, ROOTS, SUFFIXES, getMorphemeSlug } from '@/data/morphemesData';
import {
  saveMorphemeProgress,
  updateStreak,
  getFlashcardGuestDailyInfo,
  incrementFlashcardGuestPlay,
  getFlashcardGuestRestartInfo,
  incrementFlashcardGuestRestart,
  MAX_GUEST_DAILY_FLASHCARDS,
  MAX_GUEST_DAILY_RESTARTS,
} from '@/utils/storage';
import { db } from '@/firebase/config';
import { doc, onSnapshot } from 'firebase/firestore';
import { GuestLimitModal } from '@/components/GuestLimitModal';
import { useLanguage } from '@/context/LanguageContext';
import {
  getPreviewRole,
  checkIsPro,
  isMorphemeUnlocked,
  MAX_FREE_USER_MORPHEMES,
} from '@/utils/planAccess';
import { useAuthReady } from '@/hooks/useAuthReady';
import { updateCanonicalUrl } from '@/utils/seo';
import { VIZE_QUIZZES } from '@/data/vizeQuizzes';

// Bir oturumda en fazla kaç kart gösterilir (terim kartlarıyla aynı)
const CARDS_PER_SESSION = 20;

export const MORPHEME_DECKS = [
  {
    type: 'prefix',
    tr: 'Ön Ekler',
    en: 'Prefixes',
    labelTr: 'Ön Ek',
    labelEn: 'Prefix',
    accent: 'text-blue-700',
    chip: 'bg-blue-500/10 border-blue-500/30 text-blue-700',
    chipActive: 'bg-blue-600 border-blue-600 text-white',
  },
  {
    type: 'root',
    tr: 'Kökler',
    en: 'Roots',
    labelTr: 'Kök',
    labelEn: 'Root',
    accent: 'text-violet-700',
    chip: 'bg-violet-500/10 border-violet-500/30 text-violet-700',
    chipActive: 'bg-violet-600 border-violet-600 text-white',
  },
  {
    type: 'suffix',
    tr: 'Son Ekler',
    en: 'Suffixes',
    labelTr: 'Son Ek',
    labelEn: 'Suffix',
    accent: 'text-emerald-700',
    chip: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700',
    chipActive: 'bg-emerald-600 border-emerald-600 text-white',
  },
];

const getSourceForType = (type) => {
  if (type === 'root') return { list: ROOTS, key: 'root' };
  if (type === 'suffix') return { list: SUFFIXES, key: 'suffix' };
  return { list: PREFIXES, key: 'prefix' };
};

/** Bir destedeki tüm morfemler, kendi grubundaki sırasıyla (typeIndex). */
export const getMorphemeDeck = (type) => {
  const { list, key } = getSourceForType(type);
  return list.map((entry, idx) => {
    const raw = entry[key] || '';
    return {
      typeIndex: idx,
      type,
      slug: getMorphemeSlug(entry, raw),
      display: raw,
      meaningTr: entry.meaningTr || '',
      meaningEn: entry.meaningEn || '',
      example: entry.example || '',
      breakdown: entry.breakdown || '',
    };
  });
};

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export const MorphemeFlashcards = () => {
  const { currentLanguage, t } = useLanguage();
  const isTr = currentLanguage !== 'en';
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const typeParam = searchParams.get('type');
  const deckType = MORPHEME_DECKS.some((d) => d.type === typeParam) ? typeParam : 'prefix';

  // Vize testi sonucundan gelen kişisel oturum: ?set=root:cardi,suffix:itis&vize=<test>
  // Yalnız bu morfemler çalışılır; bitince test sonucuna dönülür.
  const setParam = searchParams.get('set') || '';
  const vizeParam = searchParams.get('vize');
  const vizeSlug = vizeParam && VIZE_QUIZZES[vizeParam] ? vizeParam : null;
  const setKeys = useMemo(
    () =>
      setParam
        .split(',')
        .map((x) => x.trim())
        .filter((x) => /^(prefix|root|suffix):[a-z0-9-]+$/.test(x))
        .slice(0, 60),
    [setParam]
  );
  const setMode = setKeys.length > 0;

  const previewRole = getPreviewRole();
  const { authReady, uid } = useAuthReady();
  const effectiveAuthReady = Boolean(previewRole || authReady);
  const isUserLoggedIn = Boolean(previewRole ? previewRole !== 'guest' : uid);
  const isLimited = effectiveAuthReady && !isUserLoggedIn;

  const [isPro, setIsPro] = useState(previewRole === 'pro' || previewRole === 'lifetime' || previewRole === 'trial');
  const [resolvedAuthKey, setResolvedAuthKey] = useState(null);
  const planReady = Boolean(previewRole) || (authReady && resolvedAuthKey === (uid || '__guest__'));

  // Plan durumu: giriş yapmış kullanıcıda users/{uid} belgesi canlı okunur
  useEffect(() => {
    if (previewRole) {
      return undefined;
    }
    if (!authReady) {
      setResolvedAuthKey(null);
      return undefined;
    }
    if (!uid) {
      setIsPro(false);
      setResolvedAuthKey('__guest__');
      return undefined;
    }

    let unsubDoc = null;
    try {
      unsubDoc = onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          setIsPro(snap.exists() ? checkIsPro(snap.data()) : false);
          setResolvedAuthKey(uid);
        },
        (err) => {
          console.warn('[MorphemeFlashcards] Could not check plan status:', err);
          setIsPro(false);
          setResolvedAuthKey(uid);
        }
      );
    } catch (e) {
      console.warn('[MorphemeFlashcards] Error setting up user listener:', e);
      setResolvedAuthKey(uid);
    }
    return () => {
      if (unsubDoc) unsubDoc();
    };
  }, [previewRole, authReady, uid]);

  const fullDeck = useMemo(() => {
    if (!setMode) return getMorphemeDeck(deckType);
    const wanted = new Set(setKeys);
    return MORPHEME_DECKS.flatMap((d) => getMorphemeDeck(d.type)).filter((m) => wanted.has(`${m.type}:${m.slug}`));
  }, [setMode, setKeys, deckType]);
  const openDeck = useMemo(
    () => fullDeck.filter((m) => isMorphemeUnlocked(m.type, m.slug, isPro, isUserLoggedIn)),
    [fullDeck, isPro, isUserLoggedIn]
  );
  const lockedCount = fullDeck.length - openDeck.length;

  const [cards, setCards] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [learnedCount, setLearnedCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);
  const [completedSummary, setCompletedSummary] = useState(null);
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [guestModalType, setGuestModalType] = useState('play');
  const [guestPlayInfo, setGuestPlayInfo] = useState({ remaining: MAX_GUEST_DAILY_FLASHCARDS, canPlay: true });
  const [guestRestartInfo, setGuestRestartInfo] = useState({ remaining: MAX_GUEST_DAILY_RESTARTS, canRestart: true });

  const resetSession = () => {
    setCurrentIndex(0);
    setIsFlipped(false);
    setLearnedCount(0);
    setSkippedCount(0);
    setCompletedSummary(null);
  };

  /**
   * Desteyi yükler. Misafirde günlük flashcard hakkı terim kartlarıyla ORTAKTIR:
   * yeni deste = 1 oyun hakkı, "Tekrar çalış" = 1 yeniden başlatma hakkı.
   */
  const loadDeck = useCallback(
    (isRestart = false) => {
      if (isLimited) {
        if (isRestart) {
          const restartInfo = getFlashcardGuestRestartInfo();
          if (!restartInfo.canRestart) {
            setGuestModalType('restart');
            setShowGuestModal(true);
            return;
          }
          setGuestRestartInfo(incrementFlashcardGuestRestart());
        } else {
          const daily = getFlashcardGuestDailyInfo();
          setGuestRestartInfo(getFlashcardGuestRestartInfo());
          if (!daily.canPlay) {
            setGuestPlayInfo(daily);
            setGuestModalType('play');
            setShowGuestModal(true);
            return;
          }
          setGuestPlayInfo(incrementFlashcardGuestPlay());
        }
      }
      setShowGuestModal(false);
      resetSession();
      setCards(shuffle(openDeck).slice(0, CARDS_PER_SESSION));
    },
    [isLimited, openDeck]
  );

  const lastLoadedKeyRef = useRef('');

  useEffect(() => {
    updateCanonicalUrl('https://www.healthlexmed.com/flashcards/morphemes');
  }, []);

  useEffect(() => {
    if (!effectiveAuthReady || !planReady) return;
    const authKey = previewRole ? `preview-${previewRole}` : uid || 'guest';
    const key = `${setMode ? `set:${setKeys.join(',')}` : deckType}|${authKey}|${isPro ? 'pro' : 'free'}`;
    if (lastLoadedKeyRef.current === key) return;
    lastLoadedKeyRef.current = key;
    loadDeck(false);
    updateStreak();
  }, [effectiveAuthReady, planReady, previewRole, uid, deckType, setMode, setKeys, isPro, loadDeck]);

  const currentCard = cards[currentIndex];
  const progress = cards.length > 0 ? (currentIndex / cards.length) * 100 : 0;

  const goToNext = (wasLearned) => {
    setIsFlipped(false);
    const finalLearned = wasLearned ? learnedCount + 1 : learnedCount;
    if (currentIndex < cards.length - 1) {
      setCurrentIndex(currentIndex + 1);
    } else {
      setCompletedSummary({ learned: finalLearned, total: cards.length });
    }
  };

  const handleKnow = () => {
    if (currentCard) {
      // Morfem sayfasındaki "Öğrendim" işaretiyle aynı kayıt
      saveMorphemeProgress(currentCard.slug, true);
    }
    setLearnedCount(learnedCount + 1);
    goToNext(true);
  };

  const handleDontKnow = () => {
    setSkippedCount(skippedCount + 1);
    goToNext(false);
  };

  const switchDeck = (type) => {
    if (type === deckType) return;
    setSearchParams({ type }, { replace: false });
  };

  // Kişisel oturumda her kartın türü farklı olabilir: etiket karta göre
  const deckInfo = MORPHEME_DECKS.find((d) => d.type === (setMode && currentCard ? currentCard.type : deckType));
  const deckName = setMode
    ? (isTr ? 'Yanlışlarının parçaları' : 'Parts from your mistakes')
    : (isTr ? deckInfo.tr : deckInfo.en);
  const cardLabel = isTr ? deckInfo.labelTr : deckInfo.labelEn;
  const vizePath = vizeSlug ? `/vize/${vizeSlug}` : '/vize';

  if (!effectiveAuthReady || !planReady) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center py-12 px-4">
        <Card className="w-full max-w-md p-8 text-center shadow-xl">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <h3 className="text-xl font-semibold">{t('loadingCards')}</h3>
        </Card>
      </div>
    );
  }

  if (isLimited && showGuestModal) {
    const isRestartLimit = guestModalType === 'restart';
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center py-12 px-4">
        <GuestLimitModal
          isOpen={true}
          onClose={() => (isRestartLimit ? setShowGuestModal(false) : navigate('/games'))}
          title={
            isRestartLimit
              ? t('guestFlashcardRestartLimitTitle', 'Günlük Yeniden Başlatma Hakkın Doldu! 🔄')
              : t('guestFlashcardDailyLimitTitle', 'Günlük Ücretsiz Kelime Kartı Hakkın Doldu! 🎯')
          }
          description={
            isRestartLimit
              ? t('guestFlashcardRestartLimitDesc', `Misafir olarak günde en fazla ${MAX_GUEST_DAILY_RESTARTS} kez yeniden başlatabilirsin. Sınırsız Flashcard çalışmak için ücretsiz hesap aç.`)
              : t('guestFlashcardDailyLimitDesc', `Misafir olarak günde en fazla ${MAX_GUEST_DAILY_FLASHCARDS} kelime kartı çalışması yapabilirsin. Sınırsız Flashcard çalışmak ve ilerlemeni kaydetmek için ücretsiz hesap aç.`)
          }
          cardTitle={t('guestLimitCardTitle', 'Ücretsiz Üye Ol')}
          cardDesc={t('guestLimitCardDesc', 'Ücretsiz hesap açarak sınırsız Flashcard çalışabilir, diğer oyunlarda haftada 5’er hak kazanabilir ve ilerlemeni kaydedebilirsin.')}
        />
      </div>
    );
  }

  const DeckSwitcher = ({ className = '' }) => (
    <div className={`flex flex-wrap items-center gap-2 ${className}`} role="tablist" aria-label={isTr ? 'Desteler' : 'Decks'}>
      {MORPHEME_DECKS.map((d) => {
        const active = d.type === deckType;
        return (
          <button
            key={d.type}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => switchDeck(d.type)}
            className={`min-h-[40px] px-4 py-2 rounded-lg text-sm font-semibold border transition-colors ${active ? d.chipActive : d.chip}`}
          >
            {isTr ? d.tr : d.en}
          </button>
        );
      })}
    </div>
  );

  const LockedNote = () => {
    if (lockedCount <= 0) return null;
    if (!isUserLoggedIn) {
      return (
        <div className="mb-6 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-left sm:text-center">
          <p className="text-sm text-amber-900 leading-relaxed mb-4 flex items-start gap-2 sm:justify-center">
            <Lock className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              {isTr
                ? `Bu destede ${lockedCount} kart daha var. Ücretsiz hesapla toplam ${MAX_FREE_USER_MORPHEMES} morfeme, Pro ile hepsine çalışırsın.`
                : `${lockedCount} more cards in this deck. A free account opens ${MAX_FREE_USER_MORPHEMES} morphemes in total, Pro opens all of them.`}
            </span>
          </p>
          <Link
            to="/register?from=morpheme-flashcards-end"
            onClick={() => { try { sessionStorage.removeItem('healthlex_selected_plan'); } catch (e) {} }}
            className="w-full min-h-[48px] inline-flex items-center justify-center rounded-lg bg-[#0f1b33] hover:bg-[#1b2d52] text-white font-semibold text-base px-5 py-3 transition-colors"
          >
            {isTr ? 'Ücretsiz hesap aç' : 'Create a free account'}
          </Link>
          <div className="mt-3 text-center">
            <Link to="/login" className="text-sm font-medium text-muted-foreground hover:text-foreground underline underline-offset-4">
              {isTr ? 'Zaten hesabım var, giriş yap' : 'I already have an account'}
            </Link>
          </div>
        </div>
      );
    }
    return (
      <div className="mb-6 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-left sm:text-center">
        <p className="text-sm text-amber-900 leading-relaxed mb-4 flex items-start gap-2 sm:justify-center">
          <Lock className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            {isTr
              ? `Bu destede ${lockedCount} kart daha var. Pro ile destenin tamamına çalışırsın.`
              : `${lockedCount} more cards in this deck. Pro opens the whole deck.`}
          </span>
        </p>
        <Link
          to={`/pricing?from=morpheme-flashcards-end&returnTo=${encodeURIComponent(`/flashcards/morphemes?type=${deckType}`)}`}
          className="w-full min-h-[48px] inline-flex items-center justify-center rounded-lg bg-[#0f1b33] hover:bg-[#1b2d52] text-white font-semibold text-base px-5 py-3 transition-colors"
        >
          {isTr ? "Pro'ya geç" : 'Go Pro'}
        </Link>
      </div>
    );
  };

  if (completedSummary && setMode) {
    const kilitliKartlar = fullDeck.filter((m) => !openDeck.includes(m));
    return (
      <div className="min-h-screen bg-[#f5f7fb] flex items-start sm:items-center justify-center py-8 sm:py-12 px-4 font-['Nunito',sans-serif] text-[#0f1b33]">
        <div className="w-full max-w-[480px] rounded-[14px] border border-[#cbd5e1] bg-white shadow-[0_1px_0_#cbd5e1,0_10px_28px_rgba(15,27,51,0.07)] px-[18px] py-[22px] sm:px-[24px] flex flex-col gap-[18px]">
          <div className="flex flex-col gap-[6px]">
            <h2 className="m-0 font-['Lora',serif] font-bold text-[22px] leading-[1.3]">
              {completedSummary.total} parçanın kartını bitirdin
            </h2>
            <p className="m-0 text-[15px] leading-[1.55] text-[#475569]">
              {completedSummary.learned}/{completedSummary.total} kartı biliyorum dedin. Bu parçalar testte yanlış yaptığın sorulardan geldi. Şimdi sonuca dönüp açıklamalara yeniden bakabilir ya da testi baştan çözebilirsin.
            </p>
          </div>
          <div className="flex flex-col gap-[10px]">
            <Link
              to={vizePath}
              className="w-full min-h-[48px] inline-flex items-center justify-center rounded-[11px] bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-extrabold text-[15px] px-5 py-3 transition-colors"
            >
              Test sonucuna dön
            </Link>
            {vizeSlug && (
              <Link
                to={`${vizePath}?tekrar=1`}
                className="w-full min-h-[48px] inline-flex items-center justify-center rounded-[11px] border-[1.5px] border-[#d5dfed] bg-white hover:border-[#2563eb] hover:bg-[#f0f6ff] text-[#0f1b33] font-bold text-[15px] px-5 py-3 transition-colors"
              >
                Testi tekrar çöz
              </Link>
            )}
            <button
              type="button"
              onClick={() => loadDeck(true)}
              className="self-start min-h-[44px] px-[2px] bg-transparent border-0 cursor-pointer font-bold text-[14px] text-[#0f766e] hover:text-[#0f1b33] underline underline-offset-4"
            >
              Bu kartları tekrar çalış
            </button>
          </div>
          {kilitliKartlar.length > 0 && (
            <p className="m-0 text-[13px] leading-[1.5] text-[#64748b]">
              {kilitliKartlar.map((m) => m.display).join(', ')} {kilitliKartlar.length === 1 ? 'kartı' : 'kartları'} Pro'da açılır.{' '}
              <Link
                to={`/pricing?from=vize-review-cards&returnTo=${encodeURIComponent(vizePath)}`}
                className="font-bold text-[#0f766e] underline underline-offset-4"
              >
                Pro'yu incele
              </Link>
            </p>
          )}
        </div>
      </div>
    );
  }

  if (completedSummary) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center py-12 px-4">
        <Card className="w-full max-w-md p-6 sm:p-8 text-center shadow-xl">
          <h2 className="text-2xl font-bold text-[#0f1b33] mb-2">
            {isTr ? `${deckName} destesini bitirdin` : `You finished the ${deckName} deck`}
          </h2>
          <p className="text-base text-muted-foreground mb-6">
            {isTr
              ? `${completedSummary.learned}/${completedSummary.total} kartı biliyorum dedin.`
              : `You knew ${completedSummary.learned}/${completedSummary.total} cards.`}
          </p>

          <LockedNote />

          <p className="text-sm font-medium text-muted-foreground mb-2">
            {isTr ? 'Başka bir desteyle devam et' : 'Continue with another deck'}
          </p>
          <DeckSwitcher className="justify-center mb-6" />

          <div className="flex flex-col sm:flex-row gap-3">
            <Button type="button" variant="outline" onClick={() => loadDeck(true)} className="w-full min-h-[48px]">
              {isTr ? 'Tekrar çalış' : 'Study again'}
            </Button>
            <Button asChild variant="outline" className="w-full min-h-[48px]">
              <Link to="/games">{t('backToGames')}</Link>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (!currentCard) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center py-12 px-4">
        <Card className="w-full max-w-md p-8 text-center shadow-xl">
          <p className="text-muted-foreground mb-4">{isTr ? 'Bu destede kart bulunamadı.' : 'No cards found in this deck.'}</p>
          <Button asChild className="gradient-primary">
            <Link to="/games">{t('backToGames')}</Link>
          </Button>
        </Card>
      </div>
    );
  }

  const meaning = isTr ? currentCard.meaningTr : currentCard.meaningEn || currentCard.meaningTr;

  return (
    <div className="min-h-screen bg-muted/30 pt-8 pb-24 sm:py-12">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="mb-6">
          <Button variant="ghost" onClick={() => navigate(setMode ? vizePath : '/games')} className="mb-4">
            <ArrowLeft className="w-4 h-4 mr-2" />
            {setMode ? 'Test sonucuna dön' : t('backToGames')}
          </Button>

          <div className="flex items-center justify-between mb-4 gap-3">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold">
                {setMode ? deckName : isTr ? 'Morfem Kartları' : 'Morpheme Cards'}
              </h1>
              <p className="text-muted-foreground">
                {setMode ? cardLabel : deckName} · {t('cardCount')} {currentIndex + 1} / {cards.length}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {isLimited && (
                <div
                  className={`flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full border ${
                    guestRestartInfo.remaining <= 2
                      ? 'bg-orange-50 border-orange-200 text-orange-700'
                      : 'bg-muted border-border text-muted-foreground'
                  }`}
                >
                  <RotateCw className="w-3 h-3" />
                  <span>{guestRestartInfo.remaining}/{MAX_GUEST_DAILY_RESTARTS}</span>
                </div>
              )}
              <Button
                variant="outline"
                size="icon"
                onClick={() => loadDeck(true)}
                disabled={isLimited && !guestRestartInfo.canRestart}
                title={t('restart', 'Yeniden Başlat')}
                aria-label={t('restart', 'Yeniden Başlat')}
              >
                <RotateCw className="w-5 h-5" />
              </Button>
            </div>
          </div>

          {!setMode && <DeckSwitcher className="mb-4" />}

          <Progress value={progress} className="h-2" />

          <div className="flex items-center gap-4 mt-4 text-sm flex-wrap">
            <div className="flex items-center gap-1">
              <Check className="w-4 h-4 text-success" />
              <span>{t('learnedLabel')}: {learnedCount}</span>
            </div>
            <div className="flex items-center gap-1">
              <X className="w-4 h-4 text-muted-foreground" />
              <span>{t('skippedLabel')}: {skippedCount}</span>
            </div>
            {lockedCount > 0 && (
              <div className="flex items-center gap-1 text-muted-foreground">
                <Lock className="w-3.5 h-3.5" />
                <span>
                  {isTr
                    ? `${openDeck.length}/${fullDeck.length} kart açık`
                    : `${openDeck.length}/${fullDeck.length} cards open`}
                </span>
              </div>
            )}
            {isLimited && (
              <div
                className={`flex items-center gap-1.5 ml-auto text-xs font-medium px-2.5 py-1 rounded-full border ${
                  guestPlayInfo.remaining <= 1
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : guestPlayInfo.remaining <= 2
                    ? 'bg-orange-50 border-orange-200 text-orange-700'
                    : 'bg-blue-50 border-blue-200 text-blue-700'
                }`}
              >
                <Shield className="w-3 h-3" />
                <span>
                  {isTr
                    ? `Günlük ${guestPlayInfo.remaining}/${MAX_GUEST_DAILY_FLASHCARDS} oynama hakkı`
                    : `${guestPlayInfo.remaining} of ${MAX_GUEST_DAILY_FLASHCARDS} daily plays left`}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Kart */}
        <div className="perspective-1000 mb-8">
          {/* key: kart değişince yeni kart sıfırdan, çevrilmemiş açılır (dönüş animasyonunda sıradaki kartın cevabı görünmesin) */}
          <Card
            key={currentCard?.slug ?? currentIndex}
            className="grid min-h-[360px] sm:min-h-[330px] cursor-pointer transition-all duration-500"
            onClick={() => setIsFlipped(!isFlipped)}
            style={{
              transformStyle: 'preserve-3d',
              transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0)',
            }}
          >
            {/* Ön yüz: morfem */}
            <div
              className="col-start-1 row-start-1 flex flex-col items-center justify-center p-5 sm:p-8 bg-gradient-to-br from-primary/5 to-secondary/5 overflow-hidden"
              style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}
            >
              <div className={`text-xs sm:text-sm font-semibold uppercase tracking-widest mb-3 sm:mb-4 ${deckInfo.accent}`}>
                {cardLabel}
              </div>
              <div className="text-3xl sm:text-4xl md:text-5xl font-bold text-center mb-4 sm:mb-6 break-words px-2 max-w-full font-mono">
                {currentCard.display}
              </div>
              <div className="text-xs sm:text-sm text-muted-foreground">
                {t('clickToFlip', 'Kartı çevirmek için tıkla')}
              </div>
            </div>

            {/* Arka yüz: anlam + örnek */}
            <div
              className="col-start-1 row-start-1 flex flex-col items-center justify-center py-6 px-4 sm:p-6 bg-gradient-to-br from-secondary/5 to-accent/5"
              style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
            >
              <div className="text-[10px] sm:text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-1.5">
                {isTr ? 'Anlamı' : 'Meaning'}
              </div>
              <div className="text-xl sm:text-2xl font-bold text-center text-foreground max-w-md px-1 leading-snug mb-4 break-words">
                {meaning}
              </div>

              {(currentCard.example || currentCard.breakdown) && (
                <div className="pt-3 border-t border-border/50 max-w-md w-full text-center">
                  <div className="mb-1.5 text-[10px] sm:text-[11px] font-bold text-foreground/90 tracking-wide uppercase">
                    {isTr ? 'Örnek terim' : 'Example term'}
                  </div>
                  {currentCard.example && (
                    <div className="text-base sm:text-lg font-semibold font-serif text-foreground break-words">
                      {currentCard.example}
                    </div>
                  )}
                  {currentCard.breakdown && (
                    <div className="mt-1 text-xs sm:text-sm text-muted-foreground break-words">
                      {currentCard.breakdown}
                    </div>
                  )}
                </div>
              )}

              <Link
                to={`/morphemes/${currentCard.slug}`}
                onClick={(e) => e.stopPropagation()}
                className="mt-4 inline-flex items-center text-xs sm:text-sm font-medium text-primary hover:underline"
              >
                {isTr ? 'Morfem sayfasını aç' : 'Open morpheme page'}
                <ArrowRight className="w-3.5 h-3.5 ml-1" />
              </Link>
            </div>
          </Card>
        </div>

        {isFlipped ? (
          <div className="grid grid-cols-2 gap-4">
            <Button variant="outline" size="lg" onClick={handleDontKnow} className="h-16 text-lg">
              <X className="w-5 h-5 mr-2" />
              {t('dontKnow')}
            </Button>
            <Button size="lg" onClick={handleKnow} className="h-16 text-lg gradient-primary">
              <Check className="w-5 h-5 mr-2" />
              {t('know')}
            </Button>
          </div>
        ) : (
          <div className="text-center">
            <Button size="lg" onClick={() => setIsFlipped(true)} className="h-16 px-8 text-lg gradient-primary">
              {t('flipCard')}
              <ChevronRight className="w-5 h-5 ml-2" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

export default MorphemeFlashcards;
