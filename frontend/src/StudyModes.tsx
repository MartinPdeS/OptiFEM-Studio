import { Clock, Play, Target, LineChart } from "lucide-react";
import { coolingModel } from "./hardware";
import type { Volume } from "./solid";

export function supportsVolumeTime(model: Volume) {
  return !model.equations && !coolingModel(model.hardware) && ["heat", "joule"].includes(model.physics);
}

const modes = {
  single: [Play, "Solve the current model once."],
  time: [Clock, "Follow temperature over a specified duration."],
  sweep: [LineChart, "Compare solutions across parameter values."],
  optimization: [Target, "Search a parameter range for the best objective value."],
} as const;

type Props = {
  choices: Partial<Record<keyof typeof modes, string>>;
  value: string;
  onChange: (key: string) => void;
};

export function StudyModes({ choices, value, onChange }: Props) {
  return (
    <div className="study-modes" role="group" aria-label="Study type">
      {Object.entries(choices).map(([key, label]) => {
        const [Icon, help] = modes[key as keyof typeof modes];
        return (
          <button key={key} type="button" aria-pressed={key === value} data-help={help}
            onClick={() => { if (key !== value) onChange(key); }}>
            <Icon size={15} aria-hidden="true" />{label}
          </button>
        );
      })}
    </div>
  );
}
