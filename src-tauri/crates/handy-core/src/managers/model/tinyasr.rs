//! One direct, resumable download per compressed Telegram TinyASR pack.
//! Sizes and SHA-256 come from the pinned HF repository's LFS metadata.
//! Languages are UI codes, not a split of the file stem. For example, the
//! Nordic pack includes both Bokmål and Nynorsk, and Uzbek includes English.

use super::{EngineType, ModelInfo, ModelManager, ModelSource};
use anyhow::{ensure, Result};
use serde::Deserialize;
use std::path::Path;

#[derive(Deserialize)]
struct Catalog {
    revision: String,
    packs: Vec<Pack>,
}

#[derive(Deserialize)]
struct Pack {
    pack: String,
    size_bytes: u64,
    sha256: String,
    languages: Vec<String>,
}

pub(super) fn catalog() -> impl Iterator<Item = ModelInfo> {
    let Catalog { revision, packs } =
        serde_json::from_str(include_str!("../../catalog/tinyasr-packs.json"))
            .expect("invalid bundled TinyASR package catalog");
    packs.into_iter().map(move |file| {
        let pack = file.pack;
        let multilingual = file.languages.len() > 1;
        ModelInfo {
            id: format!("tinyasr-{pack}"),
            name: format!("TinyASR {}", pack.to_ascii_uppercase().replace('-', " / ")),
            description: "Telegram TinyASR · INT4".into(),
            filename: format!("tinyasr-{pack}.tzf.gz"),
            source: ModelSource::Url {
                url: format!(
                    "https://huggingface.co/TelegramMessenger/TinyASR/resolve/{revision}/models/{pack}.tzf.gz"
                ),
                sha256: Some(file.sha256),
            },
            size_mb: file.size_bytes.div_ceil(1024 * 1024),
            size_bytes: Some(file.size_bytes),
            is_downloaded: false,
            is_downloading: false,
            partial_size: 0,
            is_directory: false,
            engine_type: EngineType::TinyAsr,
            accuracy_score: 0.0,
            speed_score: 0.0,
            supports_translation: false,
            is_recommended: true,
            supported_languages: file.languages,
            supports_language_selection: multilingual,
            is_custom: false,
            supports_background_recognition: false,
            supports_streaming: false,
            supports_language_detection: multilingual,
        }
    })
}

/// Unlike an unverified partial download, a file in the user's model folder
/// must not be deleted on a failed check. A fresh download can replace it.
pub(super) fn verify(model: &ModelInfo, path: &Path) -> Result<()> {
    let ModelSource::Url {
        sha256: Some(expected),
        ..
    } = &model.source
    else {
        anyhow::bail!("Missing TinyASR digest for {}", model.id);
    };
    ensure!(
        ModelManager::compute_sha256(path)? == *expected,
        "TinyASR verification failed for {}. Download the pack again.",
        model.id
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::managers::model::effective_language;
    use std::collections::HashSet;
    use std::fs;

    #[test]
    fn packs_are_distinct_pinned_single_file_downloads() {
        let mut ids = HashSet::new();
        let mut languages = HashSet::new();
        for model in catalog() {
            assert!(ids.insert(model.id.clone()));
            let pack = model.id.strip_prefix("tinyasr-").unwrap();
            assert!(pack.bytes().all(|c| c.is_ascii_lowercase() || c == b'-'));
            assert_eq!(model.filename, format!("tinyasr-{pack}.tzf.gz"));
            assert!(matches!(model.engine_type, EngineType::TinyAsr));
            assert!(model.is_recommended && !model.is_directory && !model.is_downloaded);
            assert!(!model.supports_translation && !model.supports_streaming);
            assert!(!model.supported_languages.is_empty());
            assert_eq!(model.supports_language_selection, model.supported_languages.len() > 1);
            assert_eq!(model.supports_language_detection, model.supports_language_selection);
            languages.extend(model.supported_languages);
            assert!(model.size_bytes.is_some_and(|size| size > 0));
            let ModelSource::Url { url, sha256: Some(sha) } = model.source else {
                panic!("unverified download for {pack}");
            };
            let revision = url
                .strip_prefix("https://huggingface.co/TelegramMessenger/TinyASR/resolve/")
                .unwrap()
                .strip_suffix(&format!("/models/{pack}.tzf.gz"))
                .unwrap();
            assert_eq!(revision.len(), 40);
            assert_eq!(sha.len(), 64);
            assert!(revision.bytes().chain(sha.bytes()).all(|b| b.is_ascii_hexdigit()));
        }
        assert_eq!(ids.len(), 38);
        assert_eq!(languages.iter().filter(|code| !code.contains('-')).count(), 75);
    }

    #[test]
    fn pack_language_resolution_keeps_scripts_and_local_detection() {
        for (pack, intent, expected) in [
            ("en-ru-uk", "ru", "ru"),
            ("en-ru-uk", "auto", "auto"),
            ("fr-de", "ru", "auto"),
            ("be", "auto", "be"),
            ("nl-sv-no-da-is-af", "no", "nb"),
            ("nl-sv-no-da-is-af", "nn", "nn"),
            ("ku", "ckb", "ckb"),
            ("uz", "uz-Cyrl", "uz-Cyrl"),
            ("ja", "ja-Kana", "ja-Kana"),
            ("bg-sr-hr-bs-sl-mk", "sr-Latn", "sr-Latn"),
        ] {
            let model = catalog().find(|m| m.id == format!("tinyasr-{pack}")).unwrap();
            assert_eq!(
                effective_language(
                    intent,
                    &model.supported_languages,
                    model.supports_language_detection
                ),
                expected
            );
        }
    }

    #[test]
    fn truncated_and_same_size_corrupt_files_are_rejected_without_removing_them() {
        let mut model = catalog().next().unwrap();
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(&model.filename);
        model.size_bytes = Some(3);
        fs::write(&path, b"ab").unwrap();
        assert!(!model.is_complete_at(&path));
        fs::write(&path, b"abc").unwrap();
        assert!(model.is_complete_at(&path));
        assert!(verify(&model, &path).is_err());
        assert_eq!(fs::read(&path).unwrap(), b"abc");
        if let ModelSource::Url { sha256, .. } = &mut model.source {
            *sha256 = Some("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad".into());
        }
        verify(&model, &path).unwrap();
    }
}
