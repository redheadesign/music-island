# QA Checklist

## Operating Systems

- Windows 11: primary target.
- Windows 10: best effort with WebView2 and SMTC support.

## Windows top-edge and GigaAM acceptance, 27 November 2026

The [Windows runner](https://github.com/redheadesign/music-island/actions/runs/46019417249) tested commit `185f8b3` against release 3.2.2 on the same 1024×768 display at 96 DPI and 64 Hz. The test moved the system pointer and clicked Settings on the first targetable frame. Each executable completed 200 trials with its configured hover delay.

| Measured interval | 3.2.2 | Candidate |
| --- | ---: | ---: |
| Opening DOM commit to first targetable frame, p99 | 152 ms | 20 ms |
| Physical edge contact to first targetable frame, including dwell, p99 | 575.6 ms | 452.1 ms |

The candidate received all 200 first clicks. From the accepted gesture to the first targetable frame, p99 was 23.8 ms and the maximum was 28.9 ms, inside the 31.25 ms two-frame budget. Trials overlapping a download, checksum and cold model load took 25.0, 14.9 and 14.7 ms respectively. After five minutes collapsed, the first opening took 23.4 ms. The process tree used 0.042% of machine CPU over that idle interval. [Measured trials](https://github.com/redheadesign/music-island/actions/runs/46019417249/artifacts/15212154446)

The hosted display did not offer 150% scaling and the runner had no paired private audio endpoints. A 150% display and hover during live microphone capture remain hardware checks. [Display report](https://github.com/redheadesign/music-island/actions/runs/46019417249/artifacts/15211863954) · [Audio fixture report](https://github.com/redheadesign/music-island/actions/runs/46019417249/artifacts/15211739860)

The same portable installed the two published GigaAM packs through Settings, verified 13 and 19 files respectively, loaded each model on CPU and removed it. Full-context and 320 ms streaming recognition passed on the reference recording and on samples of Russian, English, Kazakh and German. EXE SHA-256 was `b8d6dc77416cbdcf20295af804c8b99cfe27b9651e2d48cd5af34109f6b1a0c1`. [Public installation report](https://github.com/redheadesign/music-island/actions/runs/46019417249/artifacts/15210543241) · [Published model files](https://github.com/redheadesign/music-island/releases/tag/gigaam-2026-11)

## Windows glass surfaces

- In Appearance → Advanced settings → Island body, switch from System glass to GPU lens with Glass selected. Open the island over a high-contrast image. At zero bend and dispersion the image aligns at both edges. Raise each slider separately and check the displacement and color separation follow the island's shape. Check the first-frame transition, including reduced motion and repeated openings.
- Open the Glass island on Windows 11 over a striped test window in live GPU mode. Move away before the hover delay ends, then open again. Capture should stop on an abandoned gesture. Run several quick close/reopen cycles with Dispersion raised. With a busy GPU, the first card and its controls appear on system glass. A late GPU frame blends into the same silhouette. Reduced motion applies the ready lens immediately. At zero Frost the stripes stay sharp in the centre. Check the first Settings click during the transition at 100% and 150% DPI. Use the [native hover benchmark](../scripts/hover-bench/README.md) to compare first-click delivery and frame timing.
- Choose GPU lens for recording. Open the island over an image, then change the background. The refracted image should stay in place until the next opening and the island should be visible in screen capture. On supported systems, request borderless capture from the same settings. Check the Windows indicator without any other app recording.
- In live GPU lens mode, use Alt+Tab repeatedly between two contrasting windows and stop. The lens should show the last window without flashing back to the previous one. Close and reopen the island during switching, then resize it while the background moves. Check that the current picture follows the new bounds. Over thin horizontal and vertical lines, increasing Frost should soften both axes without sharp duplicate lines.
- Set Bend and Dispersion to maximum over a smooth gradient. The slope should stay continuous at the upper and lower edges without folding into a band. Repeat with a thin island layout.
- In Classic and both Glass themes, check all player buttons, Settings, Pin and Dictation at rest, on hover, focus and press. Only the icons should paint. Check selected reactions, repeat, shuffle and pin, keyboard focus, and floating icons over black and white desktops. With forced colors, check the system button background on floating actions.
- In the Glass editor hover both edges and the corner, then drag. Verify the width and scale labels remain readable as the percentages change. Open Custom color, enter a HEX value, switch presets and reopen the picker. Verify the HEX survives. With the same colorful cover the progress fill should stay unchanged. Switch to a missing or monochrome cover and verify the saved colors take over. Check that the next colorful cover replaces them.
- Approach the top edge, cancel once, then hold still until the player opens. Look for one continuous cue and one cursor through the handoff. Repeat with reduced motion. In Appearance, toggle Snow on the island during playback and after pausing. Verify the setting survives reopening the app.
- Seek by dragging, clicking and using arrow keys, including immediately after previous or next track. The bar should follow the new position without a fade. Pause and resume with the glass background enabled. Rings return and fade on pause, restart in the center on play, and particle controls remain visible while paused.
- With the Glass defaults, move the cursor left to right along the playback bar. The reflection should follow the cursor around the bar's rim and stay separate from the player body. At zero Parallax the reflection should stay fixed. Check that rings retain the cover hue above the frosted plate on bright and dark desktops, and use the theme accent for a monochrome or missing cover.
- Open the island at the top of the monitor over a grid. Both side bevels should reach the square top corners. Near the lower rounded corners, the grid should bend progressively from the sides into the bottom bevel.

- Check the five Glass sliders with the player pinned above a two-tone background. At zero transparency the island is opaque. With transparency raised, zero frost reveals sharp detail and maximum frost softens it. Check the Codex indicator, latest transcript and local servers against the same background.
- On cold open, record frame intervals and look for texture encoding on the WebView main thread. In steady playback and recording, the native player and capsule should use desktop composition with no full-card CSS backdrop filter. At fractional DPI inspect the Fox border during expansion.
- In the main Glass settings, set Background blur and Parallax to maximum in both orders, then to zero. Test the pinned player with System glass and the GPU lens. The blur slider follows the actual body value, including a saved advanced override. Moving the pointer across an empty part of the body should leave its tint steady. Check that only the seek bar receives a moving reflection in the player row. With reduced motion, moving the pointer should leave the material still.

- Open the island over a window with legible text or alternating stripes. In Glass, background detail softens inside the card and stays sharp outside its lower corners. The title and controls remain sharp. Click through the transparent area beside the island, then collapse it and verify the blur disappears.
- In Advanced settings → Island body, move Frost between zero and maximum over a photo with fine and coarse detail. At maximum, the native blur should soften coarse edges as well. Reset the group and check for the stock neutral tint, shallow directional sheen and fine rim.
- Open the player with Codex, Claude, My Wave, local servers and the latest transcript visible. With the GPU lens enabled, move a diagonal line behind each outer rim, then through the gap between widgets. The line should bend at each silhouette and align with the desktop in the gaps. Repeat with a white document and a dark desktop and check the smallest labels and numbers.
- Move the island between displays with different Windows scaling and open it again. The blurred silhouette should match the card on both displays.
- Switch the island material during dictation. The recorder should keep its artwork, current text, active operation and finish button. Check a compact recording, the wider transcript, and a failed insertion with a copy action.
- Select Waves in the floating recorder. Check the waveform and processing dots above clear and opaque Glass. Switch between warm and cool accents with colored edges enabled and disabled.
- Turn off Windows transparency effects or enable high contrast during playback. The island and capsule should switch to a legible solid surface. Switch back and check that glass returns. On Windows 10, check the solid fallback.

## Windows folder opening

- In Dictation → Models, expand Model storage and use Open folder. Explorer
  should open the displayed dictation folder. While it opens, switch to
  another Settings page and expand the island.
- Repeat for Dictation → Advanced → Open logs and System → Data → Open
  folder. The dictation recordings command uses the same launcher.
- For an isolated native check, point `MUSIC_ISLAND_TEST_EXPLORER_DIR` to an
  existing temporary folder with spaces and non-ASCII letters, then run
  `cargo test --manifest-path src-tauri/Cargo.toml -p music-island-handy-core --lib shell::tests::opens_explorer_for_smoke_fixture -- --ignored`.
  Confirm Explorer opens that folder. This test does not start Music Island
  or touch its Windows startup registration.

## App shell

- Manual launch shows intro splash; `--startup` / autostart skips intro.
- Second launch shows already-running notice (single-instance).
- Hover opens the island; auto-collapse after mouse leave; pin keeps expanded.
- Settings titlebar shows localized **Settings**; minimize/close/tray reopen work.
- Scope switch Music Island | Better Voice | Dictation; fixed header/navigation and independently scrolling content.
- The island, taskbar and AI limits previews show sizing only on grip hover,
  keyboard focus or drag. The value follows the gesture; cancel restores it.
- Accent color changes UI chrome.

## System volume and playback background

- In Appearance drag System volume from the catalog to either player row. Check the same layout with the media player closed.
- Pin the Glass island over a high-contrast moving window with a widget below the player. Hover over the speaker, leave, then return halfway through closing. The slider should reverse smoothly, the speaker should stay put and the gap above the widget should remain transparent. Repeat at 100%, 125%, 150% and 200% DPI in System glass, live GPU and recording modes. Check for a flashing rim, an old silhouette in the gap or a jump in the desktop image. With reduced motion, the same controls should appear immediately.
- Compare the speaker button with Windows Quick Settings. Hover the speaker and move to the slider across the lower row. The slider and percentage appear below the controls, with no sideways motion or overlap. Check both player rows at minimum width. Click twice to toggle mute and restore the previous level. Drag the thumb, then change the level in Windows and check that the island follows. Repeat with Tab, arrow keys and Escape.
- Switch the default output between a speaker and headphones with the slider open. A drag started on the old device must never change the replacement device. Close the island and reopen it to check the new endpoint.
- In Glass disable and re-enable the background wave. With a connected Direct player, check a bass-heavy passage, pause and resume. Keep the island open while seeking, changing tracks and toggling pause/play. The rings brighten on bass attacks and return to their base brightness between hits. The wave fades on pause and resumes by itself. The ordinary top-down particles keep their own cadence.
- Replay the same passage with bass flash brightness at 0%, 50% and 100%. At zero, the rings keep their base intensity through each beat. Check that the middle setting gives a smaller brightness change than the maximum and that the chosen value persists after reopening Settings.

## Local servers widget

- In Island → Appearance, drag **Local servers** from the external widget tray to the space under the preview. Start a disposable HTTP server and expand the island. The server panel should align with the player width and disappear on collapse.
- Check the width, player scale and widget scale handles. The value appears in a rounded badge on hover or keyboard focus, follows the drag and saves on release. Escape restores the original size. Widget scale (85–115%) changes row contents independently while the widget edges stay aligned with the player.
- Open the address from its row. Stop the disposable process from the same row after confirming, then check that the last row disappears.
- Start two disposable servers. Check that **Stop all** appears, cancel once, then confirm and check that both rows disappear. With one server, the bulk action is hidden.
- Restart the server and move the widget back to the external tray in Appearance, with the pointer or keyboard. The server stays running and the preference stays off after relaunch.
- Check that the collapsed strip still responds to its opening gesture. Click on the desktop beside the widget and verify that the overlay passes the click through. Repeat on a secondary monitor with a different DPI.
- Enable the latest transcript alongside servers and open the island from the top edge. Watch the transcript during the first server scan and on the next opening. Check for a single entrance and for sudden jumps when rows arrive. Click Settings during the opening and repeat with reduced motion enabled.

## Latest dictation on the island

- Leave the option off and verify that history stays out of the island. Enable
  it in Dictation → History with a completed transcript.
  Expand the island, copy the full text and paste it into an editor. Collapse
  it and verify the card disappears. With Local servers enabled, check that
  the two cards stack without overlapping.
- With a mouse, both cards use 50% opacity at rest. Hover each card in turn
  or tab to a button and verify that only its card returns to full opacity.
- Hide the card with its close button. It should remain in History and stay
  hidden after relaunch. Make a new recording, then clear history; the new card
  should appear and then disappear.
- On a secondary monitor, click Copy and Hide in the expanded island. Moving
  from servers to the transcript should keep it open; clicks in the gap and
  beside the card should pass through to the desktop.

## Media

- Taskbar mini-player: use the [Windows taskbar checks](TASKBAR.md#windows-verification), including simultaneous operation with the top island.

- Spotify / browser / other SMTC sources.
- SMTC seek: compare with Win+A flyout (player limitation is OK).
- Direct Yandex: consent, connect, play/pause/seek/like, quick reload, return to SMTC.
- Direct launch persistence: start from Desktop, Start and a pinned taskbar shortcut
  after closing the client; reboot with Yandex autostart both enabled and disabled.
  Existing autostart enablement must not change. Verify update-rewritten shortcuts
  are repaired, then select SMTC and reopen each supported shortcut without debug flags.
- Full data cleanup must restore owned Yandex launch settings before removing the
  backup. A write-protected shortcut must retain a retryable backup and show failure.

## Better Voice (Beta)

- Open guide from virtual mic section (no duplicate footer button).
- Devices, Start/Stop, fox transitions, meters while running.
- After Stop / leave BV tab, meter polling stops.
- VB-Cable hint + official download link opens in browser.

## Portable updates

- About: version card, Check for updates, progress when downloading.
- Settings banner shows GitHub release markdown; Later dismisses; Update installs.
- Island nag (when shown): title only + Update / Later; Later snoozes ~30 days.
- Replacing the exe preserves `%APPDATA%\Music Island\` settings.

## Portable release

- Starts without Vite.
- SmartScreen may warn on unsigned builds (documented, not a functional failure).

## Windows console suppression

- No console on manual launch, `--startup`, second launch or handoff to a newer
  portable copy. Include a profile whose install record/Run key points to another
  copy, so startup file-version probes actually run.
- No console during Direct consent/connect, quick reload and return to SMTC.
  Passive Direct recovery only reattaches; it must not restart the client.
- No console during usage enable/Refresh/retry/five-minute polling or legacy
  sidecar startup. Codex stdin/stdout IPC and sidecar log pipes still work.
- Dictation's microphone privacy action opens the Windows Settings page directly.
  Browser links, Spotify and opening the data folder also use native shell opening.
- Autostart changes, portable replacement/relaunch and confirmed data cleanup do
  not flash a terminal. Test updates/cleanup only with disposable copies/profiles.
- VB-Cable INF installation keeps elevated `pnputil` hidden. The UAC prompt and
  interactive official installer remain usable; verify install/cancel/uninstall
  on a disposable Windows environment with an actual driver package.
- Automated Windows tests in `process.rs` query the child's `GetConsoleWindow`
  (must be zero) and verify exit status and stdin/stdout/stderr pipes. These cover
  the shared launcher, not interactive UAC or external applications' behavior.

## Performance

- Collapsed idle CPU ≤1% without voice.
- Expanded Direct playback CPU ≤4%.
- Hover latency acceptable; memory stable after 30–60 minutes.

## Transparent overlay first hover

- Cold manual launch and Windows autostart: after the island appears, hover it
  for the first time. The desktop must never flash white or show a blank
  monitor-sized overlay. Repeat after sleep/wake and display reconnect.
- Repeat opening/closing, pinning and moving between the desktop and island
  controls. Clicks outside the island pass through; controls inside work,
  including settings and transport, without activating an invisible surface.
- Sweep across the entire expanded card, especially its right half and the
  Settings/Pin gutter: both hover feedback and clicks must reach the WebView.
  Layered parent attributes must be alpha 255 with `LWA_ALPHA` only; no color key.
- Repeat at Windows DPI 100/125/150/200% and with the preferred monitor changed.
  Check the intro/onboarding separately from the main overlay.
- Automated native tests verify persistent layered/input bits, initial opacity,
  recovery from zero alpha/color key, and duplicate write suppression on a hidden HWND. They do not establish visible WebView2/DWM
  behavior on the user's GPU; record that interactive result in SESSION_HANDOFF.md.

## Accessibility

- Reduced motion.
- Text truncation.
- Keyboard focus in settings.

## Dictation and graphite settings acceptance

### TinyASR

- On a fresh profile check the EN / RU / UK download, then filter for German
  and choose the FR / DE pack. Verify the badge, terms, languages and size
  follow the selected pack. Filtering for Welsh should hide TinyASR.
- Cancel and resume a download. Confirm an existing selection stays active
  until **Use model**. Check separate installed cards, switching, offline
  restart, removal of just one pack and recovery after a corrupted file.
- Dictate a short phrase and a long recording with pauses. Check automatic
  recognition within the pack, explicit language selection, Chinese scripts,
  re-transcription from History, and insertion into an editor.
- On the installed EN / RU / UK card, uncheck Ukrainian. Check that the same
  selection appears in **General → Speech language → Detect**.
  Check that English and Russian stay enabled. Disable English and confirm the
  last language cannot be unchecked. Re-enable English. Select Ukrainian
  explicitly, then return to Detect and verify Ukrainian remains unchecked.
  Switch packs and restart to check the choices persist separately.
- Run **Build Music Island for Windows** with `tinyasr_public_smoke` to check
  all 38 public downloads, their hashes, loaded languages and removal. The
  speech probe checks reference-word overlap on public FLEURS samples with
  automatic and fixed language settings. It retries the Russian and English
  samples via History with Ukrainian excluded. It does not measure microphone
  capture, global shortcut handling or insertion.

### Dictation startup on Windows

The Windows workflow compares the previous and current first-packet wait
with 50 synthetic 48 kHz input packets per setting. The log shows median and
p95 times from the recorder start command and from packet delivery. This
isolates the worker from hardware, keyboard, model loading and sound playback.
The portable runtime probe reports the initial detector load in microseconds.

On a Windows PC, compare a first press after enabling dictation, several
ordinary presses, and presses with **Delay microphone close** enabled. In
`%APPDATA%\Music Island\dictation\logs\lifecycle.log`, find `capture_start`.
`input_to_ready_ms` runs from the coordinator receiving the shortcut input
through the first sample acknowledgement. Check queue, pre-mic work,
microphone request and first samples separately. Device resolution, detector
wait and stream opening are parts of the microphone request. System input
dispatch before the coordinator, overlay rendering and the audible cue fall
outside this measurement. Confirm a quick stop prevents any late ready cue.

With the system default input selected, enable **Fast start**. Confirm that
**Keep microphone open** and **Delay microphone close** turn off. Expect
`capture_prepare success=true` before using the shortcut. During idle time
the WASAPI session must be inactive. Record twice with a pause over 30 seconds.
Expect `prepared=true` on both starts and fresh audio on the second recording.
For prepared inputs, the microphone request includes the wait for the first
packet. `input_to_cue_queued_ms` ends at submission to the mixer and excludes
speaker latency. With sounds disabled or the cue cancelled, expect `none`.
Check Escape with playback muting, switching the Windows default input,
unplugging a device, changing to a named microphone and disabling dictation.
Explicit inputs should use ordinary on-demand capture with `prepared=false`.

### General checks

Browser verification covers scoped island materials and the graphite settings chrome, RU/EN, keyboard focus, reduced motion, fixed navigation/right-only scrolling, dialogs, import preview, 0/9/99/100/— quotas, and real preview drag at multiple scales. It does not establish native recording, paste, DPI or SMTC correctness.

Native checks: run the isolated `--dictation-runtime-check` from an EXE-only folder without Handy or adjacent DLLs. Compare identical WAV/model/backend runs with Handy on the same hardware, recording cold load, recognition time and peak/private memory. Test RU/EN short/long recordings, hold/toggle/combined mode, Escape, input device removal/change, playback mute restoration, Better Voice concurrently, and focus-preserving paste into several editors (including closed target and clipboard recovery). Disabled dictation must retain neither an open microphone nor an ASR model. Hidden overlays must not animate.

For the runtime cache upgrade, start with two or more `abi1-<hash>` folders under
`dictation/runtime/handy-0.9.7`. Launch the candidate with dictation enabled,
record a phrase with an installed model, then check that the cache contains one
engine bundle and the `resources` folder. Restart the candidate and dictate again.

After a cold app start, begin speaking as soon as recording starts. The shell
and fox should be visible before the effect is ready, and Escape should still
cancel. Repeat with Waves and with reduced motion, then start a second session
and confirm the effect reuses its prepared programs. Verify the beginning of
the spoken phrase is present in the pasted text.

October 7 Handy fixes need these additional interactive Windows checks:

- Classic/Waves/Fox: hold recording and live capture show no Stop/Cancel;
  releasing the binding finishes. Toggle/combined show one working Finish.
- Classic hold: microphone and waveform have equal 14px horizontal insets.
  Fox/Waves: compare first and repeated hotkey-to-visible latency under Windows
  CPU/GPU load; the character/control must remain visible while effects initialize.
  Check hide/show, hold/toggle, expanded text and GPU context recovery. Retaining
  the canvas must not leave animation running in a hidden overlay.
- Tap/release repeatedly, then use Escape in another app; the cancel binding
  must not remain registered. Repeat with both keyboard backends and a switch.
- In a disposable profile with no usable model, starting dictation must not
  open the microphone. A cold live model load lasting over2s shows the loading
  notice; completion/failure clears it and the next session starts compact.
- With immediate unload selected, an empty or cancelled capture releases the
  model as well as a successful capture. Repeating dictation still works.

Recorded automated checks and the unperformed native interaction checks are
tracked in SESSION_HANDOFF.md; Storybook cannot establish global hotkey/paste
or microphone correctness.

Verify download cancellation/resume, network loss, insufficient space, hash mismatch, corrupt model, import cancellation, unchanged original source, and full cleanup in a disposable profile with sentinel files outside each allowed root. Confirm no paths escape through symlinks/junctions. Never test full cleanup on a real profile.

Media/intro: seek to 60 seconds then immediately Next/Previous; inject late full/timeline updates and switch source/session. Track text/container must remain fixed while only the progress fill transitions. Fresh manual launch gets the four-step wizard; existing profiles and Windows autostart do not. Skip/completion leads to intro and the hover cue; real opening dismisses it, including late event subscriptions. Test developer replay actions separately.

See [the 22 September implementation check](QA_DICTATION_2026-09-22.md) for the
recorded automated/headless results and the interactive Windows checks still open.

## Consistency and lifecycle regression matrix

- Settings: scroll Appearance/Dictation to the bottom; titlebar, scopes and left
  navigation stay fixed, and the right region reaches the window edge. Changing
  pages resets only that region before paint; reselecting the same page preserves it.
- Compare all three menus, shared primary/secondary/danger buttons, selects and
  toggles in RU/EN and keyboard/reduced-motion modes with both island materials. Panels must keep their
  dark container fills and spacing when the island material changes. Preserve the fox composition and island material.
- About: developer switch exposes/removes its page. Replay onboarding and replay
  startup/hint are separate actions. Repeat rapidly; late completion from an older
  generation must not close the new intro. Autostart must not open the wizard.
- Move rapidly across the top edge at least 200 times, including during opening and
  closing. The collapsed gesture strip must recover; check pin/unpin and settings
  coexistence on Windows DPI 100/125/150/200% and multiple monitors.
- Play feedback covers the island background without moving the Play button. Like
  remains reversible. Check keyboard origin, rapid taps and reduced motion.
- Imported GigaAM appears as downloaded and selected while unloaded, including with
  dictation off and filters active. Enabling/disabling must preserve that distinction.
- History: more than 100 entries, audio expiry versus kept entries, missing audio,
  database upgrade and locked database. Use fixtures for corrupt paths/reparse points.
- Tray Quit: idle, loaded model, active capture, recognition, download, and simultaneous
  Better Voice. Repeated clicks start one cleanup. Expect `shutdown: resources released`
  ordinarily; investigate either deadline log. Process must disappear within 10s.
  Reopen after quitting and confirm devices work and partial downloads remain recoverable.

Latest recorded evidence: [23 September consistency pass](QA_CONSISTENCY_2026-09-23.md).

### 3.0.3 Windows paste regression

- Copy a distinct marker, dictate a different phrase into the target editor, and
  repeat with the target busy for more than the previous 60ms restore delay.
- Repeat with clipboard history/manager enabled, and Ctrl+V, Ctrl+Shift+V and
  Shift+Insert. The target must receive the transcript, never the saved marker.
- In Restore mode, an acknowledged target read restores the old clipboard after
  the quiet period. Unknown/third-party first readers keep the transcript at
  timeout; this is a deliberate safe fallback for late/manual paste.
- Copy new content while a paste waits: it must survive transaction completion.
- Enable auto-submit, change foreground windows while waiting: Enter must not go
  to the new window. Injection/setup failures must offer the existing Copy action.
- In Classic hold mode, verify both label gaps are 9px and outer insets 14px.
- Reopen General and switch all themes; thumbnails match the production renderer,
  and the selected live preview and settings controls remain functional.
