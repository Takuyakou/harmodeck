use std::{
    sync::mpsc::Receiver,
    thread::{self, JoinHandle},
};

use tauri::{AppHandle, Emitter};

use super::types::{unix_time_ms, RawLiveMidiEvent, RawLiveMidiEventBatch};

pub const LIVE_MIDI_BATCH_EVENT: &str = "live-midi-event-batch";
const MAX_EVENTS_PER_BATCH: usize = 256;

pub fn spawn_batch_worker(
    app: AppHandle,
    connection_id: String,
    receiver: Receiver<RawLiveMidiEvent>,
) -> JoinHandle<()> {
    spawn_worker(receiver, move |events| {
        let _ = app.emit(
            LIVE_MIDI_BATCH_EVENT,
            RawLiveMidiEventBatch {
                connection_id: connection_id.clone(),
                emitted_at_ms: unix_time_ms(),
                events,
            },
        );
    })
}

// The stop signal is the sender closing: recv() fails only once every queued event has been
// taken, so closing never drops input. Each batch holds at most 256 events and the signal is
// looked at again between batches.
fn spawn_worker<F: FnMut(Vec<RawLiveMidiEvent>) + Send + 'static>(
    receiver: Receiver<RawLiveMidiEvent>,
    mut emit: F,
) -> JoinHandle<()> {
    thread::spawn(move || {
        while let Ok(first) = receiver.recv() {
            let mut events = vec![first];
            while events.len() < MAX_EVENTS_PER_BATCH {
                match receiver.try_recv() {
                    Ok(event) => events.push(event),
                    Err(_) => break,
                }
            }
            emit(events);
        }
    })
}

#[cfg(test)]
mod tests {
    use std::sync::{mpsc, Arc, Mutex};

    use super::{spawn_worker, RawLiveMidiEvent};

    fn note(index: usize) -> RawLiveMidiEvent {
        RawLiveMidiEvent {
            timestamp_ms: index as f64,
            received_at_ms: index as f64,
            status: 0x90,
            channel: 0,
            data1: (index % 128) as u8,
            data2: 100,
        }
    }

    #[test]
    fn closing_keeps_every_queued_event_in_order_and_batches_at_most_256() {
        let (sender, receiver) = mpsc::channel();
        let batches = Arc::new(Mutex::new(Vec::<Vec<RawLiveMidiEvent>>::new()));
        let sink = batches.clone();
        // Queue everything before the worker runs, then close the way the connection does.
        for index in 0..600 {
            sender.send(note(index)).expect("queued");
        }
        let worker = spawn_worker(receiver, move |events| {
            sink.lock().expect("sink").push(events)
        });
        for index in 600..700 {
            let _ = sender.send(note(index));
        }
        drop(sender);
        worker.join().expect("worker");

        let batches = batches.lock().expect("batches");
        assert!(batches.iter().all(|batch| !batch.is_empty() && batch.len() <= 256));
        let times: Vec<f64> = batches.iter().flatten().map(|event| event.timestamp_ms).collect();
        let expected: Vec<f64> = (0..700).map(|index| index as f64).collect();
        assert_eq!(times, expected);
    }
}
