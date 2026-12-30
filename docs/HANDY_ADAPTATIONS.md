# Handy adaptation journal

Baseline: Handy v0.9.7, `05e0aedd2906f0d82722735f930465950c476b90`.
Original copyright: CJ Pais, MIT. Music Island integration changes: GPL-3.0-or-later.

The vendored tree preserves upstream coordinator, audio resampling/VAD gates,
shortcut activation semantics, model capability probing, download verification,
post-processing, clipboard recovery and history migrations. The following are
host adaptations, rather than a new JavaScript implementation of recognition:

- Replace the standalone Tauri entrypoint with a lazy native plugin and typed commands.
- Keep one Music Island tray, startup setting, locale/theme system and portable updater.
- Move heavy ASR and Silero sessions behind an in-process, versioned C ABI; retain
  upstream run plans, language evidence, text corrections and streaming coordination.
- Embed resources and dependency DLLs; extract to a version/hash directory and validate
  files before loading. Baseline CPU ORT avoids an AVX2-only distribution assumption.
- Redirect settings, history, audio, downloads and HF cache to owned application data.
- Protect external service keys with Windows DPAPI and omit them from UI snapshots.
- Capture the target HWND/PID before recording; place the nonactivating overlay on
  its monitor's work area and preserve history when insertion fails.
- Add state revisions and operation IDs, explicit import preview/copy/cancel, model
  cleanup and a fixed-root post-exit cleanup helper. Never migrate credentials/history
  implicitly or mutate Handy's store.
- Replace frontend settings/overlay with Music Island components and Russian/English
  copy. Preserve upstream experimental flags rather than presenting them as stable.
- Register the plugin's explicit Tauri ACL in the host build: settings can access
  the complete 118-command interface, the island can only read state/toggle, and
  the recording overlay can read state/cancel/copy its current result. Frontend/native/ACL parity is
  covered by a contract test; browser mocks do not establish native IPC access.
- Serialize suspension after pending initialization, reject UI completions from a
  disabled session, and prevent shortcut capture cleanup from reactivating a
  suspended feature. Preserve the live overlay mode in late state snapshots.
- Adapt the interrupted-download test to wait for a real partial body, then cancel;
  bypass system proxies only in the test client so loopback stalls remain local.
  Production downloads retain their configured proxy behavior.
- Keep failed insertion results visible with a native clipboard action; validate
  the operation ID before copying and completing the overlay. Do not depend on
  successful audio/history writes to recover the text.

For upgrades, compare manager/shortcut/coordinator diffs, catalog and resources at the
new exact commit; review crate and model licenses separately; refresh the lockfiles;
re-run native unit tests, ABI probe, recording/paste QA, download interruption and
same-hardware performance comparison. Do not copy upstream global app/update controls
back into the host.

## Selected fixes through Handy 0.10.2 · 27 November 2026

