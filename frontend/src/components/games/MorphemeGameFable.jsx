/**
 * =====================================================================
 *  HealthLexMed — Morfem Yapıcı (Morpheme Builder)
 *  MorphemeGameFable.jsx
 * =====================================================================
 *  Fable/Elmish kapalı durum makinesi mimarisi.
 *  Site genel açık/koyu tema CSS değişkenlerine (bg-card, text-foreground,
 *  border-border, bg-muted, gradient-primary) %100 uyumludur.
 * =====================================================================
 */
import React, { useState, useReducer, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Check,
  X,
  RotateCcw,
  ArrowRight,
  ArrowLeft,
  Trophy,
  Puzzle,
  Volume2,
  VolumeX,
} from "lucide-react";
import { saveMorphemeScore, updateStreak } from "@/utils/storage";
import { GameTrialFinishFooter } from "@/components/games/GameTrialNotice";
import { useReview } from "@/hooks/useReview";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  playCorrectSound,
  playWrongSound,
  playTapSound,
  playVictorySound,
  isSoundEnabled,
  setSoundEnabled,
} from "@/utils/soundEffects";

const STRINGS = {
  tr: {
    gameTitle: "Morfem Yapıcı",
    gameSubtitle: "Terimi parçalarından inşa et",
    back: "Geri",
    score: "Puan",
    question: "Soru",
    targetTerm: "Hedef Terim",
    builtTerm: "Oluşturulan Terim",
    emptyHint: "Parçaları terimdeki sırayla seç.",
    pool: "Parça Havuzu",
    confirm: "Kombinasyonu Onayla",
    correctMsg: "Doğru! Harika dizilim.",
    wrongMsg: "Yanlış kombinasyon. Dizilim sıfırlanıyor, tekrar dene!",
    prefix: "Ön Ek",
    root: "Kök",
    suffix: "Son Ek",
    finishedTitle: "Oyun Bitti!",
    finalScore: "Toplam Puan",
    playAgain: "Yeniden Oyna",
    noQuestions: "Bu kategori için soru bulunamadı.",
    analysis: "Parçalar",
    removeHint: "Kaldırmak için dokun",
  },
  en: {
    gameTitle: "Morpheme Builder",
    gameSubtitle: "Build the term from its parts",
    back: "Back",
    score: "Score",
    question: "Question",
    targetTerm: "Target Term",
    builtTerm: "Constructed Term",
    emptyHint: "Pick the parts in the order they appear in the term.",
    pool: "Part Pool",
    confirm: "Confirm Combination",
    correctMsg: "Correct! Great sequence.",
    wrongMsg: "Wrong combination. Sequence reset — try again!",
    prefix: "Prefix",
    root: "Root",
    suffix: "Suffix",
    finishedTitle: "Game Over!",
    finalScore: "Final Score",
    playAgain: "Play Again",
    noQuestions: "No questions found for this category.",
    analysis: "Parts",
    removeHint: "Tap to remove",
  },
};

const PART_META = {
  prefix: {
    chip: "border-emerald-500/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 hover:border-emerald-600 dark:hover:border-emerald-400 hover:bg-emerald-500/15",
    dot: "bg-emerald-600 dark:bg-emerald-400",
  },
  suffix: {
    chip: "border-orange-500/50 bg-orange-500/10 text-orange-900 dark:text-orange-300 hover:border-orange-600 dark:hover:border-orange-400 hover:bg-orange-500/15",
    dot: "bg-orange-600 dark:bg-orange-400",
  },
  default: {
    chip: "border-border bg-muted/40 text-foreground hover:border-primary/50 hover:bg-muted/70",
    dot: "bg-muted-foreground",
  },
};

const P = (id, text, meaningTr, meaningEn, partType) => ({
  id,
  text,
  meaning: { tr: meaningTr, en: meaningEn },
  partType,
});

