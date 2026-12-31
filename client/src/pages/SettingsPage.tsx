import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth, type AuthUser } from '@/lib/auth';
import { api } from '@/lib/api';
import { Settings, User, Lock, Globe, Mail, SunMoon, Sun, Moon, Monitor } from 'lucide-react';
import { PASSWORD_REQUIREMENTS, USERNAME_REQUIREMENTS } from '@readingcircle/shared';
import { getDensity, getThemeChoice, setDensity, setThemeChoice, type Density, type ThemeChoice } from '@/lib/theme';
import { AvatarCard } from './settings/AvatarCard';
import { Alert, Button, Card, ChoiceGroup, Input, Label, PageTitle, SectionTitle, Select } from '@/components/ui';

export function SettingsPage() {
  const { user, updateUser } = useAuth();
  const { t, i18n } = useTranslation();

  // Username change
  const [newUsername, setNewUsername] = useState('');
  const [usernamePassword, setUsernamePassword] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const [usernameSuccess, setUsernameSuccess] = useState('');
  const [usernameSubmitting, setUsernameSubmitting] = useState(false);

  // Email change
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [emailError, setEmailError] = useState('');
  const [emailSuccess, setEmailSuccess] = useState('');
  const [emailSubmitting, setEmailSubmitting] = useState(false);

  // Password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [passwordSubmitting, setPasswordSubmitting] = useState(false);

  // Language
  const [languageSaving, setLanguageSaving] = useState(false);

  // Appearance: kept on this device, not on the account
  const [themeChoice, setThemeChoiceState] = useState<ThemeChoice>(getThemeChoice);
  const [density, setDensityState] = useState<Density>(getDensity);

  const handleUsernameChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setUsernameError('');
    setUsernameSuccess('');

    const trimmed = newUsername.trim();

    if (trimmed.toLowerCase() === user?.username.toLowerCase()) {
      setUsernameError(t('settings.usernameSameAsCurrent'));
      return;
    }

    if (!USERNAME_REQUIREMENTS.pattern.test(trimmed)) {
      setUsernameError(t('settings.usernameInvalid'));
      return;
    }

    setUsernameSubmitting(true);
    try {
      const data = await api<{ accessToken: string; user: AuthUser }>('/auth/username', {
        method: 'PATCH',
        body: JSON.stringify({ newUsername: trimmed, currentPassword: usernamePassword }),
      });
      updateUser(data.user, data.accessToken);
      setUsernameSuccess(t('settings.usernameUpdated'));
      setNewUsername('');
      setUsernamePassword('');
    } catch (err: unknown) {
      setUsernameError(err instanceof Error ? err.message : 'Failed to update username');
    } finally {
      setUsernameSubmitting(false);
    }
  };

  const handleEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError('');
    setEmailSuccess('');
    setEmailSubmitting(true);
    try {
      const data = await api<{ user: AuthUser }>('/auth/email', {
        method: 'PATCH',
        body: JSON.stringify({ newEmail: newEmail.trim(), currentPassword: emailPassword }),
      });
      updateUser(data.user);
      setEmailSuccess(t('settings.emailUpdated'));
      setNewEmail('');
      setEmailPassword('');
    } catch (err: unknown) {
      setEmailError(err instanceof Error ? err.message : 'Failed to update email address');
    } finally {
      setEmailSubmitting(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (newPassword !== confirmPassword) {
      setPasswordError(t('auth.passwordsDoNotMatch'));
      return;
    }

    setPasswordSubmitting(true);
    try {
      await api('/auth/password', {
        method: 'PATCH',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setPasswordSuccess(t('settings.passwordUpdated'));
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: unknown) {
      setPasswordError(err instanceof Error ? err.message : 'Failed to update password');
    } finally {
      setPasswordSubmitting(false);
    }
  };

  const handleLanguageChange = async (newLocale: string) => {
    setLanguageSaving(true);
    try {
      await api('/auth/locale', {
        method: 'PATCH',
        body: JSON.stringify({ locale: newLocale }),
      });
      i18n.changeLanguage(newLocale);
      localStorage.setItem('locale', newLocale);
    } catch {
      // ignore
    } finally {
      setLanguageSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageTitle className="flex items-center gap-3">
        <Settings className="size-6" />
        {t('settings.title')}
      </PageTitle>

      <div className="gap-6 lg:columns-2 *:mb-6 *:break-inside-avoid">
      <AvatarCard />

      {/* Change Username */}
      <Card className="space-y-4">
        <SectionTitle className="flex items-center gap-2">
          <User className="text-primary" />
          {t('settings.changeUsername')}
        </SectionTitle>
        <p className="text-sm text-muted">{t('settings.currentUsername')} <strong className="text-ink">{user?.username}</strong></p>
        <p className="text-xs text-muted">{t('settings.usernameInvalid')}</p>

        {usernameError && <Alert>{usernameError}</Alert>}
        {usernameSuccess && <Alert tone="success">{usernameSuccess}</Alert>}

        <form onSubmit={handleUsernameChange} className="space-y-3">
          <div>
            <Label htmlFor="settings-new-username">{t('settings.newUsername')}</Label>
            <Input
              id="settings-new-username"
              type="text"
              value={newUsername}
              onChange={e => setNewUsername(e.target.value)}
              required
              minLength={2}
              maxLength={30}
            />
          </div>
          <div>
            <Label htmlFor="settings-username-password">{t('settings.currentPassword')}</Label>
            <Input
              id="settings-username-password"
              type="password"
              value={usernamePassword}
              onChange={e => setUsernamePassword(e.target.value)}
              required
            />
          </div>
          <Button variant="primary"
            type="submit"
            busy={usernameSubmitting}
          >
            {usernameSubmitting ? t('settings.updating') : t('settings.updateUsername')}
          </Button>
        </form>
      </Card>

      {/* Change Email */}
      <Card className="space-y-4">
        <SectionTitle className="flex items-center gap-2">
          <Mail className="text-primary" />
          {t('settings.changeEmail')}
        </SectionTitle>
        <p className="text-sm text-muted">{t('settings.currentEmail')} <strong className="text-ink">{user?.email || t('settings.noEmail')}</strong></p>

        {emailError && <Alert>{emailError}</Alert>}
        {emailSuccess && <Alert tone="success">{emailSuccess}</Alert>}

        <form onSubmit={handleEmailChange} className="space-y-3">
          <div>
            <Label htmlFor="settings-new-email">{t('settings.newEmail')}</Label>
            <Input
              id="settings-new-email"
              type="email"
              value={newEmail}
              onChange={e => setNewEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>
          <div>
            <Label htmlFor="settings-email-password">{t('settings.currentPassword')}</Label>
            <Input
              id="settings-email-password"
              type="password"
              value={emailPassword}
              onChange={e => setEmailPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </div>
          <Button variant="primary"
            type="submit"
            busy={emailSubmitting}
          >
            {emailSubmitting ? t('settings.updating') : t('settings.updateEmail')}
          </Button>
        </form>
      </Card>

      {/* Change Password */}
      <Card className="space-y-4">
        <SectionTitle className="flex items-center gap-2">
          <Lock className="text-primary" />
          {t('settings.changePassword')}
        </SectionTitle>
        <p className="text-xs text-muted">{PASSWORD_REQUIREMENTS.description}</p>

        {passwordError && <Alert>{passwordError}</Alert>}
        {passwordSuccess && <Alert tone="success">{passwordSuccess}</Alert>}

        <form onSubmit={handlePasswordChange} className="space-y-3">
          <div>
            <Label htmlFor="settings-current-password">{t('settings.currentPassword')}</Label>
            <Input
              id="settings-current-password"
              type="password"
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="settings-new-password">{t('settings.newPassword')}</Label>
            <Input
              id="settings-new-password"
              type="password"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              required
              minLength={8}
            />
          </div>
          <div>
            <Label htmlFor="settings-confirm-password">{t('settings.confirmNewPassword')}</Label>
            <Input
              id="settings-confirm-password"
              type="password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              required
              minLength={8}
            />
          </div>
          <Button variant="primary"
            type="submit"
            busy={passwordSubmitting}
          >
            {passwordSubmitting ? t('settings.updating') : t('settings.updatePassword')}
          </Button>
        </form>
      </Card>

      {/* Language */}
      <Card className="space-y-4">
        <SectionTitle className="flex items-center gap-2">
          <Globe className="text-primary" />
          {t('settings.language')}
        </SectionTitle>
        <div>
          <Label htmlFor="settings-language">{t('settings.languageLabel')}</Label>
          <Select
            id="settings-language"
            value={i18n.language}
            onChange={e => handleLanguageChange(e.target.value)}
            disabled={languageSaving}
          >
            <option value="en">{t('settings.english')}</option>
            <option value="nl">{t('settings.dutch')}</option>
          </Select>
        </div>
      </Card>

      {/* Appearance */}
      <Card className="space-y-4">
        <SectionTitle className="flex items-center gap-2">
          <SunMoon className="text-primary" />
          {t('settings.appearance')}
        </SectionTitle>
        <p className="text-sm text-muted">{t('settings.appearanceNote')}</p>
        <ChoiceGroup
          legend={t('settings.theme')}
          name="settings-theme"
          value={themeChoice}
          onChange={choice => { setThemeChoice(choice); setThemeChoiceState(choice); }}
          choices={[
            { value: 'system', label: t('settings.themeSystem'), icon: Monitor },
            { value: 'light', label: t('settings.themeLight'), icon: Sun },
            { value: 'dark', label: t('settings.themeDark'), icon: Moon },
          ]}
        />
        <div>
          <ChoiceGroup
            legend={t('settings.density')}
            name="settings-density"
            value={density}
            onChange={choice => { setDensity(choice); setDensityState(choice); }}
            choices={[
              { value: 'compact', label: t('settings.densityCompact') },
              { value: 'roomy', label: t('settings.densityRoomy') },
            ]}
          />
          <p className="text-xs text-muted mt-1.5">{t('settings.densityNote')}</p>
        </div>
      </Card>
      </div>
    </div>
  );
}
