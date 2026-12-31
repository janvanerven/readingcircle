import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ArrowLeft, Shield, Calendar, BookOpen } from 'lucide-react';
import { formatDate } from '@/lib/utils';
import type { MemberProfileResponse } from '@readingcircle/shared';
import { useTranslation } from 'react-i18next';
import { Avatar } from '@/components/Avatar';
import { Alert, Card, Loading, PageTitle, SectionTitle, TextLink } from '@/components/ui';

export function MemberProfilePage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [profile, setProfile] = useState<MemberProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    api<MemberProfileResponse>(`/users/${id}/profile`)
      .then(data => { if (!cancelled) setProfile(data); })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id]);

  if (loading) return <Loading>{t('common.loading')}</Loading>;
  if (error) return <Alert>{t('common.loadError')}</Alert>;
  if (!profile) return <div className="text-muted">{t('memberProfile.memberNotFound')}</div>;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <TextLink to="/members" className="inline-flex items-center gap-1 text-sm">
        <ArrowLeft /> {t('memberProfile.backToMembers')}
      </TextLink>

      <Card>
        <div className="flex items-start gap-4">
          <Avatar userId={profile.id} username={profile.username} size="lg" />
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <PageTitle>{profile.username}</PageTitle>
              {profile.isAdmin && (
                <span title={t('common.admin')}><Shield className="text-primary" /></span>
              )}
              {profile.id === user?.id && (
                <span className="text-xs text-muted">{t('common.you')}</span>
              )}
            </div>
            <p className="text-sm text-muted mt-1">{t('memberProfile.memberSince', { date: formatDate(profile.createdAt) })}</p>

            <div className="flex items-center gap-6 mt-4">
              <div className="flex items-center gap-2 text-sm text-muted">
                <Calendar />
                <span>{t('memberProfile.hosted', { count: profile.hostCount })}</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-muted">
                <BookOpen />
                <span>{t('memberProfile.booksRead', { count: profile.readBooks.length })}</span>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {profile.readBooks.length > 0 && (
        <Card className="space-y-4">
          <SectionTitle>{t('memberProfile.booksReadTitle')}</SectionTitle>
          <div className="divide-y divide-line">
            {profile.readBooks.map(book => (
              <Link
                key={book.id}
                to={`/books/${book.id}`}
                className="flex items-center gap-3 py-3 hover:bg-tint -mx-2 px-2 rounded-control transition-colors"
              >
                <BookOpen className="text-primary" />
                <div>
                  <span className="text-sm font-bold text-ink">{book.title}</span>
                  <span className="text-sm text-muted ml-2">{t('common.by')} {book.author}</span>
                </div>
              </Link>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
