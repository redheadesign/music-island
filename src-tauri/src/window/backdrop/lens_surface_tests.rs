use super::*;
use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_WARP;

fn settings() -> DesktopLensSettings {
    DesktopLensSettings {
        region: 0,
        bend: 0.8,
        dispersion: 0.0,
        depth: 0.0,
        snapshot: false,
        reduced_motion: true,
    }
}

fn surfaces() -> Vec<BackdropRegion> {
    let body = BackdropRegion {
        left: 8.,
        top: 0.,
        width: 60.,
        height: 30.,
        radii: [0., 0., 9., 9.],
        opacity: 1.,
        frost: Some(0.),
        blur_radius: None,
        bend: None,
        dispersion: None,
        compact_optics: false,
    };
    let widget = BackdropRegion {
        left: 20.,
        top: 42.,
        width: 40.,
        height: 24.,
        radii: [12.; 4],
        ..body.clone()
    };
    vec![body, widget]
}

#[test]
fn a_busy_capture_retains_only_the_presented_silhouettes_still_in_place() {
    let regions = surfaces();
    let scene = |regions: &[BackdropRegion]| LensScene::from_regions(regions, 1.5, 0.6, settings()).unwrap();
    let body = scene(&regions[..1]);
    let all = scene(&regions);
    assert!(all.retains(&body.surfaces), "a new widget must not flash the player");
    let mut fading = regions.clone();
    fading[1].opacity = 0.6;
    assert!(scene(&fading).retains(&all.surfaces));
    fading[1].left += 0.25;
    assert!(!scene(&fading).retains(&all.surfaces));
    assert!(!body.retains(&all.surfaces));
    fading.push(BackdropRegion { left: 220., ..regions[1].clone() });
    assert!(!scene(&fading).retains(&all.surfaces), "moving and adding widgets cannot reuse a stale mask");
    let new_dpi = LensScene::from_regions(&regions, 2., 0.6, settings()).unwrap();
    assert!(!new_dpi.retains(&all.surfaces));
}

#[test]
fn a_height_change_invalidates_pixels_even_if_the_output_texture_still_fits() {
    let mut plates = surfaces();
    let layout = |regions: &[BackdropRegion]| {
        LensScene::from_regions(regions, 1.5, 0.6, settings()).unwrap()
    };
    let original = layout(&plates);
    let output = LensLayout::capture_band(400., 320., 1.5, 0.6);
    for delta in [0.125, 12., 48.] {
        plates[0].height = 30. + delta;
        plates[1].top = 42. + delta;
        let next = layout(&plates);
        assert!(output.contains(next.bounds));
        assert!(!next.retains(&original.surfaces));
        assert!(!original.retains(&next.surfaces));
    }
}

#[test]
fn a_cached_crop_must_include_the_filter_margin_except_at_the_monitor_edge() {
    let mut plates = surfaces();
    plates[1].frost = Some(1.);
    plates[1].dispersion = Some(1.);
    let scene = LensScene::from_regions(&plates, 2., 0.6, settings()).unwrap();
    let client = POINT::default();
    let monitor = SizeInt32 { Width: 1920, Height: 1080 };
    let mut crop = RECT { left: 0, top: 0, right: 320, bottom: 190 };
    // Widget bottom = 132 px, margin = 3 * 16 + 10 + 1 px.
    let subset = scene.inside_crop(client, crop, monitor, None).unwrap();
    assert_eq!(subset.surfaces.len(), 1);
    crop.bottom += 1;
    assert_eq!(scene.inside_crop(client, crop, monitor, None).unwrap(), scene);
    crop.bottom = 149;
    let edge = SizeInt32 { Height: crop.bottom, ..monitor };
    assert_eq!(scene.inside_crop(client, crop, edge, None).unwrap(), scene);
}

