import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpen, Shuffle, Brain, ArrowRight, Puzzle, UserPlus, Lock, Info, ClipboardCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getFlashcardGuestDailyInfo } from '@/utils/storage';
import { GuestLimitModal } from '@/components/GuestLimitModal';
import { useLanguage } from '@/context/LanguageContext';
import { db } from '@/firebase/config';
import { collection, getDocs, query, where, doc, onSnapshot } from 'firebase/firestore';
import { useAuthReady } from '@/hooks/useAuthReady';
import { getAllTerms, getTermsByCategory } from '@/data/medicalTerms';
import {
  adaptTermsToMorphemeQuestions,
  filterTermsForMorphemeGame,
  getEligibleMorphemeCategories,
  termMatchesMorphemeCategory,
} from '@/utils/morphemeAdapter';
import MorphemeGameFable from '@/components/games/MorphemeGameFable';
import QuizGameFable from '@/components/games/QuizGameFable';
import { getFreeExhaustedCopy } from '@/components/games/GameTrialNotice';
import { checkIsPro, checkHasPaidPlan, getPreviewRole, isMorphemeUnlocked } from '@/utils/planAccess';
import { MORPHEME_DECKS, getMorphemeDeck } from '@/pages/MorphemeFlashcards';
import { getGameTrialState, consumeGameTrial, getTrialRemainingText } from '@/utils/gameTrials';
import { updateCanonicalUrl } from '@/utils/seo';
import { getVisibleVizeQuizzes } from '@/utils/vizeAccess';

const GAMES_CATEGORY_KEY = 'healthlex_selected_game_category';

const GAME_CATEGORIES = [
  { id: 'skull_bones', key: 'skullBones', name: 'Kafatası Kemikleri' },
  { id: 'face_bones', key: 'faceBones', name: 'Yüz Kemikleri' },
  { id: 'trunk_bones', key: 'trunkBones', name: 'Gövde Kemikleri' },
  { id: 'upper_extremity_bones', key: 'upperExtremityBones', name: 'Üst Ekstremite Kemikleri' },
  { id: 'upper_extremity_joints', key: 'upperExtremityJoints', name: 'Üst Ekstremite Eklemleri' },
  { id: 'lower_extremity_bones', key: 'lowerExtremityBones', name: 'Alt Ekstremite Kemikleri' },
  { id: 'lower_extremity_joints', key: 'lowerExtremityJoints', name: 'Alt Ekstremite Eklemleri' },
  { id: 'spine_joints', key: 'spineJoints', name: 'Omurga Eklemleri' },
  { id: 'head_and_neck_joints', key: 'headAndNeckJoints', name: 'Kafa ve Boyun Eklemleri' },
  { id: 'head_and_neck_muscles', key: 'headAndNeckMuscles', name: 'Baş ve Boyun Kasları' },
  { id: 'trunk_muscles', key: 'trunkMuscles', name: 'Gövde Kasları' },
  { id: 'upper_extremity_muscles', key: 'upperExtremityMuscles', name: 'Üst Ekstremite Kasları' },
  { id: 'muscle_structures', key: 'muscleStructures', name: 'Kas ve Kasla İlişkili Yapılar' },
  { id: 'bone_structures', key: 'boneStructures', name: 'Kemik / İskelet Yapıları' },
  { id: 'movement_terms', key: 'movementTerms', name: 'Hareket Terimleri' },
  { id: 'anatomic_direction', key: 'anatomicDirection', name: 'Anatomik Yön Terimleri' },
];

// Sayfa içinde (route değişmeden) render edilen Fable/Elmish oyunları
const INLINE_GAMES = ['morpheme', 'quiz'];

