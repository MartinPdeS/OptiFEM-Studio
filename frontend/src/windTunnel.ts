// Monochrome section drawings. Each part uses a 100 × 100 local view box. The
// caller clips to the editable solid, so decoration never defines a boundary.
// Match distinctive pairs of components so a saved copy can be renamed.
const profiles = [
  ["Front fork", "Drive tyre"],
  ["Cowling", "High wing"],
  ["West pier", "Iron spire"],
  ["Monocoque", "Airbox"],
  ["Lower tub", "Front fairing"],
  ["Streamlined nose", "Observation car"],
  ["Tractor frame", "Box trailer"],
  ["Road deck", "Deck hanger"],
  ["Jib panel 1", "Mast"],
  ["Guide vane 1 · Nose", "Guide vane 1 · Tail"],
  ["Tube 1", "Fin 1"],
  ["Main airfoil", "Leading slat"],
] as const;

export function tunnelProfile(items: readonly { name: string }[]) {
  const names = new Set(items.map((item) => item.name));
  return profiles.find((pair) => pair.every((name) => names.has(name)))?.[0];
}

export function paintPart(c: CanvasRenderingContext2D, model: (typeof profiles)[number][0], name: string) {
  const edge = "#262626",
    graphite = "#515151",
    steel = "#999999",
    panel = "#cecece",
    light = "#e5e5e5";
  function fill(color: string, path?: string) {
    c.fillStyle = color;
    if (path) c.fill(new Path2D(path));
    else c.fillRect(0, 0, 100, 100);
  }
  function line(color: string, width: number, path: string) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke(new Path2D(path));
  }
  function disc(r: number, color: string, x = 50, y = 50) {
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fillStyle = color;
    c.fill();
  }
  if (/tyre|wheel|^Wheel |^Axle /.test(name)) {
    const bike = model === "Front fork";
    fill(edge);
    disc(48, "#393939");
    disc(bike ? 38 : 31, panel);
    disc(bike ? 36 : 29, graphite);
    for (let i = 0; i < 6; i++) {
      c.save();
      c.translate(50, 50);
      c.rotate((i * Math.PI) / 3);
      fill(steel, "M-4 0L-2 -36H2L4 0Z");
      c.restore();
    }
    disc(23, panel);
    disc(17, graphite);
    for (let i = 0; i < 14; i++)
      disc(1.4, graphite, 50 + 20 * Math.sin((i * Math.PI) / 7), 50 + 20 * Math.cos((i * Math.PI) / 7));
    disc(8, light);
    disc(5, graphite);
    return;
  }
  fill(panel);
  if (name === "Helmet" || name === "Driver helmet") {
    fill(light);
    fill(graphite, "M0 33Q26 26 65 36L56 52L0 67Z");
    line(steel, 1.8, "M0 74L59 56L87 29M0 85L64 88L94 71");
    disc(4, edge, 65, 41);
    disc(2, panel, 65, 41);
  } else if (model === "Front fork") {
    switch (name) {
      case "Fairing":
        fill(light);
        fill(graphite, "M15 22L37 27L40 34L29 32Z M52 45L85 51L66 59L54 56Z");
        line(steel, 1, "M18 36L45 42L50 62L69 86L96 89M52 45L44 14");
        break;
      case "Windscreen":
        fill(steel);
        line(graphite, 2, "M16 77L66 15L99 26");
        break;
      case "Rider back":
        fill(steel);
        line(graphite, 1.6, "M18 36Q43 1 77 19M41 23Q49 50 31 79M64 45L77 61");
        fill(panel, "M9 33Q26 12 38 32L32 71L15 79Z");
        break;
      case "Front fork":
        line(graphite, 5, "M13 94L80 0");
        break;
      case "Exhaust":
        fill(steel);
        line(graphite, 1.5, "M5 93L91 6M66 21L81 42");
        break;
      case "Engine":
        fill(graphite);
        disc(17, steel, 73, 53);
        disc(14, graphite, 73, 53);
        break;
      case "Swing arm":
        fill(steel);
        line(graphite, 5, "M0 18L100 75");
    }
  } else if (model === "Road deck") {
    fill(name.startsWith("Diagonal") ? steel : panel);
  } else if (model === "Tube 1") {
    if (name.startsWith("Tube")) {
      disc(49, steel);
      disc(39, graphite);
      disc(34, panel);
    } else fill(steel);
  } else if (model === "Jib panel 1" || model === "Main airfoil" || model === "Guide vane 1 · Nose") {
    fill(name === "Mast" ? graphite : panel);
  } else if (model === "Cowling") {
    fill(light);
    switch (name) {
      case "Fuselage":
        line(steel, 0.5, "M5 5V95M45 3V96M60 26V80M75 26V62");
        for (let x = 2; x < 80; x += 1.5) disc(0.32, graphite, x, 78 - x * 0.35);
        break;
      case "Canopy":
        fill(panel);
        fill(graphite, "M4 42L24 7H30L26 70H13Z M33 8H52V68H30Z M56 8H76L83 67H56Z");
        line(graphite, 1, "M29 2L22 98H54V6M56 96H86L83 54M46 75H50");
        break;
      case "High wing":
      case "Tailplane":
        fill(steel);
        break;
      case "Tail fin":
        line(steel, 1, "M77 0L81 76M68 29L95 27");
        break;
      case "Cowling":
        fill(panel);
        fill(graphite, "M0 0H13V100H0Z M82 0H86V100H82Z");
        for (let i = 0; i < 5; i++) line(graphite, 2, "M57 " + (30 + i * 8) + "h17");
        break;
      case "Propeller":
      case "Rear brace":
      case "Front strut":
        fill(graphite);
    }
  } else if (model === "West pier") {
    fill(graphite);
    if (/gallery|deck|foot/.test(name)) {
      fill(steel);
      for (let x = 1; x < 100; x += 4) line(graphite, 1, "M" + x + " 18v48");
    } else if (!/Antenna|Beacon/.test(name)) {
      const pier = name.endsWith("pier"),
        middle = name.endsWith("trestle");
      const rows = pier ? 4 : middle ? 6 : 5;
      if (name.startsWith("West")) {
        c.translate(100, 0);
        c.scale(-1, 1);
      }
      for (let i = 0; i < rows; i++) {
        const y = (100 * i) / rows,
          h = 100 / rows;
        const w = pier ? 60 : middle ? 50 : 46 + y / 2;
        const x = pier ? y * 0.41 : middle ? 5 + y * 0.42 : (100 - w) / 2;
        const shift = pier || middle ? h * 0.41 : 0;
        line(
          panel,
          1.6,
          "M" + x + " " + y + "l" + (w + shift) + " " + h + "h-" + w + "l" + (w - shift) + " -" + h + "Z",
        );
        line(steel, 3, "M" + x + " " + y + "l" + shift + " " + h);
      }
    }
  } else if (model === "Streamlined nose" && /nose|Windscreen|car/.test(name)) {
    fill(light);
    fill(steel, "M0 88H100V100H0Z");
    if (name === "Streamlined nose") {
      fill(graphite, "M5 56L38 8L52 7L22 48Z");
      return;
    }
    fill(graphite, "M0 31H100V58H0Z");
    for (let x = 3; x < 96; x += 12) {
      c.fillStyle = edge;
      c.fillRect(x, 34, 10, 20);
    }

  } else if (name === "Box trailer") {
    fill(light);
    for (let x = 2; x < 100; x += 3) line(panel, 0.65, "M" + x + " 5v90");
    fill(steel, "M0 96H100V100H0Z");
  } else if (name === "Cab") {
    fill(graphite, "M0 10H61V40L18 48H0Z M0 54H16V84H0Z");
    line(edge, 2, "M17 10V78H63V10M50 47H58");
    line(light, 5, "M0 89H15");
  } else if (name === "Cockpit" || name === "Windscreen") {
    fill(graphite);
  } else if (/wing|fairing|Nose|Monocoque|Airbox|Fin|deflector|spoiler/.test(name)) {
    fill(light);
  } else {
    fill(steel);
  }
}
