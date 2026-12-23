import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { VOTING_POINTS_TOTAL } from '@readingcircle/shared';
import { useAuth } from '@/lib/auth';
import { HELP_SECTIONS } from '@/lib/help';
import { cn } from '@/lib/utils';
import { Badge, Card, PageTitle, SectionTitle, TextLink } from '@/components/ui';

/**
 * A short tutorial for every page, led by Teun: the design system gives the help screen to the
 * app's junior, who learns alongside the reader. The help button in the header opens this page
 * at the tutorial for the page the reader came from.
 */
export function HelpPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const current = useLocation().hash.slice(1);
  const sections = HELP_SECTIONS.filter(section => !section.adminOnly || user?.isAdmin);

  useEffect(() => {
    if (current) document.getElementById(current)?.scrollIntoView?.();
  }, [current]);

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-end gap-5">
        <img src="/canal-town/characters/helpers/teun.webp" alt="" width={379} height={685} className="h-40 w-auto shrink-0" />
        <div className="pb-2">
          <PageTitle>{t('help.title')}</PageTitle>
          <p className="text-muted mt-2">{t('help.intro')}</p>
          <p className="text-ink mt-3 italic">{t('help.teunSays')}</p>
        </div>
      </div>

      <nav aria-label={t('help.contents')} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {sections.map(section => (
          <a key={section.id} href={`#${section.id}`} className="text-primary font-bold rounded-sm hover:underline underline-offset-2">
            {t(`help.${section.id}.title`)}
          </a>
        ))}
      </nav>

      {sections.map(section => {
        const title = t(`help.${section.id}.title`);
        return (
          <Card key={section.id} as="section" id={section.id} aria-labelledby={`help-${section.id}`}
            className={cn('scroll-mt-20', section.id === current && 'border-primary')}>
            <div className="flex flex-wrap items-center gap-2">
              <SectionTitle id={`help-${section.id}`}>{title}</SectionTitle>
              {section.id === current && <Badge tone="primary">{t('help.youWereHere')}</Badge>}
              {section.adminOnly && <Badge>{t('help.forAdmins')}</Badge>}
            </div>
            <p className="text-muted mt-1">{t(`help.${section.id}.intro`)}</p>
            <ol className="mt-4 space-y-3">
              {Array.from({ length: section.steps }, (_, index) => (
                <li key={index} className="flex gap-3">
                  <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-tint text-xs font-bold text-primary">{index + 1}</span>
                  <span className="text-ink">{t(`help.${section.id}.step${index + 1}`, { points: VOTING_POINTS_TOTAL })}</span>
                </li>
              ))}
            </ol>
            {section.to && (
              <TextLink to={section.to} className="mt-4 inline-flex items-center gap-1 text-sm">
                {t('help.openPage', { page: title })} <ArrowRight />
              </TextLink>
            )}
          </Card>
        );
      })}
    </div>
  );
}
