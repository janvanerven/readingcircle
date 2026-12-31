import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, Trash2, Upload } from 'lucide-react';
import { Avatar } from '@/components/Avatar';
import { Alert, Button, Card, SectionTitle, buttonVariants, focusWithinRing, useConfirm } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useAvatars } from '@/lib/avatars';
import { cn } from '@/lib/utils';

const SIZE = 256;

/** Cuts a square out of the picture. A new drawing carries none of the photo's hidden data, such as where it was taken. */
function cutSquare(picture: ImageBitmap, position: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const side = Math.min(picture.width, picture.height);
  const context = canvas.getContext('2d')!;
  // JPEG knows no transparency; without this it would turn black
  context.fillStyle = '#fff';
  context.fillRect(0, 0, SIZE, SIZE);
  context.drawImage(picture, (picture.width - side) * position / 100, (picture.height - side) * position / 100, side, side, 0, 0, SIZE, SIZE);
  return canvas;
}

/** The member's own picture: choose one, move it into place, and use it or not. */
export function AvatarCard() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { avatars, reload } = useAvatars();
  const [ask, dialog] = useConfirm();
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  const [position, setPosition] = useState(50);
  const [preview, setPreview] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (picture) setPreview(cutSquare(picture, position).toDataURL('image/jpeg', 0.85));
  }, [picture, position]);

  if (!user) return null;

  const choose = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setSaved(false);
    try {
      const bitmap = await createImageBitmap(file);
      // In an upright photo the face is usually above the middle
      setPosition(bitmap.height > bitmap.width ? 25 : 50);
      setPicture(bitmap);
    } catch {
      setError(t('avatar.unreadable'));
    }
  };

  const save = async () => {
    if (!picture) return;
    setSaving(true);
    setError('');
    try {
      const blob = await new Promise<Blob | null>(resolve => cutSquare(picture, position).toBlob(resolve, 'image/jpeg', 0.85));
      await api('/users/me/avatar', { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
      await reload();
      setPicture(null);
      setSaved(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('common.actionFailed'));
    } finally {
      setSaving(false);
    }
  };

  const remove = () => ask({
    title: t('avatar.removeTitle'),
    body: <p>{t('avatar.removeMeans')}</p>,
    confirmLabel: t('avatar.remove'),
    keepLabel: t('avatar.keep'),
    danger: true,
    action: async () => {
      await api('/users/me/avatar', { method: 'DELETE' });
      await reload();
      setSaved(false);
    },
  });

  return (
    <Card className="space-y-4">
      <SectionTitle className="flex items-center gap-2"><Camera className="text-primary" /> {t('avatar.title')}</SectionTitle>
      {error && <Alert>{error}</Alert>}
      {saved && <Alert tone="success">{t('avatar.saved')}</Alert>}
      <div className="flex items-center gap-5">
        {picture
          ? <img src={preview} alt={t('avatar.preview')} className="size-20 shrink-0 rounded-full object-cover" />
          : <Avatar userId={user.id} username={user.username} size="lg" />}
        <div className="min-w-0 flex-1 space-y-3">
          {picture ? (
            <>
              {picture.width !== picture.height && (
                <label className="block text-sm text-ink">
                  {t('avatar.position')}
                  <input type="range" min={0} max={100} value={position} onChange={e => setPosition(Number(e.target.value))} className="mt-1 block w-full max-w-60 accent-primary" />
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" busy={saving} onClick={save}>{t('avatar.use')}</Button>
                <Button variant="quiet" disabled={saving} onClick={() => setPicture(null)}>{t('common.cancel')}</Button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">{t('avatar.intro')}</p>
              <div className="flex flex-wrap gap-2">
                <label className={cn(buttonVariants(), focusWithinRing)}>
                  <Upload /> {t(avatars[user.id] ? 'avatar.chooseOther' : 'avatar.choose')}
                  <input type="file" accept="image/*" onChange={choose} className="sr-only" />
                </label>
                {avatars[user.id] && <Button variant="quietDanger" onClick={remove}><Trash2 /> {t('avatar.remove')}</Button>}
              </div>
            </>
          )}
        </div>
      </div>
      {dialog}
    </Card>
  );
}