#[test]
fn opening_and_closing_the_volume_row_reserves_one_crop_until_the_stack_settles() {
    let start = Instant::now();
    let monitor = SizeInt32 { Width: 3840, Height: 2160 };
    let client = POINT { x: 100, y: 0 };
    for scale in [1., 1.25, 1.5, 2.] {
        let stack = |extra: f64| {
            let mut plates = surfaces();
            plates[0].height += extra;
            plates[1].top += extra;
            LensScene::from_regions(&plates, scale, 0.6, settings()).unwrap().bounds
        };
        let mut previous = stack(0.);
        let mut hold = None;
        let mut first_crop = None;
        let output = output_bounds(None, previous, previous);
        for i in 1..=96 {
            let next = stack(f64::from(48 - (48_i32 - i).abs()));
            let now = start + Duration::from_millis(i as u64 * 8);
            hold = reserve_crop(hold, previous, next, now);
            let (crop, origin) = next.capture_geometry(active_crop(hold, now), client, monitor).unwrap();
            assert_eq!(crop, *first_crop.get_or_insert(crop));
            assert!(output.contains(next));
            assert_eq!(origin, next.origin_in_crop(client, crop));
            previous = next;
        }
        let end = start + Duration::from_millis(96 * 8);
        // A fading widget cannot keep the enlarged crop alive indefinitely.
        hold = reserve_crop(
            hold,
            previous,
            LensLayout { opacity: 0.5, ..previous },
            end + Duration::from_millis(80),
        );
        let settled = active_crop(hold, end + REVEAL_CROP_HOLD);
        assert!(settled.is_none());
        let (tight, _) = previous.capture_geometry(settled, client, monitor).unwrap();
        assert!(tight.bottom < first_crop.unwrap().bottom);
    }
}

#[test]
fn a_late_widget_can_move_beyond_the_warm_band_without_resizing_the_output() {
    let mut plates = surfaces();
    let warm = LensLayout::capture_band(400., 320., 1.5, 0.6);
    let body = LensScene::from_regions(&plates[..1], 1.5, 0.6, settings()).unwrap();
    let output = output_bounds(None, warm, body.bounds);
    plates[1].top = 320. - plates[1].height + ROW_RESERVE;
    let expanded = LensScene::from_regions(&plates, 1.5, 0.6, settings()).unwrap();
    assert!(!warm.contains(expanded.bounds));
    assert!(output.contains(expanded.bounds));
    assert_eq!(output_bounds(Some(output), body.bounds, expanded.bounds), output);
    assert_eq!(LensLayout::capture_band(400., 320., 4., 0.6).with_row_reserve().height, 1024);
}

#[test]
fn opening_reuses_the_output_and_samples_the_same_desktop_pixel_as_widgets_mount() -> Result<()> {
    let (device, context) = gpu_device(D3D_DRIVER_TYPE_WARP)?;
    let gpu = LensDevice::from_device(device, context)?;
    let mut plates = surfaces();
    plates.push(BackdropRegion { top: 75., ..plates[1].clone() });
    let warm = LensLayout::capture_band(110., 130., 1., 0.);
    let origin = POINT { x: 11, y: 7 };
    let mut output = None;
    for count in [1, 2, 3, 1] {
        let scene = LensScene::from_regions(&plates[..count], 1., 0., settings()).unwrap();
        let placement = output_bounds(output, warm, scene.bounds);
        assert!(placement.contains(scene.bounds));
        if let Some(first) = output { assert_eq!(placement, first); }
        let tight = render_coordinates_at(&gpu, scene.clone(), origin)?;
        let x = (scene.bounds.left - placement.left + 30) as usize;
        let y = (scene.bounds.top - placement.top + 15) as usize;
        let crop = RECT { right: scene.bounds.width as i32 + 40, bottom: scene.bounds.height as i32 + 24, ..Default::default() };
        let reserved = render_coordinates_in(&gpu, scene.clone(), origin, placement, crop)?;
        assert_eq!(reserved[y * placement.width as usize + x], tight[15 * scene.bounds.width as usize + 30]);
        output = Some(placement);
    }
    Ok(())
}

