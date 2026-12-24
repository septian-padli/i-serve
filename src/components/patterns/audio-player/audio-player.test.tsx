import { describe, expect, mock, test } from 'bun:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DataTable, type DataTableColumn } from '@/components/patterns';
import { getUiCopy } from '@/lib/ui/i18n';
import {
  AudioPlayer,
  AudioPlayerProvider,
  createAudioPlayerCoordinator,
} from './index';
import { formatAudioTime } from './use-audio-player';

describe('AudioPlayer', () => {
  test('renders standard type by default with metadata preload', () => {
    const html = renderToStaticMarkup(
      <AudioPlayer src="https://example.test/sample.wav" />,
    );

    expect(html).toContain('data-audio-player-type="standard"');
    expect(html).toContain('preload="metadata"');
    expect(html).toContain('<media-controller');
    expect(html).toContain('<media-play-button');
    expect(html).toContain('<media-time-range');
    expect(html).toContain('<media-mute-button');
    expect(html).toContain('--:--');
    expect(html).not.toContain('controls=""');
    expect(html).not.toContain('<audio controls');
  });

  test('renders compact type with preload="none" and minimal controls', () => {
    const html = renderToStaticMarkup(
      <AudioPlayer
        src="https://example.test/question.mp3"
        type="compact"
        label="Question 1"
      />,
    );

    expect(html).toContain('data-audio-player-type="compact"');
    expect(html).toContain('preload="none"');
    expect(html).toContain('aria-label="Question 1"');
    expect(html).toContain('<media-play-button');
    expect(html).toContain('<media-time-range');
    expect(html).not.toContain('<media-mute-button');
    expect(html).not.toContain('<media-volume-range');
    expect(html).not.toContain('<media-playback-rate-button');
    expect(html).toContain('--:--');
  });

  test('renders large type with playback rate, volume, and restart control', () => {
    const html = renderToStaticMarkup(
      <AudioPlayer
        src="https://example.test/lesson.wav"
        type="large"
        label="Listening dialogue"
      />,
    );

    expect(html).toContain('data-audio-player-type="large"');
    expect(html).toContain('Listening dialogue');
    expect(html).toContain('<media-playback-rate-button');
    expect(html).toContain('<media-mute-button');
    expect(html).toContain('<media-volume-range');
    expect(html).toContain('aria-label="Replay audio"');
  });

  test('supports English and Indonesian localization without English-only labels in ID', () => {
    const enCopy = getUiCopy('en').patterns.audioPlayer;
    const idCopy = getUiCopy('id').patterns.audioPlayer;

    const enHtml = renderToStaticMarkup(
      <AudioPlayer
        src="https://example.test/audio.wav"
        type="large"
        locale="en"
      />,
    );
    const idHtml = renderToStaticMarkup(
      <AudioPlayer
        src="https://example.test/audio.wav"
        type="large"
        locale="id"
      />,
    );

    expect(enHtml).toContain(`aria-label="${enCopy.defaultLabel}"`);
    expect(enHtml).toContain(`aria-label="${enCopy.play}"`);
    expect(enHtml).toContain(`aria-label="${enCopy.playbackRate}"`);

    expect(idHtml).toContain(`aria-label="${idCopy.defaultLabel}"`);
    expect(idHtml).toContain(`aria-label="${idCopy.play}"`);
    expect(idHtml).toContain(`aria-label="${idCopy.replay}"`);
    expect(idHtml).toContain(`aria-label="${idCopy.playbackRate}"`);
    expect(idHtml).toContain(`aria-label="${idCopy.mute}"`);
    expect(idHtml).not.toContain('Play audio');
    expect(idHtml).not.toContain('Replay audio');
  });

  test('enforces seeking, playback rate, replay, and disabled restrictions in markup', () => {
    const restrictedHtml = renderToStaticMarkup(
      <AudioPlayer
        src="https://example.test/prompt.wav"
        type="large"
        allowSeeking={false}
        allowPlaybackRate={false}
        allowReplayAfterEnded={false}
        locale="en"
      />,
    );

    expect(restrictedHtml).toContain('role="progressbar"');
    expect(restrictedHtml).toContain('data-disabled="true"');
    expect(restrictedHtml).toContain('nohotkeys=""');
    expect(restrictedHtml).not.toContain('<media-time-range');
    expect(restrictedHtml).not.toContain('<media-playback-rate-button');
    expect(restrictedHtml).not.toContain('aria-label="Replay audio"');

    const disabledHtml = renderToStaticMarkup(
      <AudioPlayer
        src="https://example.test/prompt.wav"
        type="standard"
        disabled
      />,
    );

    expect(disabledHtml).toContain('opacity-65');
    expect(disabledHtml).toContain('nohotkeys=""');
    expect(disabledHtml).not.toContain('<media-time-range');
  });

  test('renders error state when source is missing or blank', () => {
    const idCopy = getUiCopy('id').patterns.audioPlayer;
    const html = renderToStaticMarkup(
      <AudioPlayer src="   " type="standard" locale="id" />,
    );

    expect(html).toContain('data-audio-player-status="error"');
    expect(html).toContain('role="alert"');
    expect(html).toContain(idCopy.errorUnavailable);
    expect(html).not.toContain('src=""');
  });

  test('renders safely inside DataTable audio cells', () => {
    interface Row {
      id: string;
      text: string;
      audioUrl: string;
    }

    const columns: DataTableColumn<Row>[] = [
      {
        id: 'text',
        header: 'Prompt',
        cell: (row) => row.text,
      },
      {
        id: 'audio',
        header: 'Audio',
        cell: (row) => (
          <AudioPlayer
            src={row.audioUrl}
            type="compact"
            label={row.text}
            playbackScope="table-test"
          />
        ),
      },
    ];

    const html = renderToStaticMarkup(
      <AudioPlayerProvider>
        <DataTable
          caption="Audio questions"
          columns={columns}
          rows={[
            {
              id: 'q1',
              text: 'May I take your order?',
              audioUrl: 'https://example.test/q1.wav',
            },
          ]}
          getRowKey={(row) => row.id}
        />
      </AudioPlayerProvider>,
    );

    expect(html).toContain('May I take your order?');
    expect(html).toContain('data-audio-player-type="compact"');
    expect(html).toContain('preload="none"');
  });

  test('formatAudioTime handles invalid, infinite, zero, and positive durations', () => {
    expect(formatAudioTime(null)).toBe('--:--');
    expect(formatAudioTime(undefined)).toBe('--:--');
    expect(formatAudioTime(Number.NaN)).toBe('--:--');
    expect(formatAudioTime(Number.POSITIVE_INFINITY)).toBe('--:--');
    expect(formatAudioTime(-5)).toBe('--:--');
    expect(formatAudioTime(0)).toBe('0:00');
    expect(formatAudioTime(9)).toBe('0:09');
    expect(formatAudioTime(75.9)).toBe('1:15');
    expect(formatAudioTime(3665)).toBe('1:01:05');
  });

  test('coordinator pauses competing players in the same scope and ignores unmount/re-registration races', () => {
    const coordinator = createAudioPlayerCoordinator();
    const pauseA = mock(() => {});
    const pauseB = mock(() => {});
    const pauseOtherScope = mock(() => {});

    const unregA1 = coordinator.register({
      id: 'a',
      scope: 'bank',
      pause: pauseA,
    });
    // Strict-mode style re-registration before stale cleanup runs:
    const entryA2 = { id: 'a', scope: 'bank', pause: pauseA };
    const unregA2 = coordinator.register(entryA2);
    unregA1();

    const unregB = coordinator.register({
      id: 'b',
      scope: 'bank',
      pause: pauseB,
    });
    const unregOther = coordinator.register({
      id: 'c',
      scope: 'preview',
      pause: pauseOtherScope,
    });

    coordinator.notifyPlay('b', 'bank');
    expect(pauseA).toHaveBeenCalledTimes(1);
    expect(pauseB).toHaveBeenCalledTimes(0);
    expect(pauseOtherScope).toHaveBeenCalledTimes(0);

    coordinator.notifyPlay('a', 'bank');
    expect(pauseB).toHaveBeenCalledTimes(1);

    unregA2();
    unregB();
    unregOther();

    coordinator.notifyPlay('b', 'bank');
    expect(pauseA).toHaveBeenCalledTimes(1);
  });
});