export const DEFAULT_QUESTIONS = [
  {
    id: 1,
    targetLatinTerm: "Dysphagia",
    englishTerm: "Dysphagia",
    definition: { tr: "Yutma güçlüğü", en: "Difficulty swallowing" },
    correctSequence: [
      P("dys", "dys-", "güçlük, bozukluk", "difficult, impaired", "prefix"),
      P("phag", "phag", "yutma, yeme", "swallowing, eating", "root"),
      P("ia1", "-ia", "durum", "condition", "suffix"),
    ],
    distractors: [
      P("a1", "a-", "yokluk", "absence of", "prefix"),
      P("gastr", "gastr", "mide", "stomach", "root"),
      P("itis1", "-itis", "iltihap", "inflammation", "suffix"),
    ],
  },
  {
    id: 2,
    targetLatinTerm: "Sublingualis",
    englishTerm: "Sublingual",
    definition: { tr: "Dil altı ile ilgili", en: "Under the tongue" },
    correctSequence: [
      P("sub", "sub-", "altında", "under, below", "prefix"),
      P("lingu", "lingu", "dil", "tongue", "root"),
      P("alis1", "-alis", "ait, ilgili", "pertaining to", "suffix"),
    ],
    distractors: [
      P("supra", "supra-", "üstünde", "above", "prefix"),
      P("gloss", "gloss", "dil (Yunanca)", "tongue (Greek)", "root"),
      P("icus1", "-icus", "ait, ilgili", "pertaining to", "suffix"),
    ],
  },
  {
    id: 3,
    targetLatinTerm: "Gastroenteritis",
    englishTerm: "Gastroenteritis",
    definition: {
      tr: "Mide ve bağırsak iltihabı",
      en: "Inflammation of stomach and intestines",
    },
    correctSequence: [
      P("gastr2", "gastr", "mide", "stomach", "root"),
      P("enter", "enter", "bağırsak", "intestine", "root"),
      P("itis2", "-itis", "iltihap", "inflammation", "suffix"),
    ],
    distractors: [
      P("hepat", "hepat", "karaciğer", "liver", "root"),
      P("osis1", "-osis", "hastalık durumu", "condition", "suffix"),
      P("peri", "peri-", "çevresinde", "around", "prefix"),
    ],
  },
  {
    id: 4,
    targetLatinTerm: "Intervertebralis",
    englishTerm: "Intervertebral",
    definition: { tr: "Omurlar arasında yer alan", en: "Located between vertebrae" },
    correctSequence: [
      P("inter", "inter-", "arasında", "between", "prefix"),
      P("vertebr", "vertebr", "omur", "vertebra", "root"),
      P("alis2", "-alis", "ait, ilgili", "pertaining to", "suffix"),
    ],
    distractors: [
      P("intra", "intra-", "içinde", "within", "prefix"),
      P("spondyl", "spondyl", "omur (Yunanca)", "vertebra (Greek)", "root"),
      P("aris1", "-aris", "ait, ilgili", "pertaining to", "suffix"),
    ],
  },
  {
    id: 5,
    targetLatinTerm: "Bradycardia",
    englishTerm: "Bradycardia",
    definition: {
      tr: "Kalp atım hızının yavaşlaması",
      en: "Abnormally slow heart rate",
    },
    correctSequence: [
      P("brady", "brady-", "yavaş", "slow", "prefix"),
      P("card", "card", "kalp", "heart", "root"),
      P("ia2", "-ia", "durum", "condition", "suffix"),
    ],
    distractors: [
      P("tachy", "tachy-", "hızlı", "fast", "prefix"),
      P("angi", "angi", "damar", "vessel", "root"),
      P("itis3", "-itis", "iltihap", "inflammation", "suffix"),
    ],
  },
];

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function assembledPreview(parts) {
  if (!parts || parts.length === 0) return "";

  let result = "";
  for (let i = 0; i < parts.length; i++) {
    const currentRaw = parts[i].text.trim();
    const cleanCurrent = currentRaw.replace(/^-+|-+$/g, "");
    if (!cleanCurrent) continue;

    if (i === 0) {
      result = cleanCurrent.charAt(0).toLocaleUpperCase("en") + cleanCurrent.slice(1);
    } else {
      const prevRaw = parts[i - 1].text.trim();
      const prevEndsWithHyphen = prevRaw.endsWith("-");
      const currentStartsWithHyphen = currentRaw.startsWith("-");

      if (prevEndsWithHyphen || currentStartsWithHyphen) {
        result += cleanCurrent.toLocaleLowerCase("en");
      } else {
        result += " " + cleanCurrent.charAt(0).toLocaleUpperCase("en") + cleanCurrent.slice(1);
      }
    }
  }

  return result;
}