#[test]
fn animated_height_preserves_the_desktop_and_the_transparent_widget_gap() -> Result<()> {
    let (device, context) = gpu_device(D3D_DRIVER_TYPE_WARP)?;
    let gpu = LensDevice::from_device(device, context)?;
    let client = POINT { x: 8, y: 0 };
    let monitor = SizeInt32 { Width: 512, Height: 384 };
    for scale in [1., 1.25, 1.5, 2.] {
        let warm = LensLayout::capture_band(120., 104., scale, 0.);
        let output = warm.with_row_reserve();
        for extra in [0., 3.25, 21.5, 40., 27.75, 4.5, 0.] {
            let mut plates = surfaces();
            plates[0].height += extra;
            plates[1].top += extra;
            let x = (38. * scale) as i32;
            let gap = ((plates[0].height + 6.) * scale) as i32;
            let at = |y: i32| (y * output.width as i32 + x) as usize;
            for bend in [0., 0.65] {
                let lens = DesktopLensSettings { bend, dispersion: bend, ..settings() };
                let scene = LensScene::from_regions(&plates, scale, 0., lens).unwrap();
                let (crop, origin) = scene.bounds.capture_geometry(Some(output), client, monitor)?;
                let pixels = render_coordinates_in(&gpu, scene, origin, output, crop)?;
                assert_eq!(pixels[at(gap)], [0; 4], "gap at {scale}x, row {extra}");
                assert_eq!(pixels[at(gap + (18. * scale) as i32)][3], 255);
                let y = (12. * scale) as i32;
                if bend == 0. {
                    assert_eq!(pixels[at(y)], [((client.x + x) * 2) as u8, y as u8, 17, 255]);
                }
            }
        }
    }
    Ok(())
}

#[test]
fn live_and_cached_reveal_frames_show_the_same_desktop_pixels() -> Result<()> {
    let (device, context) = gpu_device(D3D_DRIVER_TYPE_WARP)?;
    let gpu = LensDevice::from_device(device, context)?;
    let mut plates = surfaces();
    plates[0].left = 90.;
    plates[0].top = 14.;
    plates[1].left = 56.;
    plates[1].top = 60.;
    let client = POINT { x: 14, y: 3 };
    let monitor = SizeInt32 { Width: 350, Height: 188 };
    for scale in [1., 1.5] {
        let band = LensLayout::capture_band(238., 170., scale, 0.);
        for count in [1, 2] {
            let scene = LensScene::from_regions(
                &plates[..count], scale, 0., DesktopLensSettings { bend: 0., ..settings() },
            ).unwrap();
            let mut reference = None;
            // The UI can redraw the cache between any two WGC callbacks,
            // both before and after the wide reveal crop expires.
            for warm in [Some(band), None] {
                let (crop, live) = scene.bounds.capture_geometry(warm, client, monitor)?;
                let cached = scene.bounds.origin_in_crop(client, crop);
                for origin in [cached, live] {
                    let pixels = render_coordinates_in(&gpu, scene.clone(), origin, band, crop)?;
                    for (_, plate) in &scene.surfaces {
                        let x = plate.left + plate.width as i32 / 2;
                        let y = plate.top + plate.height as i32 / 2;
                        let index = ((y - band.top) * band.width as i32 + x - band.left) as usize;
                        assert_eq!(pixels[index], [((client.x + x) * 2) as u8, (client.y + y) as u8, 17, 255]);
                    }
                    if let Some(first) = &reference {
                        assert!(first == &pixels, "desktop shifted at scale {scale} with {count} surfaces");
                    } else {
                        reference = Some(pixels);
                    }
                }
            }
        }
    }
    Ok(())
}

#[test]
fn first_present_blends_monotonically_without_an_unfiltered_frame() -> Result<()> {
    let (device, context) = gpu_device(D3D_DRIVER_TYPE_WARP)?;
    let gpu = LensDevice::from_device(device, context)?;
    let body = surfaces().remove(0);
    for (host, lens) in [(1.0, 1.0), (0.32, 0.8), (0.0, 1.0)] {
        for mix in [0.0, 0.25, 0.5, 0.75, 1.0] {
            let under = super::super::handoff_underlay(host, lens, mix);
            let plates = [
                BackdropRegion { opacity: f64::from(under), ..body.clone() },
                BackdropRegion { opacity: f64::from(lens * mix), ..body.clone() },
            ];
            let scene = LensScene::from_regions(&plates, 1., 0., settings()).unwrap();
            let width = scene.bounds.width as usize;
            let centre = render_coordinates(&gpu, scene)?[width * 15 + 30];
            let expected = 255.0 * (host + mix * (lens - host));
            assert!((f32::from(centre[3]) - expected).abs() <= 2.0,
                "host={host}, lens={lens}, mix={mix}, pixel={centre:?}, expected alpha {expected}");
        }
    }
    Ok(())
}

