import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '@/lib/api';
import { useAuth, type AuthUser } from '@/lib/auth';
import { PASSWORD_REQUIREMENTS } from '@readingcircle/shared';
import { useTranslation } from 'react-i18next';
import { LanguageToggle } from '@/components/LanguageToggle';
import { Alert, AppIcon, Button, Card, Input, Label, Loading, PageTitle } from '@/components/ui';

export function JoinPage() {
  const { t, i18n } = useTranslation();
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { updateUser } = useAuth();
  const [invitation, setInvitation] = useState<{ email: string; invitedByUsername: string } | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function validate() {
      try {
        const data = await api<{ email: string; invitedByUsername: string }>(`/auth/invitation/${token}`);
        if (!cancelled) setInvitation(data);
      } catch (err: unknown) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Invalid invitation');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    validate();
    return () => { cancelled = true; };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError(t('auth.passwordsDoNotMatch'));
      return;
    }

    setSubmitting(true);
    try {
      const data = await api<{ accessToken: string; user: AuthUser }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ token, username, password, locale: i18n.language.startsWith('nl') ? 'nl' : 'en' }),
      });
      updateUser(data.user, data.accessToken);
      navigate('/');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center">
        <Loading scene="unlock">{t('auth.join.validating')}</Loading>
      </div>
    );
  }

  if (!invitation) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center px-4">
        <div className="text-center">
          <AppIcon className="size-14 mx-auto mb-4" />
          <PageTitle className="mb-2">{t('auth.join.invalidInvitation')}</PageTitle>
          <p className="text-muted">{error || t('auth.join.invalidInvitationDesc')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <AppIcon className="size-14 mx-auto mb-4" />
          <PageTitle>{t('auth.join.title')}</PageTitle>
          <p className="text-muted mt-2">
            {t('auth.join.invitedBy', { name: invitation.invitedByUsername })}
          </p>
        </div>

        <Card as="form" onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-5">
          {error && (
            <Alert>
              {error}
            </Alert>
          )}

          <div>
            <Label>{t('auth.join.email')}</Label>
            <Input
              type="email"
              value={invitation.email}
              disabled
              className="bg-tint text-muted disabled:opacity-100"
            />
          </div>

          <div>
            <Label htmlFor="username">
              {t('auth.join.chooseUsername')}
            </Label>
            <Input
              id="username"
              type="text"
              value={username}
              onChange={e => setUsername(e.target.value)}
              required
              autoFocus
            />
          </div>

          <div>
            <Label htmlFor="password">
              {t('auth.password')}
            </Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
            />
            <p className="mt-1.5 text-xs text-muted">{PASSWORD_REQUIREMENTS.description}</p>
          </div>

          <div>
            <Label htmlFor="confirmPassword">
              {t('auth.confirmPassword')}
            </Label>
            <Input
              id="confirmPassword"
              type="password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          <Button variant="primary"
            type="submit"
            busy={submitting}
            className="w-full"
          >
            {submitting ? t('auth.join.creatingAccount') : t('auth.join.joinTheCircle')}
          </Button>
        </Card>

        <div className="text-center mt-4">
          <LanguageToggle />
        </div>
      </div>
    </div>
  );
}
