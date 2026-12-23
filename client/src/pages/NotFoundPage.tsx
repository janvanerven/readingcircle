import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

/** Shown for an address that leads nowhere. */
export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="text-center py-16">
      <h1 className="text-3xl font-serif font-bold text-burgundy">{t('notFound.title')}</h1>
      <p className="text-brown-light mt-3">{t('notFound.text')}</p>
      <Link to="/" className="inline-block mt-6 px-4 py-2 bg-burgundy hover:bg-burgundy-light text-white rounded-lg text-sm font-medium">
        {t('notFound.home')}
      </Link>
    </div>
  );
}
