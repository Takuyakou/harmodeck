import type { ButtonHTMLAttributes } from "react";

/** Shared resume action. The Enter hint is visual, keeping the accessible name short. */
export interface ResumeGoButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "className" | "children"> {
  readonly label: string;
}

export function ResumeGoButton({ label, ...rest }: ResumeGoButtonProps) {
  return (
    <button type="button" className="lv-resume-go" {...rest}>
      {label}
      <span className="lv-resume-go-key" aria-hidden="true">Enter</span>
    </button>
  );
}