function assembledMeaningPreview(parts, language) {
  if (!parts || parts.length === 0) return "";
  return parts
    .map((p) => {
      const m =
        typeof p.meaning === "string"
          ? p.meaning
          : (language === "en" ? (p.meaning?.en || p.meaning?.tr) : (p.meaning?.tr || p.meaning?.en));
      return m ? m.trim() : "";
    })
    .filter(Boolean)
    .join(" + ");
}

function checkSequence(selected, correct) {
  if (!selected || !correct || selected.length !== correct.length) {
    return { isSuccess: false, isEnglishOrder: false };
  }

  // 1. Standart tam eşleşme (Latince söz dizimi)
  if (correct.every((p, i) => p.text.toLowerCase() === selected[i].text.toLowerCase())) {
    return { isSuccess: true, isEnglishOrder: false };
  }

  // 2. Çok kelimeli terimlerde kelime gruplarının yer değişimi (İngilizce söz dizimi: örn. Frontal + Bone)
  const wordMap = new Map();
  correct.forEach((p) => {
    let wIdx = p.wordIndex;
    if (wIdx === undefined && typeof p.id === 'string') {
      const match = p.id.match(/_w(\d+)_/);
      if (match) wIdx = parseInt(match[1], 10);
    }
    if (wIdx === undefined) wIdx = 0;

    if (!wordMap.has(wIdx)) wordMap.set(wIdx, []);
    wordMap.get(wIdx).push(p);
  });

  const wordGroups = Array.from(wordMap.values());
  if (wordGroups.length > 1) {
    if (wordGroups.length === 2) {
      const reversed = [...wordGroups[1], ...wordGroups[0]];
      if (reversed.every((p, i) => p.text.toLowerCase() === selected[i].text.toLowerCase())) {
        return { isSuccess: true, isEnglishOrder: true };
      }
    } else {
      const reversed = [...wordGroups].reverse().flat();
      if (reversed.every((p, i) => p.text.toLowerCase() === selected[i].text.toLowerCase())) {
        return { isSuccess: true, isEnglishOrder: true };
      }
    }
  }

  return { isSuccess: false, isEnglishOrder: false };
}

function isCorrectSequence(selected, correct) {
  return checkSequence(selected, correct).isSuccess;
}

function normalizeQuestions(terms, roundSize = 10) {
  if (!Array.isArray(terms) || terms.length === 0) return DEFAULT_QUESTIONS.slice(0, roundSize);
  const valid = terms
    .map((q) => {
      if (!q || typeof q.targetLatinTerm !== "string") return q;
      const cleanTarget = q.targetLatinTerm
        .split(/[\/;]/)[0]
        .trim()
        .replace(/\s*\([A-Z0-9,\s\-]+\)$/i, "")
        .trim();
      return {
        ...q,
        targetLatinTerm: cleanTarget || q.targetLatinTerm,
      };
    })
    .filter(
      (q) =>
        q &&
        typeof q.targetLatinTerm === "string" &&
        Array.isArray(q.correctSequence) &&
        q.correctSequence.length > 0
    );
  if (valid.length === 0) return DEFAULT_QUESTIONS.slice(0, roundSize);
  return shuffle(valid).slice(0, Math.min(roundSize, valid.length));
}

function loadQuestion(model, index) {
  const q = model.questions[index];
  if (!q) return { ...model, state: { tag: "Finished" } };
  const pool = [...q.correctSequence, ...(q.distractors ?? q.poolOptions ?? [])];
  return {
    ...model,
    currentIndex: index,
    selectedSequence: [],
    availablePool: shuffle(pool),
    state: { tag: "Playing" },
  };
}

function init(questions) {
  return loadQuestion(
    {
      questions,
      currentIndex: 0,
      selectedSequence: [],
      availablePool: [],
      score: 0,
      state: { tag: "Playing" },
    },
    0
  );
}

