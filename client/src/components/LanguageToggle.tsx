import { useTranslation } from 'react-i18next';
import { Globe } from 'lucide-react';
import { Button } from '@/components/ui';

export function LanguageToggle() {
  const { i18n } = useTranslation();

  const toggle = () => {
    const next = i18n.language === 'nl' ? 'en' : 'nl';
    i18n.changeLanguage(next);
    localStorage.setItem('locale', next);
  };

  return (
    <Button
      variant="quiet"
      onClick={toggle}
      className="text-muted"
      title={i18n.language === 'nl' ? 'Switch to English' : 'Schakel naar Nederlands'}
    >
      <Globe />
      {i18n.language === 'nl' ? 'English' : 'Nederlands'}
    </Button>
  );
}
