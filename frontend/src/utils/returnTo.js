// Güvenli iç yol yardımcıları + ödeme sonrası "kaldığın yere dön" kaydı.
// returnTo değeri yalnız sitenin kendi yollarından olabilir ("/" ile başlar, "//" ya da "/\" ile başlamaz).

const RETURN_TO_KEY = 'hlx_return_to';
const RETURN_TO_TTL_MS = 2 * 60 * 60 * 1000; // 2 saat

// Ödeme/kayıt akışının kendi sayfaları dönüş hedefi olamaz (döngü olmasın)
const FLOW_PATHS = ['/pricing', '/success', '/welcome', '/login', '/register'];

/**
 * Değer güvenli bir iç yol mu? Değilse null döner.
 * Kabul: "/morphemes", "/games?category=x", "/vize/slug#a"
 * Ret: "https://...", "//evil.com", "/\evil.com", "javascript:...", boş, 300 karakterden uzun
 */
export const toSafeInternalPath = (value) => {
  if (typeof value !== 'string') return null;
  const path = value.trim();
  if (!path || path.length > 300) return null;
  if (path[0] !== '/') return null;
  if (path[1] === '/' || path[1] === '\\') return null;
  if (/[\u0000-\u001f\u007f]/.test(path)) return null;
  try {
    const url = new URL(path, 'https://www.healthlexmed.com');
    if (url.origin !== 'https://www.healthlexmed.com') return null;
    return url.pathname + url.search + url.hash;
  } catch (e) {
    return null;
  }
};

/** Ödeme sonrası dönüş hedefi olarak kullanılabilir mi (güvenli + akış sayfası değil) */
export const toReturnTarget = (value) => {
  const safe = toSafeInternalPath(value);
  if (!safe) return null;
  const pathname = safe.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (FLOW_PATHS.includes(pathname)) return null;
  return safe;
};

export const saveReturnTo = (value) => {
  const target = toReturnTarget(value);
  if (!target) return null;
  try {
    sessionStorage.setItem(RETURN_TO_KEY, JSON.stringify({ path: target, ts: Date.now() }));
  } catch (e) {}
  return target;
};

export const readReturnTo = () => {
  try {
    const raw = sessionStorage.getItem(RETURN_TO_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data.ts !== 'number' || Date.now() - data.ts > RETURN_TO_TTL_MS) {
      sessionStorage.removeItem(RETURN_TO_KEY);
      return null;
    }
    return toReturnTarget(data.path);
  } catch (e) {
    return null;
  }
};

export const clearReturnTo = () => {
  try {
    sessionStorage.removeItem(RETURN_TO_KEY);
  } catch (e) {}
};

/** Dönüş düğmesinde gösterilecek sayfa adı */
export const describeReturnTarget = (path) => {
  const pathname = (path || '').split(/[?#]/)[0];
  if (pathname.startsWith('/morphemes/')) return 'Morfem sayfası';
  if (pathname === '/morphemes') return 'Morfemler';
  if (pathname.startsWith('/flashcards/morphemes')) return 'Morfem kartları';
  if (pathname.startsWith('/flashcards')) return 'Kartlar';
  if (pathname.startsWith('/games')) return 'Oyunlar';
  if (pathname === '/favorilerim') return 'Favorilerim';
  if (pathname === '/tekrar') return 'Tekrar';
  if (pathname.startsWith('/vize')) return 'Vize testi';
  if (pathname.startsWith('/study')) return 'Terimler';
  return 'Önceki sayfa';
};
