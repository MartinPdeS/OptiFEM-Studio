// Values and bounds use storage units. Conversion belongs to the editor.
// Omitted guidance means the model has not declared it.
export type ParameterRule = {
  initial?: number;
  min?: number;
  max?: number;
  integer?: boolean;
  positive?: boolean;
  recommended?: number[];
  caution?: string;
  reason?: string;
  stability?: string;
  cost?: string;
};

export function assessParameter(value:number, rule:ParameterRule) {
  const {min=-1e18,max=1e18,integer,recommended} = rule;
  if (!Number.isFinite(value)) return "finite";
  if (integer && !Number.isInteger(value)) return "integer";
  if (rule.positive && value<=0) return "positive";
  if (value<min || value>max) return "unsupported";
  if (recommended && (value<recommended[0] || value>recommended[1])) return "advisory";
}

export function supportedRange(min?:number, max?:number) {
  if (min!=null && max!=null) return min+" to "+max;
  if (min!=null) return "at least "+min;
  if (max!=null) return "at most "+max;
  return "";
}
