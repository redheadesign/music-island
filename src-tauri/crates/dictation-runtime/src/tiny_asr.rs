//! Batch transcription with Telegram's INT4 language packs.
use anyhow::{anyhow, ensure, Context, Result};
use flate2::read::GzDecoder;
use std::{fs::File, io::Read, path::Path};
use tinyasr::{Files, Models, Transcription, Word, DEFAULT_BEAM};

// TinyASR needs its own Silero v5/v6 network to segment finished recordings.
// The microphone's separate v4 detector cannot be used with this decoder.
const VAD: &[u8] = include_bytes!(env!("MUSIC_ISLAND_TINYASR_VAD"));

pub(super) struct TinyAsr(Models);

impl TinyAsr {
    pub fn load(path: &Path) -> Result<Self> {
        let asr = decompress(File::open(path)?, 128 << 20).context("Invalid TinyASR pack")?;
        let vad = decompress(VAD, 8 << 20).context("Invalid TinyASR voice detector")?;
        let mut models = Models::load(Files {
            asr: &asr,
            vad: &vad,
        })
        .map_err(|error| anyhow!("Cannot load TinyASR: {error}"))?;
        let threads = std::thread::available_parallelism().map_or(1, |n| n.get().min(4));
        models.set_threads(threads);
        ensure!(
            models
                .langs()
                .iter()
                .any(|code| catalog_code(code).is_some()),
            "TinyASR pack has no supported languages"
        );
        Ok(Self(models))
    }

    pub fn languages(&self) -> Vec<String> {
        self.0
            .langs()
            .into_iter()
            .filter_map(catalog_code)
            .map(str::to_owned)
            .collect()
    }

    pub fn transcribe(
        &self,
        audio: &[f32],
        hint: Option<&str>,
        excluded: &[String],
    ) -> Result<String> {
        let candidates = language_candidates(&self.0.langs(), hint, excluded)?;
        // The iterator handles pauses, overlap and left context on long recordings.
        // Version 0.1.0 chooses the best candidate per piece, without a separate LID.
        let pieces = Transcription::new(&self.0, audio, &candidates, DEFAULT_BEAM);
        Ok(join_words(pieces.flatten()))
    }
}

fn decompress(input: impl Read, limit: u64) -> Result<Vec<u8>> {
    let mut bytes = Vec::new();
    GzDecoder::new(input)
        .take(limit + 1)
        .read_to_end(&mut bytes)?;
    ensure!(
        bytes.len() as u64 <= limit,
        "TinyASR file exceeds the unpacked size limit"
    );
    Ok(bytes)
}

// Model-internal codes differ from the tags used by the language picker.
// The picker offers Chinese scripts separately under the single zh capability.
fn catalog_code(code: &str) -> Option<&str> {
    Some(match code {
        "no-Bokmål" => "nb",
        "no-Nynorsk" => "nn",
        "ku-Kurmanji" => "ku",
        "ku-Sorani" => "ckb",
        "sr_latn" => "sr-Latn",
        "uz-Latn" => "uz",
        "zh-Hans" => "zh",
        "zh-Hant" | "hi-Deva" | "mr-Deva" | "uz-Latin-Russian" => return None,
        dialect if dialect.starts_with("ar-") => return None,
        other => other,
    })
}

fn language_candidates<'a>(
    codes: &[&'a str],
    hint: Option<&str>,
    excluded: &[String],
) -> Result<Vec<&'a str>> {
    let hint = hint.filter(|code| !matches!(*code, "auto" | ""));
    let candidates: Vec<_> = codes
        .iter()
        .copied()
        .filter(|code| match hint {
            Some(requested) => *code == requested || catalog_code(code) == Some(requested),
            // Compare languages, not different spellings of the same words.
            None => catalog_code(code).is_some_and(|tag| {
                !tag.contains('-') && !excluded.iter().any(|skip| skip == tag)
            }),
        })
        .collect();
    // Passing no matching languages to 0.1.0 would silently enable every variant.
    if candidates.is_empty() {
        return Err(match hint {
            Some(_) => anyhow!("Unsupported language for this TinyASR pack"),
            None => anyhow!("No languages enabled for TinyASR auto-detection"),
        });
    }
    Ok(candidates)
}

