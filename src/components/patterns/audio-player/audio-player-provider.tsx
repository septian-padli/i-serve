'use client';

import * as React from 'react';

interface RegisteredPlayer {
  id: string;
  scope: string;
  pause: () => void;
}

export interface AudioPlayerCoordinator {
  register: (entry: RegisteredPlayer) => () => void;
  notifyPlay: (activeId: string, scope: string) => void;
}

/**
 * Creates a lightweight single-active-playback coordinator scoped by string key.
 * Players in the same scope automatically pause competing instances when one plays.
 */
export function createAudioPlayerCoordinator(): AudioPlayerCoordinator {
  const players = new Map<string, RegisteredPlayer>();

  return {
    register(entry) {
      players.set(entry.id, entry);
      return () => {
        const current = players.get(entry.id);
        if (current === entry) {
          players.delete(entry.id);
        }
      };
    },
    notifyPlay(activeId, scope) {
      for (const entry of players.values()) {
        if (entry.id !== activeId && entry.scope === scope) {
          entry.pause();
        }
      }
    },
  };
}

const defaultCoordinator = createAudioPlayerCoordinator();

const AudioPlayerCoordinatorContext =
  React.createContext<AudioPlayerCoordinator | null>(null);

export interface AudioPlayerProviderProps {
  children: React.ReactNode;
  coordinator?: AudioPlayerCoordinator;
}

/**
 * Optional provider that isolates single-active-playback coordination to a subtree.
 * When omitted, AudioPlayer instances share a lightweight client-side coordinator.
 */
export function AudioPlayerProvider({
  children,
  coordinator,
}: AudioPlayerProviderProps) {
  const localCoordinator = React.useMemo(
    () => coordinator ?? createAudioPlayerCoordinator(),
    [coordinator],
  );

  return (
    <AudioPlayerCoordinatorContext.Provider value={localCoordinator}>
      {children}
    </AudioPlayerCoordinatorContext.Provider>
  );
}

export function useAudioPlayerCoordinator(): AudioPlayerCoordinator {
  return React.useContext(AudioPlayerCoordinatorContext) ?? defaultCoordinator;
}
