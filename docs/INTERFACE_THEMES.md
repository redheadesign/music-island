# Island appearance

Music Island has one graphite settings window. Appearance opens on the live island and its draggable controls. Below the catalog, choose Classic or Glass, then a color palette or a custom accent. The monitor and opening delay are available in the same panel. Glass adds a switch for the playback wave.

The island material also applies to the floating dictation capsule. Both previews use the production surfaces. Classic, Waves and Fox in Dictation choose the recorder artwork independently, so switching the island material keeps the selected artwork and recording session. Settings pages, onboarding, dialogs and the taskbar player use the regular graphite controls and spacing. Existing profiles keep their chosen island material, palette and layout. The former settings color-scheme preference is removed on migration.

## Glass

Player buttons and floating actions draw icons directly over the player, artwork or desktop. The icon responds to hover, press and selection. Its full click area and keyboard focus ring remain. Forced colors can supply a system background for floating actions. Hovering over the speaker or focusing it with the keyboard reveals the volume slider and percentage below the controls. Both rows keep their positions.

Island color offers six preset pairs and a custom color picker that opens on click. Switching presets keeps the saved custom color. Until the current track supplies usable artwork colors, the progress bar and selected controls use the palette. The same fallback covers decode failures and monochrome images.

Once a cover resolves, the progress bar uses its dominant hue with the contrast adjustment and subtle neutral gradient from 3.4.2. Selected buttons, system volume, the collapsed indicator, playback rings and particles follow the cover. The palette stays available to settings and the recorder. Explicit wave and particle colors in advanced settings apply when no cover color is available.

The player uses a bundled high-resolution rim derived from Glisse. Desktop frost is rendered once by Windows. Browser previews use a precomputed displacement map. The compact recorder uses a smooth stroke that follows its silhouette at fractional display scales. [Glisse source](https://github.com/0kzh/glisse/tree/4922c852a6866ee9991d2f8c715bb1cfbe7aa2b9) · [Third-party notices](../THIRD_PARTY_NOTICES.md)

In Appearance, the five Glass sliders control transparency, background blur, pointer parallax, highlight intensity and edge thickness. Changes apply live to the player, its attached widgets and the recording capsule. Zero blur preserves sharp desktop detail; zero transparency gives an opaque surface. Text-bearing surfaces have a lower transparency ceiling for legibility. The Glass reset restores just these five values. Classic preserves them for the next switch.

On Windows 11, the transparent island and recorder windows report their visible surface geometry to Windows Composition. Its host backdrop brush samples and blurs the desktop inside those silhouettes. The WebView receives an availability flag. The browser preview uses its own page backdrop. With Windows transparency effects disabled, high contrast enabled, or on a Windows version without host backdrop support, the native windows use a solid reading surface. [Windows host backdrop brush](https://learn.microsoft.com/en-us/windows/win32/api/dwmapi/ne-dwmapi-dwmwindowattribute)

## Preview background

Both island themes use the ASCII fox scene in the editor and other preview backgrounds. The shared renderer draws up to 24 frames per second while visible. Reduced motion uses a still frame. The scene is independent of the optional music wave.

## Playback wave

Glass draws two soft wave fronts in artwork colors. With Direct Yandex Music connected and process-audio consent enabled, bass attacks brighten both fronts and gently change their motion. In Appearance, the playback background has a bass flash brightness slider. At 0% the wave keeps its base animation with no extra light on bass hits. At 50% the added brightness is halved. The default is 100%. The response uses separate attack and release smoothing, corrected for elapsed time. [Butterchurn AudioLevels](https://github.com/jberg/butterchurn/blob/fbac2f6bab62fd9c6a50ebbeb29359c5eb05903e/src/audio/audioLevels.js#L75-L109) · [Third-party notice](../THIRD_PARTY_NOTICES.md)

The player filters stale audio events when tracks change. A lost audio heartbeat triggers a retry while the island stays open. Pause fades the wave and stops capture. System reduced transparency and reduced motion are respected. The falling particles and seek bar are independent of the bass envelope.

## Extending the materials

Add a stable ID to `INTERFACE_THEMES` in `src/shared/lib/interfaceTheme.ts`, a Russian and English label, a base material and any token overrides in `roles`. The Appearance radio group reads the registry and the CSS build emits those roles at the island's theme scope. Declare `playbackWave` for materials that support it.

The Foundations / InterfaceTheme story applies a third, workshop-only material to the production player inside a regular settings window. Screens / Settings checks keyboard selection, persistence, layout order and the surrounding window's computed typography, colors and spacing.
