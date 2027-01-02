import { useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, ClipboardList, TriangleAlert } from "lucide-react";
import { Modal } from "./controls";
import { controls, parameterPolicy } from "./physicsRegistry";
import { physicsPlan } from "./physicsPlan";
import { modeLabel } from "./modeLabel";
import { focusSetting } from "./diagnostics";
import type { Project } from "./model";
import type { Volume } from "./solid";
import type { Mode } from "./modes";
import type { Finding } from "./checks";
import "./physicsReview.css";

type Props = { model: Project | Volume; findings: Finding[]; meshId?: string; go: (mode: Mode) => void };

export function PhysicsReview(props: Props) {
  const [host, setHost] = useState<Element | null>(null);
  return <>
    <button className="review-physics" type="button" aria-label="Review physics" aria-haspopup="dialog"
      data-help="Inspect the current setup, couplings and expected measurements before solving."
      onClick={event => setHost(event.currentTarget.closest(".studio-body") ?? document.body)}>
      <ClipboardList size={15}/> Review
    </button>
    {host && createPortal(<ReviewSheet {...props} close={() => setHost(null)}/>, host)}
  </>;
}

function ReviewSheet({ model, findings, go, close, meshId }: Props & {close: () => void}) {
  const plan = physicsPlan(model, meshId);
  const links = plan.links.filter(link => link.active);
  const issues = findings.filter(issue => issue.severity !== "Tip");
  const conditions = plan.conditions.length > 0 && <section aria-label="Loads and boundaries">
    <h4>Loads and boundaries</h4>
    {plan.conditions.map(({label, target, value}, i) =>
      <div className="review-line" key={i}>
        <div><b>{label}</b><small>{target}</small></div>
        <span>{value}</span>
      </div>)}
  </section>;
  return <Modal heading="Physics review" close={close}>
    <div className="physics-review">
      <header>
        <small>{plan.dimension}D · {model.name}</small>
        <h3>{plan.title}</h3>
        {plan.description && <p>{plan.description}</p>}
      </header>
      {issues.length > 0 && <section aria-label="Model checks" className="review-findings">
        {issues.map(({ severity, message, mode }, i) => <button key={i} onClick={() => {close(); go(mode);}}>
          <TriangleAlert size={16}/> <span><b>{severity}</b> · {message}</span>
          <strong>{modeLabel(mode)} <ArrowRight size={14}/></strong>
        </button>)}
      </section>}
      <div className="review-columns">
        <div>
          {plan.equations.length > 0 && <section aria-label="Active calculations">
            <h4>Active calculations</h4>
            <ol>
              {plan.equations.map(({field, formula}, i) =>
                <li key={i}><b>{field}</b><div>{formula}</div></li>)}
            </ol>
          </section>}
          {links.length > 0 && <section aria-label="Active transfers">
            <h4>Active transfers</h4>
            {links.map(({from, to, quantity, required}, i) =>
              <div className="review-line" key={i}>
                <div><b>{from} → {to}</b><small>{quantity}</small></div>
                {required && <small>Required</small>}
              </div>)}
          </section>}
          {plan.inputs.length > 0 && conditions}
          {!plan.equations.length && !links.length && !plan.description && <p>Choose a field in Physics to define the calculation.</p>}
        </div>
        <div>
          {!plan.inputs.length && conditions}
          {plan.inputs.length > 0 && <section aria-label="Model inputs">
            <h4>Model inputs</h4>
            {plan.inputs.map(({id, label, display, numeric, min, max, unit}) => {
              const policy = model.analysis && Object.hasOwn(controls,id) ? parameterPolicy(id) : undefined;
              const solver = model.analysis?.kind === "modes" && (id === "modeCount" || id === "mode");
              return <button key={id} className="review-line" type="button"
                title={numeric ? (policy?.recommended ? "Recommended "+policy.recommended.join(" to ") : "Supported "+min+" to "+max)+" "+unit : undefined}
                onClick={() => {
                  close();
                  if (solver) go("Study");
                  const field = solver && id === "mode" ? "Monitor mode" : label;
                  requestAnimationFrame(() => focusSetting(model.format === 2 ? "section-panel" : "volume-panel", field));
                }}>
                <span>{label}</span><strong>{display} <ArrowRight size={14}/></strong>
              </button>;
            })}
          </section>}
          {plan.measurements.length > 0 && <section aria-label="Study measurements">
            <h4>Study measurements</h4>
            {plan.measurements.map(({label, source}) =>
              <div className="review-line" key={label}>
                <span>{label}</span>{source && <small>{source}</small>}
              </div>)}
          </section>}
        </div>
      </div>
    </div>
  </Modal>;
}
