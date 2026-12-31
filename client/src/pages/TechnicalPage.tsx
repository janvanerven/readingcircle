import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Clock, LogOut, Mail, Send, SlidersHorizontal } from 'lucide-react';
import { REMINDER_DAYS, type TechnicalEmailSettings, type TechnicalGeneralSettings, type TechnicalStatusResponse } from '@readingcircle/shared';
import { LanguageToggle } from '@/components/LanguageToggle';
import {
  Alert, AppIcon, Badge, Button, Card, ChoiceGroup, Input, Label, Loading, PageTitle, SectionTitle, SignInScene, useConfirm,
} from '@/components/ui';
import { ApiError } from '@/lib/api';
import { formatDateTime } from '@/lib/utils';

/**
 * Calls to /api/technical. They run on the set-up session's cookie, not on a member's login, so
 * they stay clear of api(), which would try to renew that login.
 */
async function technical<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api/technical${path}`, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || 'Request failed', data.code);
  return data as T;
}

/** The Technical Admin's page: settings of the installation, behind a backup code from the server. */
export function TechnicalPage() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<TechnicalStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [expired, setExpired] = useState(false);
  const [mailSaved, setMailSaved] = useState(false);

  const load = useCallback(async () => {
    try {
      setStatus(await technical<TechnicalStatusResponse>('/'));
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const expiresAt = status?.sessionExpiresAt;
  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setTimeout(() => { setStatus(null); setExpired(true); }, Date.parse(expiresAt) - Date.now());
    return () => window.clearTimeout(timer);
  }, [expiresAt]);

  if (loading) {
    return <div className="grid min-h-screen place-items-center bg-canvas"><Loading scene="unlock">{t('common.loading')}</Loading></div>;
  }
  if (!status) return <CodeForm expired={expired} onSignedIn={() => { setExpired(false); return load(); }} />;

  const signOut = async () => {
    await technical('/logout', 'POST').catch(() => {});
    setStatus(null);
  };

  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-4xl items-center gap-3 px-4 sm:px-6">
          <AppIcon />
          <span className="font-heading text-lg font-bold text-ink">{t('technical.title')}</span>
          <span className="ml-auto flex items-center gap-1">
            <LanguageToggle />
            <Button variant="quiet" onClick={signOut}><LogOut /> {t('technical.signOut')}</Button>
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
        <div>
          <PageTitle>{t('technical.heading')}</PageTitle>
          <p className="mt-1 text-muted">{t('technical.intro')}</p>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
            <Clock className="size-4" />
            {t('technical.until', { time: formatDateTime(status.sessionExpiresAt) })}{' '}
            {status.previousSignIn
              ? t('technical.lastUsed', { date: formatDateTime(status.previousSignIn.at), ip: status.previousSignIn.ip })
              : t('technical.firstUse')}
          </p>
        </div>
        {mailSaved && <Alert tone="success">{t(status.email.source === 'none' ? 'technical.mailOffNow' : 'technical.mailSaved')}</Alert>}
        <EmailCard key={JSON.stringify(status.email)} email={status.email} onSaved={next => { setStatus(next); setMailSaved(true); }} />
        <GeneralCard general={status.general} canSend={status.email.source !== 'none'} onSaved={setStatus} />
        <p className="text-sm"><Link to="/" className="font-bold text-primary hover:underline">{t('technical.toApp')}</Link></p>
      </main>
    </div>
  );
}

function CodeForm({ expired, onSignedIn }: { expired: boolean; onSignedIn: () => Promise<void> }) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await technical('/login', 'POST', { code });
      await onSignedIn();
    } catch (err: unknown) {
      const known = err instanceof ApiError && { WRONG_CODE: t('technical.wrongCode'), LOCKED: t('technical.locked') }[err.code ?? ''];
      setError(known || (err instanceof Error ? err.message : t('common.actionFailed')));
      setBusy(false);
    }
  };

  return (
    <SignInScene corner={<LanguageToggle />}>
      <div className="mb-6 text-center">
        <PageTitle>{t('technical.title')}</PageTitle>
        <p className="mt-2 text-muted">{t('technical.codeIntro')}</p>
      </div>
      <Card as="form" onSubmit={submit} className="space-y-5 p-6 text-left sm:p-8">
        {expired && !error && <Alert tone="info">{t('technical.expired')}</Alert>}
        {error && <Alert>{error}</Alert>}
        <ol className="list-decimal space-y-2 pl-5 text-sm text-ink">
          <li>{t('technical.step1')}<code className="mt-1 block rounded-control bg-tint px-2 py-1 text-xs break-all">docker exec readingcircle backup-code</code></li>
          <li>{t('technical.step2')}</li>
        </ol>
        <div>
          <Label htmlFor="backup-code">{t('technical.code')}</Label>
          <Input id="backup-code" value={code} onChange={e => setCode(e.target.value)} required autoFocus autoComplete="one-time-code"
            autoCapitalize="characters" spellCheck={false} placeholder="XXXX-XXXX-XXXX" className="font-mono tracking-wider uppercase" />
        </div>
        <Button variant="primary" type="submit" busy={busy} className="w-full">{t('technical.open')}</Button>
        <p className="text-center text-sm"><Link to="/login" className="font-bold text-primary hover:underline">{t('auth.forgot.backToLogin')}</Link></p>
      </Card>
    </SignInScene>
  );
}

function EmailCard({ email, onSaved }: { email: TechnicalEmailSettings; onSaved: (status: TechnicalStatusResponse) => void }) {
  const { t } = useTranslation();
  const [ask, dialog] = useConfirm();
  const [host, setHost] = useState(email.host);
  const [port, setPort] = useState(String(email.port));
  const [secure, setSecure] = useState(email.secure);
  const [user, setUser] = useState(email.user);
  const [password, setPassword] = useState('');
  const [from, setFrom] = useState(email.from);
  const [testTo, setTestTo] = useState('');
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);

  // A stored password belongs to one server and account; for another one it has to be typed again
  const keepsPassword = email.hasPassword && host.trim() === email.host && user.trim() === email.user;
  const changed = host !== email.host || port !== String(email.port) || secure !== email.secure || user !== email.user || from !== email.from || password !== '';

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    ask({
      title: t('technical.saveMailTitle'),
      body: <p>{t('technical.saveMailMeans', { host })}</p>,
      confirmLabel: t('technical.saveMail'),
      keepLabel: t('technical.keepSettings'),
      action: async () => onSaved(await technical('/email', 'PUT', { host, port: Number(port), secure, user, from, ...(password && { password }) })),
    });
  };

  const forget = () => ask({
    title: t(email.environmentAvailable ? 'technical.useEnvironmentTitle' : 'technical.stopMailTitle'),
    body: <p>{t(email.environmentAvailable ? 'technical.useEnvironmentMeans' : 'technical.stopMailMeans')}</p>,
    confirmLabel: t(email.environmentAvailable ? 'technical.useEnvironment' : 'technical.stopMail'),
    keepLabel: t('technical.keepSettings'),
    danger: true,
    action: async () => onSaved(await technical('/email', 'DELETE')),
  });

  const sendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setTesting(true);
    setTest(null);
    try {
      await technical('/email/test', 'POST', { to: testTo });
      setTest({ ok: true, text: t('technical.testSent', { email: testTo }) });
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : '';
      setTest({ ok: false, text: err instanceof ApiError && err.code === 'MAIL_FAILED' ? t('technical.testFailed', { reason }) : reason });
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <SectionTitle className="flex items-center gap-2"><Mail className="text-primary" /> {t('technical.mail')}</SectionTitle>
          <Badge tone={email.source === 'none' ? 'attention' : 'primary'}>{t(`technical.source.${email.source}`)}</Badge>
        </div>
        <p className="mt-1 text-sm text-muted">{t('technical.mailIntro')}</p>
      </div>
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <div>
            <Label htmlFor="smtp-host">{t('technical.host')}</Label>
            <Input id="smtp-host" value={host} onChange={e => setHost(e.target.value)} required placeholder="smtp.example.com" spellCheck={false} />
          </div>
          <div>
            <Label htmlFor="smtp-port">{t('technical.port')}</Label>
            <Input id="smtp-port" type="number" min={1} max={65535} value={port} onChange={e => setPort(e.target.value)} required />
          </div>
        </div>
        <div>
          <ChoiceGroup legend={t('technical.security')} name="smtp-secure" value={secure ? 'tls' : 'starttls'}
            onChange={choice => {
              setSecure(choice === 'tls');
              if (choice === 'tls' && port === '587') setPort('465');
              if (choice === 'starttls' && port === '465') setPort('587');
            }}
            choices={[{ value: 'starttls', label: t('technical.starttls') }, { value: 'tls', label: t('technical.tls') }]} />
          <p className="mt-1.5 text-xs text-muted">{t('technical.securityHint')}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="smtp-user">{t('auth.username')}</Label>
            <Input id="smtp-user" value={user} onChange={e => setUser(e.target.value)} autoComplete="off" spellCheck={false} />
          </div>
          <div>
            <Label htmlFor="smtp-password">{t('auth.password')}</Label>
            <Input id="smtp-password" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password"
              placeholder={keepsPassword ? t('technical.passwordKept') : ''} />
            {email.hasPassword && !keepsPassword && user.trim() && <p className="mt-1.5 text-xs text-muted">{t('technical.passwordAgain')}</p>}
          </div>
        </div>
        <div>
          <Label htmlFor="smtp-from">{t('technical.from')}</Label>
          <Input id="smtp-from" value={from} onChange={e => setFrom(e.target.value)} required placeholder="Reading Circle <circle@example.com>" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" type="submit" disabled={!changed && email.source === 'app'}>{t('technical.saveMail')}</Button>
          {email.source === 'app' && (
            <Button variant="quietDanger" onClick={forget}>{t(email.environmentAvailable ? 'technical.useEnvironment' : 'technical.stopMail')}</Button>
          )}
        </div>
      </form>

      {email.source !== 'none' && (
        <form onSubmit={sendTest} className="space-y-3 border-t border-line pt-5">
          <Label htmlFor="test-to">{t('technical.testLabel')}</Label>
          <div className="flex flex-wrap gap-2">
            <Input id="test-to" type="email" required value={testTo} onChange={e => setTestTo(e.target.value)} className="w-auto min-w-0 flex-1 basis-60" />
            <Button type="submit" busy={testing} disabled={changed}><Send /> {t('technical.testSend')}</Button>
          </div>
          {changed && <p className="text-xs text-muted">{t('technical.testSaveFirst')}</p>}
          {test && <Alert tone={test.ok ? 'success' : 'error'}>{test.text}</Alert>}
        </form>
      )}
      {dialog}
    </Card>
  );
}

function GeneralCard({ general, canSend, onSaved }: {
  general: TechnicalGeneralSettings; canSend: boolean; onSaved: (status: TechnicalStatusResponse) => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ ...general, reminderDays: String(general.reminderDays) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const change = (part: Partial<typeof form>) => { setSaved(false); setForm({ ...form, ...part }); };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const status = await technical<TechnicalStatusResponse>('/general', 'PUT', { ...form, reminderDays: Number(form.reminderDays) });
      setForm({ ...status.general, reminderDays: String(status.general.reminderDays) });
      onSaved(status);
      setSaved(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('common.actionFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card as="form" onSubmit={save} className="space-y-4">
      <SectionTitle className="flex items-center gap-2"><SlidersHorizontal className="text-primary" /> {t('technical.general')}</SectionTitle>
      {error && <Alert>{error}</Alert>}
      {saved && <Alert tone="success">{t('technical.saved')}</Alert>}
      <div>
        <ChoiceGroup legend={t('technical.reminders')} name="reminders" value={form.remindersEnabled ? 'on' : 'off'}
          onChange={choice => change({ remindersEnabled: choice === 'on' })}
          choices={[{ value: 'on', label: t('technical.remindersOn') }, { value: 'off', label: t('technical.remindersOff') }]} />
        <p className="mt-1.5 text-xs text-muted">{t(canSend ? 'technical.remindersHint' : 'technical.remindersNeedMail')}</p>
      </div>
      {form.remindersEnabled && (
        <div>
          <Label htmlFor="reminder-days">{t('technical.reminderDays')}</Label>
          <Input id="reminder-days" type="number" min={REMINDER_DAYS.min} max={REMINDER_DAYS.max} required value={form.reminderDays}
            onChange={e => change({ reminderDays: e.target.value })} className="w-28" />
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="app-url">{t('technical.appUrl')}</Label>
          <Input id="app-url" type="url" required value={form.appUrl} onChange={e => change({ appUrl: e.target.value })} />
          <p className="mt-1.5 text-xs text-muted">{t('technical.appUrlHint')}</p>
        </div>
        <div>
          <Label htmlFor="time-zone">{t('technical.timeZone')}</Label>
          <Input id="time-zone" required value={form.timeZone} onChange={e => change({ timeZone: e.target.value })} list="time-zones" />
          <datalist id="time-zones">{Intl.supportedValuesOf?.('timeZone').map(zone => <option key={zone} value={zone} />)}</datalist>
          <p className="mt-1.5 text-xs text-muted">{t('technical.timeZoneHint')}</p>
        </div>
      </div>
      <Button variant="primary" type="submit" busy={busy}>{t('technical.saveGeneral')}</Button>
    </Card>
  );
}
