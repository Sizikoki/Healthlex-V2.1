import { translations } from '@/i18n/translations';
import { CATEGORIES, REAL_CATEGORIES, CATEGORY_COUNT } from './categoryList.js';

export { CATEGORIES, REAL_CATEGORIES, CATEGORY_COUNT };

export const getCategoryLabel = (catOrId, lang = 'tr') => {
  if (!catOrId) return '';
  const cat = typeof catOrId === 'string'
    ? CATEGORIES.find((c) => c.id === catOrId)
    : catOrId;
  if (!cat) return typeof catOrId === 'string' ? catOrId : '';
  return translations?.[lang]?.[cat.key] || (lang === 'en' && cat.nameEn ? cat.nameEn : cat.name) || '';
};
