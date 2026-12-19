import * as React from 'react';
import { createRoot } from 'react-dom/client';
import {
  AudioPlayer,
  AudioPlayerProvider,
  DataTable,
  type DataTableColumn,
} from '@/components/patterns';
import type { UiLocale } from '@/lib/ui/types';

interface TableRow {
  id: string;
  label: string;
  src: string;
}

function createSilentWavBlob(durationSeconds = 1.2): Blob {
  const sampleRate = 16000;
  const numSamples = Math.floor(sampleRate * durationSeconds);
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  // Subtle 440 Hz tone at low amplitude so browsers decode a valid non-empty track.
  for (let i = 0; i < numSamples; i += 1) {
    const sample = Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 0.05;
    view.setInt16(44 + i * 2, Math.floor(sample * 32767), true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function AudioPlayerHarnessApp() {
  const [locale, setLocale] = React.useState<UiLocale>('en');
  const [appearance, setAppearance] = React.useState<'dark' | 'light'>('dark');
  const [rowClicks, setRowClicks] = React.useState(0);
  const [grantKey, setGrantKey] = React.useState(1);
  const blobSrc = React.useMemo(
    () => URL.createObjectURL(createSilentWavBlob(1.4)),
    [],
  );
  const [pageIndex, setPageIndex] = React.useState(0);

  React.useEffect(() => {
    return () => {
      URL.revokeObjectURL(blobSrc);
    };
  }, [blobSrc]);

  const rows: TableRow[] =
    pageIndex === 0
      ? [
          {
            id: 'row-1',
            label: 'Row 1 Question Prompt',
            src: '/__qa_audio/clip-1.wav',
          },
          {
            id: 'row-2',
            label: 'Row 2 Question Prompt',
            src: '/__qa_audio/clip-2.wav',
          },
        ]
      : [
          {
            id: 'row-3',
            label: 'Row 3 Question Prompt',
            src: '/__qa_audio/clip-1.wav',
          },
        ];

  const columns: DataTableColumn<TableRow>[] = [
    {
      id: 'label',
      header: 'Prompt',
      cell: (row) => (
        <button
          type="button"
          className="text-left font-medium underline-offset-2 hover:underline"
          onClick={() => setRowClicks((c) => c + 1)}
        >
          {row.label}
        </button>
      ),
    },
    {
      id: 'audio',
      header: 'Audio',
      cell: (row) => (
        <AudioPlayer
          src={row.src}
          type="compact"
          locale={locale}
          label={row.label}
          playbackScope="table-scope"
        />
      ),
    },
  ];

  return (
    <div
      data-appearance={appearance}
      className="application-surface min-h-screen bg-background p-4 text-foreground sm:p-6"
    >
      <AudioPlayerProvider>
        <main className="mx-auto max-w-4xl space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="toggle-theme"
              className="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold"
              onClick={() =>
                setAppearance((prev) => (prev === 'dark' ? 'light' : 'dark'))
              }
            >
              Theme: {appearance}
            </button>
            <button
              type="button"
              data-testid="toggle-locale"
              className="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold"
              onClick={() => setLocale((prev) => (prev === 'en' ? 'id' : 'en'))}
            >
              Locale: {locale}
            </button>
            <button
              type="button"
              data-testid="grant-replay"
              className="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold"
              onClick={() => setGrantKey((g) => g + 1)}
            >
              Grant #{grantKey}
            </button>
            <button
              type="button"
              data-testid="toggle-page"
              className="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold"
              onClick={() => setPageIndex((p) => (p === 0 ? 1 : 0))}
            >
              Page {pageIndex + 1}
            </button>
            <span
              data-testid="row-clicks"
              className="text-xs text-muted-foreground"
            >
              Row clicks: {rowClicks}
            </span>
          </div>

          <section data-testid="variant-compact" className="space-y-2">
            <h2 className="text-sm font-semibold">Compact in DataTable</h2>
            <DataTable
              caption="Question Audio Bank"
              columns={columns}
              rows={rows}
              getRowKey={(row) => row.id}
              mobileLayout="cards"
              locale={locale}
            />
          </section>

          <section data-testid="variant-standard" className="space-y-2">
            <h2 className="text-sm font-semibold">Standard (Unrestricted)</h2>
            <AudioPlayer
              src="/__qa_audio/clip-1.wav"
              type="standard"
              locale={locale}
              label="Reference pronunciation"
              allowSeeking
              allowPlaybackRate
              allowVolumeControl
              playbackScope="table-scope"
            />
          </section>

          <section data-testid="variant-restricted" className="space-y-2">
            <h2 className="text-sm font-semibold">Standard (Restricted)</h2>
            <AudioPlayer
              src="/__qa_audio/short.wav"
              type="standard"
              locale={locale}
              label="Catch the Point Prompt"
              allowSeeking={false}
              allowPlaybackRate={false}
              allowVolumeControl
              allowReplayAfterEnded={false}
              playbackGrantKey={grantKey}
              playbackScope="restricted-scope"
            />
          </section>

          <section data-testid="variant-large" className="space-y-2">
            <h2 className="text-sm font-semibold">Large</h2>
            <AudioPlayer
              src="/__qa_audio/clip-2.wav"
              type="large"
              locale={locale}
              label="Dedicated Listening Dialogue"
              playbackScope="table-scope"
            />
          </section>

          <section data-testid="variant-blob" className="space-y-2">
            <h2 className="text-sm font-semibold">Blob Preview</h2>
            {blobSrc ? (
              <AudioPlayer
                src={blobSrc}
                type="standard"
                locale={locale}
                label="Recorded preview"
                playbackScope="table-scope"
              />
            ) : null}
          </section>

          <section data-testid="variant-error" className="space-y-2">
            <h2 className="text-sm font-semibold">Error Recovery</h2>
            <AudioPlayer
              src="/__qa_audio/missing.wav"
              type="standard"
              locale={locale}
              label="Missing audio"
              playbackScope="error-scope"
            />
          </section>
        </main>
      </AudioPlayerProvider>
    </div>
  );
}

const mount = document.getElementById('root');
if (mount) {
  createRoot(mount).render(<AudioPlayerHarnessApp />);
}
