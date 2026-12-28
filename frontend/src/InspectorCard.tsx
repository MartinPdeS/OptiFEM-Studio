import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

type Props = {
  title: string;
  children: ReactNode;
  status?: ReactNode;
  expanded?: boolean;
  className?: string;
  help?: string;
  tone?: "field" | "measurement" | "quality";
};

export function InspectorCard({ title, children, status, expanded = true, className = "", help, tone }: Props) {
  return (
    <details className={"inspector-card " + className} open={expanded} data-tone={tone} data-help={help}>
      <summary>
        <h3>
          <ChevronRight className="card-arrow" size={14} aria-hidden />
          <span className="card-title">{title}</span>
          {status && <span className="card-status">{status}</span>}
        </h3>
      </summary>
      {children}
    </details>
  );
}