#[test]
fn shared_crop_respects_overrides_and_keeps_distant_widgets_on_the_system_material() {
    let mut regions = surfaces();
    regions[1].bend = Some(0.);
    regions[1].dispersion = Some(0.5);
    regions[1].frost = Some(0.25);
    regions.push(BackdropRegion {
        top: 1800.,
        ..regions[1].clone()
    });
    let scene = LensScene::from_regions(&regions, 2., 0.8, settings()).unwrap();
    assert_eq!(
        (
            scene.bounds.left,
            scene.bounds.top,
            scene.bounds.width,
            scene.bounds.height
        ),
        (16, 0, 120, 132)
    );
    assert_eq!(scene.surfaces.len(), 2);
    let (index, widget) = scene.surfaces[1];
    assert_eq!(index, 1);
    assert_eq!(widget.bend, 0.);
    assert_eq!(widget.dispersion, 5.);
    assert_eq!(widget.radii, [24.; 4]);
    assert_eq!(widget.frost, lens_blur_sigma(0.25, 2.));
}

#[test]
fn cached_crop_keeps_the_player_and_nearby_widget_when_a_far_widget_appears() {
    let mut regions = surfaces();
    regions.push(BackdropRegion {
        top: 220.,
        ..regions[1].clone()
    });
    let scene = LensScene::from_regions(
        &regions,
        2.,
        0.,
        settings(),
    )
    .unwrap();
    assert_eq!(scene.surfaces.len(), 3);
    let crop = RECT {
        left: 46,
        top: 0,
        right: 186,
        bottom: 165,
    };
    let monitor = SizeInt32 {
        Width: 2560,
        Height: 1440,
    };
    let covered = scene
        .inside_crop(POINT { x: 40, y: 25 }, crop, monitor, None)
        .unwrap();
    assert_eq!(
        covered
            .surfaces
            .iter()
            .map(|(index, _)| *index)
            .collect::<Vec<_>>(),
        vec![0, 1]
    );
    assert_eq!(
        (
            covered.bounds.left,
            covered.bounds.width,
            covered.bounds.height
        ),
        (16, 120, 132)
    );
    assert!(scene
        .inside_crop(POINT { x: 800, y: 200 }, crop, monitor, None)
        .is_none());
}

/// Render our own coordinate ramp into an off-screen WARP texture. This exercises
/// the shipping DX11 viewport, blend state, sampling transform and HLSL using
/// actual pixels on CI, with no monitor capture or interactive session.
#[test]
fn optical_pixels_preserve_the_gap_and_refract_each_plate() -> Result<()> {
    let (device, context) = gpu_device(D3D_DRIVER_TYPE_WARP)?;
    let gpu = LensDevice::from_device(device, context)?;
    let mut plates = surfaces();
    plates.push(BackdropRegion {
        left: 48.,
        top: 24.,
        height: 12.,
        width: 20.,
        radii: [6.; 4],
        ..plates[1].clone()
    });
    let scene = LensScene::from_regions(&plates, 1., 0., settings()).unwrap();

    let width = scene.bounds.width as usize;
    let image = render_coordinates(&gpu, scene)?;
    let at = |x: usize, y: usize| image[y * width + x];
    let (body, widget, gap, corner, body_rim, widget_rim) = (
        at(30, 15),
        at(32, 54),
        at(32, 36),
        at(12, 42),
        at(2, 15),
        at(14, 54),
    );
    let overlap_corner = at(40, 24);
    assert_eq!(
        body,
        [82, 22, 17, 255],
        "body centre must sample its own desktop position"
    );
    assert_eq!(
        widget,
        [86, 61, 17, 255],
        "widget centre must use its viewport offset"
    );
    assert_eq!(gap, [0; 4]);
    assert_eq!(corner, [0; 4]);
    assert_eq!(
        overlap_corner[3], 255,
        "the upper plate's cut corner must preserve the player underneath"
    );
    assert!(body_rim[0] > 2 * (2 + 11) + 1, "body bevel: {body_rim:?}");
    assert!(
        widget_rim[0] > 2 * (14 + 11) + 1,
        "widget bevel: {widget_rim:?}"
    );

    Ok(())
}

