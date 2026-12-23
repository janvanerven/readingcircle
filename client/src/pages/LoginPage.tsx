import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { useTranslation } from 'react-i18next';
import { LanguageToggle } from '@/components/LanguageToggle';
import { Alert, Button, Card, Input, Label, PageTitle, SignInPortrait, TextLink } from '@/components/ui';

export function LoginPage() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(username, password);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <SignInPortrait className="mx-auto mb-5" />
          <PageTitle>{t('auth.readingCircle')}</PageTitle>
          <p className="text-muted mt-2">{t('auth.welcomeBack')}</p>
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
              autoFocus
              placeholder={t('auth.enterUsername')}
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
              placeholder={t('auth.enterPassword')}
            />
          </div>

          <Button variant="primary"
            type="submit"
            disabled={loading}
            className="w-full"
          >
            {loading ? t('auth.signingIn') : t('auth.signIn')}
          </Button>

          <div className="text-center">
            <TextLink to="/forgot-password" className="text-sm">
              {t('auth.forgotPassword')}
            </TextLink>
          </div>
        </Card>

        <div className="text-center mt-4">
          <LanguageToggle />
        </div>
      </div>
    </div>
  );
}
