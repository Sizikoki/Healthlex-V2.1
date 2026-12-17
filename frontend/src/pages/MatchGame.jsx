import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Clock, Trophy, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { getAllTerms } from '@/data/medicalTerms';
import { saveMatchScore, updateStreak } from '@/utils/storage';
import { toast } from 'sonner';
import { db } from '@/firebase/config';
import { collection, getDocs, doc, onSnapshot } from 'firebase/firestore';
import { formatMedicalTerm } from '@/utils/format';
import { checkIsPro, checkHasPaidPlan, getPreviewRole } from '@/utils/planAccess';
import { getGameTrialState, consumeGameTrial } from '@/utils/gameTrials';
import { GameTrialExhaustedScreen, GameTrialFinishFooter } from '@/components/games/GameTrialNotice';
import { useLanguage } from '@/context/LanguageContext';
import { updateCanonicalUrl } from '@/utils/seo';
import { useReview } from '@/hooks/useReview';
import { useAuthReady } from '@/hooks/useAuthReady';

export const MatchGame = () => {
  const { currentLanguage, t } = useLanguage();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { recordMistake } = useReview();
  const categoryId = searchParams.get('category');

  const previewRole = getPreviewRole();
  const { authReady, uid } = useAuthReady();
  const effectiveAuthReady = Boolean(previewRole || authReady);
  const currentUid = previewRole ? null : uid;
  const userIsLoggedIn = Boolean(previewRole || uid);

  // Auth çözülmeden ve giriş yapmış kullanıcıda users/{uid} ilk onSnapshot cevabı gelmeden planReady=false kalır.
  const [resolvedAuthKey, setResolvedAuthKey] = useState(null);
  const planReady = Boolean(previewRole) || (authReady && resolvedAuthKey === (uid || '__guest__'));
  const [isPro, setIsPro] = useState(() => previewRole === 'pro');
  const [hasPlan, setHasPlan] = useState(() => previewRole === 'pro');
  const [hasActiveRound, setHasActiveRound] = useState(false);
  const [trialTick, setTrialTick] = useState(0);
  const pendingConsumeRef = useRef(true);

  const [allTerms, setAllTerms] = useState([]);
  const [cards, setCards] = useState([]);
  const [selected, setSelected] = useState([]);
  const [matched, setMatched] = useState([]);
  const [moves, setMoves] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [wrongPairIds, setWrongPairIds] = useState([]);
  const [startTime, setStartTime] = useState(null);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [gameComplete, setGameComplete] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (previewRole) {
      setIsPro(previewRole === 'pro');
      setHasPlan(previewRole === 'pro');
      return;
    }

    if (!authReady) {
      setResolvedAuthKey(null);
      return;
    }

    if (!uid) {
      setIsPro(false);
      setHasPlan(false);
      setResolvedAuthKey('__guest__');
      return;
    }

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
        setResolvedAuthKey(uid);
      }, (err) => {
        console.warn('[MatchGame] Error checking plan:', err);
        setIsPro(false);
        setHasPlan(false);
        setResolvedAuthKey(uid);
      });
    } catch (e) {
      console.warn('[MatchGame] Error setting up user listener:', e);
      setIsPro(false);
      setHasPlan(false);
      setResolvedAuthKey(uid);
    }

    return () => {
      if (unsubDoc) {
        unsubDoc();
        unsubDoc = null;
      }
    };
  }, [previewRole, authReady, uid]);

  const trialState = useMemo(
    () =>
      getGameTrialState({
        gameId: 'match',
        authReady: effectiveAuthReady && planReady,
        isLoggedIn: userIsLoggedIn,
        uid: currentUid,
        isPro,
        hasPlan,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveAuthReady, planReady, userIsLoggedIn, currentUid, isPro, hasPlan, trialTick]
  );

  const isTrialLimited = trialState.mode === 'guest' || trialState.mode === 'free_weekly';
  const trialExhausted = isTrialLimited && !trialState.canPlay && !hasActiveRound;

  useEffect(() => {
    updateCanonicalUrl('https://www.healthlexmed.com/match');
  }, []);

  const setupGame = useCallback((termsList) => {
    if (!planReady || !termsList || termsList.length === 0) return;

    let filtered = termsList;
    if (categoryId && categoryId !== 'all') {
      filtered = termsList.filter(t => t.category === categoryId);
      if (filtered.length === 0) {
        filtered = termsList.filter(t => t.system === categoryId || t.subcategory === categoryId);
      }
    }

    if (filtered.length === 0) {
      filtered = termsList;
    }

    // Filter terms that have valid match content based on language
    const isEn = currentLanguage === 'en';
    const validTerms = filtered.filter(t =>
      t.term && (isEn ? (t.english || t.turkish || t.turkishShort || t.turkishDefinition) : (t.turkishShort || t.turkishDefinition))
    );
    const sourceList = validTerms.length >= 6 ? validTerms : (filtered.length >= 6 ? filtered : termsList);

    // Select 6 random terms dynamically
    const shuffledTerms = [...sourceList].sort(() => Math.random() - 0.5);
    const selectedTerms = shuffledTerms.slice(0, Math.min(6, shuffledTerms.length));

    const gameCards = [];
    selectedTerms.forEach((term, index) => {
      // Latin Term card
      gameCards.push({
        id: `term-${index}`,
        content: formatMedicalTerm((term.term || '').split(/[\/;]/)[0].trim()), // Latin Term
        pairId: index,
        termId: term.id,
        termName: term.term || '',
        type: 'term'
      });

      // Target match card: English term in EN mode, Turkish description in TR mode
      const meaningContent = isEn
        ? (term.english || term.turkish || term.englishDefinition || term.turkishShort || term.turkishDefinition)
        : (term.turkishShort || term.turkishDefinition || term.definition);

      gameCards.push({
        id: `meaning-${index}`,
        content: meaningContent,
        pairId: index,
        type: 'meaning'
      });
    });

    const shuffled = gameCards.sort(() => Math.random() - 0.5);
    if (shuffled.length > 0 && pendingConsumeRef.current) {
      pendingConsumeRef.current = false;
      if (isTrialLimited) {
        consumeGameTrial({
          gameId: 'match',
          authReady: effectiveAuthReady && planReady,
          isLoggedIn: userIsLoggedIn,
          uid: currentUid,
          isPro,
          hasPlan,
        });
        setTrialTick((n) => n + 1);
      }
      setHasActiveRound(true);
    }

    setCards(shuffled);
    setSelected([]);
    setMatched([]);
    setMoves(0);
    setCorrectCount(0);
    setWrongCount(0);
    setWrongPairIds([]);
    setStartTime(Date.now());
    setElapsedTime(0);
    setGameComplete(false);
  }, [categoryId, currentLanguage, effectiveAuthReady, planReady, isTrialLimited, userIsLoggedIn, currentUid, isPro, hasPlan]);

  const initializeGame = useCallback(() => {
    if (!effectiveAuthReady || !planReady) return;
    if (isTrialLimited) {
      const latest = getGameTrialState({
        gameId: 'match',
        authReady: effectiveAuthReady && planReady,
        isLoggedIn: userIsLoggedIn,
        uid: currentUid,
        isPro,
        hasPlan,
      });
      if (!latest.canPlay) {
        setGameComplete(false);
        setHasActiveRound(false);
        setTrialTick((n) => n + 1);
        return;
      }
    }
    pendingConsumeRef.current = true;
    setupGame(allTerms);
  }, [effectiveAuthReady, planReady, isTrialLimited, userIsLoggedIn, currentUid, isPro, hasPlan, setupGame, allTerms]);

  const lastLoadedKeyRef = useRef('');

  useEffect(() => {
    if (!effectiveAuthReady || !planReady) return;
    if (trialExhausted) {
      setLoading(false);
      return;
    }

    const authKey = previewRole ? 'preview' : (currentUid || 'guest');
    const currentKey = `${categoryId || 'all'}|${currentLanguage}|${authKey}`;
    if (lastLoadedKeyRef.current === currentKey) return;
    lastLoadedKeyRef.current = currentKey;

    const mapLocalTerms = () =>
      getAllTerms()
        .map(t => ({
          id: t.id,
          term: t.term,
          turkish: t.turkish || '',
          english: t.english || t.turkish || '',
          englishDefinition: t.englishDefinition || t.english || '',
          turkishShort: t.turkishShort || '',
          turkishDefinition: t.turkishDefinition || t.definition || '',
          category: t.category || '',
          system: t.system || '',
          subcategory: t.subcategory || ''
        }))
        .filter(t => t.term && (t.turkishShort || t.turkishDefinition || t.english || t.turkish));

    const fetchTerms = async () => {
      // Misafirde Firestore'a istek atmadan yerel paketten yükle
      if (!userIsLoggedIn) {
        const localTerms = mapLocalTerms();
        setAllTerms(localTerms);
        setupGame(localTerms);
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        let timeoutId;
        const timeoutPromise = new Promise((_, reject) => {
          timeoutId = setTimeout(() => reject(new Error('Firestore timeout')), 3000);
        });

        const querySnapshot = await Promise.race([
          getDocs(collection(db, 'terms')),
          timeoutPromise
        ]);
        if (timeoutId) clearTimeout(timeoutId);

        let rawTerms = [];
        querySnapshot.forEach((doc) => {
          rawTerms.push(doc.data());
        });

        if (rawTerms.length === 0) {
          rawTerms = getAllTerms();
        }

        // Normalize Firestore & fallback models
        const normalized = rawTerms.map(t => ({
          id: t.id,
          term: t.term,
          turkish: t.turkish || '',
          english: t.english || t.turkish || '',
          englishDefinition: t.englishDefinition || t.english || '',
          turkishShort: t.turkishShort || '',
          turkishDefinition: t.turkishDefinition || t.definition || '',
          category: t.category || '',
          system: t.system || '',
          subcategory: t.subcategory || ''
        })).filter(t => t.term && (t.turkishShort || t.turkishDefinition || t.english || t.turkish));

        setAllTerms(normalized);
        setupGame(normalized);
      } catch (error) {
        console.error('Error fetching terms in MatchGame:', error);
        const localTerms = mapLocalTerms();
        setAllTerms(localTerms);
        setupGame(localTerms);
      } finally {
        setLoading(false);
      }
    };

    fetchTerms();
    updateStreak();
  }, [effectiveAuthReady, planReady, previewRole, currentUid, trialExhausted, userIsLoggedIn, categoryId, currentLanguage, setupGame]);



  useEffect(() => {
    if (startTime && !gameComplete) {
      const interval = setInterval(() => {
        setElapsedTime(Math.floor((Date.now() - startTime) / 1000));
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [startTime, gameComplete]);

  const handleCardClick = (card) => {
    // Don't allow clicks if two cards are already selected or if card is already matched
    if (selected.length >= 2 || matched.includes(card.pairId)) {
      return;
    }

    // If card is already selected, deselect it (toggle)
    const alreadySelected = selected.find(s => s.id === card.id);
    if (alreadySelected) {
      setSelected(selected.filter(s => s.id !== card.id));
      return;
    }

    const newSelected = [...selected, card];
    setSelected(newSelected);

    if (newSelected.length === 2) {
      setMoves(moves + 1);

      if (newSelected[0].pairId === newSelected[1].pairId && newSelected[0].type !== newSelected[1].type) {
        // Match found
        setCorrectCount((prev) => prev + 1);
        setTimeout(() => {
          setMatched([...matched, card.pairId]);
          setSelected([]);

          // Check if game complete
          if (matched.length + 1 === cards.length / 2) {
            setGameComplete(true);
            saveMatchScore(categoryId || 'all', elapsedTime, moves + 1);
            const finishMsg = t('matchToast', `Tebrikler! ${moves + 1} hamle ve ${elapsedTime} saniyede tamamlandı!`)
              .replace('{moves}', moves + 1)
              .replace('{time}', elapsedTime);
            toast.success(finishMsg);
          }
        }, 500);
      } else {
        // No match
        setWrongCount((prev) => prev + 1);
        const mistakenPairId = newSelected[0].pairId;
        setWrongPairIds((prev) => (prev.includes(mistakenPairId) ? prev : [...prev, mistakenPairId]));
        // Hata defteri (yalnızca Pro / Ömür Boyu): ilk seçilen kartın terimi
        const mistakenTermCard = cards.find((c) => c.pairId === mistakenPairId && c.type === 'term');
        if (mistakenTermCard) {
          recordMistake(mistakenTermCard.termId, mistakenTermCard.termName);
        }
        setTimeout(() => {
          setSelected([]);
        }, 1000);
      }
    }
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const mixedUpItems = useMemo(() => {
    if (wrongPairIds.length === 0 || cards.length === 0) return [];
    return wrongPairIds
      .map((pairId) => {
        const termCard = cards.find((c) => c.pairId === pairId && c.type === 'term');
        const meaningCard = cards.find((c) => c.pairId === pairId && c.type === 'meaning');
        if (!termCard || !meaningCard) return null;
        return {
          pairId,
          term: termCard.content,
          meaning: meaningCard.content,
        };
      })
      .filter(Boolean);
  }, [wrongPairIds, cards]);

  const progress = cards.length > 0 ? (matched.length / (cards.length / 2)) * 100 : 0;

  const backToGames = () =>
    navigate(categoryId && categoryId !== 'all' ? `/games?category=${categoryId}` : '/games');

  if (!effectiveAuthReady || !planReady || (loading && !trialExhausted)) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center py-12 px-4">
        <Card className="w-full max-w-md p-8 text-center shadow-xl">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <h3 className="text-xl font-semibold mb-2">{t('loadingCards', 'Oyun Yükleniyor...')}</h3>
          <p className="text-muted-foreground">{t('fetchingTerms')}</p>
        </Card>
      </div>
    );
  }

  if (trialExhausted) {
    return (
      <GameTrialExhaustedScreen
        gameId="match"
        mode={trialState.mode}
        category={categoryId}
        onBack={backToGames}
      />
    );
  }

  if (allTerms.length === 0) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center py-12 px-4">
        <Card className="w-full max-w-md p-8 text-center shadow-xl">
          <h3 className="text-xl font-semibold mb-2 text-destructive">{t('error', 'Hata')}</h3>
          <p className="text-muted-foreground mb-4">{t('matchNoTerms')}</p>
          <Button asChild className="gradient-primary">
            <Link to={categoryId && categoryId !== 'all' ? `/games?category=${categoryId}` : '/games'}>{t('backToGames')}</Link>
          </Button>
        </Card>
      </div>
    );
  }

  return (

    <div className="min-h-screen bg-muted/30 py-8">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-6">
          <Button
            variant="ghost"
            onClick={() => navigate(categoryId && categoryId !== 'all' ? `/games?category=${categoryId}` : '/games')}
            className="mb-4"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            {t('backToGames')}
          </Button>

          <div className="flex items-center justify-between mb-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold">{t('matchingGame')}</h1>
              <p className="text-muted-foreground">{t('matchSubtitle')}</p>
            </div>
            <Button variant="outline" size="icon" onClick={initializeGame}>
              <RotateCw className="w-5 h-5" />
            </Button>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-4">
            <Card className="p-2 sm:p-4">
              <div className="flex flex-col sm:flex-row items-center gap-1 sm:gap-2 text-center sm:text-left">
                <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-primary shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] sm:text-xs text-muted-foreground truncate">{t('time')}</div>
                  <div className="text-sm sm:text-xl font-bold">{formatTime(elapsedTime)}</div>
                </div>
              </div>
            </Card>
            <Card className="p-2 sm:p-4">
              <div className="flex flex-col sm:flex-row items-center gap-1 sm:gap-2 text-center sm:text-left">
                <Trophy className="w-4 h-4 sm:w-5 sm:h-5 text-secondary shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] sm:text-xs text-muted-foreground truncate">{t('moves')}</div>
                  <div className="text-sm sm:text-xl font-bold">{moves}</div>
                </div>
              </div>
            </Card>
            <Card className="p-2 sm:p-4">
              <div className="flex flex-col sm:flex-row items-center gap-1 sm:gap-2 text-center sm:text-left">
                <div className="w-4 h-4 sm:w-5 sm:h-5 text-accent font-bold flex items-center justify-center shrink-0">✓</div>
                <div className="min-w-0">
                  <div className="text-[10px] sm:text-xs text-muted-foreground truncate">{t('matched')}</div>
                  <div className="text-sm sm:text-xl font-bold">{matched.length}/{cards.length / 2}</div>
                </div>
              </div>
            </Card>
          </div>

          <Progress value={progress} className="h-2" />
        </div>

        {/* Game Board */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {cards.map((card) => {
            const isSelected = selected.find(s => s.id === card.id);
            const isMatched = matched.includes(card.pairId);

            // Check if this is a correct match: two cards selected, same pairId, different types
            const isCorrectMatch = selected.length === 2 && isSelected &&
              selected[0].pairId === selected[1].pairId &&
              selected[0].type !== selected[1].type;

            // Check if this is a wrong match: two cards selected, different pairIds
            const isWrongMatch = selected.length === 2 && isSelected &&
              selected[0].pairId !== selected[1].pairId;

            return (
              <Card
                key={card.id}
                onClick={() => handleCardClick(card)}
                className={`min-h-[110px] sm:h-32 cursor-pointer transition-all transform hover:scale-[1.03] active:scale-95 flex flex-col justify-center select-none overflow-hidden ${isMatched
                  ? 'bg-green-500/10 border-green-500/50 border-2 opacity-50 cursor-not-allowed'
                  : isSelected
                    ? isWrongMatch
                      ? 'bg-red-500/10 border-red-500 border-2'
                      : isCorrectMatch
                        ? 'bg-green-500/15 border-green-500 border-2 shadow-lg scale-[1.02]'
                        : 'bg-primary/10 border-primary border-2 shadow-lg scale-[1.02]'
                    : 'hover:shadow-md border-border/80'
                  }`}
              >
                <CardContent className="h-full flex items-center justify-center p-2.5 sm:p-3">
                  <div className={`text-center w-full ${card.type === 'term' ? 'font-bold font-serif' : 'text-primary font-medium'
                    }`}>
                    <div className="text-[10px] sm:text-xs text-muted-foreground mb-1">
                      {card.type === 'term' ? '🏛️ Latin' : (currentLanguage === 'en' ? '🇬🇧 English' : '🇹🇷 Türkçe')}
                    </div>
                    <div className="text-xs sm:text-sm md:text-base leading-snug break-words hyphens-auto px-1 line-clamp-4">
                      {card.content}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Complete Modal */}
        {gameComplete && (
          <div className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto">
            <Card className="max-w-md w-full shadow-2xl max-h-[90vh] overflow-y-auto">
              <CardContent className="p-5 sm:p-8 text-center">
                <div className="w-20 h-20 bg-gradient-to-br from-success to-secondary rounded-full flex items-center justify-center mx-auto mb-4">
                  <Trophy className="w-10 h-10 text-white" />
                </div>
                <h2 className="text-2xl font-bold mb-2">{t('congratulations')}</h2>
                <p className="text-muted-foreground mb-4">{t('matchCompleteSub')}</p>

                <div className="space-y-2 mb-4 text-left">
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                    <span>{t('matchCorrectMatches', 'Doğru eşleşme')}:</span>
                    <span>{correctCount}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm font-semibold text-rose-700 dark:text-rose-300">
                    <span>{t('matchWrongAttempts', 'Yanlış deneme')}:</span>
                    <span>{wrongCount}</span>
                  </div>
                </div>

                {wrongCount > 0 ? (
                  <div className="mb-5 rounded-lg border border-border bg-muted/40 p-3 text-left">
                    <h3 className="text-xs sm:text-sm font-semibold text-foreground mb-2">
                      {t('matchMixedUp', 'Karıştırdıkların')}
                    </h3>
                    <ul className="space-y-1.5">
                      {mixedUpItems.map((item) => (
                        <li
                          key={item.pairId}
                          className="text-xs sm:text-sm leading-snug text-foreground break-words"
                        >
                          <span className="font-semibold">{item.term}</span>
                          <span className="mx-1.5 text-muted-foreground">→</span>
                          <span className="text-muted-foreground">{item.meaning}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="mb-5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm font-medium text-emerald-700 dark:text-emerald-300">
                    {t('matchNoMixUps', 'Hiç karıştırmadın, tebrikler!')}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-4 mb-6">
                  <div>
                    <div className="text-3xl font-bold text-primary">{formatTime(elapsedTime)}</div>
                    <div className="text-sm text-muted-foreground">{t('time')}</div>
                  </div>
                  <div>
                    <div className="text-3xl font-bold text-secondary">{moves}</div>
                    <div className="text-sm text-muted-foreground">{t('moves')}</div>
                  </div>
                </div>
                {isTrialLimited ? (
                  <GameTrialFinishFooter
                    gameId="match"
                    mode={trialState.mode}
                    remaining={trialState.remaining}
                    category={categoryId}
                    onPlayAgain={initializeGame}
                    onBack={backToGames}
                    playAgainLabel={t('playAgain')}
                    backLabel={t('viewGames')}
                  />
                ) : (
                  <div className="flex gap-3">
                    <Button variant="outline" onClick={initializeGame} className="flex-1">
                      <RotateCw className="w-4 h-4 mr-2" />
                      {t('playAgain')}
                    </Button>
                    <Button onClick={backToGames} className="flex-1 gradient-primary">
                      {t('viewGames')}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
};