use anyhow::{anyhow, ensure, Context, Result};
use libloading::os::windows::Library;
use std::{ffi::CStr, path::Path, sync::OnceLock};

struct Runtime {
    // Every ONNX model and the voice detector share this API table. Its
    // function pointers remain valid as long as the DLL is pinned.
    _library: Library,
    version: String,
}

static RUNTIME: OnceLock<Result<Runtime, String>> = OnceLock::new();

pub(super) fn initialize(path: &Path) -> Result<&'static str> {
    let runtime = RUNTIME
        .get_or_init(|| load(path).map_err(|error| format!("{error:#}")))
        .as_ref()
        .map_err(|error| anyhow!(error.clone()))?;
    Ok(&runtime.version)
}

fn load(path: &Path) -> Result<Runtime> {
    ensure!(path.is_absolute(), "Expected an absolute inference bundle path");
    // The host verified the extracted bundle. Limit native dependencies to
    // that directory and System32, as it does for the inference adapter.
    const DLL_DIRECTORY_AND_SYSTEM32: u32 = 0x0000_0100 | 0x0000_0800;
    let library = unsafe { Library::load_with_flags(path, DLL_DIRECTORY_AND_SYSTEM32) }
        .context("Could not load the bundled ONNX Runtime")?;
    type GetApiBase = unsafe extern "system" fn() -> *const ort::sys::OrtApiBase;
    // These functions and the NUL-terminated version string are part of
    // Microsoft's stable C API. Copy just the table for our requested ABI.
    let (version, api) = unsafe {
        let get_base = library.get::<GetApiBase>(b"OrtGetApiBase\0")?;
        let base = get_base().as_ref().context("Missing ONNX Runtime API base")?;
        let version = (base.GetVersionString)();
        ensure!(!version.is_null(), "Missing ONNX Runtime version");
        let version = CStr::from_ptr(version).to_str()?.to_owned();
        let api = (base.GetApi)(ort::MINOR_VERSION).as_ref().with_context(|| {
            format!("Bundled ONNX Runtime {version} does not provide API {}", ort::MINOR_VERSION)
        })?;
        (version, api.clone())
    };
    ensure!(ort::set_api(api), "An ONNX Runtime API was already selected");
    Ok(Runtime { _library: library, version })
}
