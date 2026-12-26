import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { ProtectedDashboard } from '@/features/application/protected-dashboard';
import { CACHE_CLEAR_EVENT } from '@/lib/query/protected-query-provider';
import { isQueryClientDisposed } from '@/lib/query/cache-security';
import { useAudioPlayer } from '@/components/patterns/audio-player/use-audio-player';
import { AudioPlayerProvider } from '@/components/patterns/audio-player/audio-player-provider';
import type { Profile } from '@/contracts/dto/profile';

const PROBE_KEY = ['qa-lifecycle-probe'] as const;

interface LifecycleState {
  disposed: boolean;
  data: unknown;
  queryCount: number;
}

interface LifecycleApi {
  client: QueryClient | null;
  read: () => LifecycleState;
  readPrevious: () => LifecycleState | null;
  previousClient: QueryClient | null;
  attach: (client: QueryClient) => void;
  renderCount: number;
  strict: boolean;
}

declare global {
  interface Window {
    __qa_lifecycle?: LifecycleApi;
  }
}

function makeProfile(slug: string, name: string): Profile {
  return {
    slug,
    name,
    email: `${name.replaceAll(' ', '.').toLowerCase()}@example.test`,
    image: null,
    role: 'student',
    status: 'active',
    preferredLocale: 'en',
    preferredTheme: 'dark',
    preferredTimeZone: 'Asia/Jakarta',
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
  };
}

function CacheProbe({ marker }: { marker: string }) {
  const client = useQueryClient();
  React.useEffect(() => {
    const api = window.__qa_lifecycle;
    if (!api) return;
    api.attach(client);
    client.setQueryData(PROBE_KEY, marker);
    api.renderCount += 1;
  }, [client, marker]);
  return <output data-testid="probe-marker">{marker}</output>;
}

function AudioProbe() {
  const { setAudioElement, normalizedSrc } = useAudioPlayer({
    src: '/__qa_lifecycle_clip.wav',
    allowSeeking: true,
    allowPlaybackRate: false,
    allowReplayAfterEnded: true,
    playbackGrantKey: 'grant-1',
    playbackScope: 'qa-lifecycle',
  });
  return (
    <audio
      data-testid="lifecycle-audio"
      ref={setAudioElement}
      src={normalizedSrc}
      preload="none"
    />
  );
}

const noopShell = () => null;
const noopDashboard = () => null;

function HarnessApp() {
  const [profileA, setProfile] = React.useState(() =>
    makeProfile('usr-aaaaaaaaaaaaaaaaaaaaaa', 'Alpha Student'),
  );
  const [showDashboard, setShowDashboard] = React.useState(true);
  const [showAudio, setShowAudio] = React.useState(true);

  return (
    <div>
      <button
        type="button"
        data-testid="unmount-audio"
        onClick={() => setShowAudio(false)}
      >
        unmount audio
      </button>
      <button
        type="button"
        data-testid="remount-audio"
        onClick={() => setShowAudio(true)}
      >
        remount audio
      </button>
      <button
        type="button"
        data-testid="clear-cache"
        onClick={() => window.dispatchEvent(new CustomEvent(CACHE_CLEAR_EVENT))}
      >
        clear cache
      </button>
      <button
        type="button"
        data-testid="switch-account"
        onClick={() =>
          setProfile(makeProfile('usr-bbbbbbbbbbbbbbbbbbbbbb', 'Beta Student'))
        }
      >
        switch account
      </button>
      <button
        type="button"
        data-testid="unmount-dashboard"
        onClick={() => setShowDashboard(false)}
      >
        unmount dashboard
      </button>
      <button
        type="button"
        data-testid="remount-dashboard"
        onClick={() => setShowDashboard(true)}
      >
        remount dashboard
      </button>
      {showAudio ? (
        <AudioPlayerProvider>
          <AudioProbe />
        </AudioPlayerProvider>
      ) : null}
      {showDashboard ? (
        <ProtectedDashboard
          profile={profileA}
          preferredLocale="en"
          Shell={noopShell}
          Dashboard={noopDashboard}
          availableRoutes={['/app']}
          focusedPractice
        >
          <CacheProbe marker={`marker-${profileA.slug}`} />
        </ProtectedDashboard>
      ) : null}
    </div>
  );
}

function snapshot(client: QueryClient): LifecycleState {
  return {
    disposed: isQueryClientDisposed(client),
    data: client.getQueryData(PROBE_KEY),
    queryCount: client.getQueryCache().getAll().length,
  };
}

const mount = document.getElementById('root');
if (mount) {
  const strict = new URLSearchParams(window.location.search).has('strict');
  window.__qa_lifecycle = {
    client: null,
    previousClient: null,
    read: () => {
      const client = window.__qa_lifecycle?.client;
      return client
        ? snapshot(client)
        : { disposed: false, data: undefined, queryCount: 0 };
    },
    readPrevious: () => {
      const client = window.__qa_lifecycle?.previousClient;
      return client ? snapshot(client) : null;
    },
    attach: (client) => {
      const api = window.__qa_lifecycle;
      if (!api) return;
      if (api.client && api.client !== client) {
        api.previousClient = api.client;
      }
      api.client = client;
    },
    renderCount: 0,
    strict,
  };
  const tree = strict ? (
    <React.StrictMode>
      <HarnessApp />
    </React.StrictMode>
  ) : (
    <HarnessApp />
  );
  createRoot(mount).render(tree);
}
