//! The COM endpoint lives on one thread. Between recordings the thread
//! blocks on a command, with the audio client stopped and its buffer empty.
use super::{
    prepared::PreparedInput, AudioRecorder, CaptureProcessor, CaptureTransportState,
    ChunkDisposition, RingBuffer, VadPolicy, AUDIO_RING_SECONDS,
};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    mpsc, Arc,
};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

#[cfg(test)]
mod tests;

enum Request {
    Start(
        VadPolicy,
        mpsc::Sender<()>,
        mpsc::SyncSender<Result<(), String>>,
    ),
    Stop(mpsc::Sender<(Vec<f32>, bool)>),
    Shutdown,
}

pub(super) struct FastWorker {
    commands: mpsc::Sender<Request>,
    thread: Option<JoinHandle<()>>,
    failed: Arc<AtomicBool>,
    timeout: AtomicBool,
}

impl FastWorker {
    pub(super) fn prepare(rec: &AudioRecorder) -> Result<Self, String> {
        let (commands, inbox) = mpsc::channel();
        let (init, result) = mpsc::sync_channel(0);
        let (vad, level, audio) = (rec.vad.clone(), rec.level_cb.clone(), rec.audio_cb.clone());
        let selected = rec.selected_channel;
        let failed = Arc::new(AtomicBool::new(false));
        let failure = failed.clone();
        let worker = thread::Builder::new()
            .name("dictation-wasapi".into())
            .spawn(move || {
                let input = match PreparedInput::open() {
                    Ok(input) => input,
                    Err(error) => {
                        let _ = init.send(Err(error));
                        return;
                    }
                };
                let processor =
                    CaptureProcessor::new(input.sample_rate(), vad, level, audio, Instant::now());
                if init.send(Ok(())).is_ok() {
                    run(input, processor, selected, inbox, &failure);
                }
            })
            .map_err(|error| error.to_string())?;
        result
            .recv_timeout(Duration::from_secs(5))
            .map_err(|error| error.to_string())??;
        Ok(Self {
            commands,
            thread: Some(worker),
            failed,
            timeout: AtomicBool::new(false),
        })
    }

    pub(super) fn failed(&self) -> bool {
        self.failed.load(Ordering::Acquire) || self.thread.as_ref().is_none_or(|t| t.is_finished())
    }

    pub(super) fn start(&self, policy: VadPolicy) -> Result<mpsc::Receiver<()>, String> {
        let (ready, samples) = mpsc::channel();
        let (reply, result) = mpsc::sync_channel(0);
        self.commands
            .send(Request::Start(policy, ready, reply))
            .map_err(|e| e.to_string())?;
        // A failed endpoint must fall back on this keypress. A hung driver
        // cannot start a late session: the rendezvous receiver will be gone.
        result.recv_timeout(Duration::from_secs(3)).map_err(|e| {
            self.timeout.store(true, Ordering::Release);
            e.to_string()
        })??;
        Ok(samples)
    }

    pub(super) fn stop(&self) -> Result<(Vec<f32>, bool), String> {
        let (reply, result) = mpsc::channel();
        self.commands
            .send(Request::Stop(reply))
            .map_err(|e| e.to_string())?;
        result.recv_timeout(Duration::from_secs(4)).map_err(|e| {
            self.failed.store(true, Ordering::Release);
            self.timeout.store(true, Ordering::Release);
            e.to_string()
        })
    }
}

impl Drop for FastWorker {
    fn drop(&mut self) {
        let _ = self.commands.send(Request::Shutdown);
        if !self.timeout.load(Ordering::Acquire) {
            if let Some(worker) = self.thread.take() {
                let _ = worker.join();
            }
        }
    }
}

trait Endpoint {
    fn channels(&self) -> usize;
    fn start(&mut self) -> Result<(), String>;
    fn poll(&mut self, timeout_ms: u32, accept: impl FnMut(&[f32])) -> Result<(), String>;
    fn stop(&mut self) -> Result<(), String>;
}

impl Endpoint for PreparedInput {
    fn channels(&self) -> usize {
        PreparedInput::channels(self)
    }
    fn start(&mut self) -> Result<(), String> {
        PreparedInput::start(self)
    }
    fn poll(&mut self, timeout_ms: u32, accept: impl FnMut(&[f32])) -> Result<(), String> {
        PreparedInput::poll(self, timeout_ms, accept)
    }
    fn stop(&mut self) -> Result<(), String> {
        PreparedInput::stop(self)
    }
}

fn run(
    mut input: impl Endpoint,
    mut processor: CaptureProcessor,
    selected: Option<usize>,
    inbox: mpsc::Receiver<Request>,
    failed: &AtomicBool,
) {
    let channels = input.channels();
    let selected = selected.filter(|&index| index < channels);
    let mut ring = RingBuffer::new(processor.in_sample_rate as usize * AUDIO_RING_SECONDS);
    let transport = CaptureTransportState::default();
    while let Ok(Request::Start(policy, ready, reply)) = inbox.recv() {
        processor.begin_recording(policy, ready);
        if let Err(error) = input.start() {
            failed.store(true, Ordering::Release);
            let _ = reply.send(Err(error));
            return;
        }
        // Confirm a working device only when its first packet arrives. A
        // changed, disconnected or silent driver can then fall back to CPAL.
        let mut pending = Some(reply);
        let mut stopped = None;
        loop {
            match inbox.try_recv() {
                Ok(Request::Stop(reply)) => {
                    stopped = Some(reply);
                    break;
                }
                Err(mpsc::TryRecvError::Empty) => (),
                _ => break,
            }
            let poll = input.poll(10, |data| {
                AudioRecorder::write_input_to_ring(
                    data,
                    channels,
                    selected,
                    &mut ring.0,
                    &transport,
                );
            });
            if let Err(error) = poll {
                failed.store(true, Ordering::Release);
                if let Some(reply) = pending.take() {
                    let _ = reply.send(Err(error));
                    break;
                }
                log::warn!("Prepared input interrupted: {error}");
                // Keep the audio received before the interruption.
                let _ = input.stop();
                drop(input);
                if let Ok(Request::Stop(reply)) = inbox.recv() {
                    let _ = reply.send((
                        processor.finish_recording(),
                        processor.digital_silence == Some(true),
                    ));
                }
                return;
            }
            if ring.1.slots() > 0 {
                if let Some(reply) = pending.take() {
                    if reply.send(Ok(())).is_err() {
                        break;
                    }
                }
                // Release the WASAPI packet before doing resampling or VAD.
                while processor.drain(&mut ring.1, ChunkDisposition::Capture) > 0 {}
                processor.observe_overrun(transport.overrun_samples.swap(0, Ordering::AcqRel));
            }
        }
        processor.cancel_ready_signal();
        // No more polls until the next Start. Reset explicitly flushes the
        // shared engine's queue, not just the app-side recording buffer.
        if let Err(error) = input.stop() {
            failed.store(true, Ordering::Release);
            log::warn!("Prepared microphone reset failed: {error}");
        }
        let Some(reply) = stopped else { return };
        let _ = reply.send((
            processor.finish_recording(),
            processor.digital_silence == Some(true),
        ));
        if failed.load(Ordering::Acquire) {
            return;
        }
    }
}
