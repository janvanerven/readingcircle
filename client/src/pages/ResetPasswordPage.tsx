import { useState, useRef, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { PASSWORD_REQUIREMENTS } from '@readingcircle/shared';
import { useTranslation } from 'react-i18next';
import { LanguageToggle } from '@/components/LanguageToggle';
import { Alert, AppIcon, Button, Card, Input, Label, PageTitle, SectionTitle, TextLink } from '@/components/ui';

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    return () => { if (timeoutRef.current) clearTimeout(timeoutRef.current); };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError(t('auth.passwordsDoNotMatch'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({ error: 'Something went wrong' }));
        throw new Error(data.error || 'Something went wrong');
      }
      setSuccess(true);
      timeoutRef.current = setTimeout(() => navigate('/login'), 3000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-canvas p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <AppIcon className="size-14 mx-auto mb-3" />
          <PageTitle>{t('auth.readingCircle')}</PageTitle>
        </div>

        <Card className="p-6 sm:p-8 space-y-6">
          <SectionTitle className="text-center">{t('auth.reset.setNewPassword')}</SectionTitle>

          {success ? (
            <div className="space-y-4">
              <Alert tone="success" className="text-center">
                {t('auth.reset.successMessage')}
              </Alert>
              <TextLink to="/login" className="block text-center text-sm">
                {t('auth.reset.goToLogin')}
              </TextLink>
            </div>
          ) : (
            <>
              <p className="text-xs text-muted text-center">{PASSWORD_REQUIREMENTS.description}</p>

              {error && <Alert>{error}</Alert>}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="reset-password">{t('auth.reset.newPassword')}</Label>
                  <Input
                    id="reset-password"
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                    minLength={8}
                  />
                </div>
                <div>
                  <Label htmlFor="reset-confirm-password">{t('auth.reset.confirmPassword')}</Label>
                  <Input
                    id="reset-confirm-password"
                    type="password"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    required
                    minLength={8}
                  />
                </div>
                <Button variant="primary"
                  type="submit"
                  disabled={submitting}
                  className="w-full"
                >
                  {submitting ? t('auth.reset.resetting') : t('auth.reset.resetPassword')}
                </Button>
              </form>

              <TextLink to="/login" className="block text-center text-sm">
                {t('auth.forgot.backToLogin')}
              </TextLink>
            </>
          )}
        </Card>

        <div className="text-center mt-4">
          <LanguageToggle />
        </div>
      </div>
    </div>
  );
}
