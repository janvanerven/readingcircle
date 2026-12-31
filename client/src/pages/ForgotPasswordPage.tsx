import { useEffect, useState } from 'react';
import { ArrowLeft, Mail } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LanguageToggle } from '@/components/LanguageToggle';
import { Alert, AppIcon, Button, Card, Input, Label, MailNote, PageTitle, SectionTitle, TextLink } from '@/components/ui';

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  // Unknown until the server answers; the form shows meanwhile, as it does if the question fails
  const [emailEnabled, setEmailEnabled] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/config')
      .then(res => (res.ok ? res.json() : null))
      .then(config => { if (!cancelled && config?.emailEnabled === false) setEmailEnabled(false); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Something went wrong');
      }
      setSubmitted(true);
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
          <SectionTitle className="text-center">{t('auth.forgot.resetPassword')}</SectionTitle>

          {!emailEnabled ? (
            <div className="space-y-4">
              <p className="text-sm text-ink text-center">{t('auth.forgot.noEmail')}</p>
              <TextLink to="/login" className="flex items-center gap-1 text-sm justify-center">
                <ArrowLeft /> {t('auth.forgot.backToLogin')}
              </TextLink>
            </div>
          ) : submitted ? (
            <div className="space-y-4">
              <Alert tone="success" icon={false}>
                <Mail className="mt-0.5" />
                <span>{t('auth.forgot.emailSent')}</span>
              </Alert>
              <TextLink to="/login" className="block text-center text-sm">
                {t('auth.forgot.backToLogin')}
              </TextLink>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted text-center">
                {t('auth.forgot.enterEmailDesc')}
              </p>

              {error && <Alert>{error}</Alert>}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <Label htmlFor="forgot-email">{t('auth.emailAddress')}</Label>
                  <Input
                    id="forgot-email"
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                    placeholder="your@email.com"
                  />
                </div>
                <MailNote sends>{t('mail.resetLink')}</MailNote>
                <Button variant="primary"
                  type="submit"
                  busy={submitting}
                  className="w-full"
                >
                  {submitting ? t('auth.forgot.sending') : t('auth.forgot.sendResetLink')}
                </Button>
              </form>

              <TextLink to="/login" className="flex items-center gap-1 text-sm justify-center">
                <ArrowLeft /> {t('auth.forgot.backToLogin')}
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
