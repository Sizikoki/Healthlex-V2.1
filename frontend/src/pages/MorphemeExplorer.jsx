import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import {
  Search,
  BookOpen,
  Filter,
  Sparkles,
  Layers,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Lock,
  Check,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useLanguage } from '@/context/LanguageContext';
import { PREFIXES, ROOTS, SUFFIXES, getMorphemeSlug } from '@/data/morphemesData';
import { auth, db } from '@/firebase/config';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  getUser,
  saveMorphemeProgress,
  getMorphemeProgress,
  syncMorphemeProgressFromFirestore,
  isLoggedIn
} from '@/utils/storage';
import { isMorphemeUnlocked, checkIsPro, getPreviewRole, MAX_GUEST_MORPHEMES, MAX_FREE_USER_MORPHEMES } from '@/utils/planAccess';
import { updateCanonicalUrl } from '@/utils/seo';
import { scoreAndRankMorphemes, normalizeSearchText } from '@/utils/searchHelper';
import { toast } from 'sonner';

// Kategori & Sistem İsim Eşleştirmeleri (TR & EN)
const CATEGORY_NAMES = {
  // Roots Systems
  musculoskeletal: { tr: 'Kas-İskelet Sistemi', en: 'Musculoskeletal System' },
  cardiovascular: { tr: 'Dolaşım ve Hematoloji', en: 'Cardiovascular & Blood' },
  digestive: { tr: 'Sindirim Sistemi', en: 'Digestive System' },
  respiratory: { tr: 'Solunum Sistemi', en: 'Respiratory System' },
  nervous_endocrine: { tr: 'Sinir & Endokrin Sistemi', en: 'Nervous & Endocrine' },
  genitourinary: { tr: 'Ürogenital Sistem', en: 'Genitourinary System' },
  special_senses: { tr: 'Duyu Organları (Göz & Kulak)', en: 'Special Senses (Eye & Ear)' },
  integumentary: { tr: 'Deri ve Örtü Sistemi', en: 'Integumentary System' },
  general: { tr: 'Genel & Hücresel', en: 'General & Cellular' },
  position: { tr: 'Yön ve Konum', en: 'Position & Direction' },

  // Prefix Categories
  numbers_quantities: { tr: 'Sayısal & Nicel', en: 'Numbers & Quantities' },
  position_direction: { tr: 'Yön, Konum & Zaman', en: 'Position, Direction & Time' },
  negation_absence: { tr: 'Yokluk & Karşıtlık', en: 'Negation & Absence' },
  size_degree: { tr: 'Büyüklük & Derece', en: 'Size & Degree' },
  colors: { tr: 'Renkler', en: 'Colors' },
  specialty: { tr: 'Özel & Çeşitli', en: 'Specialty & Misc' },

  // Suffix Types
  surgical: { tr: 'Cerrahi Son Ekler', en: 'Surgical Suffixes' },
  diagnostic: { tr: 'Teşhis & Patolojik', en: 'Diagnostic & Pathological' },
  adjective: { tr: 'Sıfatlaştıran & İlişkin', en: 'Adjective & Relational' },
  noun: { tr: 'İsim, Küçültme & Özel', en: 'Noun & Specialty' },
};