Reviewed [v0.10.2](https://github.com/cjpais/Handy/releases/tag/v0.10.2) and
[main through e95d4888](https://github.com/cjpais/Handy/commit/e95d488805ed95268f5f0e7482b806c4d9851d51).
The vendored coordinator retains its 0.9.7 baseline.

| Change | Music Island integration |
| --- | --- |
| [#2318](https://github.com/cjpais/Handy/pull/2318), [#2432](https://github.com/cjpais/Handy/pull/2432) | Pin the fixed cancellable HF downloader (`fc27355`) and update TLS dependencies. An HTTP 200 response to a ranged chunk request switches to a bounded sequential transfer. |
| [#2097](https://github.com/cjpais/Handy/pull/2097), [#2327](https://github.com/cjpais/Handy/pull/2327) | Timestamp input before queuing it and wait for native hotkey-manager startup acknowledgement so startup failures reach the existing fallback. |
| [#2485](https://github.com/cjpais/Handy/pull/2485) | In the embedded runtime, a failed GPU recognition or stream packet invalidates the GPU session. Replay buffered audio on a fresh session, then on CPU if the fresh GPU fails. The coordinator owns the single final insertion. |
| [#2486](https://github.com/cjpais/Handy/pull/2486), [#2502](https://github.com/cjpais/Handy/pull/2502) | Distinguish digital silence before VAD from a quiet recording. Report a higher-integrity paste target through the existing result with its manual Copy action. |
| [#2580](https://github.com/cjpais/Handy/pull/2580), after 0.10.2 | Local AI model-list and completion requests share a loopback-only direct HTTP pool. Remote requests retain the normal system proxy policy. |

The output chime already uses the device's default buffer in the pinned Rodio
fork (`fed3029`), which covers [#2525](https://github.com/cjpais/Handy/pull/2525).

## Selected Handy 0.10 fixes · 17 November 2026

Latest stable reviewed: [Handy 0.10.1](https://github.com/cjpais/Handy/releases/tag/v0.10.1)
after [Handy 0.10.0](https://github.com/cjpais/Handy/releases/tag/v0.10.0).
The vendor baseline is still 0.9.7. This pass adapts four fixes at the existing
Music Island boundaries.

- A blank or whitespace-only result from optional AI processing leaves the
  recognized text available for insertion and history. [Handy #2290](https://github.com/cjpais/Handy/pull/2290)
- Punctuation-only text is discarded after recognition cleanup, before AI
  processing or paste. Text with letters or digits keeps its punctuation.
  Music Island retains the audio in history when recording history is enabled.
  [Handy #2434](https://github.com/cjpais/Handy/pull/2434)
- AI processing and model-list requests share a connection pool. The chosen
  provider and its current credentials are assigned per request. Short idle
  and connect timeouts limit stale connections after sleep or network changes.
  [Handy #2344](https://github.com/cjpais/Handy/pull/2344)
- Enter during IME composition confirms the composed characters without
  submitting the single-line dictation field.
  [Handy #2248](https://github.com/cjpais/Handy/pull/2248)

The new upstream worker, recorder and model catalog change the integration
contracts. A full upgrade needs a migration for existing ONNX installations
and a new build and verification of the bundled inference ABI.

## Consistency and lifecycle pass · 23 September 2026

- Separate metadata preparation from engine activation so disabled settings can
  show installed/imported models and history without acquiring microphone/model
  resources. Serialize initialization and model selection against shutdown.
- Refresh model events with session/revision guards, preserve downloaded/selected/
  loaded distinctions, and page native history with its cursor rather than an
  ever-growing capped request limit.
- Add Russian-language-gated hesitation cleanup to the default filler path, with
  tests for repeated/hyphenated vowels, ordinary words, quotes and custom lists.
  Keep the user's enabled/disabled preference and chosen model.
- Make the idle watcher interruptible and joinable. Stop downloads/recording and
  wait for in-flight model ownership during host shutdown; do not block the Windows
  event loop while unloading recognition. The host owns the bounded exit fallback.
- Add SQLite migration/upgrade characterization, a busy timeout and recording-path
  validation at the manager boundary, including symlink/reparse rejection.
- Replace duplicated navigation/fields/buttons with shared Music Island controls.
  Keep the fork's catalog and recognition implementation; no competitor code or
  assets were imported.

## Release 3 presentation pass

Baseline remains **Handy v0.9.7 / 05e0aedd2906f0d82722735f930465950c476b90**; this pass does not upgrade the upstream engine or model catalog.

- The localized catalog recommends TinyASR for its supported languages and groups its 38 downloadable packs in one card. Installed packs remain individually selectable. Changing the UI language keeps the active model and speech settings intact. The native adapter loads the published Rust library inside the existing dictation DLL. See [TinyASR setup and storage](DICTATION.md#tinyasr).
- ModelCard shares installed, download, import and failure states. Model terms stay separate from Handy's MIT license.
- “AI processing” / «Обработка с ИИ» explains the upstream path: local recognition → explicitly configured provider via the dedicated shortcut → result pasted into the active app and saved in history. It is not an automatic forwarding mode for ordinary dictation.

### 2026-10-06 — shortcut capture and trailing period

- Settings shortcut capture now uses focused WebView keyboard events, with native suspend/change/resume commands; no dependency on a secondary handy-keys recording hook. Existing binding validation/storage remain native.
- Added remove_trailing_period (serde default false), settings-only command/ACL and final-output normalization shared by live transcription and history retry. Raw transcription remains available in history; the delivered result is stored as processed text when changed.

### 2026-10-07 — microphone privacy settings without CMD

- Replace upstream `cmd /C start` with the existing Tauri opener for the fixed
  `ms-settings:privacy-microphone` URI. Its Windows `ShellExecuteExW` implementation
  opens Settings directly. Preserve the native command and ACL contract.

### 2026-10-07 — Handy 0.9.8 fixes and October 7 loading notices

Reviewed stable [v0.9.8](https://github.com/cjpais/Handy/releases/tag/v0.9.8),
`14f6f0d31cb22a4268acfbddba3052820fd0a06e`, and main through
`afe5a6310534ffb178794365f31abb8b9fd435a7`. The vendored baseline remains
0.9.7; the following selected fixes are backported into the host adaptation.

| Upstream change | Host finding and result |
| --- | --- |
| #2106, unload after empty recordings | Present: FinishGuard now performs immediate unloading on every pipeline exit, including empty/cancelled captures. The host's memory trim and coordinator completion remain. |
| #2033, unknown reset binding IDs | Present: return an error instead of unwrapping a missing binding. Upstream tests retained. |
| #2158, invalid Tauri accelerators | Present: validation now invokes the real backend parser. Default/side-specific modifier tests retained. |
| #2190, Escape remains after a short recording | Present: reconcile the latest synchronous request under one lock. Track the actual backend/binding, honor host suspension, retry failed registration and reconcile backend switches. Deterministic reversed-task/backend/failure tests added. |
| #2156, removing English “Ha” | Present: remove it from the built-in English filler list. Explicit custom lists still apply. |
| #2157, leading filler loses sentence capital | Present: transfer capitalization to the next kept word at sentence boundaries. Extend the same rule to our Russian hesitation filter, preserving token/quote/language guards. |
| #2161, capture without a usable model | Present: validate the selected model path before microphone capture when no engine is loaded. Background loading and its errors remain native. |
| #2147, transcribe-cpp 0.2.4 | Present: pinned runtime dependency and lockfile upgraded from 0.2.3 to 0.2.4. Includes the upstream Nemotron streaming decoder fixes; Nemotron is in our catalog. ABI1 and CPU/Vulkan choices remain. |
| #2227 / 20a6685 and 417dc6a, slow loading looks stuck | Present: native snapshots expose modelLoading with an RAII notice guard. After stop, Classic labels the wait as loading; live capture opens a loading notice after 2s and keeps the panel open until the session finishes. Terminal failures/panics clear the notice; operation IDs prevent a later session inheriting it. |
| #2011, copy success before clipboard write | Already awaited in our UI. Clipboard failure now also goes through the existing controller error path and clears an earlier success icon. |
| #1862, compound shortcut names | Already canonical in our focused WebView recorder (capslock/pageup/printscreen etc.). No upstream recorder restored. |
| #2082, settings scroll reset | The host owns settings navigation/scroll restoration; the standalone Handy App implementation is not used. |
| #2160, device enumeration on startup | Already absent from host startup: engine activation is lazy and blocking initialization runs on a worker; device listing is an explicit runtime request. |
| #2186, separate Chinese script selector | New settings feature, not a replacement needed by this fix pass. Existing zh-Hans/zh-Hant capability gating is preserved. |
| Main: #1941, custom sound refresh | The host has fixed sound choices and no standalone Handy SoundPicker/custom sound dialog. |
| Main: #2116, legacy portable cache | The host uses owned AppData storage and an explicit copy-only Handy import; the standalone portable directory migration does not apply. |
| Main: #2208 worker process / #2203 transcribe 0.3.0 | Architecture/API changes beyond the stable bug fixes. Host inference already has per-engine workers behind an in-process DLL/ABI; this pass keeps that boundary and the stable 0.2.4 dependency. |
| Linux/Omarchy/Ubuntu notes, translations, installer icon, PR template | No corresponding Windows host subsystem. |

The overlay status also carries shortcutActivation captured at recording start.
Every theme hides its recording controls for push_to_talk. Toggle/combined modes
use one Finish button; Waves no longer has a second cancel button or a duplicate
core action. Cancellation shortcuts and failed-insertion Copy/Dismiss remain.
The existing toggle command is explicitly allowed in the recording overlay ACL;
it previously had a frontend Finish button without permission to invoke it.
Settings preview reads the same saved activation mode. No new IPC command.

## Windows clipboard rollback (3.0.4 candidate)

User reports on 2026-10-21 exposed regressions in 3.0.3, especially consecutive
phrases. DontModify could leave a transcript indefinitely after an unattributed
read/timeout, and subsequent workers could snapshot it as the user's clipboard.
Transient OpenClipboard contention failed immediately instead of using the old
clipboard library's retries. Withdraw the Windows transaction implementation from
production compilation entirely, including saved experimental opt-ins. Retain the
3.0.3 appearance and rendering changes.

Return to synchronous 3.0.2 insertion and check the Windows sequence before restoring
saved content. Hold FinishGuard until the scheduled main-thread insertion actually
returns: merely scheduling it previously drained the coordinator early and let a
new recording replace the captured target/status under load. This rollback retains
the fixed-delay path's known late-read limitation; do not claim #502 is solved.

Windows events confirm two 3.0.3 heap-corruption crashes (0xc0000374) on October 21
at 13:54:45 and 14:25:37 Moscow. WER archived reports remain but their temporary
dumps do not. They identify detection in ntdll, not the corrupting call; the cause
is unconfirmed. A separate October 20 Tao Destroyed-state panic also predates this
report. Add a bounded, text-free lifecycle log independent of the empty host logger
and capture future Rust panic backtraces. No global dump/registry configuration.

## Windows clipboard experiment (3.0.3; withdrawn on Windows)

Upstream [#502](https://github.com/cjpais/Handy/issues/502) remains open. The latest
stable [Handy 0.9.8](https://github.com/cjpais/Handy/releases/tag/v0.9.8), checked
2026-10-20, does not list a fix for this race; our vendored baseline remains 0.9.7.
Music Island now always uses delayed-render paste on Windows, without the unsafe
60ms legacy fallback. The foreground process must request CF_UNICODETEXT after
injection before restoration is permitted. Clipboard managers and unknown readers
are not target acknowledgements. If no acknowledgement arrives within 8s, or
injection partially fails, leave the transcript available for late/manual paste.
The unique owner HWND is checked while the clipboard is locked, preserving a newer
user copy. Auto-submit also requires an acknowledged paste and original foreground
process. The configurable before delay is retained; after delay is a minimum quiet
period after acknowledged reading (at least 200ms). The old experimental reliable
paste flag remains serialized for compatibility but cannot disable Windows safety.
macOS/Linux behavior and the inference ABI/bundle are unchanged.

The Windows integration regression runs in a dedicated test process with its own
window station and desktop (including the worker thread), so it never borrows the
interactive clipboard. It covers a 900ms delayed target read, actual restoration,
a foreign-process receipt followed by timeout, and a newer user copy. Run it via
`cargo test --manifest-path src-tauri/Cargo.toml -p music-island-handy-core isolated_windows_delayed_read_manager_and_new_copy -- --ignored --test-threads=1`.
The core test binary embeds Common Controls v6, matching the host manifest.
The finished transaction suppresses WM_RENDERALLFORMATS so window teardown cannot
replace a restored snapshot with the transcript again.
