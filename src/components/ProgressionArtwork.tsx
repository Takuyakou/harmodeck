import "./progressionArtwork.css";

/** Decorative R6 record sleeve. Titles, folder names and progress never come from the artwork. */
export function ProgressionArtwork() {
  return <span className="lv-r6-art" aria-hidden="true">
    <span className="lv-r6-art-disc" />
    <span className="lv-r6-art-sleeve">
      <svg viewBox="0 0 64 64" focusable="false">
        <path fill="currentColor" d="M5 61V45c0-14 6-20 18-20h5v11h-4c-6 0-9 3-9 10v15zM22 61V40c0-13 7-20 19-20h6v11h-5c-6 0-9 3-9 10v20zM40 61V33c0-12 7-19 19-19h4v11h-3c-6 0-9 3-9 9v27z" />
      </svg>
    </span>
  </span>;
}
