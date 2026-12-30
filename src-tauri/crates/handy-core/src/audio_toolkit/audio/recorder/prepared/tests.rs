use super::*;

fn stereo() -> WAVEFORMATEX {
    WAVEFORMATEX {
        wFormatTag: IEEE_FLOAT,
        nChannels: 2,
        nSamplesPerSec: 48_000,
        nAvgBytesPerSec: 384_000,
        nBlockAlign: 8,
        wBitsPerSample: 32,
        cbSize: 0,
    }
}

#[test]
fn accepts_only_native_interleaved_f32() {
    let standard = stereo();
    assert_eq!(unsafe { mix_layout(&standard) }.unwrap(), (48_000, 2));
    let mut extended = WAVEFORMATEXTENSIBLE::default();
    extended.Format = WAVEFORMATEX {
        wFormatTag: EXTENSIBLE,
        cbSize: EXTENSION_BYTES as u16,
        ..standard
    };
    extended.SubFormat = FLOAT_SUBTYPE;
    let layout = |fmt: &WAVEFORMATEXTENSIBLE| unsafe { mix_layout(ptr::from_ref(fmt).cast()) };
    assert_eq!(layout(&extended).unwrap(), (48_000, 2));
    extended.SubFormat = GUID::default();
    assert!(layout(&extended).is_err());
    extended.SubFormat = FLOAT_SUBTYPE;
    extended.Format.cbSize = 0;
    assert!(layout(&extended).is_err());
    for bad in [
        WAVEFORMATEX {
            nChannels: 0,
            ..standard
        },
        WAVEFORMATEX {
            nBlockAlign: 4,
            ..standard
        },
        WAVEFORMATEX {
            nSamplesPerSec: 0,
            ..standard
        },
        WAVEFORMATEX {
            wBitsPerSample: 16,
            ..standard
        },
    ] {
        assert!(unsafe { mix_layout(&bad) }.is_err());
    }
}

#[test]
fn silent_packets_are_zeroed_without_reading_the_pointer() {
    let zeros = [0f32; 8];
    let samples = [1.0f32, 0.1, 0.2, 0.3];
    let data = samples.as_ptr().cast();
    let null = std::ptr::null();
    unsafe {
        assert_eq!(packet(data, 4, false, &zeros).unwrap(), &samples);
        assert_eq!(packet(data, 4, true, &zeros).unwrap(), &[0f32; 4]);
        assert_eq!(packet(null, 4, true, &zeros).unwrap(), &[0f32; 4]);
        assert!(packet(null, 4, false, &zeros).is_err());
        assert!(packet(null, 9, true, &zeros).is_err());
    }
}
