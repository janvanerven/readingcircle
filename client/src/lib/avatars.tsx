import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AvatarsResponse } from '@readingcircle/shared';
import { api } from './api';
import { useAuth } from './auth';

interface AvatarsContextType {
  avatars: AvatarsResponse;
  /** Fetches the pictures again, after a member changed theirs. */
  reload: () => Promise<void>;
}

const AvatarsContext = createContext<AvatarsContextType>({ avatars: {}, reload: async () => {} });

/** Knows who has a profile picture, for every Avatar on the page. */
export function AvatarsProvider({ children }: { children: ReactNode }) {
  const userId = useAuth().user?.id;
  const [avatars, setAvatars] = useState<AvatarsResponse>({});

  const reload = useCallback(async () => {
    try {
      setAvatars(await api<AvatarsResponse>('/users/avatars'));
    } catch {
      // Initials do as well
    }
  }, []);

  useEffect(() => {
    if (userId) void reload();
  }, [userId, reload]);

  return <AvatarsContext.Provider value={{ avatars, reload }}>{children}</AvatarsContext.Provider>;
}

export const useAvatars = () => useContext(AvatarsContext);