export const Games = () => {
  const { currentLanguage, t } = useLanguage();
  const [searchParams] = useSearchParams();
  const paramCategory = searchParams.get('category');

  const isTr = currentLanguage !== 'en';
  const previewRole = getPreviewRole();
  const { authReady, uid } = useAuthReady();
  const effectiveAuthReady = Boolean(previewRole || authReady);
  const currentUid = previewRole ? null : uid;
  const userIsLoggedIn = Boolean(previewRole || uid);

  const [resolvedAuthKey, setResolvedAuthKey] = useState(null);
  const planReady = Boolean(previewRole) || (authReady && resolvedAuthKey === (uid || '__guest__'));
  const [isPro, setIsPro] = useState(() => previewRole === 'pro');
  const [hasPlan, setHasPlan] = useState(() => previewRole === 'pro');
  const [trialTick, setTrialTick] = useState(0);

  useEffect(() => {
    updateCanonicalUrl('https://www.healthlexmed.com/games');
  }, []);

  useEffect(() => {
    if (previewRole) {
      setIsPro(previewRole === 'pro');
      setHasPlan(previewRole === 'pro');
      setResolvedAuthKey(uid || '__guest__');
      return;
    }

    if (!authReady) {
      setResolvedAuthKey(null);
      return;
    }

    if (!uid) {
      setIsPro(false);
      setHasPlan(false);
      setResolvedAuthKey(uid || '__guest__');
      setTrialTick((n) => n + 1);
      return;
    }

    setResolvedAuthKey(null);
    let unsubDoc = null;

    try {
      const userDocRef = doc(db, 'users', uid);
      unsubDoc = onSnapshot(userDocRef, (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          setIsPro(checkIsPro(data));
          setHasPlan(checkHasPaidPlan(data));
        } else {
          setIsPro(false);
          setHasPlan(false);
        }
        setResolvedAuthKey(uid || '__guest__');
        setTrialTick((n) => n + 1);
      }, (err) => {
        console.warn('[Games] Could not check pro/plan status:', err);
        setIsPro(false);
        setHasPlan(false);
        setResolvedAuthKey(uid || '__guest__');
      });
    } catch (e) {
      console.warn('[Games] Error checking pro/plan status:', e);
      setIsPro(false);
      setHasPlan(false);
      setResolvedAuthKey(uid || '__guest__');
    }

    return () => {
      if (unsubDoc) {
        unsubDoc();
        unsubDoc = null;
      }
    };
  }, [previewRole, authReady, uid]);

  const [selectedCategory, setSelectedCategory] = useState(() => {
    if (paramCategory) return paramCategory;
    try {
      return localStorage.getItem(GAMES_CATEGORY_KEY) || 'all';
    } catch (e) {
      return 'all';
    }
  });

  const handleCategoryChange = (val) => {
    setSelectedCategory(val);
    try {
      localStorage.setItem(GAMES_CATEGORY_KEY, val);
    } catch (e) {
      console.warn('Error saving game category preference:', e);
    }
  };

  useEffect(() => {
    if (paramCategory) {
      setSelectedCategory((prev) => {
        if (prev !== paramCategory) {
          try {
            localStorage.setItem(GAMES_CATEGORY_KEY, paramCategory);
          } catch (e) {
            console.warn('Error saving game category preference:', e);
          }
          return paramCategory;
        }
        return prev;
      });
    }
  }, [paramCategory]);

  // Vize testleri kartı: yalnızca yayında (ya da önizlemede) test varsa görünür
  const vizeQuizSayisi = useMemo(() => getVisibleVizeQuizzes().length, []);

  const [activeGame, setActiveGame] = useState(null);
  const activeGameRef = useRef(null);
  activeGameRef.current = activeGame;
  const [isLimitModalOpen, setIsLimitModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('general'); // 'match' | 'flashcards' | 'general'
  const [liveTerms, setLiveTerms] = useState(() => getAllTerms());
  const [, setIsLoadingTerms] = useState(false);
  const termsFetchKey = userIsLoggedIn ? `${currentUid || 'preview'}|${selectedCategory}` : 'guest';
  const [resolvedTermsKey, setResolvedTermsKey] = useState(null);
  const termsReady = Boolean(activeGame) || !userIsLoggedIn || resolvedTermsKey === termsFetchKey;
  const navigate = useNavigate();

  // Canlı Firestore / API verilerini çekme ve yerel fallback mekanizması
  // Misafirde Firestore'a istek atılmaz, yerel senkronize paket kullanılır.
  useEffect(() => {
    if (!userIsLoggedIn || activeGameRef.current || resolvedTermsKey === termsFetchKey) return;
    let isMounted = true;

    const fetchLiveTerms = async () => {
      try {
        setIsLoadingTerms(true);
        let timeoutId;
        const timeoutPromise = new Promise((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error('Firestore timeout')), 3000);
        });

        const targetSubcat = selectedCategory === 'movement_terms' ? 'motus' : selectedCategory;
        const termsQuery = selectedCategory === 'all'
          ? collection(db, 'terms')
          : query(collection(db, 'terms'), where('subcategory', '==', targetSubcat));

        const querySnapshot = await Promise.race([
          getDocs(termsQuery),
          timeoutPromise
        ]);
        if (timeoutId) clearTimeout(timeoutId);

        const rawTerms = [];
        querySnapshot.forEach((doc) => {
          rawTerms.push(doc.data());
        });

        if (rawTerms.length > 0 && isMounted && !activeGameRef.current) {
          const normalized = rawTerms.map((termItem) => ({
            id: termItem.id,
            term: termItem.term,
            turkish: termItem.english || termItem.turkish || '',
            turkishShort: termItem.turkishShort || '',
            definition: termItem.turkishDefinition || termItem.definition || '',
            turkishDefinition: termItem.turkishDefinition || termItem.definition || '',
            english: termItem.english || termItem.turkish || '',
            englishDefinition: termItem.englishDefinition || termItem.english || '',
            roots: termItem.roots || '',
            morphemes: termItem.morphemes || '',
            category: termItem.category || '',
            system: termItem.system || '',
            subcategory: termItem.subcategory === 'motus' ? 'movement_terms' : (termItem.subcategory || ''),
          }));

          setLiveTerms((prev) => {
            if (selectedCategory === 'all') {
              return normalized.sort((a, b) => Number(a.id) - Number(b.id));
            }
            const map = new Map(prev.map((t) => [t.id, t]));
            normalized.forEach((t) => map.set(t.id, t));
            return Array.from(map.values()).sort((a, b) => Number(a.id) - Number(b.id));
          });
        }
      } catch (error) {
        console.warn('Live terms fetch error/timeout, using local fallback:', error);
      } finally {
        if (isMounted) {
          setIsLoadingTerms(false);
          setResolvedTermsKey(termsFetchKey);
        }
      }
    };

    fetchLiveTerms();

    return () => {
      isMounted = false;
    };
  }, [selectedCategory, userIsLoggedIn, termsFetchKey, resolvedTermsKey, activeGame]);

  const categoryTerms = useMemo(() => {
    const baseList = liveTerms.length > 0 ? liveTerms : getAllTerms();

    if (selectedCategory === 'all') {
      return baseList;
    }

    const filtered = baseList.filter(
      (termItem) =>
        termItem.subcategory === selectedCategory ||
        termItem.category === selectedCategory ||
        termItem.system === selectedCategory
    );

    if (filtered.length > 0) {
      return filtered;
    }

    // Fallback to local category terms
    return getTermsByCategory(selectedCategory);
  }, [selectedCategory, liveTerms]);

  const eligibleMorphemeTerms = useMemo(() => {
    const baseList = liveTerms.length > 0 ? liveTerms : getAllTerms();
    return filterTermsForMorphemeGame(baseList);
  }, [liveTerms]);

  const morphemeCategories = useMemo(() => {
    return getEligibleMorphemeCategories(eligibleMorphemeTerms, GAME_CATEGORIES);
  }, [eligibleMorphemeTerms]);

  const [morphemeCategory, setMorphemeCategory] = useState('all');

  useEffect(() => {
    if (selectedCategory === 'all') {
      setMorphemeCategory('all');
    } else if (morphemeCategories.some((c) => c.id === selectedCategory)) {
      setMorphemeCategory(selectedCategory);
    } else {
      setMorphemeCategory('all');
    }
  }, [selectedCategory, morphemeCategories]);

  const morphemeFilteredTerms = useMemo(() => {
    return morphemeCategory === 'all'
      ? eligibleMorphemeTerms
      : eligibleMorphemeTerms.filter((termItem) =>
          termMatchesMorphemeCategory(termItem, morphemeCategory)
        );
  }, [eligibleMorphemeTerms, morphemeCategory]);

  const adaptedQuestions = useMemo(() => {
    return adaptTermsToMorphemeQuestions(morphemeFilteredTerms);
  }, [morphemeFilteredTerms]);

  const games = [
    {
      id: 'flashcards',
      title: t('flashcards'),
      description: t('flashcardDesc'),
      icon: BookOpen,
      color: 'from-primary to-primary-dark',
      path: '/flashcards'
    },
    {
      id: 'match',
      title: t('matchingGame'),
      description: t('matchDesc'),
      icon: Shuffle,
      color: 'from-secondary to-accent',
      path: '/match'
    },
    {
      id: 'quiz',
      title: t('quizMode'),
      description: t('quizDesc'),
      icon: Brain,
      color: 'from-accent to-success',
      path: '/quiz'
    },
    {
      id: 'morpheme',
      title: t('morphemeBuilder'),
      description: t('morphemeDesc'),
      icon: Puzzle,
      color: 'from-violet-500 to-purple-600',
      path: '/morpheme'
    }
  ];

  const morphemeDeckSummaries = useMemo(() => {
    const borders = { prefix: 'border-blue-500/30', root: 'border-violet-500/30', suffix: 'border-emerald-500/30' };
    return MORPHEME_DECKS.map((d) => {
      const deck = getMorphemeDeck(d.type);
      const open = deck.filter((m) => isMorphemeUnlocked(m.type, m.slug, isPro, userIsLoggedIn)).length;
      return { ...d, border: borders[d.type], open, total: deck.length };
    });
  }, [isPro, userIsLoggedIn]);

  const getCategoryParam = () => {
    return selectedCategory === 'all' ? '' : `?category=${selectedCategory}`;
  };

  const getTrialForGame = useCallback(
    (gameId) =>
      getGameTrialState({
        gameId,
        authReady: effectiveAuthReady && planReady,
        isLoggedIn: userIsLoggedIn,
        uid: currentUid,
        isPro,
        hasPlan,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveAuthReady, planReady, userIsLoggedIn, currentUid, isPro, hasPlan, trialTick]
  );

  const handleInlineRoundStart = useCallback(
    (gameId) => {
      consumeGameTrial({
        gameId,
        authReady: effectiveAuthReady && planReady,
        isLoggedIn: userIsLoggedIn,
        uid: currentUid,
        isPro,
        hasPlan,
      });
      setTrialTick((n) => n + 1);
    },
    [effectiveAuthReady, planReady, userIsLoggedIn, currentUid, isPro, hasPlan]
  );

  const handleInlineBack = useCallback(() => {
    setActiveGame(null);
    setTrialTick((n) => n + 1);
  }, []);

  const handleGamePlayClick = (e, gameId, gamePath) => {
    if (!effectiveAuthReady || !planReady || !termsReady) {
      e.preventDefault();
      return;
    }

    const trial = getTrialForGame(gameId);

    if (trial.mode === 'pending' || ((trial.mode === 'guest' || trial.mode === 'free_weekly') && !trial.canPlay)) {
      e.preventDefault();
      return;
    }

    if (!userIsLoggedIn && gameId === 'flashcards') {
      const guestDaily = getFlashcardGuestDailyInfo();
      if (!guestDaily.canPlay) {
        e.preventDefault();
        setModalMode('flashcards');
        setIsLimitModalOpen(true);
        return;
      }
    }

    if (INLINE_GAMES.includes(gameId)) {
      setActiveGame(gameId);
    } else {
      navigate(`${gamePath}${getCategoryParam()}`);
    }
  };

  if (!effectiveAuthReady || !planReady || !termsReady) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center py-12 px-4">
        <div className="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  const activeTrial = activeGame ? getTrialForGame(activeGame) : null;
  const isFlashcardGuestLimitModal =
    modalMode === 'flashcards' ||
    (isLimitModalOpen && !userIsLoggedIn && !getFlashcardGuestDailyInfo().canPlay);

  return (
    <div className="min-h-screen bg-muted/30 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* Active Game Render View */}
        {activeGame === 'morpheme' ? (
          <MorphemeGameFable
            terms={adaptedQuestions}
            language={currentLanguage}
            onBack={handleInlineBack}
            t={t}
            trialMode={activeTrial?.mode || 'none'}
            trialRemaining={activeTrial?.remaining ?? Infinity}
            onRoundStart={() => handleInlineRoundStart('morpheme')}
            categories={morphemeCategories}
            selectedCategory={morphemeCategory}
            onCategoryChange={setMorphemeCategory}
          />
        ) : activeGame === 'quiz' ? (
          <QuizGameFable
            terms={categoryTerms}
            categoryId={selectedCategory}
            language={currentLanguage}
            onBack={handleInlineBack}
            t={t}
            trialMode={activeTrial?.mode || 'none'}
            trialRemaining={activeTrial?.remaining ?? Infinity}
            onRoundStart={() => handleInlineRoundStart('quiz')}
          />
        ) : (
          <>
            {/* Guest Banner */}
            {!userIsLoggedIn && (
              <div className="mb-8 p-4 bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-amber-500/10 border border-amber-500/30 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm">
                <div className="flex items-center gap-3 text-amber-900 dark:text-amber-200">
                  <div className="p-2.5 bg-amber-500/20 rounded-xl">
                    <Lock className="w-6 h-6 text-amber-600 dark:text-amber-400" />
                  </div>
                  <div>
                    <h3 className="font-bold text-base">{t('guestMode')}</h3>
                  </div>
                </div>
                <Link
                  to="/register"
                  onClick={() => { try { sessionStorage.removeItem('healthlex_selected_plan'); } catch (e) {} }}
                >
                  <Button size="sm" className="gradient-primary whitespace-nowrap shadow-md">
                    <UserPlus className="w-4 h-4 mr-2" />
                    {t('unlimitedPlaySignUp')}
                  </Button>
                </Link>
              </div>
            )}

            {/* Vize Testleri Kartı */}
            {vizeQuizSayisi > 0 && (
              <Link
                to="/vize"
                className="group mb-8 max-w-3xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-[#0f1b33] px-5 py-4 sm:px-6 sm:py-5 shadow-md hover:shadow-xl transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 shrink-0 rounded-xl bg-[#5eead4]/15 border border-[#5eead4]/40 flex items-center justify-center">
                    <ClipboardCheck className="w-6 h-6 text-[#5eead4]" aria-hidden="true" />
                  </div>
                  <div className="flex flex-col gap-1 text-left">
                    <span className="font-extrabold text-lg leading-tight text-white">Vize Testleri</span>
                    <span className="text-sm leading-snug text-[#cbd5e1]">
                      Konu anlatımı videolarının vize tarzı soruları. İlerlemen hesabına kaydedilir.
                    </span>
                  </div>
                </div>
                <span className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-xl bg-[#2563eb] text-white font-extrabold text-[15px] whitespace-nowrap group-hover:bg-[#1d4ed8] transition-colors">
                  Testlere git
                  <ArrowRight className="ml-2 w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </span>
              </Link>
            )}

            {/* Header */}
            <div className="text-center mb-12">
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold mb-4">
                {t('gamesHeader')}
              </h1>
              <p className="text-lg text-muted-foreground max-w-2xl mx-auto mb-8">
                {t('gamesSub')}
              </p>

              {/* Category Selector */}
              <div className="flex items-center justify-center gap-4 max-w-md mx-auto">
                <span className="text-sm font-medium text-muted-foreground">{t('category')}:</span>
                <Select value={selectedCategory} onValueChange={handleCategoryChange}>
                  <SelectTrigger className="w-64">
                    <SelectValue placeholder={t('selectCategoryPlaceholder')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('allCategories')}</SelectItem>

                    {GAME_CATEGORIES.map((cat) => {
                      return (
                        <SelectItem key={cat.id} value={cat.id}>
                          {t(cat.key, cat.name)}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>

              {/* Category Info Note */}
              <div className="mt-4 max-w-2xl mx-auto px-4 py-3 rounded-xl border border-primary/25 bg-primary/5 flex items-start gap-3 text-left">
                <Info className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-sm text-foreground/90 leading-relaxed">
                  Kartlar seçtiğin kategorinin tüm terimlerinden gelir. Bilmediğin terimler çıkması normal; her terimin parçaları kartta yazıyor, onlardan çözmeye çalış.
                </p>
              </div>
            </div>

            {/* Games Grid */}
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 mb-12">
              {games.map((game) => {
                const Icon = game.icon;
                const trial = getTrialForGame(game.id);
                const isGuestTrial = trial.mode === 'guest';
                const isFreeWeekly = trial.mode === 'free_weekly';
                const isTrialMode = isGuestTrial || isFreeWeekly;
                const isTrialExhausted = isTrialMode && !trial.canPlay;
                const isFreeFlashcards = game.id === 'flashcards' && userIsLoggedIn && !hasPlan && !isPro;
                const trialText =
                  isTrialExhausted && isFreeWeekly
                    ? getFreeExhaustedCopy(game.id, currentLanguage)
                    : isTrialMode
                    ? getTrialRemainingText(trial.mode, trial.remaining, currentLanguage)
                    : isFreeFlashcards
                    ? (isTr ? 'Ücretsiz hesapta sınırsız' : 'Unlimited with free account')
                    : '';
                const hasSelectedCat = Boolean(selectedCategory && selectedCategory !== 'all');
                const gamesReturnPath = hasSelectedCat ? `/games?category=${selectedCategory}` : '/games';
                const encodedGamesReturn = encodeURIComponent(gamesReturnPath);
                const flashcardsCatUrl = hasSelectedCat ? `/flashcards?category=${selectedCategory}` : '/flashcards';

                return (
                  <Card
                    key={game.id}
                    className={`group flex flex-col justify-between transition-all duration-300 ${
                      isTrialExhausted
                        ? 'opacity-95 border-border'
                        : 'hover:shadow-2xl hover:-translate-y-2'
                    }`}
                  >
                    <CardHeader>
                      <div className="flex items-start justify-between">
                        <div className={`w-16 h-16 rounded-xl bg-gradient-to-br ${game.color} flex items-center justify-center mb-4 group-hover:scale-110 transition-transform`}>
                          <Icon className="w-8 h-8 text-white" />
                        </div>
                      </div>
                      <CardTitle className="text-2xl">{game.title}</CardTitle>
                      <CardDescription className="text-base">{game.description}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      {isTrialExhausted ? (
                        <div className="space-y-2.5 text-center">
                          <p className="text-sm font-medium text-foreground">
                            {trialText}
                          </p>
                          {isGuestTrial ? (
                            <>
                              <Button asChild className="w-full gradient-primary shadow-md">
                                <Link
                                  to={`/register?from=games-${game.id}&redirect=${encodedGamesReturn}`}
                                  onClick={() => { try { sessionStorage.removeItem('healthlex_selected_plan'); } catch (e) {} }}
                                >
                                  Ücretsiz hesap aç
                                  <ArrowRight className="ml-2 w-4 h-4" />
                                </Link>
                              </Button>
                              <div>
                                <Link
                                  to={`/login?from=games-${game.id}&redirect=${encodedGamesReturn}`}
                                  className="text-xs text-primary font-medium hover:underline"
                                >
                                  Giriş yap
                                </Link>
                              </div>
                            </>
                          ) : (
                            <>
                              <Button asChild className="w-full gradient-primary shadow-md">
                                <Link to={flashcardsCatUrl}>
                                  {isTr ? "Flashcard'la devam et" : 'Continue with Flashcards'}
                                  <ArrowRight className="ml-2 w-4 h-4" />
                                </Link>
                              </Button>
                              <Button asChild variant="outline" className="w-full">
                                <Link to={`/pricing?from=games-${game.id}&returnTo=${encodedGamesReturn}`}>
                                  {isTr ? 'Pro ile sınırsız oyna' : 'Play unlimited with Pro'}
                                </Link>
                              </Button>
                            </>
                          )}
                        </div>
                      ) : (
                        <>
                          <Button
                            onClick={(e) => handleGamePlayClick(e, game.id, game.path)}
                            className="w-full transition-all cursor-pointer gradient-primary group-hover:shadow-lg"
                          >
                            {isGuestTrial ? 'Dene' : t('play')}
                            <ArrowRight className="ml-2 w-5 h-5 group-hover:translate-x-1 transition-transform" />
                          </Button>
                          {trialText && (
                            <p className="text-xs text-muted-foreground text-center mt-2">
                              {trialText}
                            </p>
                          )}
                        </>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {/* Morfem Kartları: Ön Ek / Kök / Son Ek desteleri */}
            <section aria-labelledby="morfem-kartlari-baslik" className="mb-12 max-w-4xl mx-auto">
              <div className="text-center mb-5">
                <h2 id="morfem-kartlari-baslik" className="text-2xl sm:text-3xl font-bold mb-2">
                  {isTr ? 'Morfem Kartları' : 'Morpheme Cards'}
                </h2>
                <p className="text-muted-foreground max-w-2xl mx-auto">
                  {isTr
                    ? 'Ön ekleri, kökleri ve son ekleri kartlarla çalış: önde morfem, arkada anlamı ve örnek terim.'
                    : 'Study prefixes, roots and suffixes with flashcards: the morpheme on the front, its meaning and an example term on the back.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {morphemeDeckSummaries.map((d) => (
                  <Link
                    key={d.type}
                    to={`/flashcards/morphemes?type=${d.type}`}
                    onClick={(e) => {
                      if (!userIsLoggedIn && !getFlashcardGuestDailyInfo().canPlay) {
                        e.preventDefault();
                        setModalMode('flashcards');
                        setIsLimitModalOpen(true);
                      }
                    }}
                    className={`group flex items-center justify-between gap-3 rounded-2xl border bg-card px-5 py-4 shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all ${d.border}`}
                  >
                    <div className="text-left">
                      <div className={`font-extrabold text-lg ${d.accent}`}>{isTr ? d.tr : d.en}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {d.open === d.total
                          ? (isTr ? `${d.total} kart` : `${d.total} cards`)
                          : (isTr ? `${d.open}/${d.total} kart açık` : `${d.open}/${d.total} cards open`)}
                      </div>
                    </div>
                    <ArrowRight className={`w-5 h-5 shrink-0 group-hover:translate-x-1 transition-transform ${d.accent}`} aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </section>

          </>
        )}

        <GuestLimitModal
          isOpen={isLimitModalOpen}
          onClose={() => setIsLimitModalOpen(false)}
          title={
            modalMode === 'match'
              ? t('guestMatchLockedTitle', 'Eşleştirme Deneme Hakkın Doldu! 🎯')
              : isFlashcardGuestLimitModal
              ? t('guestFlashcardDailyLimitTitle', 'Günlük Ücretsiz Kelime Kartı Hakkın Doldu! 🎯')
              : undefined
          }
          description={
            modalMode === 'match'
              ? t('guestMatchLockedDesc', 'Misafir olarak her oyunda toplam 2 deneme hakkın var. Ücretsiz hesap açarak Eşleştirme, Quiz ve Morfem Yapıcı’da haftada 5’er hak kazanabilirsin.')
              : isFlashcardGuestLimitModal
              ? t('guestFlashcardDailyLimitDesc', 'Misafir olarak günde en fazla 5 kelime kartı çalışması yapabilirsin. Sınırsız Flashcard çalışmak ve ilerlemeni kaydetmek için ücretsiz hesap aç.')
              : undefined
          }
          cardTitle={
            modalMode === 'match'
              ? t('guestMatchCardTitle', 'Ücretsiz Hesap Aç · Haftada 5 Hak')
              : isFlashcardGuestLimitModal
              ? t('guestLimitCardTitle', 'Ücretsiz Üye Ol')
              : undefined
          }
          cardDesc={
            modalMode === 'match'
              ? t('guestMatchCardDesc', 'Ücretsiz hesapla Flashcard sınırsız, diğer oyunlar haftada 5’er hak (Pazartesi yenilenir). Pro ile tüm oyunlar sınırsız.')
              : isFlashcardGuestLimitModal
              ? t('guestLimitCardDesc', 'Ücretsiz hesap açarak sınırsız Flashcard çalışabilir, diğer oyunlarda haftada 5’er hak kazanabilir ve ilerlemeni kaydedebilirsin.')
              : undefined
          }
        />

      </div>
    </div>
  );
};