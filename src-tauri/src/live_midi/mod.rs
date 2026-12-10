pub mod commands;
mod connection;
mod device_service;
mod event_batch;
mod types;

use std::sync::{
    atomic::{AtomicU64, Ordering},
    Mutex,
};

use connection::ActiveLiveMidiConnection;
use tauri::AppHandle;
use types::LiveMidiDevice;

#[derive(Default)]
pub struct LiveMidiState {
    active: Mutex<Option<ActiveLiveMidiConnection>>,
    next_connection_id: AtomicU64,
}

// `active` is the one lock that puts open and close in order. The device is closed inside it,
// so the next open can take the same device; the old worker is joined after the lock is let go.
impl LiveMidiState {
    fn open(&self, app: AppHandle, device: LiveMidiDevice) -> Result<String, String> {
        let (result, previous_worker) = {
            let mut active = self
                .active
                .lock()
                .map_err(|_| "MIDI接続状態を取得できませんでした。")?;
            let previous_worker = active.take().and_then(ActiveLiveMidiConnection::disconnect);
            let sequence = self.next_connection_id.fetch_add(1, Ordering::Relaxed) + 1;
            let connection_id = format!("live-midi-{sequence}");
            let result = ActiveLiveMidiConnection::open(app, &device, connection_id.clone())
                .map(|connection| {
                    *active = Some(connection);
                    connection_id
                });
            (result, previous_worker)
        };
        join_worker(previous_worker);
        result
    }

    fn close(&self) {
        let previous_worker = self
            .active
            .lock()
            .ok()
            .and_then(|mut active| active.take())
            .and_then(ActiveLiveMidiConnection::disconnect);
        join_worker(previous_worker);
    }
}

fn join_worker(worker: Option<std::thread::JoinHandle<()>>) {
    if let Some(worker) = worker {
        let _ = worker.join();
    }
}
