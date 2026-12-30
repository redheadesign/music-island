//! The WASAPI stream belongs to one worker. Only the rodio mixer crosses threads.
//! Building the stream does not call play(). Pause it after the last cue, and
//! release the endpoint altogether after a short idle period.
use cpal::traits::{DeviceTrait, StreamTrait};
use rodio::mixer::{mixer, Mixer};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    mpsc::{self, Receiver, RecvTimeoutError, Sender},
    Arc, Mutex,
};
use std::time::Duration;

const IDLE_TIMEOUT: Duration = Duration::from_secs(30);
const DRAIN_INTERVAL: Duration = Duration::from_millis(50);

static WORKER: Mutex<Option<Sender<Request>>> = Mutex::new(None);
static FAST: AtomicBool = AtomicBool::new(false);

struct Request {
    selected: Option<String>,
    // No receiver means prepare only. Never play or write silence on preload.
    reply: Option<Sender<Arc<Lease>>>,
}

pub(super) fn preload(selected: Option<String>, fast: bool) {
    FAST.store(fast, Ordering::Release);
    submit(Request {
        selected,
        reply: None,
    });
}

pub(super) fn shutdown() {
    // Drop the only sender. Device teardown runs off the caller's thread.
    WORKER.lock().unwrap_or_else(|e| e.into_inner()).take();
}

pub(super) fn acquire(selected: Option<String>) -> Result<Arc<Lease>, RecvTimeoutError> {
    let (reply, rx) = mpsc::channel();
    submit(Request {
        selected,
        reply: Some(reply),
    });
    // A disconnected reply permits the ordinary one-shot path. A stalled
    // driver must not hold up the ready thread or cause a second open.
    rx.recv_timeout(Duration::from_secs(5))
}

fn submit(request: Request) {
    let mut slot = WORKER.lock().unwrap_or_else(|e| e.into_inner());
    if !crate::is_enabled() {
        return;
    }
    if slot.is_none() {
        let (tx, rx) = mpsc::channel();
        if std::thread::Builder::new()
            .name("dictation-cues".into())
            .spawn(move || worker(rx))
            .is_err()
        {
            return;
        }
        *slot = Some(tx);
    }
    if slot.as_ref().unwrap().send(request).is_err() {
        *slot = None;
    }
}

// Each caller holds a lease until its own cue has finished, so overlapping
// start/stop sounds cannot pause the device out from under one another.
pub(super) struct Lease {
    pub mixer: Mixer,
    failed: Arc<AtomicBool>,
}

impl Lease {
    pub fn failed(&self) -> bool {
        self.failed.load(Ordering::Acquire)
    }

    fn in_use(self: &Arc<Self>) -> bool {
        Arc::strong_count(self) > 1
    }
}

struct Output {
    device: cpal::Device,
    stream: cpal::Stream,
    lease: Arc<Lease>,
    playing: bool,
    draining: bool,
}

impl Drop for Output {
    fn drop(&mut self) {
        self.lease.failed.store(true, Ordering::Release);
    }
}

impl Output {
    fn new(device: cpal::Device) -> anyhow::Result<Self> {
        let config = device.default_output_config()?;
        // Standard WASAPI shared-mode format. Leave other formats to the
        // existing one-shot rodio builder instead of negotiating new formats.
        anyhow::ensure!(
            config.sample_format() == cpal::SampleFormat::F32,
            "non-float output"
        );
        let (mixer, mut samples) = mixer(config.channels(), config.sample_rate().0);
        let failed = Arc::new(AtomicBool::new(false));
        let flag = Arc::clone(&failed);
        let stream = device.build_output_stream(
            &config.config(),
            move |block: &mut [f32], _| {
                for sample in block {
                    *sample = samples.next().unwrap_or(0.0);
                }
            },
            move |_| flag.store(true, Ordering::Release),
            None,
        )?;
        Ok(Self {
            device,
            stream,
            lease: Arc::new(Lease { mixer, failed }),
            playing: false,
            draining: false,
        })
    }

    fn matches(&self, device: &cpal::Device) -> bool {
        use cpal::platform::DeviceInner;
        // The native equality implementation compares endpoint IDs, not
        // display names. Also recheck the system default on every cue.
        #[allow(unreachable_patterns)]
        match (self.device.as_inner(), device.as_inner()) {
            (DeviceInner::Wasapi(a), DeviceInner::Wasapi(b)) => a == b && !self.lease.failed(),
            _ => false,
        }
    }

    fn play(&mut self) -> Result<Arc<Lease>, cpal::PlayStreamError> {
        if !self.playing {
            self.stream.play()?;
            self.playing = true;
        }
        self.draining = false;
        Ok(Arc::clone(&self.lease))
    }
}

fn worker(rx: Receiver<Request>) {
    let mut cached: Option<Output> = None;
    loop {
        let request = match cached.as_mut() {
            None => match rx.recv() {
                Ok(request) => request,
                Err(_) => return,
            },
            Some(output) => {
                let timeout = if output.playing {
                    DRAIN_INTERVAL
                } else if FAST.load(Ordering::Acquire) {
                    // Idle, paused output. Keep it through normal dictation breaks.
                    Duration::from_secs(300)
                } else {
                    IDLE_TIMEOUT
                };
                match rx.recv_timeout(timeout) {
                    Ok(request) => request,
                    Err(RecvTimeoutError::Disconnected) => return,
                    Err(RecvTimeoutError::Timeout) => {
                        if !output.playing || output.lease.failed() {
                            cached = None;
                        } else if !output.lease.in_use() {
                            // Drain one full interval after the last callback
                            // so Pause cannot truncate the end of the cue.
                            if !output.draining {
                                output.draining = true;
                            } else if output.stream.pause().is_ok() {
                                output.playing = false;
                            } else {
                                cached = None;
                            }
                        }
                        continue;
                    }
                }
            }
        };
        if !crate::is_enabled() {
            return;
        }
        let Ok(device) = super::resolve_output(request.selected.as_deref()) else {
            cached = None;
            continue;
        };
        if !cached
            .as_ref()
            .is_some_and(|output| output.matches(&device))
        {
            cached = Output::new(device).ok();
        }
        if let (Some(reply), Some(output)) = (request.reply, cached.as_mut()) {
            match output.play() {
                Ok(lease) => {
                    let _ = reply.send(lease);
                }
                Err(_) => cached = None,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_pause_after_all_cues_are_done_and_propagate_stream_failure() {
        let (mixer, _samples) = mixer(2, 48_000);
        let cached = Arc::new(Lease {
            mixer,
            failed: Arc::new(AtomicBool::new(false)),
        });
        assert!(!cached.in_use());
        let start = cached.clone();
        let stop = cached.clone();
        drop(start);
        assert!(cached.in_use());
        cached.failed.store(true, Ordering::Release);
        assert!(stop.failed());
        drop(stop);
        assert!(!cached.in_use());
    }
}