fn join_words(words: impl Iterator<Item = Word>) -> String {
    let mut text = String::new();
    for word in words {
        if !text.is_empty() && !word.join {
            text.push(' ');
        }
        text.push_str(&word.text);
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::{write::GzEncoder, Compression};
    use std::io::Write;

    #[test]
    fn auto_compares_pack_languages_and_respects_explicit_scripts() {
        let pack = ["en", "ru", "uk"];
        assert_eq!(language_candidates(&pack, None, &[]).unwrap(), pack);
        assert_eq!(language_candidates(&pack, Some("ru"), &[]).unwrap(), ["ru"]);
        assert!(language_candidates(&pack, Some("fr"), &[]).is_err());
        let scripts = ["en", "uz-Latn", "uz-Cyrl", "uz-Latin-Russian"];
        assert_eq!(
            language_candidates(&scripts, Some("auto"), &[]).unwrap(),
            ["en", "uz-Latn"]
        );
        assert_eq!(
            language_candidates(&scripts, Some("uz-Cyrl"), &[]).unwrap(),
            ["uz-Cyrl"]
        );
        assert_eq!(
            language_candidates(&["ar", "ar-EG", "ar-Gulf"], None, &[]).unwrap(),
            ["ar"]
        );
    }

    #[test]
    fn exclusions_only_narrow_auto_detection_within_the_current_pack() {
        let pack = ["en", "ru", "uk"];
        let excluded = ["uk".into(), "fr".into()];
        for hint in [None, Some("auto"), Some("")] {
            assert_eq!(language_candidates(&pack, hint, &excluded).unwrap(), ["en", "ru"]);
        }
        assert_eq!(language_candidates(&pack, Some("uk"), &excluded).unwrap(), ["uk"]);
        assert_eq!(language_candidates(&pack, None, &["fr".into()]).unwrap(), pack);
        assert_eq!(
            language_candidates(&pack, None, &["en".into(), "uk".into()]).unwrap(),
            ["ru"]
        );
        let all = pack.map(String::from);
        assert!(language_candidates(&pack, None, &all).is_err());
        assert_eq!(language_candidates(&pack, Some("ru"), &all).unwrap(), ["ru"]);
    }

    #[test]
    fn exclusions_use_picker_codes_without_enabling_other_scripts() {
        let pack = ["en", "uz-Latn", "uz-Cyrl", "uz-Latin-Russian"];
        let excluded = ["uz".into()];
        assert_eq!(language_candidates(&pack, None, &excluded).unwrap(), ["en"]);
        assert_eq!(
            language_candidates(&pack, Some("uz"), &excluded).unwrap(),
            ["uz-Latn"]
        );
        assert!(language_candidates(&["sr", "sr_latn"], None, &["sr".into()]).is_err());
    }

    #[test]
    fn language_picker_tags_resolve_to_model_codes() {
        for (requested, actual) in [
            ("nb", "no-Bokmål"),
            ("nn", "no-Nynorsk"),
            ("ku", "ku-Kurmanji"),
            ("ckb", "ku-Sorani"),
            ("sr-Latn", "sr_latn"),
            ("zh", "zh-Hans"),
            ("zh-Hant", "zh-Hant"),
            ("ja-Kana", "ja-Kana"),
            ("uz", "uz-Latn"),
        ] {
            assert_eq!(
                language_candidates(&[actual], Some(requested), &[]).unwrap(),
                [actual]
            );
        }
    }

    #[test]
    fn punctuation_and_joined_units_survive_piece_boundaries() {
        let words = [
            ("Hello,", false),
            ("world!", false),
            ("你", false),
            ("好。", true),
        ]
        .into_iter()
        .map(|(text, join)| Word {
            text: text.into(),
            join,
            start: 0.0,
            end: 0.0,
        });
        assert_eq!(join_words(words), "Hello, world! 你好。");
        assert!(join_words(std::iter::empty()).is_empty());
    }

    #[test]
    fn decompression_checks_size_and_integrity() {
        let mut gz = GzEncoder::new(Vec::new(), Compression::fast());
        gz.write_all(b"TZF7").unwrap();
        let mut bytes = gz.finish().unwrap();
        assert_eq!(decompress(bytes.as_slice(), 4).unwrap(), b"TZF7");
        assert!(decompress(bytes.as_slice(), 3).is_err());
        bytes.pop();
        assert!(decompress(bytes.as_slice(), 4).is_err());
    }

    #[test]
    fn embedded_detector_loads_with_the_pinned_runtime() {
        let vad = decompress(VAD, 8 << 20).unwrap();
        tinyasr::Vad::from_onnx(&vad).unwrap();
    }
}
