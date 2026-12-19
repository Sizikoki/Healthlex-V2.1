import React from 'react';

// Vize sayfalarının ortak parçaları: "sınav kâğıdı" başlığı, optik form baloncuğu,
// cevap kâğıdı ızgarası ve çizgi ikonlar.

export const LORA = "font-['Lora',serif]";

const iconProps = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

export const IconPlay = ({ size = 16, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...iconProps} className={className}>
    <rect x="2" y="5" width="20" height="14" rx="3" />
    <path d="m10 9 5 3-5 3z" />
  </svg>
);

export const IconLock = ({ size = 14, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...iconProps} className={className}>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

export const IconCheck = ({ size = 18, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...iconProps} strokeWidth={2.5} className={className}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

export const IconX = ({ size = 18, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...iconProps} strokeWidth={2.5} className={className}>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </svg>
);

export const IconChevron = ({ dir = 'right', size = 18, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...iconProps} strokeWidth={2.25} className={className}>
    {dir === 'right' ? <path d="m9 6 6 6-6 6" /> : <path d="m15 6-6 6 6 6" />}
  </svg>
);

export const IconGift = ({ size = 20, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...iconProps} className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

export const IconParts = ({ size = 20, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...iconProps} className={className}>
    <rect x="2" y="8" width="6" height="8" rx="1.5" />
    <rect x="9" y="8" width="6" height="8" rx="1.5" />
    <rect x="16" y="8" width="6" height="8" rx="1.5" />
  </svg>
);

export const IconSave = ({ size = 20, className = '' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...iconProps} className={className}>
    <path d="M12 3v12" />
    <path d="m7 10 5 5 5-5" />
    <path d="M5 21h14" />
  </svg>
);

// Kâğıt başlığında tek bir alan: etiket + noktalı çizgi üstünde değer.
const KagitAlani = ({ etiket, children, className = '' }) => (
  <div className={`flex items-end gap-[8px] min-w-0 ${className}`}>
    <span className="shrink-0 font-semibold text-[12px] leading-[1.6] text-[#64748b]">
      {etiket}
    </span>
    <span className="flex-1 min-w-0 border-b-[1.5px] border-dotted border-[#94a3b8] pb-[1px] font-bold text-[14px] leading-[1.5] text-[#0f1b33] truncate">
      {children}
    </span>
  </div>
);

// Sınav kâğıdının başlığı.
// puan: null → boş çizgi; sayı → "32 / 40". adSoyad: undefined → alan hiç gösterilmez.
export const KagitBasligi = ({ baslik, altBaslik, soruSayisi, video, puan, adSoyad, as = 'h2' }) => {
  const Baslik = as;
  const videoBaslik = typeof video === 'string' ? video : video?.baslik || null;
  const videoUrl = typeof video === 'object' && video ? video.url || null : null;
  return (
    <header className="px-[18px] pt-[18px] pb-[16px] sm:px-[24px] sm:pt-[22px] flex flex-col gap-[12px]">
      <div className="flex items-start justify-between gap-[12px]">
        <Baslik className={`m-0 pt-[4px] min-w-0 ${LORA} font-bold text-[21px] sm:text-[23px] leading-[1.25] text-[#0f1b33]`}>
          {baslik}
        </Baslik>
        <span className="shrink-0 mt-[2px] flex flex-col items-center justify-center w-[54px] h-[54px] rounded-full border-[1.5px] border-[#0f1b33] text-[#0f1b33]">
          <span className={`${LORA} font-bold text-[19px] leading-none`}>{soruSayisi}</span>
          <span className="font-bold text-[10px] leading-[1.3]">soru</span>
        </span>
      </div>

      {altBaslik && (
        <p className="m-0 font-medium text-[14px] sm:text-[15px] leading-[1.5] text-[#475569]">
          {altBaslik}
        </p>
      )}

      {videoBaslik && (
        <p className="m-0 inline-flex items-center gap-[6px] font-semibold text-[13px] leading-[1.4] text-[#64748b]">
          <IconPlay className="text-[#0f766e]" />
          {videoUrl ? (
            <a
              href={videoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0f766e] hover:underline underline-offset-4"
            >
              {videoBaslik} videosunun soruları
            </a>
          ) : (
            `${videoBaslik} videosunun soruları`
          )}
        </p>
      )}

      <div className="flex flex-col sm:flex-row gap-[10px] sm:gap-[18px] pt-[2px]">
        {adSoyad !== undefined && (
          <KagitAlani etiket="Ad Soyad" className="sm:flex-[3]">
            {adSoyad || ' '}
          </KagitAlani>
        )}
        <KagitAlani etiket="Puan" className="sm:flex-[2]">
          {puan === null || puan === undefined ? (
            <span className="text-[#94a3b8] font-semibold">
              <span className="invisible">00</span> / {soruSayisi}
            </span>
          ) : (
            `${puan} / ${soruSayisi}`
          )}
        </KagitAlani>
      </div>

      {/* Başlık ile soru alanını ayıran çift çizgi */}
      <div aria-hidden="true" className="mt-[4px] h-[5px] border-y border-[#0f1b33]" />
    </header>
  );
};

// Optik form baloncuğu (A–E).
// durum: 'bos' | 'dogru' | 'yanlis' | 'soluk'
export const Baloncuk = ({ harf, durum = 'bos' }) => {
  const stil = {
    bos: 'border-[#64748b] text-[#334155] bg-white group-hover:border-[#2563eb] group-hover:text-[#2563eb]',
    dogru: 'border-[#16a34a] bg-[#16a34a] text-white',
    yanlis: 'border-[#dc2626] bg-[#dc2626] text-white',
    soluk: 'border-[#cbd5e1] text-[#94a3b8] bg-white',
  }[durum];
  return (
    <span
      aria-hidden="true"
      className={`shrink-0 inline-flex items-center justify-center w-[30px] h-[30px] rounded-full border-[1.5px] font-extrabold text-[14px] leading-none transition-colors ${stil}`}
    >
      {harf}
    </span>
  );
};

// Cevap kâğıdı: her soru için numaralı bir baloncuk. Dokununca o soruya gider.
// hucreler: [{ kod, durum: 'bos'|'dogru'|'yanlis'|'kilitli', aktif }]
export const CevapKagidi = ({ hucreler, onSec, baslik = 'Cevap kâğıdı' }) => {
  const dogru = hucreler.filter((h) => h.durum === 'dogru').length;
  const yanlis = hucreler.filter((h) => h.durum === 'yanlis').length;
  const bos = hucreler.filter((h) => h.durum === 'bos').length;

  return (
    <section aria-label={baslik} className="flex flex-col gap-[12px]">
      <div className="flex items-baseline justify-between gap-[10px] flex-wrap">
        <h2 className={`m-0 ${LORA} font-bold text-[17px] leading-[1.3] text-[#0f1b33]`}>{baslik}</h2>
        <p className="m-0 flex items-center gap-[12px] font-semibold text-[12px] text-[#64748b]">
          <span className="inline-flex items-center gap-[5px]">
            <span className="w-[9px] h-[9px] rounded-full bg-[#16a34a]" aria-hidden="true" />
            {dogru} doğru
          </span>
          <span className="inline-flex items-center gap-[5px]">
            <span className="w-[9px] h-[9px] rounded-full bg-[#dc2626]" aria-hidden="true" />
            {yanlis} yanlış
          </span>
          <span className="inline-flex items-center gap-[5px]">
            <span className="w-[9px] h-[9px] rounded-full border-[1.5px] border-[#94a3b8]" aria-hidden="true" />
            {bos} boş
          </span>
        </p>
      </div>
      <ol className="m-0 p-0 list-none grid grid-cols-8 sm:grid-cols-10 gap-x-[6px] gap-y-[8px]">
        {hucreler.map((h, idx) => {
          const no = idx + 1;
          const stil = {
            bos: 'border-[1.5px] border-[#94a3b8] bg-white text-[#475569] hover:border-[#2563eb] hover:text-[#2563eb]',
            dogru: 'bg-[#16a34a] text-white',
            yanlis: 'bg-[#dc2626] text-white',
            kilitli: 'border-[1.5px] border-dashed border-[#cbd5e1] bg-[#f8fafc] text-[#94a3b8]',
          }[h.durum];
          const etiket = {
            bos: 'boş',
            dogru: 'doğru',
            yanlis: 'yanlış',
            kilitli: 'kayıt olunca açılır',
          }[h.durum];
          return (
            <li key={h.kod} className="flex justify-center">
              <button
                type="button"
                onClick={() => onSec(idx)}
                aria-label={`Soru ${no}: ${etiket}${h.aktif ? ', şu anki soru' : ''}`}
                aria-current={h.aktif ? 'step' : undefined}
                className={`w-[36px] h-[36px] rounded-full inline-flex items-center justify-center font-extrabold text-[13px] leading-none cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2 ${stil} ${
                  h.aktif ? 'ring-2 ring-[#0f1b33] ring-offset-2' : ''
                }`}
              >
                {no}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
};

export const BUTON =
  "inline-flex items-center justify-center gap-[6px] min-h-[48px] px-[20px] py-[12px] rounded-[11px] font-['Nunito',sans-serif] text-[15px] leading-[1.3] text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-offset-2 cursor-pointer";
export const BUTON_MAVI = `${BUTON} font-extrabold bg-[#2563eb] text-white hover:bg-[#1d4ed8]`;
export const BUTON_LACIVERT = `${BUTON} font-extrabold bg-[#0f1b33] text-white hover:bg-[#1b2d52]`;
export const BUTON_CIZGI = `${BUTON} font-bold border-[1.5px] border-[#d5dfed] bg-white text-[#0f1b33] hover:border-[#2563eb] hover:bg-[#f0f6ff]`;

export const KAGIT =
  'rounded-[14px] border border-[#cbd5e1] bg-white shadow-[0_1px_0_#cbd5e1,0_10px_28px_rgba(15,27,51,0.07)]';
