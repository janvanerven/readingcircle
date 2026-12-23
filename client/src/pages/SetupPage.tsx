import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import { PASSWORD_REQUIREMENTS } from '@readingcircle/shared';
import { useTranslation } from 'react-i18next';
import { Alert, AppIcon, Button, Card, Input, Label, PageTitle } from '@/components/ui';

export function SetupPage() {
  const { t } = useTranslation();
  const { user, updateUser } = useAuth();
  const [username, setUsername] = useState(user?.username || '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError(t('auth.passwordsDoNotMatch'));
      return;
    }

    setLoading(true);
    try {
      const data = await api<{ accessToken: string; user: typeof user }>('/auth/setup', {
        method: 'POST',
        body: JSON.stringify({ username, password, email }),
      });
      updateUser(data.user!, data.accessToken);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <AppIcon className="size-14 mx-auto mb-4" />
          <PageTitle>{t('auth.setup.title')}</PageTitle>
          <p className="text-muted mt-2">{t('auth.setup.subtitle')}</p>
        </div>

        <Card as="form" onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-5">
          {error && (
            <Alert>
              {error}
            </Alert>
          )}

          <div>
            <Label htmlFor="username">
              {t('auth.username')}
            </Label>
            <Input
              id="username"
              type="text"
              value={username}
              onChange={e => setUsername(e.target.value)}
              required
            />
          </div>

          <div>
            <Label htmlFor="email">
              {t('auth.emailAddress')}
            </Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              placeholder="your@email.com"
            />
          </div>

          <div>
            <Label htmlFor="password">
              {t('auth.setup.newPassword')}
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
            disabled={loading}
            className="w-full"
          >
            {loading ? t('auth.setup.saving') : t('auth.setup.completeSetup')}
          </Button>
        </Card>
      </div>
    </div>
  );
}
