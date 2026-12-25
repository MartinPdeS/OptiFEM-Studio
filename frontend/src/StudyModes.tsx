import { Clock, Play, SlidersHorizontal, Target, Triangle, Waves, LineChart } from "lucide-react";

const modes = {
  single: [Play, "Solve the current model once."],
  time: [Clock, "Follow temperature over a specified duration."],
  sweep: [LineChart, "Compare solutions across parameter values."],
  optimization: [Target, "Search a parameter range for the best objective value."],
  convergence: [Triangle, "Check how much the result changes as the mesh gets finer."],
  sensitivity: [SlidersHorizontal, "Measure the response to a small parameter change."],
  pml: [Waves, "Compare 4, 8, 12 and 16 output layers."],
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
