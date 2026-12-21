// Favorilerim + aralıklı tekrar durumu (tüm uygulama için tek kaynak)
// Veri: Firestore user_review/{uid} belgesi → { userId, cards: { "<termId>": {...} }, updatedAt }
// Kurallar firestore.rules içinde: ücretsiz en fazla 20 terim, ücretli en fazla 1500.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot, setDoc, deleteField, serverTimestamp } from 'firebase/firestore';
import { db } from '@/firebase/config';
import { useNavAuth } from '@/hooks/useNavAuth';
import { getAllTerms } from '@/data/medicalTerms';
import { checkIsPro, getPreviewRole } from '@/utils/planAccess';
import {
  FREE_REVIEW_LIMIT,
  PAID_REVIEW_LIMIT,
  MISTAKE_CLEAR_STREAK,
  newReviewCard,
  scheduleAnswer,
  isDueToday,
  isReviewedToday,
} from '@/utils/reviewScheduler';

const REVIEW_DAY_KEY = (uid) => `hlx_review_day_${uid}`;
const localDayStr = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const markReviewedToday = (uid) => {
  if (!uid) return;
  try { localStorage.setItem(REVIEW_DAY_KEY(uid), localDayStr()); } catch (e) { /* yoksay */ }
};
const wasMarkedToday = (uid) => {
  if (!uid) return false;
  try { return localStorage.getItem(REVIEW_DAY_KEY(uid)) === localDayStr(); } catch (e) { return false; }
};

let termMapCache = null;
const getTermMap = () => {
  if (!termMapCache) {
    termMapCache = new Map(getAllTerms().map((t) => [String(t.id), t]));
  }
  return termMapCache;
};
const normName = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');

// Kart alanları: fav (kalp), src ('fav' | 'mistake'). src:'mistake' → hata defterinde.
export const isFavCard = (c) => !!c && c.fav !== false;
export const isMistakeCard = (c) => !!c && c.src === 'mistake';

const ReviewContext = createContext(null);

