import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useTranslation } from 'react-i18next';
import { PageTitle, buttonVariants } from '@/components/ui';

/** Shown for an address that leads nowhere. */
export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="text-center py-16">
      <PageTitle>{t('notFound.title')}</PageTitle>
      <p className="text-muted mt-3">{t('notFound.text')}</p>
      <Link to="/" className={cn(buttonVariants({ variant: 'primary' }), 'mt-6')}>
        {t('notFound.home')}
      </Link>
    </div>
  );
}
