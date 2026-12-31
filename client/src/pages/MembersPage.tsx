import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Users, Shield, Calendar, BookOpen } from 'lucide-react';
import type { MemberSummaryResponse } from '@readingcircle/shared';
import { useTranslation } from 'react-i18next';
import { Avatar } from '@/components/Avatar';
import { Alert, Card, Loading, PageTitle } from '@/components/ui';

export function MembersPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [members, setMembers] = useState<MemberSummaryResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<MemberSummaryResponse[]>('/users/profiles')
      .then(data => { if (!cancelled) setMembers(data); })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  if (loading) return <Loading>{t('common.loading')}</Loading>;
  if (error) return <Alert>{t('common.loadError')}</Alert>;

  return (
    <div className="space-y-6">
      <PageTitle className="flex items-center gap-3">
        <Users className="size-6" />
        {t('members.title')}
      </PageTitle>

      <Card className="p-0 divide-y divide-line overflow-hidden">
        {members.map(m => (
          <Link
            key={m.id}
            to={`/members/${m.id}`}
            className="flex items-center justify-between p-4 sm:px-5 hover:bg-tint transition-colors -outline-offset-2"
          >
            <div className="flex items-center gap-4">
              <Avatar userId={m.id} username={m.username} />
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-ink">{m.username}</span>
                  {m.isAdmin && (
                    <span title={t('common.admin')}><Shield className="text-primary" /></span>
                  )}
                  {m.id === user?.id && (
                    <span className="text-xs text-muted">{t('common.you')}</span>
                  )}
                </div>
                <div className="flex items-center gap-4 mt-1">
                  <span className="text-xs text-muted flex items-center gap-1">
                    <Calendar />
                    {t('members.hosted', { count: m.hostCount })}
                  </span>
                  <span className="text-xs text-muted flex items-center gap-1">
                    <BookOpen />
                    {t('members.booksRead', { count: m.readBookCount })}
                  </span>
                </div>
              </div>
            </div>
          </Link>
        ))}
      </Card>
    </div>
  );
}
