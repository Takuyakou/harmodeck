use tauri::{async_runtime, AppHandle, Manager};

use super::{device_service, types::LiveMidiDevice, LiveMidiState};

// Opening, closing and listing devices can block (driver calls, joining the batch worker), so
// they run on a blocking thread instead of the command thread.
async fn run_blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| format!("MIDIの処理を完了できませんでした: {error}"))?
}

#[tauri::command]
pub async fn list_live_midi_inputs() -> Result<Vec<LiveMidiDevice>, String> {
    run_blocking(device_service::list_devices).await
}

#[tauri::command]
pub async fn open_live_midi_input(
    app: AppHandle,
    device: LiveMidiDevice,
) -> Result<String, String> {
    run_blocking(move || app.state::<LiveMidiState>().open(app.clone(), device)).await
}

#[tauri::command]
pub async fn close_live_midi_input(app: AppHandle) -> Result<(), String> {
    run_blocking(move || {
        app.state::<LiveMidiState>().close();
        Ok(())
    })
    .await
}
