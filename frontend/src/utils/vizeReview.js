import { findMorphemeBySlug } from '@/utils/morphemeHelper';

// Vize testi sonuç ekranı için yardımcılar: yanlış soruların parçalarını
// morfem kütüphanesiyle eşleştirir ve rehber bölümlerini adlandırır.

// Soru verisindeki `rehber` alanı → rehber sayfasındaki bölüm (id) ve görünen ad
export const REHBER_BOLUMLERI = {
  s2: 'Bir terimin yapısı',
  s3: 'Bir terim adım adım nasıl çözülür?',
};

const TUR_TIP = { on_ek: 'prefix', kok: 'root', son_ek: 'suffix' };
export const TIP_SIRASI = ['prefix', 'root', 'suffix'];
export const TIP_ADI = { prefix: 'Ön ek', root: 'Kök', suffix: 'Son ek' };

const slugAdayi = (metin) => (metin || '').split('/')[0].replace(/-/g, '').trim().toLowerCase();

// Bir parçayı kütüphanedeki morfemle eşleştirir. Tür de tutmalı (ön ek "a-" ile
// kök "a" karışmasın). Kütüphanede yoksa slug null döner: rozet bağlantısız kalır,
// kart çalışmasına girmez, kilit gösterilmez.
export const parcayiCoz = ([metin, tur, anlam]) => {
  const type = TUR_TIP[tur] || 'root';
  let slug = null;
  const bulunan = findMorphemeBySlug(slugAdayi(metin));
  if (bulunan && bulunan.type === type) slug = bulunan.slug;
  return { metin, type, anlam, slug };
};

// Yanlış soruların parçalarını tekilleştirir (aynı morfem birden çok soruda geçerse sayılır).
// Dönüş: [{ metin, type, anlam, slug, adet }] — tür sırasına, sonra ilk görülme sırasına göre.
export const parcalariTopla = (yanlisSorular) => {
  const harita = new Map();
  yanlisSorular.forEach((soru) => {
    const gorulen = new Set();
    (soru.parcalar || []).forEach((p) => {
      const parca = parcayiCoz(p);
      const anahtar = `${parca.type}|${parca.metin}`;
      if (gorulen.has(anahtar)) return;
      gorulen.add(anahtar);
      const mevcut = harita.get(anahtar);
      if (mevcut) mevcut.adet += 1;
      else harita.set(anahtar, { ...parca, adet: 1 });
    });
  });
  const liste = Array.from(harita.values());
  return TIP_SIRASI.flatMap((tip) => liste.filter((p) => p.type === tip));
};
