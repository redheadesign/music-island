# Releases

Music Island ships as a **portable** `music-island.exe` under GPL-3.0-or-later. That remains the forever distribution model: users download or auto-update the same single file from GitHub Releases. There is no installer requirement.

## 3.4.1 release

Music Island 3.4.1 shipped on December 2, 2026 from commit `7944908ff1d7aded8c240d6f83e2f84f9d68f662`. The release owner tested Windows build 103 and confirmed that the glass stays steady when opening the island. The published Windows x64 executable matches the tested file and the official build artifact at 78,355,456 bytes with SHA-256 `2d374a59d5b37584825c5312bda5c6d8566b67504ab2abf371a4521709304313`. The Windows renderer test compared live and cached pixels at 100% and 150% scaling. [Release](https://github.com/redheadesign/music-island/releases/tag/v3.4.1) · [Windows build](https://github.com/redheadesign/music-island/actions/runs/46958776182) · [Build artifact](https://github.com/redheadesign/music-island/actions/runs/46958776182/artifacts/15649409740) · [Release notes](releases/3.4.1-release-notes.md)

## 3.4.0 release

Music Island 3.4.0 shipped on December 2, 2026 from commit `c6c605353ad6d2d5478a23e29d64da0a29099393`. The Windows x64 executable is 78,346,752 bytes with SHA-256 `8da835cc1cf143ecb03afb1c0264519a00f49c9c433b89e7fe9c659adf3b75b5`. The Windows runner passed the component, Rust and portable runtime checks. The release owner confirmed immediate glass and working dictation on the downloaded candidate. [Release](https://github.com/redheadesign/music-island/releases/tag/v3.4.0) · [Windows build](https://github.com/redheadesign/music-island/actions/runs/46938961308) · [Build artifact](https://github.com/redheadesign/music-island/actions/runs/46938961308/artifacts/15638889212) · [Release notes](releases/3.4.0-release-notes.md)

## 3.3.2 release

Music Island 3.3.2 shipped on December 1, 2026 from commit `a82e317f9721a0040f1419cb262be6f36f979fcc`. The Windows x64 executable is 78,593,024 bytes with SHA-256 `40b6441d43a5a38aae80404d1824009e76448639545cbe04a25632b9c03f0e25`. The Windows runner passed the component, Rust and portable runtime checks and verified the draft assets. The public update endpoint returns 3.3.2, and the downloaded executable matches the runner checksum. [Release](https://github.com/redheadesign/music-island/releases/tag/v3.3.2) · [Windows build](https://github.com/redheadesign/music-island/actions/runs/46644062394) · [Build artifact](https://github.com/redheadesign/music-island/actions/runs/46644062394/artifacts/15486978956) · [Release notes](releases/3.3.2-release-notes.md)

The release owner approved the playback and motion changes on the preceding Windows candidate. The release build changes only version metadata and documentation. The candidate's native hover runs delivered all first clicks, with one cold opening above the 31.25 ms target on each runner. [Candidate](https://github.com/redheadesign/music-island/actions/runs/46628056483) · [Replay](https://github.com/redheadesign/music-island/actions/runs/46634967527)

## 3.3.1 release

Music Island 3.3.1 shipped on November 29, 2026 from commit `c3d37527007317023c6d54159c697de4476cfef2`. The Windows x64 executable is 78,588,928 bytes with SHA-256 `976227559dd8655e602c23fa5d64dd98b5ddd2c590e169449b0c5d3d91952680`. The Windows runner verified migration of an existing runtime cache. The release owner confirmed dictation worked and the cache shrank to about 75 MB on their Windows profile. The public update endpoint returned 3.3.1 and its checksum matched the tested executable. [Release](https://github.com/redheadesign/music-island/releases/tag/v3.3.1) · [Windows build](https://github.com/redheadesign/music-island/actions/runs/46269364788) · [Build artifact](https://github.com/redheadesign/music-island/actions/runs/46269364788/artifacts/15313588452) · [Release notes](releases/3.3.1-release-notes.md)

## 3.3.0 release

[Music Island 3.3.0](https://github.com/redheadesign/music-island/releases/tag/v3.3.0) shipped on November 27, 2026 from commit `16749c9c5454b9dd304df00a67ae991df8f646ff`. The Windows x64 executable is 78,240,768 bytes. Its SHA-256 is `0bdf084e1c440459297066f3a7268158d43e2193652fe6556bc27ab317cd5bf6`. The public update endpoint returned 3.3.0 and the published checksum matched. [Windows build](https://github.com/redheadesign/music-island/actions/runs/46030743602) · [Asset verification](https://github.com/redheadesign/music-island/actions/runs/46038406865) · [English release notes](releases/3.3.0-release-notes.md)

The public model install check confirmed that the streaming upgrade reused all 255,356,395 bytes of the compact package and the compact model still worked after removing the full package. The first desktop run timed out while starting the test WebView. A fresh runner passed with the same executable. The hover comparison delivered all 200 first clicks at 96 DPI and 64 Hz. The accepted-gesture p99 was 25.5 ms. One cold opening took 52.1 ms against a 31.25 ms target. The release owner chose to publish the verified model build at that point. [Model install check](https://github.com/redheadesign/music-island/actions/runs/46034481227) · [Hover measurements](https://github.com/redheadesign/music-island/actions/runs/46030743602/attempts/1)

## 3.2.2 release

[Music Island 3.2.2](https://github.com/redheadesign/music-island/releases/tag/v3.2.2) shipped on November 24, 2026. Tag `v3.2.2` points to `fbabc6b935fe95c0f5a2d20f1a0324e8b191841c`. The [approved Windows x64 build](https://github.com/redheadesign/music-island/actions/runs/45359442753) produced a 77,871,104-byte executable with SHA-256 `a8742a6c2ee3864e7833891d82f470879822c969a574eab16820ccd836ef41e3`. The bundled dictation smoke test passed. The published assets match the approved build, and the public update endpoint returns this release. [Release notes](releases/3.2.2-release-notes.md)

## 3.2.1 release

[Music Island 3.2.1](https://github.com/redheadesign/music-island/releases/tag/v3.2.1) shipped on November 18, 2026. Tag `v3.2.1` points to `5b0d0b3798db100c41a316eaa3938c23df875839`. The [Windows x64 build](https://github.com/redheadesign/music-island/actions/runs/44326383052) produced a 77,433,344-byte executable with SHA-256 `e7a9c3b09f7b0df652fe4bf90c7c81cccec1ac3198bf723aadb6dd6840bc7662`. The downloaded EXE passed the bundled dictation runtime check on Windows. [Release notes](releases/3.2.1-release-notes.md)

## 3.2.0 release

[Music Island 3.2.0](https://github.com/redheadesign/music-island/releases/tag/v3.2.0) shipped on November 18, 2026. Tag `v3.2.0` points to `e80b4d8050a82e68b7fa007526403e3743787783`. The signed-off Windows x64 executable from [the portable build](https://github.com/redheadesign/music-island/actions/runs/44278074028) is 77,462,528 bytes. Its SHA-256 is `73070a6b53dfb381d3654b7f88ea57807defb7bd0f04d4bb35a1aa233082b081`. [Release notes](releases/3.2.0-release-notes.md)

## 3.1.0 release

Release tag
`v3.1.0` and the English body in [3.1.0 release notes](releases/3.1.0-release-notes.md).
Upload the exact `music-island.exe`, `SHA256.txt`, and
`THIRD_PARTY_NOTICES.md` in `release/v3.1.0-ui/`. The Windows x64 executable is
76,886,528 bytes. SHA-256:
`b625365a6357eb31a97926f6ec73436f48b71b731b0150fe61b36b1d24201abe`.
The earlier `release/v3.1.0/` packet is superseded and must not be uploaded.

## 3.0.4 release

The user accepted the tested build and explicitly authorized publication on
2026-10-21. Publish the exact packet under `release/v3.0.4/`: `music-island.exe`,
`SHA256.txt` and `THIRD_PARTY_NOTICES.md`, with tag `v3.0.4` and the English
body in `docs/releases/3.0.4-release-notes.md`. Do not rebuild the accepted EXE.
The executable is 76,377,600 bytes, SHA-256
`be890622ed301005686b6dac765f5c5f86547aa7f415696e492685403557629c`.

Following October 21 dictation regressions, withdraw the
3.0.3 Windows clipboard experiment and hold pipeline ownership through queued
insertion. Preserve appearance and rendering changes. The earlier fixed-delay
limitation and unconfirmed native heap-corruption cause remain documented in
[rollback QA](QA_DICTATION_ROLLBACK_3_0_4.md).

## 3.0.3 release

The user accepted revision 2 after Windows testing and authorized publication on
2026-10-20. Publish the exact accepted packet under `release/v3.0.3-r2/`:
`music-island.exe`, `SHA256.txt` and `THIRD_PARTY_NOTICES.md`, using the English
body in `docs/releases/3.0.3-release-notes.md`. The version tag is `v3.0.3`.
Do not rebuild the accepted executable or commit generated release artifacts.

The executable is 76,403,200 bytes (72.86 MiB), SHA-256
`347a12a958273a84e7b2e1438e84e8072d4ade1a68600a930a7181c22b4e07ca`.
The earlier `release/v3.0.3` packet is superseded and must not be uploaded.
Verification and user acceptance are recorded in
[3.0.3 release QA](QA_RELEASE_3_0_3.md). This patch fixes Windows clipboard timing,
compacts Classic spacing, improves Fox/effect rendering and language formatting,
and defaults the theme picker to Fox, Waves, Classic while preserving saved choices.

## 3.0.2 release

The user accepted the final Windows candidate and authorized publication on
2026-10-12. Publish the exact tested packet under `release/v3.0.2-direct-launch/`:
`music-island.exe`, `SHA256.txt` and `THIRD_PARTY_NOTICES.md`, with the English
body from `docs/releases/3.0.2-release-notes.md`. Generated files stay ignored.

The executable is 76,391,936 bytes (72.85 MiB), SHA-256
`d801d5b05b0ad61a843cc909818bd6c13813dcaabcd2244227bbfb73c550cc84`.
Verification and user acceptance are recorded in
[Direct launch release QA](QA_DIRECT_LAUNCH_3_0_2.md); the optimization review is
in [build review](REVIEW_BUILD_3_0_2.md).

The earlier `release/v3.0.2/`, `release/v3.0.2-input-fix/` and
`release/v3.0.2-optimized/` packets are superseded. Do not publish them.
Reuse the approved executable without rebuilding unless compiled inputs change.

## Manual release checklist

1. Bump versions in `package.json` / `package-lock.json`, `src-tauri/Cargo.toml` / `Cargo.lock`, `src-tauri/tauri.conf.json`, and `APP_VERSION` in `src/features/settings/SettingsPanel.tsx`. The updater reads the Cargo package version at compile time.
2. Refresh `CHANGELOG.md` and the public `README.md` status line.
3. Push the candidate branch. Select it in **Run workflow** on [Build Music Island for Windows](https://github.com/redheadesign/music-island/actions/workflows/portable-windows.yml).
4. Check the frontend, Storybook, Rust and portable build results on the GitHub runners. Keep the build outputs and caches on the runners.
5. Record the run URL, source commit and artifact link. Verify the executable against the included checksum on a Windows runner:

```powershell
$hash = (Get-FileHash -Algorithm SHA256 release/music-island.exe).Hash.ToLowerInvariant()
if ((Get-Content release/SHA256.txt -Raw).Trim() -ne "$hash  music-island.exe") { throw "SHA256 mismatch" }
```

6. Verify the artifact on Windows before upload: embedded frontend assets and version, startup/restart, overlay and Settings windows, real taskbar visibility/input/autohide, configured media-provider authority, and reconnect of each explicitly enabled usage provider without another consent toggle.
7. Select `app_release_draft` on the candidate's build dispatch. After the requested checks pass, the Windows runner reads `docs/releases/<version>-release-notes.md`, stages a draft targeting the build commit and verifies the size and SHA-256 of its three uploaded assets. The updater expects the exact names `music-island.exe` and `SHA256.txt`. The third file is `THIRD_PARTY_NOTICES.md`.
8. Publish the verified draft as the latest stable release after release approval. Check that `releases/latest` returns the new version and the version tag resolves to the tested commit.

Write public release notes and changelog entries in English for the repository's
English-speaking audience. Keep the versioned release-notes file and the published
GitHub Release body in sync when correcting the copy.

## Portable auto-update (shipped)

On start and from Settings → About, the app:

1. Queries `https://api.github.com/repos/redheadesign/music-island/releases/latest`.
2. Compares versions and, when newer, requires the exact `music-island.exe` and `SHA256.txt` assets.
3. Downloads the checksum and executable, verifies the executable's SHA-256 and PE magic, then stages and replaces the running exe, relaunches via a Unicode-safe PowerShell helper, and cleans `.old` / staging.

Config lives in `%APPDATA%\Music Island\`, so replacing the exe preserves settings. Keep `identifier` and `productName` stable across releases.

The 3.0 runtime keeps this single-file channel. The taskbar player is a same-process native Win32 child rather than a WebView, assistant limits remain separate local opt-ins, and island/taskbar layout preferences remain ordinary schema-compatible config values. None of these features adds an installer, account proxy or background service.

## Optional later: Authenticode

Code-signing the portable exe reduces SmartScreen friction. It does **not** change the update model (still GitHub → replace exe). `SHA256.txt` is required for every release consumed by Music Island 2.0 or later. The checksum protects against a mismatched or corrupted asset under the existing GitHub HTTPS trust model; it is not proof of publisher identity.

The Tauri plugin updater with signed `latest.json` bundles is **not** required for Music Island’s portable channel.

## Dictation bundle prerequisite

The Windows workflow sets up CMake, Vulkan SDK, baseline ONNX Runtime 1.24.2 and VC143 redistributable files as described in [DICTATION.md](DICTATION.md). It runs `npm run tauri:build` to embed the native dictation runtime and package the portable EXE. Keep the exact Cargo locks, Handy MIT attribution, native dependency notices and bundle hash manifest. Keep generated runtime bundles and EXEs out of Git.

The `tauri:build` script now supplies `--no-bundle` by default, so the plain command
also creates the portable EXE without downloading NSIS or producing an installer.

The optional recognition weights are separate downloads with their own
licenses. The EXE bundles the small Silero VAD and GigaAM vocabulary.

## 3.0 preparation

Version 3.0.0 was approved for publication by the user on 2026-09-23. Changelog/release copy: `docs/releases/3.0-release-notes.md`; Russian post: `docs/releases/telegram-3.0.md`. The Handy baseline and upgrade checklist remain in HANDY_ADAPTATIONS.md.

`npm run media:serve` starts the local-only export receiver. Open Screens/Release3 in Storybook on 127.0.0.1:6006 and choose “Export all 9 images”. Six English WebPs are saved to docs/media/v3, their 2x PNG masters to release/media-3.0/masters, and exactly three Russian PNGs to docs/releases/3.0.

Screens/Release3Motion provides the EN 16:9 and RU 9:16 timeline. The timing and soundtrack live in `src/stories/release/release3Motion.config.json`. Export 1380 frames (46 seconds at 30 fps) per locale, then run `npm run media:encode`. The start-frame control resumes an interrupted export; source frames live in .local/release3-frames. MP4s and posters are saved to release/media-3.0. All captures use fictional fixtures and actual components. They are demonstrations, not performance benchmarks.

Current RU and EN films use the same existing Mixkit recording, Tech House vibes,
with recorded sea/cricket ambience. No mandatory audio attribution is required. Sources, parameters and disclosure are documented in
[media sources](releases/3.0-media-sources.md). Full instructions for all three
concepts, archives and sound design: [MOTION_PRODUCTION.md](MOTION_PRODUCTION.md).
Use `npm run media:encode -- continuous-ru rhythm-ru` for the two new RU films.
The previous Scott Buckley attribution remains with archived versions only.

Run `node scripts/verify-release-media.mjs` after encoding. It verifies image sizes,
decodes all four complete videos, checks frame count/audio, reads the final QR through
jsQR and writes the ignored media manifest with SHA-256 hashes. Visual review of
all scenes and transitions remains required.

Do not commit native binaries, frame sequences or PNG masters. Keep the versioned web images, Telegram images and editable Storybook sources. Publication is an explicit separate action. For 3.0 the user approved publication after local app use; the latest normal automated/native GUI checks were not rerun, as recorded in QA_RELEASE_3.md.

The theme comparison slider exists only in release scenes: two copies of the same
settings component are clipped by a deterministic wipe. The application still uses
its normal theme toggle. Keep nine seconds for the final download steps and QR.

Encode adaptations sequentially. The exporter uses H.264 CRF 18 / medium with
two encoder threads and one filter thread to keep the desktop responsive. Finish
portable compilation before encoding on machines with limited CPU or memory.

The README leads with the refreshed English video poster linked to the 3.0 MP4
release asset. All six feature images use current components over the approved
dark Paper Warp. Native binaries, full-resolution masters, frame sequences, stock
audio and dated movie archives remain outside Git. Publish only the finished films
as Release assets alongside music-island.exe, SHA256.txt and THIRD_PARTY_NOTICES.md.
