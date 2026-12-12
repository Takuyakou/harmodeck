use midir::MidiInput;

use super::types::LiveMidiDevice;

pub fn list_devices() -> Result<Vec<LiveMidiDevice>, String> {
    let input = MidiInput::new("HarmoDeck Live MIDI discovery")
        .map_err(|error| format!("MIDI入力を初期化できませんでした: {error}"))?;

    Ok(input
        .ports()
        .iter()
        .enumerate()
        // V434-R1 H-08: one unplugged port (whose name cannot be read) must not fail the whole list.
        .filter_map(|(index, port)| device_for(index, input.port_name(port)))
        .collect())
}

fn device_for(index: usize, name: Result<String, impl std::fmt::Display>) -> Option<LiveMidiDevice> {
    let name = name.ok()?;
    Some(LiveMidiDevice {
        backend_id: format!("midir:{index}:{name}"),
        name,
        index,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    // V434-R1 H-08: a port whose name cannot be read is skipped, not turned into an error for every port.
    #[test]
    fn skips_a_port_whose_name_cannot_be_read() {
        assert!(device_for(0, Ok::<String, String>("Piano".into())).is_some());
        assert!(device_for(1, Err::<String, String>("gone".into())).is_none());
    }
}
