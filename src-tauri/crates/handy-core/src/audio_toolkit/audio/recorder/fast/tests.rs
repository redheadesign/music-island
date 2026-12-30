use super::*;

const LIMIT: Duration = Duration::from_secs(3);

#[derive(Clone, Copy, PartialEq, Eq)]
enum Failure {
    None,
    Start,
    FirstPacket,
    Reset,
}

#[derive(Debug, PartialEq, Eq)]
enum Event {
    Start,
    Packet,
    Stop,
}

struct FakeInput {
    failure: Failure,
    events: mpsc::Sender<Event>,
    reset_gate: Option<mpsc::Receiver<()>>,
    starts: usize,
    active: bool,
    delivered: bool,
}

impl Endpoint for FakeInput {
    fn channels(&self) -> usize {
        2
    }

    fn start(&mut self) -> Result<(), String> {
        assert!(!self.active);
        self.events.send(Event::Start).unwrap();
        if self.failure == Failure::Start {
            return Err("device changed".into());
        }
        self.starts += 1;
        self.active = true;
        self.delivered = false;
        Ok(())
    }

    fn poll(&mut self, _: u32, mut accept: impl FnMut(&[f32])) -> Result<(), String> {
        assert!(self.active);
        if self.failure == Failure::FirstPacket {
            return Err("device disconnected".into());
        }
        if self.delivered {
            thread::yield_now();
            return Ok(());
        }
        // A partial frame exercises flush + reset. The left channel is a
        // sentinel that should never reach the selected right channel.
        let value = if self.starts == 1 { 0.25 } else { -0.5 };
        let mut packet = [1.0; 320];
        for frame in packet.chunks_exact_mut(2) {
            frame[1] = value;
        }
        self.events.send(Event::Packet).unwrap();
        accept(&packet);
        self.delivered = true;
        Ok(())
    }

    fn stop(&mut self) -> Result<(), String> {
        assert!(self.active);
        self.active = false;
        self.events.send(Event::Stop).unwrap();
        if let Some(gate) = &self.reset_gate {
            gate.recv_timeout(LIMIT).map_err(|e| e.to_string())?;
        }
        if self.failure == Failure::Reset {
            return Err("reset failed".into());
        }
        Ok(())
    }
}

fn worker(
    failure: Failure,
    reset_gate: Option<mpsc::Receiver<()>>,
) -> (FastWorker, mpsc::Receiver<Event>) {
    let (events, observed) = mpsc::channel();
    let (commands, inbox) = mpsc::channel();
    let failed = Arc::new(AtomicBool::new(false));
    let flag = Arc::clone(&failed);
    let handle = thread::spawn(move || {
        let input = FakeInput {
            failure,
            events,
            reset_gate,
            starts: 0,
            active: false,
            delivered: false,
        };
        let processor = CaptureProcessor::new(16_000, None, None, None, Instant::now());
        run(input, processor, Some(1), inbox, &flag);
    });
    (
        FastWorker {
            commands,
            thread: Some(handle),
            failed,
            timeout: AtomicBool::new(false),
        },
        observed,
    )
}

#[test]
fn idle_worker_shuts_down_without_activating_the_microphone() {
    let (worker, events) = worker(Failure::None, None);
    drop(worker);
    assert_eq!(events.try_recv(), Err(mpsc::TryRecvError::Disconnected));
}

#[test]
fn reset_precedes_stop_reply_and_each_start_gets_only_fresh_samples() {
    let (resume, gate) = mpsc::channel();
    let (worker, events) = worker(Failure::None, Some(gate));
    for value in [0.25, -0.5] {
        let ready = worker.start(VadPolicy::Disabled).unwrap();
        ready.recv_timeout(LIMIT).unwrap();
        assert_eq!(events.recv_timeout(LIMIT).unwrap(), Event::Start);
        assert_eq!(events.recv_timeout(LIMIT).unwrap(), Event::Packet);
        let (reply, result) = mpsc::channel();
        worker.commands.send(Request::Stop(reply)).unwrap();
        assert_eq!(events.recv_timeout(LIMIT).unwrap(), Event::Stop);
        assert_eq!(result.try_recv(), Err(mpsc::TryRecvError::Empty));
        resume.send(()).unwrap();
        let (samples, silent) = result.recv_timeout(LIMIT).unwrap();
        assert!(!silent);
        assert_eq!(&samples[..160], &[value; 160]);
        assert!(samples[160..].iter().all(|&sample| sample == 0.0));
        assert!(!worker.failed());
    }
}

#[test]
fn failures_before_audio_allow_fallback_on_the_same_keypress() {
    for failure in [Failure::Start, Failure::FirstPacket] {
        let (worker, events) = worker(failure, None);
        assert!(worker.start(VadPolicy::Disabled).is_err());
        assert!(worker.failed());
        drop(worker);
        assert_eq!(events.try_recv().unwrap(), Event::Start);
        if failure == Failure::FirstPacket {
            assert_eq!(events.try_recv().unwrap(), Event::Stop);
        }
        assert_eq!(events.try_recv(), Err(mpsc::TryRecvError::Disconnected));
    }
}

#[test]
fn failed_reset_returns_the_recording_but_disables_reuse() {
    let (worker, _events) = worker(Failure::Reset, None);
    let ready = worker.start(VadPolicy::Disabled).unwrap();
    ready.recv_timeout(LIMIT).unwrap();
    assert!(!worker.stop().unwrap().0.is_empty());
    assert!(worker.failed());
}

#[test]
fn abandoned_start_cannot_signal_ready_or_leave_the_client_running() {
    let (worker, events) = worker(Failure::None, None);
    let (reply, result) = mpsc::sync_channel(0);
    let (ready, samples) = mpsc::channel();
    drop(result);
    worker
        .commands
        .send(Request::Start(VadPolicy::Disabled, ready, reply))
        .unwrap();
    assert_eq!(events.recv_timeout(LIMIT).unwrap(), Event::Start);
    assert_eq!(events.recv_timeout(LIMIT).unwrap(), Event::Packet);
    assert_eq!(events.recv_timeout(LIMIT).unwrap(), Event::Stop);
    assert_eq!(
        samples.recv_timeout(LIMIT),
        Err(mpsc::RecvTimeoutError::Disconnected)
    );
}
