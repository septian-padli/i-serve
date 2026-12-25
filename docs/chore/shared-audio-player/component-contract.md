# Shared `AudioPlayer` Component Contract

- **Module:** `src/components/patterns/audio-player/` (re-exported via `@/components/patterns`)
- **Engine:** `media-chrome` (`4.19.5`, `media-chrome/react`) + native HTML5 `<audio slot="media">`

## 1. Public API

```ts
import {
  AudioPlayer,
  AudioPlayerProvider,
  createAudioPlayerCoordinator,
  useAudioPlayerCoordinator,
  type AudioPlayerProps,
  type AudioPlayerType,
  type AudioPlayerStatus,
  type AudioPlayerCoordinator,
  type AudioPlayerProviderProps,
} from '@/components/patterns';
```

### `AudioPlayerType`

```ts
type AudioPlayerType = 'compact' | 'standard' | 'large';
```

Default: `'standard'`. `type` affects visual presentation and default UX ergonomics (`preload`, default `allowPlaybackRate` / `allowVolumeControl`) only — it never overrides server-side or caller-configured academic restrictions.

### `AudioPlayerProps`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `src` | `string` | required | Persistent URL, authorized app proxy URL, or parent-owned `blob:` URL. |
| `type` | `'compact' \| 'standard' \| 'large'` | `'standard'` | Visual layout variant. |
| `className` | `string` | `undefined` | Additional styling on outer player card. |
| `label` | `string` | `undefined` | Accessible name (also shown as header label in `standard`/`large` when `showLabel !== false`). |
| `showLabel` | `boolean` | `true` for `standard`/`large` when `label` present; `false` for `compact` | Set `false` when a parent card heading already displays the title. |
| `locale` | `'en' \| 'id'` | resolved from `document.documentElement.lang` or `'en'` | Sets EN/ID ARIA labels, tooltips, status notes, error alerts, and Media Chrome `lang`. |
| `disabled` | `boolean` | `false` | Disables controls and pauses playback immediately. |
| `preload` | `'none' \| 'metadata' \| 'auto'` | `'none'` for `compact`, `'metadata'` otherwise | Native HTML5 `preload` attribute. |
| `allowSeeking` | `boolean` | `true` | When `false`, renders read-only progress bar and snaps back unauthorized seek attempts (> 0.25s drift) + disables seek hotkeys. |
| `allowPlaybackRate` | `boolean` | `false` (`compact`/`standard`), `true` (`large`) | Shows `0.75x`–`1.5x` rate button when `true`; locks `playbackRate = 1` & `defaultPlaybackRate = 1` when `false`. |
| `allowVolumeControl` | `boolean` | `false` (`compact`), `true` (`standard`/`large`) | Shows mute toggle (and volume slider where `supportsProgrammaticVolume()` is `true`; hidden on iOS/iPadOS Safari). |
| `allowReplayAfterEnded` | `boolean` | `true` | When `false`, locks replay from inside the player after `ended` until `src` or `playbackGrantKey` changes. |
| `playbackGrantKey` | `string \| number` | `undefined` | Server grant token (e.g. `slot.playedCount`) that unlocks a fresh playback cycle without mutating `src`. |
| `playbackScope` | `string` | `'default'` | Scope key for single-active-playback coordinator (`useAudioPlayerCoordinator`). |
| `audioRef` | `React.Ref<HTMLAudioElement \| null>` | `undefined` | Forwarded ref to the underlying `<audio>` element for external programmatic grants (`play()`). |
| `onPlay` / `onPause` / `onEnded` | `() => void` | `undefined` | Lifecycle callbacks invoked from authoritative `<audio>` events. |
| `onError` | `(error: MediaError \| null) => void` | `undefined` | Native media error callback. |

## 2. Usage Examples

### Compact (DataTable Row / Bank Listing)

```tsx
<AudioPlayer
  src={questionAudioUrl}
  type="compact"
  preload="none"
  locale={locale}
  label={item.questionText}
  playbackScope="lecturer-question-bank"
/>
```

### Standard (Reference Audio / Student Recording Preview)

```tsx
<AudioPlayer
  src={referenceAudioUrl}
  type="standard"
  locale={locale}
  label="Sample greeting"
  playbackScope="student-practice"
/>
```

### Restricted Learning Activity (Catch the Point / Language Boost)

```tsx
<AudioPlayer
  src={audioUrl}
  type="standard"
  label={activity.audioPromptTitle}
  showLabel={false}
  locale={locale}
  audioRef={audioRef}
  allowSeeking={replayLimit === null}
  allowPlaybackRate={false}
  allowVolumeControl
  allowReplayAfterEnded={false}
  playbackGrantKey={slot.playedCount}
  playbackScope="student-practice"
  onError={onPlaybackError}
/>
```

### Large (Dedicated Listening Area / Expanded Review)

```tsx
<AudioPlayer
  src={audioUrl}
  type="large"
  locale={locale}
  label="Dialogue listening exercise"
/>
```

## 3. Lifecycle, State & Restriction Guarantees

1. **Authoritative Engine:** Native `<audio>` drives state transitions (`idle`, `loading`, `ready`, `playing`, `paused`, `buffering`, `ended`, `error`). High-frequency `timeupdate` updates only the `--iserve-audio-progress` CSS variable via ref on read-only bars and Media Chrome attributes, avoiding React re-renders per frame.
2. **Preload Guard:** When `preload="none"` and `paused && networkState !== NETWORK_LOADING`, initial `loadstart` does not trigger a spinner.
3. **Duration Formatting (`formatAudioTime`):** `null`, `undefined`, `NaN`, `Infinity`, or negative durations format as `--:--` (never `0:00 / 0:00`). Non-zero sub-second audio displays `0:01` rather than `0:00`.
4. **Tamper-Resistant Learning Restrictions:**
   - When `allowSeeking={false}`, timeline slider is replaced by `role="progressbar"` and any `seeking` event > `0.25s` from `lastAllowedTimeRef` snaps back immediately.
   - When `allowPlaybackRate={false}`, `ratechange` snaps `playbackRate` and `defaultPlaybackRate` back to `1`.
   - When `allowReplayAfterEnded={false}`, `ended` sets `hasEndedForGrant`; subsequent `play` / `playing` events auto-pause immediately and Media Chrome keyboard shortcuts are disabled (`noHotkeys`) until `playbackGrantKey` or `src` changes.
5. **Single-Active Playback:** `AudioPlayerProvider` (or fallback module coordinator) pauses all other registered players sharing `playbackScope` whenever one emits `play`. Unmount, source swaps, and page/row removal unregister cleanly (React Strict Mode safe).
6. **Blob Ownership:** `AudioPlayer` **never** calls `URL.revokeObjectURL` on `src`; callers retain full Blob ownership across re-recordings.
7. **Browser & Accessibility Behavior:**
   - `MediaController` receives explicit `audio=""`, `role="group"`, and localized `aria-label`.
   - Indonesian (`id`) strings are registered once via Media Chrome's `addTranslation('id', ...)`.
   - Programmatic `volume` probe hides `MediaVolumeRange` on iOS/iPadOS where hardware keys govern volume (`MediaMuteButton` remains usable).
   - If `window.customElements` is unavailable, pure-React `<button>` + `role="progressbar"` fallback controls render while respecting all restriction flags.
8. **DataTable Event Isolation:** `onClick` and playback keystrokes (`Space`, `Enter`, `ArrowLeft`, `ArrowRight`) call `stopPropagation()` at the player boundary so row navigation, selection, and expansion toggles do not fire unintentionally.
