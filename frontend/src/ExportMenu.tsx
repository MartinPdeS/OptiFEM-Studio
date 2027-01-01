import {ResultSlot} from "./ResultsPanel";
import {useResultsDock} from "./resultsDock";
import { useId, useRef, type ReactNode } from "react";
import { ChevronDown, Download, FileImage } from "lucide-react";

export function ExportMenu({exportIndex, exportCount, cancel, disabled, png, children}: {
  exportIndex: number | null;
  exportCount: number;
  cancel: () => void;
  disabled?: boolean;
  png?: () => void;
  children: ReactNode;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  if (useResultsDock()) return <ResultSlot name="export"><div className="result-files">
    <strong>Image</strong>
    {exportIndex!==null ? <button type="button" onClick={cancel}>Cancel · {exportIndex+1}/{exportCount}</button> : null}
    <div hidden={exportIndex!==null}>
      {png && <button type="button" disabled={disabled} onClick={png}><FileImage/> Still image <span>PNG</span></button>}{children}</div>
  </div></ResultSlot>;
  return <>
    <button type="button" aria-haspopup="dialog" aria-controls={id} aria-label={exportIndex === null ? "Export" : undefined} disabled={disabled}
      data-help={exportIndex !== null ? "Cancel export." : "Save the current image or export an available animation."}
      onClick={event => {
        if (exportIndex !== null) return cancel();
        const panel = menu.current!;
        const box = event.currentTarget.getBoundingClientRect();
        panel.showPopover();
        panel.style.left = Math.max(8, Math.min(box.right - panel.offsetWidth, innerWidth - panel.offsetWidth - 8)) + "px";
        panel.style.top = Math.max(8, Math.min(box.bottom + 8, innerHeight - panel.offsetHeight - 8)) + "px";
      }}>
      <Download/>{exportIndex !== null ? "Cancel · " + (exportIndex + 1) + "/" + exportCount : <span>Export</span>}
      {exportIndex === null && <ChevronDown/>}
    </button>
    <div popover="auto" ref={menu} id={id} role="dialog" aria-label="Export" className="volume-export"
      onClickCapture={event => {
        if ((event.target as Element).closest("button")) event.currentTarget.hidePopover();
      }}>
      {png && <button type="button" onClick={png}>
        <FileImage/> Still image <span>PNG</span>
      </button>}
      {children}
    </div>
  </>;
}