#[test]
fn depth_warps_both_axes_inside_the_bevel_and_keeps_the_optical_centre_fixed() -> Result<()> {
    let (device, context) = gpu_device(D3D_DRIVER_TYPE_WARP)?;
    let gpu = LensDevice::from_device(device, context)?;
    let mut previous_shift: Option<f64> = None;
    for dpi in [1_usize, 2] {
        let body = BackdropRegion {
            width: 121.,
            height: 101.,
            ..surfaces().remove(0)
        };
        let render = |bend, depth| {
            let dials = DesktopLensSettings {
                bend,
                depth,
                ..settings()
            };
            let scene = LensScene::from_regions(std::slice::from_ref(&body), dpi as f64, 0., dials)
                .unwrap();
            render_coordinates(&gpu, scene)
        };
        let old_rim = render(0.58, 0.)?;
        let lens = render(0.58, 0.42)?;
        let deep = render(0.58, 1.)?;
        assert!(
            render(0., 0.)? == render(0., 1.)?,
            "depth alone must not distort any pixel"
        );
        let (w, h) = (121 * dpi, 101 * dpi);
        let sample = |x, y| y * w + x;
        let (cx, cy) = (w / 2, h / 2);
        let center = sample(cx, cy);
        assert_eq!(lens[center], old_rim[center]);
        let difference = |index: usize, channel: usize| {
            i16::from(lens[index][channel]) - i16::from(old_rim[index][channel])
        };
        let left = sample(34 * dpi, cy);
        let right = sample(w - 1 - 34 * dpi, cy);
        let top = sample(cx, 33 * dpi);
        let bottom = sample(cx, h - 1 - 33 * dpi);
        let dx = difference(left, 0);
        let dy = difference(top, 1);
        assert!(
            dx >= 2 && difference(right, 0) <= -2,
            "horizontal interior must bend toward the centre"
        );
        assert!(
            dy >= 1 && difference(bottom, 1) <= -1,
            "vertical interior must bend toward the centre"
        );
        assert!((dx + difference(right, 0)).abs() <= 1 && (dy + difference(bottom, 1)).abs() <= 1);
        assert!(deep[left][0] > lens[left][0] && deep[right][0] < lens[right][0]);
        // The blue coordinate ramp rises two codes per physical pixel. A
        // doubled device scale should give the same CSS-space displacement.
        let css_shift = f64::from(dx) / (2. * dpi as f64);
        if let Some(first) = previous_shift {
            assert!((css_shift - first).abs() <= 0.5);
        }
        previous_shift = Some(css_shift);
        println!("DPI {dpi}x, interior shift {css_shift:.2} CSS px, centre unchanged");
    }
    Ok(())
}

#[test]
fn sidewalls_displace_vertical_coordinates_locally_at_desktop_dpis() -> Result<()> {
    let (device, context) = gpu_device(D3D_DRIVER_TYPE_WARP)?;
    let gpu = LensDevice::from_device(device, context)?;
    for dpi in [1_usize, 2] {
        let w = 201 * dpi;
        let h = 101 * dpi;
        // y=0 tests the square, screen-attached top; y=7 is a free plate.
        for origin_y in [0, 7] {
            let render = |compact_optics| {
                let region = BackdropRegion {
                    width: 201.,
                    height: 101.,
                    radii: [0., 0., 15., 15.],
                    compact_optics,
                    ..surfaces().remove(0)
                };
                let lens = DesktopLensSettings {
                    bend: 0.58,
                    depth: 0.,
                    ..settings()
                };
                let scene = LensScene::from_regions(&[region], dpi as f64, 0., lens).unwrap();
                render_coordinates_at(&gpu, scene, POINT { x: 11, y: origin_y })
            };
            // Both exposures use the same physical bevel. The ordinary plate
            // also has the sidewall profile, whereas compact controls omit it.
            let radial = render(true)?;
            let sidewall = render(false)?;
            let dy = |x: usize, y: usize| {
                let i = y * w + x;
                i16::from(sidewall[i][1]) - i16::from(radial[i][1])
            };
            let near = 6 * dpi;
            let top = 33 * dpi;
            let bottom = h - 1 - top;
            let left = dy(near, top);
            assert!((5.5..=9.0).contains(&(f64::from(left) / dpi as f64)));
            assert!((left - dy(w - near - 1, top)).abs() <= 1);
            assert!((left + dy(near, bottom)).abs() <= 1);
            assert!((left + dy(w - near - 1, bottom)).abs() <= 1);
            assert!(dy(18 * dpi, top) < left);
            assert_eq!(dy(52 * dpi, top), 0);
            assert_eq!(dy(near, 10 * dpi), 0);
            assert_eq!(dy(near, h - 1 - 10 * dpi), 0);
            assert_eq!(dy(near, h / 2), 0);
        }
    }
    Ok(())
}

