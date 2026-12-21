mod live_midi;
pub mod llm;
mod media_permission;
mod midi_export;
mod native_drag;
mod practice_storage;
mod progression_bundle;
mod chord_dojo_storage;

use tauri::Manager;

#[tauri::command]
fn exit_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn reveal_app_data(window: tauri::WebviewWindow) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    if window.label() != "main" {
        return Err("Unavailable in this window.".into());
    }
    let folder = window.path().app_data_dir().map_err(|_| "Data folder unavailable.")?;
    window.opener().reveal_item_in_dir(folder).map_err(|_| "Unable to show data folder.".into())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(live_midi::LiveMidiState::default())
        .manage(midi_export::MidiExportState::default())
        .manage(practice_storage::PracticeStorageState::default())
        .manage(chord_dojo_storage::ChordDojoStorageState::default())
        .setup(|app| {
            midi_export::startup_cleanup(app.handle());
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.with_webview(media_permission::install);
            }
            Ok(())
        })
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            exit_app,
            reveal_app_data,
            midi_export::cleanup_stale_progression_midi_exports,
            midi_export::prepare_progression_midi_drag,
            midi_export::save_progression_midi,
            progression_bundle::export_progression_bundle,
            progression_bundle::open_last_export_folder,
            native_drag::start_progression_midi_drag,
            live_midi::commands::list_live_midi_inputs,
            live_midi::commands::open_live_midi_input,
            live_midi::commands::close_live_midi_input,
            llm::keychain::openai_api_key_status,
            llm::keychain::delete_openai_api_key,
            practice_storage::load_practice_file,
            practice_storage::save_practice_file,
            practice_storage::quarantine_practice_file,
            practice_storage::list_practice_recovery_artifacts,
            practice_storage::list_practice_backups,
            practice_storage::read_practice_backup,
            practice_storage::restore_practice_backup,
            chord_dojo_storage::load_chord_dojo_file,
            chord_dojo_storage::read_legacy_chord_dojo_file,
            chord_dojo_storage::read_previous_theme_chord_dojo_file,
            chord_dojo_storage::save_chord_dojo_file,
            chord_dojo_storage::quarantine_chord_dojo_file,
            chord_dojo_storage::list_chord_dojo_recovery_artifacts,
            chord_dojo_storage::list_chord_dojo_backups,
            chord_dojo_storage::read_chord_dojo_backup,
            chord_dojo_storage::restore_chord_dojo_backup,

        ])
        .run(tauri::generate_context!())
        .expect("error while running HarmoDeck");
}