function update(model, msg) {
  const tag = model.state.tag;

  switch (msg.type) {
    case "SelectPart": {
      if (tag !== "Playing") return model;
      if (!model.availablePool.some((p) => p.id === msg.part.id)) return model;
      return {
        ...model,
        selectedSequence: [...model.selectedSequence, msg.part],
        availablePool: model.availablePool.filter((p) => p.id !== msg.part.id),
      };
    }
    case "DeselectPart": {
      if (tag !== "Playing") return model;
      if (!model.selectedSequence.some((p) => p.id === msg.part.id)) return model;
      return {
        ...model,
        selectedSequence: model.selectedSequence.filter((p) => p.id !== msg.part.id),
        availablePool: [...model.availablePool, msg.part],
      };
    }
    case "SubmitAnswer": {
      if (tag !== "Playing" || model.selectedSequence.length === 0) return model;
      const q = model.questions[model.currentIndex];
      const checkRes = checkSequence(model.selectedSequence, q.correctSequence);
      const isSuccess = checkRes.isSuccess;
      return {
        ...model,
        score: model.score + (isSuccess ? 1 : -1),
        state: { tag: "AnswerChecked", isSuccess, isEnglishOrder: checkRes.isEnglishOrder },
      };
    }
    case "NextQuestion": {
      if (tag !== "AnswerChecked" || !model.state.isSuccess) return model;
      const next = model.currentIndex + 1;
      if (next >= model.questions.length)
        return { ...model, state: { tag: "Finished" } };
      return loadQuestion(model, next);
    }
    case "RetryQuestion": {
      if (tag !== "AnswerChecked" || model.state.isSuccess) return model;
      return loadQuestion(model, model.currentIndex);
    }
    case "ResetGame": {
      const reshuffled = shuffle(model.questions);
      return init(reshuffled);
    }
    case "SetQuestions":
      return init(msg.questions);
    default:
      return model;
  }
}

function MorphemeChip({ part, onClick, tr, language, dimmed = false }) {
  const badgeType =
    part.partType === "prefix" || part.partType === "suffix"
      ? part.partType
      : null;
  const meta = badgeType ? PART_META[badgeType] : PART_META.default;
  const rawMeaning =
    typeof part.meaning === "string"
      ? part.meaning
      : (language === "en" ? (part.meaning?.en || part.meaning?.tr) : (part.meaning?.tr || part.meaning?.en)) ?? "";

  const meaning = rawMeaning
    ? rawMeaning.charAt(0).toLocaleUpperCase(language === "tr" ? "tr-TR" : "en-US") + rawMeaning.slice(1)
    : "";

  const titleText = badgeType
    ? `${part.text} (${tr(badgeType)})${meaning ? `: ${meaning}` : ""}`
    : `${part.text}${meaning ? `: ${meaning}` : ""}`;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={dimmed}
      aria-label={meaning ? `${part.text} — ${meaning}` : part.text}
      title={titleText}
      className={`group flex flex-col justify-between items-start rounded-xl border p-2 sm:p-2.5 text-left
        transition-all duration-150 hover:scale-[1.02] active:scale-95 shadow-xs w-full
        focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary min-h-[56px] sm:min-h-[64px]
        ${meta.chip} ${dimmed ? "opacity-60 cursor-default" : "cursor-pointer"}`}
    >
      <div className="flex flex-wrap items-start justify-between w-full gap-1">
        <span className="font-mono text-xs sm:text-sm md:text-base font-bold tracking-tight text-foreground break-words min-w-0 leading-snug">
          {part.text}
        </span>
        {badgeType && (
          <span
            lang={language === "en" ? "en" : "tr"}
            className="inline-flex items-center shrink-0 gap-1 text-[9px] sm:text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-background/70 border border-current/15"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
            {tr(badgeType)}
          </span>
        )}
      </div>
      {meaning && (
        <span className="text-[11px] sm:text-xs font-medium text-foreground/85 group-hover:text-foreground line-clamp-2 mt-1 leading-tight">
          {meaning}
        </span>
      )}
    </button>
  );
}