#[test]
fn fractional_rims_cover_physical_pixels_and_the_flush_roof_preserves_the_background() -> Result<()>
{
    let (device, context) = gpu_device(D3D_DRIVER_TYPE_WARP)?;
    let gpu = LensDevice::from_device(device, context)?;
    let plate = BackdropRegion {
        left: 20.25,
        top: 0.,
        width: 120.,
        height: 74.,
        radii: [0., 0., 16., 16.],
        ..surfaces().remove(0)
    };
    let widget = BackdropRegion {
        left: 32.25,
        top: 88.25,
        width: 84.,
        height: 46.,
        radii: [12.; 4],
        ..plate.clone()
    };
    for scale in [1., 1.25, 1.5, 2.] {
        let render = |bend| {
            let lens = DesktopLensSettings {
                bend,
                depth: 0.42,
                ..settings()
            };
            let scene =
                LensScene::from_regions(&[plate.clone(), widget.clone()], scale, 0., lens).unwrap();
            let width = scene.bounds.width as usize;
            let offset = (scene.bounds.left, scene.bounds.top);
            Ok::<_, windows::core::Error>((
                render_coordinates_at(&gpu, scene, POINT { x: 11, y: 7 })?,
                width,
                offset,
            ))
        };
        let (clear, w, offset) = render(0.)?;
        let (bent, _, _) = render(0.58)?;
        let at = |x: usize, y: usize| y * w + x;
        // The left side cuts the first pixel at its true fractional origin.
        // Geometry is never rounded to the closest device pixel.
        let left_alpha = (255. * (1. - (plate.left * scale).fract())).round() as i32;
        assert!((i32::from(bent[at(0, (22. * scale) as usize)][3]) - left_alpha).abs() <= 2);
        // Top edge stays open even when the OS crop starts below monitor y=0.
        for x in (36. * scale) as usize..(84. * scale) as usize {
            assert_eq!(bent[at(x, 0)], clear[at(x, 0)]);
            assert_eq!(bent[at(x, 0)][3], 255);
        }
        let wx = (widget.left * scale).floor() as i32 - offset.0;
        let wy = (widget.top * scale).floor() as i32 - offset.1;
        let widget_alpha = (255. * (1. - (widget.left * scale).fract())).round() as i32;
        let flank = at(wx as usize, wy as usize + (20. * scale) as usize);
        assert!((i32::from(bent[flank][3]) - widget_alpha).abs() <= 2);
        let corner = at(wx as usize, wy as usize);
        assert_eq!(bent[corner], [0; 4]);
        let roof = at(wx as usize + (42. * scale) as usize, wy as usize + 2);
        assert!(bent[roof][1] > clear[roof][1] + 1);
    }
    Ok(())
}

#[test]
fn compiled_lens_keeps_the_single_or_three_tap_sampling_budget() -> Result<()> {
    use windows::Win32::Graphics::Direct3D::Fxc::D3DDisassemble;
    let shader = compile_shader(s!("pixel"), s!("ps_4_0"))?;
    let assembly = unsafe {
        D3DDisassemble(
            shader.GetBufferPointer(),
            shader.GetBufferSize(),
            0,
            core::PCSTR::null(),
        )?
    };
    let text = unsafe {
        std::slice::from_raw_parts(
            assembly.GetBufferPointer().cast::<u8>(),
            assembly.GetBufferSize(),
        )
    };
    let code = String::from_utf8_lossy(text);
    let instructions: Vec<_> = code.lines().map(str::trim).collect();
    let taps = instructions
        .iter()
        .filter(|line| line.starts_with("sample"))
        .count();
    // The single achromatic sample and the three RGB samples occupy separate
    // branches. FXC may hoist the common middle sample.
    assert!(
        (3..=4).contains(&taps),
        "unexpected texture instruction count: {taps}"
    );
    assert!(!instructions.iter().any(|line| line.starts_with("loop")));
    println!("Desktop lens pixel shader: {taps} static sampling instructions across both branches");
    Ok(())
}

