import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import QuizGameFable from '@/components/games/QuizGameFable';
import { GameTrialExhaustedScreen } from '@/components/games/GameTrialNotice';
import { useLanguage } from '@/context/LanguageContext';
import { getAllTerms, getTermsByCategory } from '@/data/medicalTerms';
import { checkIsPro, checkHasPaidPlan, getPreviewRole } from '@/utils/planAccess';
import { getGameTrialState, consumeGameTrial } from '@/utils/gameTrials';
import { db } from '@/firebase/config';
import { doc, onSnapshot } from 'firebase/firestore';
import { useAuthReady } from '@/hooks/useAuthReady';
import { updateCanonicalUrl } from '@/utils/seo';

export const Quiz = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const category = searchParams.get('category') || 'all';
  const { currentLanguage, t } = useLanguage();

  const previewRole = getPreviewRole();
  const { authReady, uid } = useAuthReady();
  const effectiveAuthReady = Boolean(previewRole || authReady);
  const currentUid = previewRole ? null : uid;
  const userIsLoggedIn = Boolean(previewRole || uid);

  const [resolvedAuthKey, setResolvedAuthKey] = useState(null);
  const planReady = Boolean(previewRole) || (authReady && resolvedAuthKey === (uid || '__guest__'));
  const [isPro, setIsPro] = useState(() => previewRole === 'pro');
  const [hasPlan, setHasPlan] = useState(() => previewRole === 'pro');

  const [hasActiveRound, setHasActiveRound] = useState(false);
  const [trialTick, setTrialTick] = useState(0);

  useEffect(() => {
    updateCanonicalUrl('https://www.healthlexmed.com/quiz');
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
      unsubDoc = onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            setIsPro(checkIsPro(data));
            setHasPlan(checkHasPaidPlan(data));
          } else {
            setIsPro(false);
            setHasPlan(false);
          }
          setResolvedAuthKey(uid);
        },
        (err) => {
          console.warn('Error checking pro status in Quiz:', err);
          setIsPro(false);
          setHasPlan(false);
          setResolvedAuthKey(uid);
        }
      );
    } catch (e) {
      console.warn('Error checking pro status in Quiz:', e);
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
        gameId: 'quiz',
        authReady: effectiveAuthReady && planReady,
        isLoggedIn: userIsLoggedIn,
        uid: currentUid,
        isPro,
        hasPlan,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveAuthReady, planReady, userIsLoggedIn, currentUid, isPro, hasPlan, trialTick]
  );

  const handleRoundStart = useCallback(() => {
    if (!effectiveAuthReady || !planReady) return;
    setHasActiveRound(true);
    consumeGameTrial({
      gameId: 'quiz',
      authReady: effectiveAuthReady && planReady,
      isLoggedIn: userIsLoggedIn,
      uid: currentUid,
      isPro,
      hasPlan,
    });
    setTrialTick((n) => n + 1);
  }, [effectiveAuthReady, planReady, userIsLoggedIn, currentUid, isPro, hasPlan]);

  const categoryTerms = useMemo(() => {
    return category === 'all'
      ? getAllTerms()
      : getTermsByCategory(category);
  }, [category]);

  const backToGames = () =>
    navigate(category && category !== 'all' ? `/games?category=${category}` : '/games');

  if (!effectiveAuthReady || !planReady) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center py-12 px-4">
        <div className="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  if (
    (trialState.mode === 'guest' || trialState.mode === 'free_weekly') &&
    !trialState.canPlay &&
    !hasActiveRound
  ) {
    return (
      <GameTrialExhaustedScreen
        gameId="quiz"
        mode={trialState.mode}
        category={category}
        onBack={backToGames}
      />
    );
  }

  return (
    <div className="min-h-screen bg-muted/30 py-8 px-4">
      <QuizGameFable
        terms={categoryTerms}
        categoryId={category}
        language={currentLanguage}
        onBack={backToGames}
        t={t}
        trialMode={trialState.mode}
        trialRemaining={trialState.remaining}
        onRoundStart={handleRoundStart}
      />
    </div>
  );
};
