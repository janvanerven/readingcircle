import { avatarUrl } from '@readingcircle/shared';
import { useAvatars } from '@/lib/avatars';
import { cn } from '@/lib/utils';

const sizes = {
  sm: 'size-6 text-2xs',
  md: 'size-9 text-sm',
  lg: 'size-20 text-2xl',
};

interface AvatarProps {
  userId: string;
  username: string;
  size?: keyof typeof sizes;
  className?: string;
}

/** A member's picture, or their initial. Decoration: the name always stands beside it. */
export function Avatar({ userId, username, size = 'md', className }: AvatarProps) {
  const id = useAvatars().avatars[userId];
  const shape = cn('shrink-0 rounded-full', sizes[size], className);
  if (id) return <img src={avatarUrl(id)} alt="" className={cn('object-cover', shape)} />;
  return (
    <span aria-hidden="true" className={cn('grid place-items-center bg-tint font-heading font-bold text-primary', shape)}>
      {[...username][0]?.toUpperCase()}
    </span>
  );
}
