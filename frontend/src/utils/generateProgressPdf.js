import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';
import { getInitialTermCount } from '@/services/termCountService';
import { REAL_CATEGORIES, getCategoryLabel } from '@/data/categories';

// Tek renkli çizgi ikonlar (marka kuralı: emoji yok). Yollar lucide ikon setinden.
const ICON_PATHS = {
  layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  puzzle: '<path d="M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path d="M4 22v-7"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
  trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  circleCheck: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'
};

const icon = (name, size, color) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display: block; flex-shrink: 0;">${ICON_PATHS[name]}</svg>`;

export const generateProgressPdf = async ({
  user,
  stats = {},
  streak = {},
  progress = {},
  terms = [],
  quizScores = [],
  matchScores = [],
  morphemeScores = [],
  planName = '',
  isTr = true
}) => {
  const displayPlanName = planName && String(planName).trim() ? String(planName).trim() : '-';
  const lang = isTr ? 'tr' : 'en';

  const totalTermsCount = terms.length || getInitialTermCount();
  const learnedCount = Object.values(progress).filter(p => p?.learned).length || stats.learnedTerms || 0;
  const generalPct = totalTermsCount > 0 ? Math.round((learnedCount / totalTermsCount) * 100) : 0;

  // Kategori hesaplamaları
  const categoryStats = REAL_CATEGORIES.map(cat => {
    const catTerms = terms.filter(t => t.category === cat.id || t.subcategory === cat.id);
    const catLearned = catTerms.filter(t => progress[t.id]?.learned).length;
    const catTotal = catTerms.length;
    const pct = catTotal > 0 ? Math.round((catLearned / catTotal) * 100) : 0;
    return { id: cat.id, name: getCategoryLabel(cat, lang), learned: catLearned, total: catTotal, pct };
  });

  // Rozetler listesi
  const badges = [
    { id: 'first_step', icon: 'flag', name: isTr ? 'İlk Adım' : 'First Step', desc: isTr ? '1 terim öğrenildi' : '1 term learned', unlocked: learnedCount >= 1 },
    { id: 'quick_start', icon: 'target', name: isTr ? 'Hızlı Başlangıç' : 'Quick Start', desc: isTr ? '10 terim öğrenildi' : '10 terms learned', unlocked: learnedCount >= 10 },
    { id: 'star_student', icon: 'star', name: isTr ? 'Yıldız Öğrenci' : 'Star Student', desc: isTr ? '50 terim öğrenildi' : '50 terms learned', unlocked: learnedCount >= 50 },
    { id: 'quiz_master', icon: 'trophy', name: isTr ? 'Quiz Üstadı' : 'Quiz Master', desc: isTr ? '5 quiz tamamlandı' : '5 quizzes completed', unlocked: (stats.quizzesTaken || quizScores.length) >= 5 },
    { id: 'on_fire', icon: 'flame', name: isTr ? 'Ateşli Seri' : 'On Fire', desc: isTr ? '7 gün kesintisiz çalışma' : '7-day study streak', unlocked: (streak.currentStreak || 0) >= 7 || (streak.longestStreak || 0) >= 7 },
    { id: 'perfect_score', icon: 'circleCheck', name: isTr ? 'Kusursuz Skor' : 'Perfect Score', desc: isTr ? '%100 quiz başarısı' : '100% quiz accuracy', unlocked: quizScores.some(s => s.percentage === 100) }
  ];

  const now = new Date();
  const dateFormatted = now.toLocaleDateString(isTr ? 'tr-TR' : 'en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  const timeFormatted = now.toLocaleTimeString(isTr ? 'tr-TR' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit'
  });

  // HTML Rapor Şablonu
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-9999px';
  container.style.top = '0';
  container.style.width = '800px';
  container.style.backgroundColor = '#ffffff';
  container.style.color = '#0f172a';
  container.style.fontFamily = 'Nunito, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  container.style.boxSizing = 'border-box';
  container.style.padding = '36px 40px';

  container.innerHTML = `
    <div style="font-family: inherit; color: #1e293b; line-height: 1.45;">
      
      <!-- HEADER -->
      <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f766e; padding-bottom: 16px; margin-bottom: 24px;">
        <div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <img src="/logo-mark.png" alt="" width="32" height="32" style="width: 32px; height: 32px; display: block;" />
            <span style="font-size: 22px; font-weight: 800; color: #0f1b33; letter-spacing: -0.5px;">Health<span style="color: #0f766e;">Lex</span>Med</span>
          </div>
          <h1 style="font-size: 18px; font-weight: 700; color: #0f172a; margin: 8px 0 2px 0;">${isTr ? 'Kullanıcı İlerleme ve Başarı Raporu' : 'User Progress & Achievement Report'}</h1>
          <p style="font-size: 12px; color: #64748b; margin: 0;">${isTr ? 'Tıbbi terminoloji öğrenme istatistikleri' : 'Medical terminology learning statistics'}</p>
        </div>
        <div style="text-align: right; font-size: 11px; color: #64748b;">
          <div><strong>${isTr ? 'Tarih:' : 'Date:'}</strong> ${dateFormatted}</div>
          <div><strong>${isTr ? 'Saat:' : 'Time:'}</strong> ${timeFormatted}</div>
          <div style="margin-top: 4px; display: inline-block; padding: 2px 8px; background: #f1f5f9; border-radius: 4px; font-weight: 600; color: #334155;">ID: ${user?.uid ? user.uid.slice(0, 12) : 'USER-GUEST'}</div>
        </div>
      </div>

      <!-- KULLANICI BİLGİ KARTI -->
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 18px; margin-bottom: 22px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; font-size: 12px;">
        <div>
          <div style="color: #64748b; font-size: 11px; text-transform: uppercase; font-weight: 600;">${isTr ? 'Kullanıcı Adı' : 'Name'}</div>
          <div style="font-weight: 700; color: #0f172a; font-size: 13px; margin-top: 2px;">${user?.name || user?.displayName || (isTr ? 'Kullanıcı' : 'User')}</div>
        </div>
        <div>
          <div style="color: #64748b; font-size: 11px; text-transform: uppercase; font-weight: 600;">${isTr ? 'E-posta' : 'Email'}</div>
          <div style="font-weight: 600; color: #334155; margin-top: 2px; word-break: break-all;">${user?.email || '-'}</div>
        </div>
        <div>
          <div style="color: #64748b; font-size: 11px; text-transform: uppercase; font-weight: 600;">${isTr ? 'Aktif Paket' : 'Plan'}</div>
          <div style="font-weight: 700; color: #0f766e; margin-top: 2px;">${displayPlanName}</div>
        </div>
        <div>
          <div style="color: #64748b; font-size: 11px; text-transform: uppercase; font-weight: 600;">${isTr ? 'Kayıt Tarihi' : 'Member Since'}</div>
          <div style="font-weight: 600; color: #334155; margin-top: 2px;">${user?.joinDate ? new Date(user.joinDate).toLocaleDateString(isTr ? 'tr-TR' : 'en-US') : '-'}</div>
        </div>
      </div>

      <!-- GENEL İSTATİSTİKLER (4 KUTU) -->
      <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px;">
        <div style="background: #ffffff; border: 1px solid #cbd5e1; border-top: 3px solid #0f766e; border-radius: 8px; padding: 12px; text-align: center;">
          <div style="font-size: 11px; color: #64748b; font-weight: 600;">${isTr ? 'ÖĞRENİLEN TERİM' : 'LEARNED TERMS'}</div>
          <div style="font-size: 20px; font-weight: 800; color: #0f766e; margin: 4px 0 2px 0;">${learnedCount} <span style="font-size: 12px; font-weight: 500; color: #94a3b8;">/ ${totalTermsCount}</span></div>
          <div style="font-size: 10px; font-weight: 700; color: #059669;">%${generalPct} ${isTr ? 'Tamamlandı' : 'Completed'}</div>
        </div>

        <div style="background: #ffffff; border: 1px solid #cbd5e1; border-top: 3px solid #d97706; border-radius: 8px; padding: 12px; text-align: center;">
          <div style="font-size: 11px; color: #64748b; font-weight: 600;">${isTr ? 'GÜNLÜK SERİ' : 'DAILY STREAK'}</div>
          <div style="font-size: 20px; font-weight: 800; color: #d97706; margin: 4px 0 2px 0;">${streak.currentStreak || 0} <span style="font-size: 12px; font-weight: 500; color: #94a3b8;">${isTr ? 'Gün' : 'Days'}</span></div>
          <div style="font-size: 10px; color: #64748b;">${isTr ? 'En uzun:' : 'Longest:'} <strong>${streak.longestStreak || streak.currentStreak || 0} ${isTr ? 'gün' : 'days'}</strong></div>
        </div>

        <div style="background: #ffffff; border: 1px solid #cbd5e1; border-top: 3px solid #0284c7; border-radius: 8px; padding: 12px; text-align: center;">
          <div style="font-size: 11px; color: #64748b; font-weight: 600;">${isTr ? 'KART TEKRARI' : 'CARD REVIEWS'}</div>
          <div style="font-size: 20px; font-weight: 800; color: #0284c7; margin: 4px 0 2px 0;">${stats.totalReviews || 0}</div>
          <div style="font-size: 10px; color: #64748b;">${isTr ? 'Toplam çalışma' : 'Total reviews'}</div>
        </div>

        <div style="background: #ffffff; border: 1px solid #cbd5e1; border-top: 3px solid #7c3aed; border-radius: 8px; padding: 12px; text-align: center;">
          <div style="font-size: 11px; color: #64748b; font-weight: 600;">${isTr ? 'QUİZ BAŞARISI' : 'QUIZ ACCURACY'}</div>
          <div style="font-size: 20px; font-weight: 800; color: #7c3aed; margin: 4px 0 2px 0;">%${stats.averageQuizScore || (quizScores.length > 0 ? Math.round(quizScores.reduce((a, b) => a + (b.percentage || 0), 0) / quizScores.length) : 0)}</div>
          <div style="font-size: 10px; color: #64748b;">${stats.quizzesTaken || quizScores.length} ${isTr ? 'quiz tamamlandı' : 'quizzes completed'}</div>
        </div>
      </div>

      <!-- KATEGORİ BAZINDA İLERLEME TABLOSU -->
      <div style="margin-bottom: 22px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <h2 style="font-size: 13px; font-weight: 700; color: #0f172a; text-transform: uppercase; letter-spacing: 0.5px; margin: 0;">
            ${isTr ? `${categoryStats.length} Anatomik Kategoride İlerleme Dağılımı` : `Progress Across ${categoryStats.length} Anatomical Categories`}
          </h2>
          <span style="font-size: 11px; color: #64748b;">${totalTermsCount} ${isTr ? 'toplam medikal terim' : 'total terms'}</span>
        </div>

        <table style="width: 100%; border-collapse: collapse; font-size: 11px; border: 1px solid #e2e8f0; border-radius: 6px; overflow: hidden;">
          <thead>
            <tr style="background: #0f766e; color: #ffffff; text-align: left;">
              <th style="padding: 6px 10px; font-weight: 600;">#</th>
              <th style="padding: 6px 10px; font-weight: 600;">${isTr ? 'Kategori Adı' : 'Category Name'}</th>
              <th style="padding: 6px 10px; font-weight: 600; text-align: center;">${isTr ? 'Öğrenilen / Toplam' : 'Learned / Total'}</th>
              <th style="padding: 6px 10px; font-weight: 600; text-align: center; width: 140px;">${isTr ? 'İlerleme Çubuğu' : 'Progress Bar'}</th>
              <th style="padding: 6px 10px; font-weight: 600; text-align: right;">${isTr ? 'Yüzde' : 'Percent'}</th>
            </tr>
          </thead>
          <tbody>
            ${categoryStats.map((c, idx) => `
              <tr style="background: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'}; border-bottom: 1px solid #e2e8f0;">
                <td style="padding: 5px 10px; color: #94a3b8; font-weight: 600;">${idx + 1}</td>
                <td style="padding: 5px 10px; font-weight: 600; color: #1e293b;">${c.name}</td>
                <td style="padding: 5px 10px; text-align: center; color: #475569;">${c.learned} / ${c.total}</td>
                <td style="padding: 5px 10px; text-align: center;">
                  <div style="background: #e2e8f0; border-radius: 4px; height: 7px; width: 100%; overflow: hidden;">
                    <div style="background: ${c.pct >= 75 ? '#059669' : c.pct >= 30 ? '#0d9488' : '#d97706'}; height: 100%; width: ${Math.max(2, c.pct)}%;"></div>
                  </div>
                </td>
                <td style="padding: 5px 10px; text-align: right; font-weight: 700; color: ${c.pct > 0 ? '#0f766e' : '#94a3b8'};">%${c.pct}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <!-- OYUN VE MOD İSTATİSTİKLERİ & ROZETLER (YAN YANA 2 SÜTUN) -->
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 22px;">
        
        <!-- OYUN VE ÇALIŞMA MODLARI -->
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px;">
          <h3 style="font-size: 12px; font-weight: 700; color: #0f172a; text-transform: uppercase; margin: 0 0 10px 0; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px;">
            ${isTr ? 'Oyun & Çalışma Modları' : 'Game & Study Modes'}
          </h3>
          <div style="display: flex; flex-direction: column; gap: 8px; font-size: 11px;">
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 4px 0; border-bottom: 1px dashed #e2e8f0;">
              <span style="display: flex; align-items: center; gap: 6px;">${icon('layers', 13, '#0f766e')}<strong>${isTr ? 'Flashcard Kartları' : 'Flashcards'}:</strong></span>
              <span style="font-weight: 600; color: #0f766e;">${stats.totalReviews || 0} ${isTr ? 'kart çalışıldı' : 'reviews'}</span>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 4px 0; border-bottom: 1px dashed #e2e8f0;">
              <span style="display: flex; align-items: center; gap: 6px;">${icon('link', 13, '#0f766e')}<strong>${isTr ? 'Kelime Eşleştirme' : 'Matching Game'}:</strong></span>
              <span style="font-weight: 600; color: #0f766e;">${stats.matchGamesPlayed || matchScores.length || 0} ${isTr ? 'oyun tamamlandı' : 'played'}</span>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 4px 0; border-bottom: 1px dashed #e2e8f0;">
              <span style="display: flex; align-items: center; gap: 6px;">${icon('help', 13, '#0f766e')}<strong>${isTr ? 'Anatomi Quiz' : 'Anatomy Quiz'}:</strong></span>
              <span style="font-weight: 600; color: #0f766e;">${stats.quizzesTaken || quizScores.length || 0} ${isTr ? 'test çözüldü' : 'taken'}</span>
            </div>
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 4px 0;">
              <span style="display: flex; align-items: center; gap: 6px;">${icon('puzzle', 13, '#0f766e')}<strong>${isTr ? 'Morfem Yapıcı' : 'Morpheme Builder'}:</strong></span>
              <span style="font-weight: 600; color: #0f766e;">${morphemeScores.length || 0} ${isTr ? 'oturum' : 'sessions'}</span>
            </div>
          </div>
        </div>

        <!-- BAŞARILAR VE ROZETLER -->
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px;">
          <h3 style="font-size: 12px; font-weight: 700; color: #0f172a; text-transform: uppercase; margin: 0 0 10px 0; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px;">
            ${isTr ? 'Kazanılan Rozetler & Hedefler' : 'Badges & Achievements'}
          </h3>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
            ${badges.map(b => `
              <div style="background: #ffffff; border: 1px solid ${b.unlocked ? '#5eead4' : '#e2e8f0'}; border-radius: 6px; padding: 7px 8px; display: flex; align-items: center; gap: 8px; opacity: ${b.unlocked ? '1' : '0.6'};">
                ${icon(b.icon, 16, b.unlocked ? '#0f766e' : '#94a3b8')}
                <div style="min-width: 0;">
                  <div style="font-size: 10px; line-height: 14px; font-weight: 700; color: #1e293b;">${b.name}</div>
                  <div style="font-size: 9px; line-height: 13px; color: ${b.unlocked ? '#0f766e' : '#94a3b8'}; font-weight: 600; display: flex; align-items: center; gap: 3px;">${icon(b.unlocked ? 'check' : 'lock', 9, b.unlocked ? '#0f766e' : '#94a3b8')}<span>${b.unlocked ? (isTr ? 'Kazanıldı' : 'Unlocked') : (isTr ? 'Kilitli' : 'Locked')}</span></div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

      </div>

      <!-- FOOTER & WATERMARK -->
      <div style="border-top: 1px solid #cbd5e1; padding-top: 10px; font-size: 10px; line-height: 1.5; color: #64748b;">
        <div>
          <strong style="color: #0f1b33;">HealthLexMed</strong> · <span style="color: #0f766e;">www.healthlexmed.com</span>
        </div>
        <div>
          ${isTr ? 'Bu belge dijital olarak oluşturulmuştur ve kullanıcının anlık platform verilerini yansıtır.' : 'This document is digitally generated from live platform progress data.'}
        </div>
      </div>

    </div>
  `;

  document.body.appendChild(container);

  try {
    // Logo ve yazı tipi yüklenmeden görüntü alınırsa boş kalır
    await Promise.all([...container.querySelectorAll('img')].map(img =>
      img.complete ? Promise.resolve() : new Promise(res => { img.onload = res; img.onerror = res; })
    ));
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (e) { /* yazı tipi beklenemezse devam */ }
    }

    const canvas = await html2canvas(container, {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff'
    });

    const imgData = canvas.toDataURL('image/jpeg', 0.95);
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4'
    });

    const imgWidth = 210;
    const pageHeight = 297;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    // Rapor tek sayfa: A4'ten uzunsa sayfaya sığacak kadar küçültülür (2. sayfaya taşma ve kesik altbilgi olmaz)
    if (imgHeight <= pageHeight) {
      pdf.addImage(imgData, 'JPEG', 0, 0, imgWidth, imgHeight);
    } else {
      const fitWidth = (imgWidth * pageHeight) / imgHeight;
      pdf.addImage(imgData, 'JPEG', (imgWidth - fitWidth) / 2, 0, fitWidth, pageHeight);
    }

    // Dosya adı: HealthLexMed-Ilerleme-Raporu-[KULLANICI_ADI]-[TARIH].pdf
    const rawName = user?.name || user?.displayName || 'Kullanici';
    const sanitizedName = rawName
      .trim()
      .replace(/[\s\/\\]+/g, '_')
      .replace(/[^a-zA-Z0-9_\u00C0-\u017F-]/g, '');
    const dateStamp = now.toLocaleDateString('en-CA', { timeZone: 'Europe/Istanbul' });
    const fileName = `HealthLexMed-Ilerleme-Raporu-${sanitizedName}-${dateStamp}.pdf`;

    pdf.save(fileName);
    return true;
  } finally {
    if (document.body.contains(container)) {
      document.body.removeChild(container);
    }
  }
};