fn render_coordinates(gpu: &LensDevice, scene: LensScene) -> Result<Vec<[u8; 4]>> {
    render_coordinates_at(gpu, scene, POINT { x: 11, y: 7 })
}

fn render_coordinates_at(
    gpu: &LensDevice,
    scene: LensScene,
    origin: POINT,
) -> Result<Vec<[u8; 4]>> {
    let bounds = scene.bounds;
    let crop = RECT { right: bounds.width as i32 + 40, bottom: bounds.height as i32 + 24, ..Default::default() };
    render_coordinates_in(gpu, scene, origin, bounds, crop)
}

fn render_coordinates_in(
    gpu: &LensDevice,
    scene: LensScene,
    origin: POINT,
    placement: LensLayout,
    crop: RECT,
) -> Result<Vec<[u8; 4]>> {
    let source_width = (crop.right - crop.left) as u32;
    let source_height = (crop.bottom - crop.top) as u32;
    let width = placement.width;
    let height = placement.height;
    let origin = scene.bounds.origin_in(placement, origin);
    let texture = |w,
                   h,
                   usage,
                   bind,
                   cpu,
                   data: Option<*const D3D11_SUBRESOURCE_DATA>|
     -> Result<ID3D11Texture2D> {
        let desc = D3D11_TEXTURE2D_DESC {
            Width: w,
            Height: h,
            MipLevels: 1,
            ArraySize: 1,
            Format: FORMAT,
            SampleDesc: SAMPLE,
            Usage: usage,
            BindFlags: bind,
            CPUAccessFlags: cpu,
            ..Default::default()
        };
        let mut result = None;
        unsafe {
            gpu.device.CreateTexture2D(&desc, data, Some(&mut result))?;
        }
        result.ok_or(E_FAIL.into())
    };
    let pixels: Vec<u8> = (crop.top..crop.bottom)
        .flat_map(|y| (crop.left..crop.right).flat_map(move |x| [(x * 2) as u8, y as u8, 17, 255]))
        .collect();
    let initial = D3D11_SUBRESOURCE_DATA {
        pSysMem: pixels.as_ptr().cast(),
        SysMemPitch: source_width * 4,
        SysMemSlicePitch: 0,
    };
    let input = texture(
        source_width,
        source_height,
        D3D11_USAGE_IMMUTABLE,
        D3D11_BIND_SHADER_RESOURCE.0 as u32,
        0,
        Some(&initial),
    )?;
    let output = texture(
        width,
        height,
        D3D11_USAGE_DEFAULT,
        D3D11_BIND_RENDER_TARGET.0 as u32,
        0,
        None,
    )?;
    let staging = texture(
        width,
        height,
        D3D11_USAGE_STAGING,
        0,
        D3D11_CPU_ACCESS_READ.0 as u32,
        None,
    )?;
    let (mut resource, mut target) = (None, None);
    unsafe {
        gpu.device
            .CreateShaderResourceView(&input, None, Some(&mut resource))?;
        gpu.device
            .CreateRenderTargetView(&output, None, Some(&mut target))?;
    }
    let view = resource.ok_or(E_FAIL)?;
    let target = target.ok_or(E_FAIL)?;
    unsafe {
        gpu.context.ClearRenderTargetView(&target, &[0.; 4]);
    }
    for (_, plate) in scene.surfaces {
        let x = plate.left - placement.left;
        let y = plate.top - placement.top;
        let constants = plate.shader_data(x, y, origin, source_width, source_height, crop.top);
        gpu.draw_surface(&target, &view, &constants);
    }
    unsafe {
        gpu.context.CopyResource(&staging, &output);
        let mut mapped = D3D11_MAPPED_SUBRESOURCE::default();
        gpu.context
            .Map(&staging, 0, D3D11_MAP_READ, 0, Some(&mut mapped))?;

        let mut pixels = Vec::with_capacity((width * height) as usize);
        for y in 0..height {
            let row = mapped
                .pData
                .cast::<[u8; 4]>()
                .byte_add((y * mapped.RowPitch) as usize);
            pixels.extend_from_slice(std::slice::from_raw_parts(row, width as usize));
        }
        gpu.context.Unmap(&staging, 0);
        Ok(pixels)
    }
}