export const MorphemeExplorer = () => {
  const navigate = useNavigate();
  const { currentLanguage } = useLanguage();
  const isTr = currentLanguage === 'tr';
  const [searchParams] = useSearchParams();

  const previewRole = getPreviewRole();
  const [isPro, setIsPro] = useState(previewRole === 'pro');
  const [userLoggedIn, setUserLoggedIn] = useState(() => {
    if (previewRole) return previewRole !== 'guest';
    return isLoggedIn();
  });

  useEffect(() => {
    updateCanonicalUrl('https://www.healthlexmed.com/morphemes');
  }, []);

  useEffect(() => {
    if (previewRole) {
      setUserLoggedIn(previewRole !== 'guest');
      return;
    }

    let unsubDoc = null;
    const unsubAuth = auth.onAuthStateChanged((firebaseUser) => {
      if (unsubDoc) {
        unsubDoc();
        unsubDoc = null;
      }

      const targetUser = firebaseUser || getUser();
      const uid = targetUser?.uid;

      if (!uid) {
        const localUser = getUser();
        setUserLoggedIn(Boolean(localUser));
        setIsPro(checkIsPro(localUser));
        return;
      }

      setUserLoggedIn(true);
      setIsPro(checkIsPro(targetUser));

      try {
        const userDocRef = doc(db, 'users', uid);
        unsubDoc = onSnapshot(userDocRef, (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data();
            setUserLoggedIn(true);
            setIsPro(checkIsPro(data));
          } else {
            const localUser = getUser();
            setUserLoggedIn(Boolean(localUser));
            setIsPro(checkIsPro(localUser));
          }
        }, (err) => {
          console.warn('[MorphemeExplorer] Could not check pro status:', err);
          const localUser = getUser();
          setUserLoggedIn(Boolean(localUser));
          setIsPro(checkIsPro(localUser));
        });
      } catch (e) {
        console.warn('[MorphemeExplorer] Error checking pro status:', e);
        const localUser = getUser();
        setUserLoggedIn(Boolean(localUser));
        setIsPro(checkIsPro(localUser));
      }
    });

    return () => {
      if (unsubDoc) unsubDoc();
      unsubAuth();
    };
  }, [previewRole]);

  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('search') || '');
  const [activeTab, setActiveTab] = useState('all'); // 'all', 'prefix', 'root', 'suffix'
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 24;

  const [morphemeProgress, setMorphemeProgress] = useState(() => getMorphemeProgress());

  useEffect(() => {
    syncMorphemeProgressFromFirestore().then(() => {
      setMorphemeProgress(getMorphemeProgress());
    }).catch(() => {});
  }, []);

  const handleToggleMorphemeLearned = (morphemeKey, morphemeDisplay) => {
    try {
      const isLearned = !morphemeProgress[morphemeKey]?.learned;
      saveMorphemeProgress(morphemeKey, isLearned);
      setMorphemeProgress(prev => ({
        ...prev,
        [morphemeKey]: {
          learned: isLearned,
          lastReviewed: new Date().toISOString()
        }
      }));

      if (!isLoggedIn()) {
        toast.info(
          isLearned
            ? (isTr ? `"${morphemeDisplay}" öğrenildi! (Misafir: İlerlemen bu cihazda saklanır)` : `"${morphemeDisplay}" marked as learned!`)
            : (isTr ? `"${morphemeDisplay}" öğrenildi işareti kaldırıldı` : 'Unmarked as learned')
        );
      } else {
        toast.success(
          isLearned
            ? (isTr ? `"${morphemeDisplay}" öğrenildi olarak kaydedildi!` : `"${morphemeDisplay}" marked as learned!`)
            : (isTr ? `"${morphemeDisplay}" öğrenildi işareti kaldırıldı` : 'Unmarked as learned')
        );
      }
    } catch (err) {
      console.error('[MorphemeExplorer] Error toggling morpheme learned:', err);
    }
  };

  useEffect(() => {
    const q = searchParams.get('search');
    if (q !== null && q !== undefined) {
      setSearchQuery(q);
      setCurrentPage(1);
    }
  }, [searchParams]);

  // Tüm morfemleri tek bir listeye dönüştürme ve standartlaştırma
  // Tüm morfemleri tek bir listeye dönüştürme ve standartlaştırma
  const allMorphemes = useMemo(() => {
    const list = [];

    PREFIXES.forEach((p, idx) => {
      const raw = p.prefix || '';
      list.push({
        id: `p_${idx}`,
        globalIndex: list.length,
        typeIndex: idx,
        type: 'prefix',
        slug: getMorphemeSlug(p, raw),
        displayTerm: p.prefix,
        variants: p.variants || raw.split(/[/;]/).map(v => v.trim()),
        meaningTr: p.meaningTr,
        meaningEn: p.meaningEn,
        category: p.category,
        example: p.example,
        breakdown: p.breakdown,
        description: p.description,
      });
    });

    ROOTS.forEach((r, idx) => {
      const raw = r.root || '';
      list.push({
        id: `r_${idx}`,
        globalIndex: list.length,
        typeIndex: idx,
        type: 'root',
        slug: getMorphemeSlug(r, raw),
        displayTerm: r.root,
        cleanRoot: r.cleanRoot,
        variants: [r.cleanRoot, raw.replace('/', '')].filter(Boolean),
        meaningTr: r.meaningTr,
        meaningEn: r.meaningEn,
        category: r.system,
        example: r.example,
        breakdown: r.breakdown,
        description: '',
      });
    });

    SUFFIXES.forEach((s, idx) => {
      const raw = s.suffix || '';
      list.push({
        id: `s_${idx}`,
        globalIndex: list.length,
        typeIndex: idx,
        type: 'suffix',
        slug: getMorphemeSlug(s, raw),
        displayTerm: s.suffix,
        variants: s.variants || raw.split(/[/;]/).map(v => v.trim()),
        meaningTr: s.meaningTr,
        meaningEn: s.meaningEn,
        category: s.type,
        example: s.example,
        breakdown: s.breakdown,
        description: '',
      });
    });

    return list;
  }, []);

  // Schema.org JSON-LD (DefinedTermSet) Yapılandırılmış Verisi
  const schemaJsonLd = useMemo(() => {
    return {
      '@context': 'https://schema.org',
      '@type': 'DefinedTermSet',
      '@id': 'https://www.healthlexmed.com/morphemes#termset',
      name: 'HealthLexMed Tıbbi Terminoloji Kök ve Ekler Sözlüğü (Medical Morphemes Dictionary)',
      description:
        `Tıbbi terminolojinin ${allMorphemes.length} temel yapı taşı: ${PREFIXES.length} Ön Ek, ${ROOTS.length} Kelime Kökü ve ${SUFFIXES.length} Son Ek içeren kapsamlı morfoloji ve kelime çözümleme veritabanı.`,
      url: 'https://www.healthlexmed.com/morphemes',
      inLanguage: ['tr', 'en', 'la'],
      hasDefinedTerm: allMorphemes.map((item) => ({
        '@type': 'DefinedTerm',
        termCode: item.displayTerm,
        name: item.displayTerm,
        description: `${item.meaningTr} (${item.meaningEn})${item.example ? ` — Örnek: ${item.example}` : ''}`,
        inDefinedTermSet: 'https://www.healthlexmed.com/morphemes#termset',
      })),
    };
  }, [allMorphemes]);

  // Mevcut tipe göre dinamik kategori seçenekleri
  const availableCategories = useMemo(() => {
    const categoriesSet = new Set();
    allMorphemes.forEach((item) => {
      if (activeTab === 'all' || item.type === activeTab) {
        if (item.category) categoriesSet.add(item.category);
      }
    });
    return Array.from(categoriesSet);
  }, [allMorphemes, activeTab]);

  // Akıllı Arama & Alaka Sıralaması Mantığı
  const searchedMorphemes = useMemo(() => {
    if (!searchQuery.trim()) {
      return allMorphemes;
    }
    return scoreAndRankMorphemes(allMorphemes, searchQuery);
  }, [allMorphemes, searchQuery]);

  // Sekmelerdeki eşleşme sayıları (Arama yapıldığında anlık güncellenir)
  const tabCounts = useMemo(() => {
    if (!searchQuery.trim()) {
      return {
        all: allMorphemes.length,
        prefix: PREFIXES.length,
        root: ROOTS.length,
        suffix: SUFFIXES.length,
      };
    }
    return {
      all: searchedMorphemes.length,
      prefix: searchedMorphemes.filter((m) => m.type === 'prefix').length,
      root: searchedMorphemes.filter((m) => m.type === 'root').length,
      suffix: searchedMorphemes.filter((m) => m.type === 'suffix').length,
    };
  }, [allMorphemes, searchedMorphemes, searchQuery]);

  // Tip ve Kategori Filtreleme
  const filteredMorphemes = useMemo(() => {
    const filtered = searchedMorphemes.filter((item) => {
      // 1. Tip filtresi
      if (activeTab !== 'all' && item.type !== activeTab) {
        return false;
      }

      // 2. Kategori filtresi
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }

      return true;
    });

    // Pro olmayan kullanıcıda (arama yokken) açık morfemler listenin başında gelir;
    // açıklar ve kilitliler kendi içinde mevcut sırasını korur.
    if (isPro || searchQuery.trim()) return filtered;
    const open = [];
    const locked = [];
    filtered.forEach((item) => {
      (isMorphemeUnlocked(item.type, item.slug, isPro, userLoggedIn) ? open : locked).push(item);
    });
    return [...open, ...locked];
  }, [searchedMorphemes, activeTab, selectedCategory, isPro, userLoggedIn, searchQuery]);

  // Sayfalama (Pagination)
  const totalPages = Math.ceil(filteredMorphemes.length / itemsPerPage) || 1;
  const paginatedMorphemes = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredMorphemes.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredMorphemes, currentPage, itemsPerPage]);

  const handlePageChange = (pageNum) => {
    setCurrentPage(pageNum);
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {}
  };

  const getPageNumbers = () => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages = [];
    pages.push(1);

    if (currentPage > 3) {
      pages.push('ellipsis-start');
    }

    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }

    if (currentPage < totalPages - 2) {
      pages.push('ellipsis-end');
    }

    pages.push(totalPages);
    return pages;
  };

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSelectedCategory('all');
    setCurrentPage(1);
  };

  const handleSearchChange = (e) => {
    setSearchQuery(e.target.value);
    setCurrentPage(1);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setActiveTab('all');
    setSelectedCategory('all');
    setCurrentPage(1);
  };

  // Tür Rozetleri Stilleri (Sabit ve orijinal terminoloji standardı)
  const getTypeBadge = (type) => {
    switch (type) {
      case 'prefix':
        return (
          <Badge className="bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/30 hover:bg-blue-500/20 font-medium">
            {isTr ? 'Ön Ek (Prefix)' : 'Prefix'}
          </Badge>
        );
      case 'root':
        return (
          <Badge className="bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30 hover:bg-violet-500/20 font-medium">
            {isTr ? 'Kök (Root)' : 'Root'}
          </Badge>
        );
      case 'suffix':
        return (
          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/20 font-medium">
            {isTr ? 'Son Ek (Suffix)' : 'Suffix'}
          </Badge>
        );
      default:
        return null;
    }
  };

  return (
    <main className="min-h-screen bg-background text-foreground py-8 px-4 sm:px-6 lg:px-8">
      {/* Schema.org JSON-LD Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schemaJsonLd).replace(/</g, '\\u003c') }}
      />

      <div className="max-w-7xl mx-auto space-y-8">
        {/* Başlık ve İstatistik Paneli */}
        <header className="text-center space-y-3">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
            {isTr ? 'Morfem Keşif Alanı & Sözlüğü' : 'Morpheme Explorer & Lexicon'}
          </h1>
          <p className="max-w-2xl mx-auto text-sm sm:text-base text-muted-foreground">
            {isTr
              ? `Tıbbi terimlerin yapı taşlarını oluşturan ${allMorphemes.length} kök ve eki keşfet, Türkçe/İngilizce anlamlarını ve kelime formüllerini anında öğren.`
              : `Explore the ${allMorphemes.length} building blocks of medical terminology. Search prefixes, roots, and suffixes with dual-language definitions and formulas.`}
          </p>

          {/* İstatistik Rozetleri */}
          <div className="flex flex-wrap justify-center items-center gap-2 pt-2">
            <button
              onClick={() => handleTabChange('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border cursor-pointer ${
                activeTab === 'all'
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : 'bg-card border-border text-foreground hover:bg-muted'
              }`}
            >
              {isTr ? 'Tüm Havuz' : 'All Morphemes'} ({tabCounts.all})
            </button>
            <button
              onClick={() => handleTabChange('prefix')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border cursor-pointer ${
                activeTab === 'prefix'
                  ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                  : 'bg-blue-500/10 border-blue-500/20 text-blue-700 dark:text-blue-400 hover:bg-blue-500/20'
              }`}
            >
              {isTr ? 'Ön Ekler' : 'Prefixes'} ({tabCounts.prefix})
            </button>
            <button
              onClick={() => handleTabChange('root')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border cursor-pointer ${
                activeTab === 'root'
                  ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                  : 'bg-violet-500/10 border-violet-500/20 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20'
              }`}
            >
              {isTr ? 'Kökler' : 'Roots'} ({tabCounts.root})
            </button>
            <button
              onClick={() => handleTabChange('suffix')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border cursor-pointer ${
                activeTab === 'suffix'
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                  : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20'
              }`}
            >
              {isTr ? 'Son Ekler' : 'Suffixes'} ({tabCounts.suffix})
            </button>
          </div>

          <div className="pt-1">
            <Link
              to={`/flashcards/morphemes?type=${activeTab === 'all' ? 'prefix' : activeTab}`}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#0f1b33] hover:bg-[#1b2d52] text-white font-semibold text-sm shadow-sm transition-colors"
            >
              <Layers className="w-4 h-4" aria-hidden="true" />
              {isTr
                ? `Kartlarla çalış${activeTab === 'prefix' ? ': Ön Ekler' : activeTab === 'root' ? ': Kökler' : activeTab === 'suffix' ? ': Son Ekler' : ''}`
                : `Study with flashcards${activeTab === 'prefix' ? ': Prefixes' : activeTab === 'root' ? ': Roots' : activeTab === 'suffix' ? ': Suffixes' : ''}`}
            </Link>
          </div>

          {!isPro && (
            <div className="max-w-2xl mx-auto p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200 shadow-sm">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  {isTr
                    ? (userLoggedIn
                      ? `Ücretsiz hesap: ön ek, kök ve son eklerden toplam ${MAX_FREE_USER_MORPHEMES} morfem açık. Pro ile 540+ morfemin tamamı açılır.`
                      : `Misafir Modu: Ön ek, kök ve son eklerden 8'er tane, toplam ${MAX_GUEST_MORPHEMES} morfem açık. Ücretsiz kayıtla ${MAX_FREE_USER_MORPHEMES} morfem, Pro ile 540+ morfemin tamamı açılır.`)
                    : (userLoggedIn
                      ? `Free account: ${MAX_FREE_USER_MORPHEMES} morphemes unlocked across prefixes, roots and suffixes. Upgrade to Pro for all 540+.`
                      : `Guest Mode: 8 each of prefixes, roots and suffixes (${MAX_GUEST_MORPHEMES} in total) unlocked. Sign up for free for ${MAX_FREE_USER_MORPHEMES} morphemes, or upgrade to Pro for all 540+.`)}
                </span>
              </div>
              {userLoggedIn ? (
                <Link
                  to={`/pricing?from=morpheme-banner&returnTo=${encodeURIComponent('/morphemes')}`}
                  className="shrink-0 font-bold text-amber-700 dark:text-amber-300 hover:underline"
                >
                  {isTr ? "Pro'ya Geç →" : 'Go Pro →'}
                </Link>
              ) : (
                <Link
                  to={`/register?redirect=${encodeURIComponent('/morphemes')}`}
                  onClick={() => {
                    try {
                      sessionStorage.removeItem('healthlex_selected_plan');
                    } catch {
                      // ignore
                    }
                  }}
                  className="shrink-0 font-bold text-amber-700 dark:text-amber-300 hover:underline"
                >
                  {isTr ? 'Ücretsiz hesap aç →' : 'Create free account →'}
                </Link>
              )}
            </div>
          )}
        </header>

        {/* Arama ve Filtre Kontrol Çubuğu */}
        <section aria-label={isTr ? 'Filtreleme ve Arama' : 'Search and Filter'} className="bg-card border border-border rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            {/* Arama Çubuğu */}
            <div className="md:col-span-8 relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder={
                  isTr
                    ? 'Morfem, anlam veya örnek ara (örn: "cardi/o", "böbrek", "kesip çıkarma", "hepatitis")...'
                    : 'Search morpheme, meaning or example (e.g. "nephr", "kidney", "inflammation")...'
                }
                className="w-full pl-10 pr-10 py-2.5 bg-background border border-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 text-foreground placeholder:text-muted-foreground transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs p-1"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Kategori / Sistem Seçici */}
            <div className="md:col-span-4">
              <Select value={selectedCategory} onValueChange={(val) => { setSelectedCategory(val); setCurrentPage(1); }}>
                <SelectTrigger className="w-full py-2.5 bg-background border-border rounded-xl text-sm">
                  <div className="flex items-center gap-2 truncate">
                    <Filter className="w-4 h-4 text-muted-foreground shrink-0" />
                    <SelectValue placeholder={isTr ? 'Kategori Seç' : 'Select Category'} />
                  </div>
                </SelectTrigger>
                <SelectContent className="bg-card border-border max-h-80">
                  <SelectItem value="all">{isTr ? 'Tüm Kategoriler' : 'All Categories'}</SelectItem>
                  {availableCategories.map((catKey) => (
                    <SelectItem key={catKey} value={catKey}>
                      {CATEGORY_NAMES[catKey]?.[currentLanguage] || catKey}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Sonuç Sayacı ve Filtreleri Temizleme */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50 text-xs text-muted-foreground">
            <div className="flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-primary" />
              <span>
                {isTr ? 'Bulunan Morfem Sayısı:' : 'Morphemes found:'}{' '}
                <strong className="text-foreground">{filteredMorphemes.length}</strong>
              </span>
            </div>

            {(searchQuery || selectedCategory !== 'all' || activeTab !== 'all') && (
              <button
                onClick={resetFilters}
                className="flex items-center gap-1 text-primary hover:underline font-medium"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {isTr ? 'Filtreleri Sıfırla' : 'Reset Filters'}
              </button>
            )}
          </div>
        </section>

        {/* Morfem Kartları Izgarası (Grid) */}
        {paginatedMorphemes.length > 0 ? (
          <section aria-label={isTr ? 'Morfem Kartları' : 'Morpheme Cards'} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {paginatedMorphemes.map((item) => {
              const slug = item.slug;
              const locked = !isPro && !isMorphemeUnlocked(item.type, item.slug, isPro, userLoggedIn);
              const isLearned = !!morphemeProgress[slug]?.learned;

              const handleLockedActivate = (e) => {
                if (e) e.preventDefault();
                if (userLoggedIn) {
                  const target = `/pricing?from=morpheme-lock&returnTo=${encodeURIComponent(`/morphemes/${slug}`)}`;
                  toast.info(
                    isTr
                      ? `${item.displayTerm} Pro'da açık. Ücretsiz hesabında ${MAX_FREE_USER_MORPHEMES} morfem açık; onlarla çalışmaya devam edebilirsin.`
                      : `${item.displayTerm} is available with Pro. Your free account includes ${MAX_FREE_USER_MORPHEMES} open morphemes; you can keep studying with them.`,
                    {
                      duration: 6000,
                      action: {
                        label: isTr ? "Pro'yu incele" : 'Explore Pro',
                        onClick: () => navigate(target),
                      },
                    }
                  );
                } else {
                  const target = `/register?redirect=${encodeURIComponent('/morphemes')}`;
                  toast.info(
                    isTr
                      ? `Bu morfem kilitli. Ücretsiz hesapla ${MAX_FREE_USER_MORPHEMES} morfem açılır, Pro ile 540+ morfemin tamamı.`
                      : `This morpheme is locked. A free account unlocks ${MAX_FREE_USER_MORPHEMES} morphemes, and Pro unlocks all 540+.`,
                    {
                      duration: 6000,
                      action: {
                        label: isTr ? 'Ücretsiz hesap aç' : 'Create free account',
                        onClick: () => {
                          try {
                            sessionStorage.removeItem('healthlex_selected_plan');
                          } catch {
                            // ignore
                          }
                          navigate(target);
                        },
                      },
                    }
                  );
                }
              };

              const cardInner = (
                <Card className={`h-full bg-card border ${locked ? 'border-amber-500/30 hover:border-amber-500/60 shadow-sm' : 'border-border group-hover:border-primary/50'} rounded-2xl transition-all duration-200 flex flex-col justify-between overflow-hidden cursor-pointer group-hover:shadow-md group-hover:-translate-y-0.5`}>
                  <CardContent className="p-5 flex-1 flex flex-col justify-between">
                    {/* Kart Üst Barı: Başlık, Tür Rozeti ve Kilit Göstergesi (Her Zaman Net ve Okunabilir) */}
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xl font-bold font-mono tracking-tight text-foreground group-hover:text-primary transition-colors">
                            {item.displayTerm}
                          </span>
                          {getTypeBadge(item.type)}
                        </div>
                        {item.category && CATEGORY_NAMES[item.category] && (
                          <p className="text-[0.75rem] font-medium text-muted-foreground">
                            {CATEGORY_NAMES[item.category]?.[currentLanguage] || CATEGORY_NAMES[item.category]?.tr}
                          </p>
                        )}
                      </div>
                      {locked && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
                          <Lock className="w-3 h-3" />
                          Pro
                        </span>
                      )}
                    </div>

                        {/* Orta Kısım: Öğretici İçerik (Kilitliyse Bulanıklaştırılır) ve CTA Rozeti */}
                        <div className="relative flex-1 flex flex-col justify-between min-h-[140px] my-1 overflow-hidden rounded-xl">
                          {/* Asıl Öğretici Kısımlar: Anlamlar, Örnekler, Formüller */}
                          <div
                            className={`space-y-3 transition-all duration-200 ${
                              locked
                                ? 'select-none pointer-events-none opacity-40 blur-[6px]'
                                : ''
                            }`}
                            style={locked ? { filter: 'blur(6px)' } : undefined}
                            aria-hidden={locked ? 'true' : undefined}
                          >
                            {/* Anlamlar Bölümü */}
                            <div className="space-y-2 pt-1 border-t border-border/50">
                              <div className="flex items-start gap-2 text-sm">
                                <span className="shrink-0 px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-bold tracking-wider">
                                  TR
                                </span>
                                <span className="text-foreground font-medium leading-snug">
                                  {item.meaningTr}
                                </span>
                              </div>

                              <div className="flex items-start gap-2 text-sm text-muted-foreground">
                                <span className="shrink-0 px-1.5 py-0.5 rounded bg-muted text-muted-foreground text-[10px] font-bold tracking-wider border border-border/50">
                                  EN
                                </span>
                                <span className="leading-snug">
                                  {item.meaningEn}
                                </span>
                              </div>
                            </div>

                            {/* Örnek & Çözümleme Formülü Kutusu */}
                            {(item.example || item.breakdown || item.description) && (
                              <div className="bg-muted/40 border border-border/60 rounded-xl p-3 space-y-1.5 text-xs">
                                {item.example && (
                                  <div className="flex items-center gap-1.5 font-semibold text-primary">
                                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">{item.example}</span>
                                  </div>
                                )}
                                {item.breakdown && (
                                  <p className="text-foreground/80 font-mono text-[0.75rem] leading-relaxed break-words bg-background/60 p-2 rounded-lg border border-border/40">
                                    {item.breakdown}
                                  </p>
                                )}
                                {item.description && (
                                  <p className="text-muted-foreground text-[0.75rem] leading-relaxed italic">
                                    {item.description}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Kilit Rozeti (CTA) - Bulanık İçeriğin Üzerinde */}
                          {locked && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center p-3 z-10 bg-background/20 backdrop-blur-[1px] rounded-xl">
                              <div className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md border border-amber-300 group-hover:scale-105 transition-all duration-200">
                                <Lock className="w-4 h-4 shrink-0 stroke-[2.5]" />
                                <span>{isTr ? "Pro'da Aç" : "Unlock with Pro"}</span>
                              </div>
                              <span className="text-[11px] font-medium text-muted-foreground mt-1.5 select-none">
                                {isTr ? 'Detaylar kilitli' : 'Details locked'}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Kart Alt Barı: Detay & Terimler Linki - ÖĞRENDİM BUTONU - Tür Rozeti */}
                        <div className="pt-3 border-t border-border/40 flex items-center justify-between gap-2 text-xs mt-2">
                          {locked ? (
                            <span className="font-semibold text-amber-600 dark:text-amber-400 inline-flex items-center gap-1 group-hover:underline shrink-0">
                              <Lock className="w-3.5 h-3.5" />
                              {isTr ? "Pro'ya Geç" : 'Upgrade to Pro'}
                              <span className="inline-block group-hover:translate-x-1 transition-transform">→</span>
                            </span>
                          ) : (
                            <span className="font-semibold text-primary group-hover:underline inline-flex items-center gap-1 shrink-0">
                              {item.type === 'prefix'
                                ? (isTr ? 'Ön Ek Detayı' : 'Prefix Details')
                                : item.type === 'suffix'
                                ? (isTr ? 'Son Ek Detayı' : 'Suffix Details')
                                : (isTr ? 'Kök Detayı' : 'Root Details')}
                              <span className="inline-block group-hover:translate-x-1 transition-transform">→</span>
                            </span>
                          )}

                          {/* Kök Detayı ile Tür arasındaki alana eklenen ÖĞRENDİM BUTONU */}
                          {!locked && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                handleToggleMorphemeLearned(slug, item.displayTerm);
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer shadow-2xs select-none ${
                                isLearned
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/40 hover:bg-emerald-500/25'
                                  : 'bg-muted/70 hover:bg-primary/10 text-muted-foreground hover:text-primary border border-border hover:border-primary/30'
                              }`}
                              title={isLearned ? (isTr ? 'Öğrenildi olarak işaretli (kaldırmak için tıkla)' : 'Marked as learned (click to unmark)') : (isTr ? 'Öğrendim olarak işaretle' : 'Mark as learned')}
                            >
                              {isLearned ? (
                                <>
                                  <Check className="w-3.5 h-3.5 stroke-[2.5] text-emerald-600 dark:text-emerald-400" />
                                  <span>{isTr ? 'Öğrenildi' : 'Learned'}</span>
                                </>
                              ) : (
                                <>
                                  <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/60" />
                                  <span>{isTr ? 'Öğrendim' : 'Mark Learned'}</span>
                                </>
                              )}
                            </button>
                          )}

                          <span className="text-[11px] text-muted-foreground font-mono shrink-0">#{item.type}</span>
                        </div>
                      </CardContent>
                    </Card>
              );

              return (
                <article
                  key={item.id}
                  itemScope
                  itemType="https://schema.org/DefinedTerm"
                  className="h-full"
                >
                  {/* Schema.org Microdata Hidden Properties */}
                  <meta itemProp="name" content={item.displayTerm} />
                  <meta itemProp="termCode" content={item.displayTerm} />
                  <meta
                    itemProp="description"
                    content={`${item.meaningTr} (${item.meaningEn})${item.example ? ` — Örnek: ${item.example}` : ''}`}
                  />
                  <meta itemProp="inDefinedTermSet" content="https://www.healthlexmed.com/morphemes#termset" />

                  {locked ? (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={handleLockedActivate}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleLockedActivate(e);
                        }
                      }}
                      aria-label={isTr ? `${item.displayTerm}: Kilitli morfem, Pro bilgisi için aç` : `${item.displayTerm}: Locked morpheme`}
                      className="block h-full w-full text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-2xl"
                    >
                      {cardInner}
                    </div>
                  ) : (
                    <Link
                      to={`/morphemes/${slug}`}
                      className="block h-full group focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-2xl"
                    >
                      {cardInner}
                    </Link>
                  )}
                </article>
              );
            })}
          </section>
        ) : (
          /* Sonuç Bulunamadı Durumu */
          <div className="text-center py-16 bg-card border border-border rounded-2xl p-8 space-y-4">
            <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground">
              <Search className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-semibold text-foreground">
                {isTr ? 'Aramanla eşleşen morfem bulunamadı' : 'No matching morphemes found'}
              </h3>
              {searchedMorphemes.length > 0 ? (
                <p className="text-sm text-primary font-medium max-w-md mx-auto">
                  {isTr
                    ? `Seçili filtrede sonuç yok ancak diğer sekmelerde toplam ${searchedMorphemes.length} morfem bulundu!`
                    : `No matches in this filter, but ${searchedMorphemes.length} matches found in other tabs!`}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  {isTr
                    ? 'Farklı bir kök, ön ek veya Türkçe/İngilizce tıbbi kelime aramayı deneyebilirsin.'
                    : 'Try searching with a different affix, root, or keyword.'}
                </p>
              )}
            </div>
            {searchedMorphemes.length > 0 && (activeTab !== 'all' || selectedCategory !== 'all') ? (
              <Button
                onClick={() => {
                  setActiveTab('all');
                  setSelectedCategory('all');
                  setCurrentPage(1);
                }}
                className="rounded-xl font-bold cursor-pointer"
              >
                {isTr ? `Tüm Sekmelerdeki ${searchedMorphemes.length} Sonucu Gör` : `View All ${searchedMorphemes.length} Results`}
              </Button>
            ) : (
              <Button onClick={resetFilters} variant="outline" className="rounded-xl cursor-pointer">
                <RotateCcw className="w-4 h-4 mr-2" />
                {isTr ? 'Aramayı Temizle' : 'Clear Search'}
              </Button>
            )}
          </div>
        )}

        {/* Sayfalama Kontrolleri (Pagination) */}
        {totalPages > 1 && (
          <nav aria-label={isTr ? 'Sayfalama' : 'Pagination'} className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 pt-6 pb-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handlePageChange(Math.max(currentPage - 1, 1))}
              disabled={currentPage === 1}
              className="rounded-xl px-3 h-9"
            >
              <ChevronLeft className="w-4 h-4 mr-1" />
              {isTr ? 'Önceki' : 'Previous'}
            </Button>

            <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap justify-center">
              {getPageNumbers().map((pageItem, idx) => {
                if (typeof pageItem === 'string') {
                  return (
                    <span key={`ellipsis-${idx}`} className="px-2 py-1 text-muted-foreground text-sm font-bold select-none">
                      ...
                    </span>
                  );
                }
                const isActive = pageItem === currentPage;
                return (
                  <button
                    key={pageItem}
                    onClick={() => handlePageChange(pageItem)}
                    className={`min-w-[36px] h-9 px-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer flex items-center justify-center border ${
                      isActive
                        ? 'bg-primary text-primary-foreground border-primary shadow-sm font-bold'
                        : 'bg-card border-border text-foreground hover:bg-muted hover:border-border/80'
                    }`}
                  >
                    {pageItem}
                  </button>
                );
              })}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => handlePageChange(Math.min(currentPage + 1, totalPages))}
              disabled={currentPage === totalPages}
              className="rounded-xl px-3 h-9"
            >
              {isTr ? 'Sonraki' : 'Next'}
              <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          </nav>
        )}
      </div>
    </main>
  );
};
