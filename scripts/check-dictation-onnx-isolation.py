"""Use the Windows or Microsoft SDK runtime alongside the verified portable bundle."""
import ctypes
import json
import os
from pathlib import Path
import sys


class Buffer(ctypes.Structure):
    _fields_ = [('data', ctypes.c_void_p), ('length', ctypes.c_size_t)]


def version(dll):
    # The first two functions in Microsoft's stable OrtApiBase are GetApi and GetVersionString.
    get_version = ctypes.WINFUNCTYPE(ctypes.c_char_p)
    class ApiBase(ctypes.Structure):
        _fields_ = [('get_api', ctypes.c_void_p), ('get_version', get_version)]
    dll.OrtGetApiBase.restype = ctypes.POINTER(ApiBase)
    return dll.OrtGetApiBase().contents.get_version().decode()


def check(bundle, expected_version):
    system = Path(os.environ['SystemRoot']) / 'System32' / 'onnxruntime.dll'
    # Some Server images omit Windows ML. The build already verified and extracted
    # Microsoft's SDK; loading its original filename models the same module collision.
    reference = system if system.is_file() else Path(os.environ['ORT_LIB_LOCATION']) / 'onnxruntime.dll'
    search_bundle_and_system = 0x100 | 0x800
    existing = ctypes.WinDLL(str(reference), winmode=search_bundle_and_system)
    existing_version = version(existing)

    adapter = ctypes.CDLL(str(bundle / 'music_island_dictation.dll'), winmode=search_bundle_and_system)
    adapter.music_island_dictation_call.argtypes = [
        ctypes.c_uint32, ctypes.c_char_p, ctypes.c_size_t, ctypes.POINTER(ctypes.c_float), ctypes.c_size_t,
    ]
    adapter.music_island_dictation_call.restype = Buffer
    adapter.music_island_dictation_release.argtypes = [Buffer]
    adapter.music_island_dictation_release.restype = None

    def call(operation, audio=None, **fields):
        request = json.dumps(dict(operation=operation, **fields)).encode()
        result = adapter.music_island_dictation_call(1, request, len(request), audio, len(audio) if audio else 0)
        try:
            response = json.loads(ctypes.string_at(result.data, result.length))
        finally:
            adapter.music_island_dictation_release(result)
        if 'error' in response:
            raise RuntimeError(response['error'])
        return response['ok']

    initialized = call('initialize', directory=str(bundle))
    assert initialized['onnxVersion'] == expected_version and initialized['onnxApi'] == 24, initialized
    get_module = ctypes.windll.kernel32.GetModuleHandleW
    get_module.argtypes = [ctypes.c_wchar_p]
    get_module.restype = ctypes.c_void_p
    assert get_module('onnxruntime.dll') == existing._handle
    private = get_module(str(bundle / 'music_island_onnxruntime.dll'))
    assert private and private != existing._handle
    vad = bundle.parent / 'resources' / 'models' / 'silero_vad_v4.onnx'
    handle = call('vad_load', path=str(vad))['handle']
    silence = (ctypes.c_float * 480)()
    try:
        for _ in range(4):
            probability = call('vad_feed', silence, handle=handle)
            assert 0.0 <= probability <= 1.0, probability
    finally:
        call('unload', handle=handle)
    print(f'Microsoft {reference.name} {existing_version} remained resident; bundled ONNX {expected_version}, API 24, Silero VAD passed.')


if __name__ == '__main__':
    check(Path(sys.argv[1]).resolve(strict=True), sys.argv[2])
