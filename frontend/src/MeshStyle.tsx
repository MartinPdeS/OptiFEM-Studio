export type MeshStyle = { meshOpacity?: number; meshColor?: string; meshWidth?: number };

export function MeshStyleEditor({
  value,
  change,
  planar = false,
  light = false,
}: {
  value: MeshStyle;
  change: (style: MeshStyle) => void;
  planar?: boolean;
  light?: boolean;
}) {
  const opacity = value.meshOpacity ?? (planar ? 0.6 : 0.55);
  const color = value.meshColor ?? (planar ? "#b5d4ed" : light ? "#354563" : "#b9c9de");
  return (
    <div className="mesh-style">
      <label>
        Mesh opacity · {Math.round(opacity * 100)}%
        <input
          type="range"
          aria-label="Mesh opacity"
          min="0"
          max="1"
          step=".01"
          value={opacity}
          onChange={(e) => change({ ...value, meshOpacity: e.target.valueAsNumber })}
        />
      </label>
      <label>
        Edge color
        <input
          type="color"
          aria-label="Mesh edge color"
          value={color}
          onChange={(e) => change({ ...value, meshColor: e.target.value })}
        />
      </label>
      {planar && (
        <label>
          Line width · {value.meshWidth ?? 0.6} px
          <input
            type="range"
            aria-label="Mesh line width"
            min=".2"
            max="3"
            step=".1"
            value={value.meshWidth ?? 0.6}
            onChange={(e) => change({ ...value, meshWidth: e.target.valueAsNumber })}
          />
        </label>
      )}
      <button type="button" onClick={() => change({})}>
        Reset mesh style
      </button>
    </div>
  );
}