export default function MorphemeGameFable({
  terms,
  onBack,
  language = "tr",
  t: tProp,
  trialMode = "none",
  trialRemaining = Infinity,
  onRoundStart,
  categories = null,
  selectedCategory = "all",
  onCategoryChange = null,
}) {
  const questions = useMemo(() => normalizeQuestions(terms), [terms]);

  const tr = useCallback(
    (key) => {
      if (typeof tProp === "function") {
        const camelKey = `morpheme${key.charAt(0).toUpperCase()}${key.slice(1)}`;
        const v = tProp(camelKey);
        if (v && v !== camelKey) return v;
      }
      return STRINGS[language]?.[key] ?? STRINGS.tr[key] ?? key;
    },
    [tProp, language]
  );

  const loc = useCallback(
    (field) =>
      typeof field === "string" ? field : field?.[language] ?? field?.tr ?? "",
    [language]
  );

  const [model, dispatch] = useReducer(update, questions, init);
  const { recordMistake } = useReview();
  const hasSavedRef = useRef(false);
  const pendingConsumeRef = useRef(true);
  const onRoundStartRef = useRef(onRoundStart);
  onRoundStartRef.current = onRoundStart;
  const isTrialLimited = trialMode === "guest" || trialMode === "free_weekly";
  const [soundActive, setSoundActive] = useState(() => isSoundEnabled());

  const toggleSound = () => {
    const next = !soundActive;
    setSoundActive(next);
    setSoundEnabled(next);
  };

  useEffect(() => {
    hasSavedRef.current = false;
    pendingConsumeRef.current = true;
    dispatch({ type: "SetQuestions", questions });
  }, [questions]);

  const handleSubmitAnswer = useCallback(() => {
    if (model.state.tag !== "Playing" || model.selectedSequence.length === 0) return;
    if (pendingConsumeRef.current) {
      if (isTrialLimited && trialRemaining <= 0) return;
      pendingConsumeRef.current = false;
      if (typeof onRoundStartRef.current === "function") {
        onRoundStartRef.current();
      }
    }
    dispatch({ type: "SubmitAnswer" });
    // Hata defteri (yalnızca Pro / Ömür Boyu). Terim adı da gönderilir:
    // yedek örnek sorulardaki sahte id'ler kütüphanedeki terimle eşleşmezse kaydedilmez.
    const q = model.questions[model.currentIndex];
    if (q && !isCorrectSequence(model.selectedSequence, q.correctSequence)) {
      recordMistake(q.id, q.targetLatinTerm);
    }
  }, [model.state.tag, model.selectedSequence, model.questions, model.currentIndex, isTrialLimited, trialRemaining, recordMistake]);

  const canSwitchCategory = !(
    isTrialLimited &&
    trialRemaining <= 0 &&
    !pendingConsumeRef.current
  );

  const handlePlayAgain = useCallback(() => {
    if (isTrialLimited && trialRemaining <= 0) return;
    pendingConsumeRef.current = true;
    hasSavedRef.current = false;
    dispatch({ type: "SetQuestions", questions: normalizeQuestions(terms) });
  }, [isTrialLimited, trialRemaining, terms]);

  useEffect(() => {
    if (model.state.tag !== "AnswerChecked") return;
    if (model.state.isSuccess) {
      playCorrectSound();
    } else {
      playWrongSound();
    }
    const timer = setTimeout(
      () =>
        dispatch(
          model.state.isSuccess
            ? { type: "NextQuestion" }
            : { type: "RetryQuestion" }
        ),
      model.state.isSuccess ? 1500 : 1400
    );
    return () => clearTimeout(timer);
  }, [model.state]);

  const q = model.questions[model.currentIndex];
  const total = model.questions.length;
  const isPlaying = model.state.tag === "Playing";
  const checked = model.state.tag === "AnswerChecked";
  const finished = model.state.tag === "Finished";
  const success = checked && model.state.isSuccess;
  const failure = checked && !model.state.isSuccess;

  // Save morpheme score upon completion
  useEffect(() => {
    if (finished && total > 0 && !hasSavedRef.current) {
      hasSavedRef.current = true;
      playVictorySound();
      const pct = Math.max(0, Math.min(100, Math.round((Math.max(0, model.score) / total) * 100)));
      saveMorphemeScore(model.score, total, pct);
      updateStreak();
    }
  }, [finished, total, model.score]);

  if (finished) {
    return (
      <div className="w-full max-w-3xl mx-auto rounded-3xl border border-border bg-card px-6 py-14 text-center text-card-foreground shadow-xl">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl gradient-primary shadow-lg shadow-primary/20">
          <Trophy aria-hidden="true" className="h-8 w-8 text-white"/>
        </div>
        <h2 className="text-2xl font-bold text-foreground">{tr("finishedTitle")}</h2>
        <p className="mt-2 text-muted-foreground">
          {tr("finalScore")}:{" "}
          <span
            className={`font-mono text-xl font-semibold ${
              model.score >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {model.score > 0 ? `+${model.score}` : model.score}
          </span>{" "}
          / {total}
        </p>
        {isTrialLimited ? (
          <div className="mt-6 max-w-md mx-auto">
            <GameTrialFinishFooter
              gameId="morpheme"
              mode={trialMode}
              remaining={trialRemaining}
              category={selectedCategory}
              onPlayAgain={handlePlayAgain}
              onBack={onBack}
              playAgainLabel={tr("playAgain")}
              backLabel={tr("back")}
            />
          </div>
        ) : (
          <div className="mt-8 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                hasSavedRef.current = false;
                dispatch({ type: "SetQuestions", questions: normalizeQuestions(terms) });
              }}
              className="flex items-center gap-2 rounded-xl gradient-primary px-5 py-2.5 font-semibold text-primary-foreground transition hover:opacity-90 shadow-md shadow-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <RotateCcw aria-hidden="true" className="h-4 w-4"/>
              {tr("playAgain")}
            </button>
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="flex items-center gap-2 rounded-xl border border-border bg-muted/50 px-5 py-2.5 text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <ArrowLeft aria-hidden="true" className="h-4 w-4"/>
                {tr("back")}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  if (!q) {
    return (
      <div className="w-full max-w-3xl mx-auto rounded-3xl border border-border bg-card p-8 text-center text-muted-foreground shadow-xl">
        {tr("noQuestions")}
      </div>
    );
  }

  return (
    <div className="w-full max-w-3xl mx-auto rounded-2xl sm:rounded-3xl border border-border bg-card p-3.5 sm:p-6 text-card-foreground shadow-xl">
      {/* Top Navigation & Status */}
      <div className="mb-3 sm:mb-4 flex items-center justify-between gap-2">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs sm:text-sm text-muted-foreground transition hover:text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5 sm:h-4 sm:w-4"/>
            <span>{tr("back")}</span>
          </button>
        ) : (
          <span />
        )}

        <div className="flex items-center gap-1.5">
          <Puzzle aria-hidden="true" className="h-4 w-4 text-primary shrink-0"/>
          <span className="text-xs sm:text-sm font-semibold text-foreground">{tr("gameTitle")}</span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={toggleSound}
            aria-label={soundActive ? (language === "en" ? "Mute sound" : "Sesi kapat") : (language === "en" ? "Enable sound" : "Sesi aç")}
            className="p-1 sm:p-1.5 rounded-lg border border-border bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
            title={soundActive ? (language === "en" ? "Sound: ON" : "Ses Efektleri: Açık") : (language === "en" ? "Sound: OFF" : "Ses Efektleri: Kapalı")}
          >
            {soundActive ? (
              <Volume2 aria-hidden="true" className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary" />
            ) : (
              <VolumeX aria-hidden="true" className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-muted-foreground" />
            )}
          </button>

          <div
            className={`rounded-full border px-2.5 py-0.5 sm:px-3 sm:py-1 font-mono text-xs sm:text-sm font-medium ${
              model.score >= 0
                ? "border-border bg-muted text-foreground"
                : "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300"
            }`}
            aria-live="polite"
          >
            {tr("score")}: {model.score > 0 ? `+${model.score}` : model.score}
          </div>
        </div>
      </div>

      {/* Morpheme Category Selector */}
      {Array.isArray(categories) && typeof onCategoryChange === "function" && (
        <div className="mb-3 sm:mb-4 flex items-center justify-between gap-2">
          <span className="text-[11px] sm:text-xs font-medium text-muted-foreground shrink-0">
            {typeof tProp === "function" ? tProp("category") : (language === "en" ? "Category" : "Kategori")}:
          </span>
          <Select
            value={selectedCategory}
            onValueChange={onCategoryChange}
            disabled={!canSwitchCategory}
          >
            <SelectTrigger className="h-8 text-xs sm:text-sm max-w-[240px] sm:max-w-[280px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {typeof tProp === "function"
                  ? tProp("allCategories")
                  : (language === "en" ? "All Categories" : "Tüm Kategoriler")}
              </SelectItem>
              {categories.map((cat) => (
                <SelectItem key={cat.id} value={cat.id}>
                  {typeof tProp === "function" ? tProp(cat.key, cat.name) : cat.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Progress Bar */}
      <div className="mb-3 sm:mb-4">
        <div className="mb-1 flex justify-between text-[11px] sm:text-xs text-muted-foreground">
          <span className="font-medium">
            {tr("question")} {model.currentIndex + 1} / {total}
          </span>
          <span className="truncate">{tr("gameSubtitle")}</span>
        </div>
        <div className="h-1.5 sm:h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full gradient-primary transition-all duration-500"
            style={{ width: `${((model.currentIndex + 1) / total) * 100}%` }}
          />
        </div>
      </div>

      {/* Target Term Card */}
      <div className="mb-3 sm:mb-4 rounded-2xl border border-border bg-muted/40 p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2 mb-1">
          <p className="text-[10px] sm:text-[11px] uppercase tracking-widest text-primary font-semibold">
            {tr("targetTerm").toLocaleUpperCase(language === "en" ? "en-US" : "tr-TR")}
          </p>
          {q.englishTerm && q.englishTerm.toLowerCase() !== q.targetLatinTerm.toLowerCase() && (
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary/10 border border-primary/20 text-[11px] sm:text-xs font-medium text-primary shadow-xs">
              <span className="text-[11px]">🇬🇧</span>
              <span className="truncate max-w-[170px] sm:max-w-none">{q.englishTerm}</span>
            </div>
          )}
        </div>
        <h2 className="font-serif text-xl sm:text-2xl md:text-3xl italic font-bold tracking-tight text-foreground leading-tight mb-1">
          {q.targetLatinTerm}
        </h2>
        {loc(q.definition) && (
          <p className="text-muted-foreground text-xs sm:text-sm leading-relaxed">
            {loc(q.definition)}
          </p>
        )}
      </div>

      {/* Constructed Term Box */}
      <div
        className={`mb-3 sm:mb-4 min-h-[68px] sm:min-h-[80px] rounded-2xl border-2 border-dashed p-3 sm:p-4 transition-colors duration-300 flex flex-col justify-center ${
          success
            ? "border-emerald-500/60 bg-emerald-500/5"
            : failure
            ? "border-rose-500/60 bg-rose-500/5"
            : "border-border bg-muted/20"
        }`}
      >
        <div className="flex items-center justify-between mb-1.5">
          <p className="text-[10px] sm:text-[11px] uppercase tracking-widest text-muted-foreground font-semibold">
            {tr("builtTerm").toLocaleUpperCase(language === "en" ? "en-US" : "tr-TR")}
          </p>
          {model.selectedSequence.length > 0 && isPlaying && (
            <span className="text-[10px] text-muted-foreground/70">
              {tr("removeHint")}
            </span>
          )}
        </div>

        {model.selectedSequence.length === 0 ? (
          <p className="text-xs sm:text-sm text-muted-foreground py-0.5">{tr("emptyHint")}</p>
        ) : (
          <div className="flex flex-col gap-2">
            {/* Selected parts as interactive compact chips */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {model.selectedSequence.map((part, i) => {
                const badgeType =
                  part.partType === "prefix" || part.partType === "suffix"
                    ? part.partType
                    : null;
                const meta = badgeType ? PART_META[badgeType] : PART_META.default;
                return (
                  <React.Fragment key={part.id}>
                    {i > 0 && (
                      <span className="text-muted-foreground/50 text-xs sm:text-sm font-bold" aria-hidden="true">
                        +
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        playTapSound();
                        dispatch({ type: "DeselectPart", part });
                      }}
                      disabled={!isPlaying}
                      className={`group inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs sm:text-sm
                        transition-all duration-150 active:scale-95 shadow-xs font-mono font-bold
                        ${meta.chip} ${!isPlaying ? "opacity-60 cursor-default" : "hover:border-destructive/60 hover:text-destructive cursor-pointer"}`}
                      title={`${part.text} — ${language === "en" ? "Click to remove" : "Kaldırmak için tıkla"}`}
                    >
                      {badgeType && <span className={`h-1.5 w-1.5 rounded-full ${meta.dot} shrink-0`} />}
                      <span>{part.text}</span>
                      <X aria-hidden="true" className="h-3 w-3 opacity-60 group-hover:opacity-100 shrink-0 text-muted-foreground group-hover:text-destructive" />
                    </button>
                  </React.Fragment>
                );
              })}
            </div>

            {/* Assembled preview */}
            <div className="flex items-center gap-2 pt-1.5 border-t border-border/40">
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 text-muted-foreground shrink-0"/>
              <div className="flex flex-wrap items-baseline gap-1.5 sm:gap-2 min-w-0">
                <span className="font-mono text-sm sm:text-base font-bold text-primary truncate">
                  {assembledPreview(model.selectedSequence)}
                </span>
                {assembledMeaningPreview(model.selectedSequence, language) && (
                  <span className="text-[11px] sm:text-xs text-muted-foreground font-medium truncate">
                    ({assembledMeaningPreview(model.selectedSequence, language)})
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Answer feedback status */}
      {success && (
        <div
          role="status"
          className="mb-3 sm:mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 sm:px-4 sm:py-3"
        >
          <p className="flex items-center gap-2 font-semibold text-xs sm:text-sm text-emerald-700 dark:text-emerald-300">
            <Check aria-hidden="true" className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-500 shrink-0"/>
            {model.state?.isEnglishOrder
              ? (language === "en"
                  ? "Correct! Great sequence (English word order accepted). (+1)"
                  : "Doğru! Harika dizilim (İngilizce kelime sırası kabul edildi). (+1)")
              : `${tr("correctMsg")} (+1)`}
          </p>
          <p className="mt-1 text-xs sm:text-sm text-emerald-900/80 dark:text-emerald-200/80">
            <span
              lang={language === "en" ? "en" : "tr"}
              className="uppercase tracking-wide text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold"
            >
              {tr("analysis")}:{" "}
            </span>
            {q.correctSequence
              .map((p) => {
                const m = loc(p.meaning);
                return m ? `${p.text} (${m})` : p.text;
              })
              .join(" + ")}
          </p>
        </div>
      )}
      {failure && (
        <div
          role="alert"
          className="mb-3 sm:mb-4 flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 sm:px-4 sm:py-3 text-xs sm:text-sm font-semibold text-rose-700 dark:text-rose-300"
        >
          <X aria-hidden="true" className="h-4 w-4 sm:h-5 sm:w-5 text-rose-500 shrink-0"/>
          {tr("wrongMsg")} (−1)
        </div>
      )}

      {/* Part Pool */}
      <div className="mb-3 sm:mb-5">
        <div className="flex items-center justify-between mb-2">
          <p className="text-[10px] sm:text-[11px] uppercase tracking-widest text-muted-foreground font-semibold">
            {tr("pool")}
          </p>
          <span className="text-[10px] text-muted-foreground font-medium">
            {model.availablePool.length} {language === "en" ? "parts" : "parça"}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 gap-2 sm:gap-2.5">
          {model.availablePool.map((part) => (
            <MorphemeChip
              key={part.id}
              part={part}
              tr={tr}
              language={language}
              dimmed={!isPlaying}
              onClick={() => {
                playTapSound();
                dispatch({ type: "SelectPart", part });
              }}
            />
          ))}
        </div>
      </div>

      {/* Action Button (Sticky on mobile for instant reach) */}
      <div className="sticky bottom-2 z-10 pt-2 bg-gradient-to-t from-card via-card to-transparent sm:static sm:bg-none sm:pt-0">
        <button
          type="button"
          onClick={handleSubmitAnswer}
          disabled={!isPlaying || model.selectedSequence.length === 0}
          className={`flex w-full items-center justify-center gap-2 rounded-xl py-2.5 sm:py-3 font-semibold text-sm sm:text-base transition
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary shadow-md
            ${
              isPlaying && model.selectedSequence.length > 0
                ? "gradient-primary text-primary-foreground hover:opacity-90 active:scale-[0.99] shadow-primary/20 cursor-pointer"
                : "cursor-not-allowed bg-muted text-muted-foreground/60 border border-border"
            }`}
        >
          <Check aria-hidden="true" className="h-4 w-4 sm:h-5 sm:w-5"/>
          {tr("confirm")}
        </button>
      </div>
    </div>
  );
}
