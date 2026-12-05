import { useLayoutEffect, useRef, useState, type ElementType, type HTMLAttributes } from "react";
import { HoverTip } from "./HoverTip";

/** V420-UI-3: a name that may be cut with 「…」; only when it is cut, the whole text shows on hover. */
export function TruncText({ text, as: Tag = "span", className = "", ...rest }: { text: string; as?: ElementType } & HTMLAttributes<HTMLElement>) {
  const ref = useRef<HTMLElement>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const measure = () => setCut(element.scrollWidth > element.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text]);
  return <Tag ref={ref} className={`${className}${cut ? " lv-tip-host" : ""}`} {...rest}>{text}{cut ? <HoverTip placement="bottom" className="lv-tip-wrap">{text}</HoverTip> : null}</Tag>;
}
