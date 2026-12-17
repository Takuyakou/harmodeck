import { useId, useRef, useState } from "react";
import { Modal } from "../Modal";

interface Props {
  anchorName: string;
  maxBeats: number;
  keepsLength: boolean;
  onAdd: (name: string, beats: number) => string | undefined;
  onClose: () => void;
}

export function ProgressionInsertDialog({ anchorName, maxBeats, keepsLength, onAdd, onClose }: Props) {
  const title = useId();
  const help = useId();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [beats, setBeats] = useState(String(Math.min(4, maxBeats)));
  const [error, setError] = useState<string>();
  return (
    <Modal ariaLabelledBy={title} ariaDescribedBy={help} initialFocusRef={input} onClose={onClose}>
      <form className="lv-cw-structure-form" onSubmit={(event) => {
        event.preventDefault();
        setError(onAdd(name, Number(beats)));
      }}>
        <h2 id={title}>コードを追加</h2>
        <p id={help}>「{anchorName}」の後ろに追加します。{keepsLength ? "選んだカードの最後の拍を使うので、元の範囲は伸びません。" : "後ろのカードは追加した拍数分だけ後ろに移動します。"}</p>
        {maxBeats < 1 ? <p role="alert">このカードには使える拍がありません。2拍以上のカードを選んでください。</p> : (
          <div className="lv-cw-structure-fields">
            <label>コード名<input ref={input} required maxLength={56} autoComplete="off" placeholder="Dm9" value={name} onChange={event => { setName(event.target.value); setError(undefined); }} /></label>
            <label>追加する拍数<input required type="number" autoComplete="off" min={1} max={maxBeats} step={0.25} value={beats} onChange={event => { setBeats(event.target.value); setError(undefined); }} /></label>
          </div>
        )}
        {error ? <p role="alert">{error}</p> : null}
        <div className="lv-cw-structure-actions">
          <button type="button" className="lv-cw-btn" onClick={onClose}>戻る</button>
          <button type="submit" className="lv-cw-btn" data-kind="accent" disabled={maxBeats < 1}>追加</button>
        </div>
      </form>
    </Modal>
  );
}