function useReviewInternal() {
  const { firebaseUser, userData, isLifetime, loggedIn } = useNavAuth();
  const previewRole = getPreviewRole();
  // Önizleme rolünde (yalnızca localhost) Firestore'a yazılmaz
  const uid = !previewRole && firebaseUser?.uid ? firebaseUser.uid : null;

  const [cards, setCards] = useState({});
  const [snapshotLoaded, setSnapshotLoaded] = useState(false);
  const [reviewMarkTick, setReviewMarkTick] = useState(0);

  useEffect(() => {
    setCards({});
    setSnapshotLoaded(false);
    if (!uid) return undefined;
    const ref = doc(db, 'user_review', uid);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        setCards(snap.exists() ? snap.data()?.cards || {} : {});
        setSnapshotLoaded(true);
      },
      (err) => {
        console.warn('[review] user_review okunamadı:', err);
        setSnapshotLoaded(true);
      }
    );
    return () => unsub();
  }, [uid]);

  const isPaid = isLifetime === true || checkIsPro(userData);
  const loaded = uid ? snapshotLoaded : true;
  const planKnown = !uid || (userData?.uid === uid);

  const libraryIds = useMemo(() => {
    const map = getTermMap();
    return Object.keys(cards).filter((id) => map.has(id));
  }, [cards]);

  const favoriteIds = useMemo(
    () => libraryIds.filter((id) => isFavCard(cards[id])),
    [cards, libraryIds]
  );
  const mistakeIds = useMemo(
    () => libraryIds.filter((id) => isMistakeCard(cards[id])),
    [cards, libraryIds]
  );
  const count = Object.keys(cards).length;
  const visibleCount = libraryIds.length;
  const limit = isPaid ? null : FREE_REVIEW_LIMIT;
  const canAdd = isPaid || count < FREE_REVIEW_LIMIT;

  const dueTodayIds = useMemo(() => {
    const now = new Date();
    return libraryIds
      .filter((id) => isDueToday(cards[id], now))
      .sort((a, b) => new Date(cards[a]?.due || 0) - new Date(cards[b]?.due || 0));
  }, [cards, libraryIds]);

  const reviewedTodayCount = useMemo(() => {
    const n = libraryIds.filter((id) => isReviewedToday(cards[id])).length;
    return n > 0 ? n : (wasMarkedToday(uid) ? 1 : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards, libraryIds, uid, reviewMarkTick]);

  const nextDueIso = useMemo(() => {
    const now = new Date();
    const future = libraryIds
      .map((id) => cards[id]?.due)
      .filter((d) => d && !isDueToday({ due: d }, now))
      .sort();
    return future[0] || null;
  }, [cards, libraryIds]);

  const writeCard = useCallback(
    async (termId, value) => {
      if (!uid) throw new Error('not-signed-in');
      const ref = doc(db, 'user_review', uid);
      await setDoc(
        ref,
        {
          userId: uid,
          cards: { [String(termId)]: value === null ? deleteField() : value },
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    },
    [uid]
  );

  const isFavorite = useCallback((termId) => isFavCard(cards[String(termId)]), [cards]);
  const isMistake = useCallback((termId) => isMistakeCard(cards[String(termId)]), [cards]);

  /**
   * Favori ekler/çıkarır.
   * Hata defterindeki kartta: kalbe basınca fav:true olur (tekrar geçmişi korunur);
   * kalp kaldırılınca fav:false olur, kart hata defterinde kalır.
   * Dönüş: 'added' | 'removed' | 'needs-auth' | 'limit' | 'error'
   */
  const toggleFavorite = useCallback(
    async (termId) => {
      if (termId === undefined || termId === null) return 'error';
      if (!loggedIn || !uid) return 'needs-auth';
      const key = String(termId);
      try {
        const current = cards[key];
        if (current) {
          if (isMistakeCard(current)) {
            const nowFav = !isFavCard(current);
            await writeCard(key, { ...current, fav: nowFav });
            return nowFav ? 'added' : 'removed';
          }
          await writeCard(key, null);
          return 'removed';
        }
        if (!canAdd) return 'limit';
        await writeCard(key, {
          fav: true,
          src: 'fav',
          addedAt: new Date().toISOString(),
          ...newReviewCard(new Date()),
        });
        return 'added';
      } catch (err) {
        console.warn('[review] favori kaydedilemedi:', err);
        return err?.code === 'permission-denied' ? 'limit' : 'error';
      }
    },
    [loggedIn, uid, cards, canAdd, writeCard]
  );

  /**
   * Tekrar cevabını kaydeder. known=true → Biliyorum, false → Bilmiyorum.
   * Dönüş: yeni kart (due ISO içerir) ya da hata durumunda null.
   */
  const answerCard = useCallback(
    async (termId, known) => {
      const key = String(termId);
      const current = cards[key];
      if (!current) return null;
      const next = { ...current, ...scheduleAnswer(current, known, new Date()) };
      // Hata defteri: art arda MISTAKE_CLEAR_STREAK kez "Biliyorum" → defterden düşer
      let cleared = false;
      if (isMistakeCard(current)) {
        const streak = known ? (Number(current.mStreak) || 0) + 1 : 0;
        if (known && streak >= MISTAKE_CLEAR_STREAK) {
          cleared = true;
          delete next.mStreak;
          if (isFavCard(current)) {
            next.src = 'fav';
          }
        } else {
          next.mStreak = streak;
        }
      }
      try {
        if (cleared && !isFavCard(current)) {
          await writeCard(key, null);
          markReviewedToday(uid);
          setReviewMarkTick((t) => t + 1);
          return { ...next, cleared: true, removed: true };
        }
        await writeCard(key, next);
        markReviewedToday(uid);
        setReviewMarkTick((t) => t + 1);
        return cleared ? { ...next, cleared: true } : next;
      } catch (err) {
        console.warn('[review] cevap kaydedilemedi:', err);
        return null;
      }
    },
    [cards, writeCard, uid]
  );

  // Aynı anda gelen çift kayıtları önlemek için (ör. hızlı art arda yanlışlar)
  const pendingMistakesRef = useRef(new Set());

  /**
   * Oyunda yanlış cevaplanan terimi hata defterine ekler (yalnızca Pro / Ömür Boyu).
   * Terim zaten listedeyse (favori ya da hata) dokunulmaz.
   * termName verilirse kütüphanedeki terim adıyla eşleşmesi şart (yedek/sahte id'leri elemek için).
   * Dönüş: 'added' | 'exists' | 'skip' | 'limit' | 'error'
   */
  const recordMistake = useCallback(
    async (termId, termName) => {
      if (termId === undefined || termId === null || termId === '') return 'skip';
      if (!uid || !isPaid || !snapshotLoaded) return 'skip';
      const key = String(termId);
      const libTerm = getTermMap().get(key);
      if (!libTerm) return 'skip';
      if (termName) {
        const want = normName(String(termName).split(/[\/;(]/)[0]);
        if (!want || !normName(libTerm.term).includes(want)) return 'skip';
      }
      if (cards[key] || pendingMistakesRef.current.has(key)) return 'exists';
      if (count + pendingMistakesRef.current.size >= PAID_REVIEW_LIMIT) return 'limit';
      pendingMistakesRef.current.add(key);
      const nowDate = new Date();
      try {
        await writeCard(key, {
          fav: false,
          src: 'mistake',
          addedAt: nowDate.toISOString(),
          mStreak: 0,
          ...newReviewCard(nowDate),
        });
        return 'added';
      } catch (err) {
        console.warn('[review] hata kaydedilemedi:', err);
        return 'error';
      } finally {
        pendingMistakesRef.current.delete(key);
      }
    },
    [uid, isPaid, snapshotLoaded, cards, count, writeCard]
  );

  /**
   * Terimi hata defterinden elle çıkarır. Favoriyse favori olarak kalır, değilse silinir.
   */
  const removeFromMistakes = useCallback(
    async (termId) => {
      const key = String(termId);
      const current = cards[key];
      if (!current || !isMistakeCard(current)) return 'skip';
      try {
        if (isFavCard(current)) {
          const { mStreak, ...rest } = current;
          await writeCard(key, { ...rest, src: 'fav' });
        } else {
          await writeCard(key, null);
        }
        return 'removed';
      } catch (err) {
        console.warn('[review] hata defterinden çıkarılamadı:', err);
        return 'error';
      }
    },
    [cards, writeCard]
  );

  return {
    loaded,
    planKnown,
    loggedIn,
    isPaid,
    cards,
    count,
    visibleCount,
    limit,
    canAdd,
    favoriteIds,
    mistakeIds,
    mistakeCount: mistakeIds.length,
    dueTodayIds,
    dueTodayCount: dueTodayIds.length,
    reviewedTodayCount,
    nextDueIso,
    isFavorite,
    isMistake,
    toggleFavorite,
    answerCard,
    recordMistake,
    removeFromMistakes,
  };
}

export const ReviewProvider = ({ children }) => {
  const value = useReviewInternal();
  return <ReviewContext.Provider value={value}>{children}</ReviewContext.Provider>;
};

export const useReview = () => {
  const ctx = useContext(ReviewContext);
  if (!ctx) {
    throw new Error('useReview must be used within a ReviewProvider');
  }
  return ctx;
};
