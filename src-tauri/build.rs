fn main() {
    // The Windows resource compiler runs inside this script. Rebuild its
    // embedded icon even if the Tauri manifest itself has not changed.
    println!("cargo:rerun-if-changed=icons/icon.ico");
    tauri_build::build()
}
