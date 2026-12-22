import { runtime, downloadBlob } from "./archive";
import { download, type Project, type Result } from "./model";
import type { Volume, VolumeResult } from "./solid";
import { palettes } from "./analysis";

const escape = (value: unknown) =>
  String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export async function publish(
  model: Project | Volume,
  data: Result | VolumeResult,
  field: number,
  format: string,
  font: number,
  width: number,
  limits?: number[],
  layout = "field",
) {
  const selected = data.fields[field],
    name = model.name + "-" + selected.name;
  const samples =
    "volumes" in data
      ? data.points
      : data.cells.map((cell) => [0, 1].map((axis) => cell.reduce((s, j) => s + data.points[j][axis], 0) / 3));
  if (format === "csv") {
    const headers = [
      ...(model.format === 3 ? ["x_um", "y_um", "z_um"] : ["x_um", "y_um"]),
      ...data.fields.map((f) => f.name + " (" + f.unit + ")"),
    ];
    const csv = [
      headers.map((h) => '"' + h.replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"').join(","),
      ...samples.map((p, i) => [...p, ...data.fields.map((f) => f.values[i])].join(",")),
    ];
    download(csv.join("\n"), name + ".csv");
    return;
  }
  if (format === "py") {
    const json = JSON.stringify(JSON.stringify(model));
    download(
      '"""Reproduce the selected Studio dataset using SI conversion in the builder."""\n\nimport json\nfrom optifem_studio.builder import calculate\n\nproject = json.loads(' +
        json +
        ')\nresult = calculate(project=project, solve=True)\nfor metric, value in result["metrics"]:\n    print(metric, value)\n',
      name + ".py",
    );
    return;
  }
  const height = Math.round(width * (layout === "paired" && !("volumes" in data) ? 0.49 : 0.7));
  let picture: string;
  if ("volumes" in data) {
    const plot = document.querySelector(".plots3 .js-plotly-plot");
    if (!plot) throw Error("Select a solved plot in Results first.");
    const src = await window.Plotly.toImage(plot, { format: "png", width, height });
    picture = '<image y="' + font * 2 + '" width="' + width + '" height="' + height + '" href="' + src + '"/>';
  } else {
    const { values } = selected;
    const min = limits?.[0] ?? Math.min(...values),
      max = limits?.[1] ?? Math.max(...values);
    const bounds = [0, 1].map((axis) => {
      const x = data.points.map((p) => p[axis]);
      return [Math.min(...x), Math.max(...x)];
    });
    const [dx, dy] = bounds.map(([a, b]) => b - a);
    const scale = Math.min((width - 12 * font) / dx, (height - 6 * font) / dy);
    const pts = data.points.map(([x, y]) =>
      [
        (width - 9 * font) / 2 + (x - bounds[0][0] - dx / 2) * scale,
        height / 2 - (y - bounds[1][0] - dy / 2) * scale,
      ].join(","),
    );
    const colors = palettes.Viridis;
    picture = data.cells
      .map((c, i) => {
        const t = Math.max(0, Math.min(1, (values[i] - min) / (max - min || 1))) * (colors.length - 1);
        const a = Math.floor(t),
          b = Math.ceil(t);
        const rgb = [1, 3, 5].map((k) =>
          Math.round(
            parseInt(colors[a].slice(k, k + 2), 16) * (1 - t + a) + parseInt(colors[b].slice(k, k + 2), 16) * (t - a),
          ),
        );
        return '<polygon points="' + c.map((j) => pts[j]).join(" ") + '" fill="rgb(' + rgb.join(",") + ')"/>';
      })
      .join("");
    if (layout === "overlay") picture = '<g stroke="#cfdce6" stroke-width="0.45">' + picture + "</g>";
    if (layout === "paired") {
      const mesh = data.cells
        .map((cell) => '<polygon points="' + cell.map((index) => pts[index]).join(" ") + '"/>')
        .join("");
      const scale = (width - 10 * font) / (2 * (width - 9 * font));
      const offset = (height * (1 - scale)) / 2;
      picture =
        '<g transform="translate(0 ' +
        offset +
        ") scale(" +
        scale +
        ')" fill="none" stroke="#264869" stroke-width="1">' +
        mesh +
        '</g><g transform="translate(' +
        (width / 2 - 4 * font) +
        " " +
        offset +
        ") scale(" +
        scale +
        ')">' +
        picture +
        '</g><text x="' +
        font +
        '" y="' +
        offset +
        '">A · Mesh (' +
        data.cells.length +
        ' cells)</text><text x="' +
        (width / 2 - 3 * font) +
        '" y="' +
        offset +
        '">B · Field</text>';
    }
    picture +=
      '<defs><linearGradient id="bar" x2="0" y2="100%">' +
      colors
        .slice()
        .reverse()
        .map((c, i) => '<stop offset="' + i / (colors.length - 1) + '" stop-color="' + c + '"/>')
        .join("") +
      '</linearGradient></defs><rect x="' +
      (width - 9 * font) +
      '" y="' +
      height * 0.2 +
      '" width="' +
      font +
      '" height="' +
      height * 0.6 +
      '" fill="url(#bar)"/>';
    for (let i = 0; i < 5; i++)
      picture +=
        '<text x="' +
        (width - 7.5 * font) +
        '" y="' +
        height * (0.2 + 0.15 * i) +
        '">' +
        (max - ((max - min) * i) / 4).toPrecision(4) +
        "</text>";
    picture +=
      '<text x="' +
      font +
      '" y="' +
      height +
      '">' +
      dx.toPrecision(4) +
      " × " +
      dy.toPrecision(4) +
      " µm · cell samples</text>";
  }
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    (height + 2 * font) +
    '" viewBox="0 0 ' +
    width +
    " " +
    (height + 2 * font) +
    '" font-family="Arial,sans-serif" font-size="' +
    font +
    '" fill="#173454"><rect width="100%" height="100%" fill="white"/>' +
    picture +
    '<text x="' +
    font +
    '" y="' +
    1.5 * font +
    '" font-weight="bold">' +
    escape(selected.name) +
    " (" +
    escape(selected.unit) +
    ")</text></svg>";
  const image = new Blob([svg], { type: "image/svg+xml" });
  if (format === "svg") {
    downloadBlob(image, name + ".svg");
    return;
  }
  if (format === "png") {
    const url = URL.createObjectURL(image);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height + 2 * font;
      canvas.getContext("2d")!.drawImage(img, 0, 0);
      const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
      if (!png) throw Error("Cannot encode image");
      downloadBlob(png, name + ".png");
    } finally {
      URL.revokeObjectURL(url);
    }
    return;
  }
  const meta = await runtime();
  const html =
    '<!doctype html><meta charset="utf-8"><title>' +
    escape(model.name) +
    "</title><style>body{font:16px system-ui;color:#163051;margin:4% auto;max-width:960px}svg{width:100%;height:auto}td{padding:7px;border-bottom:1px solid #ccd}pre{white-space:pre-wrap}</style><h1>" +
    escape(model.name) +
    "</h1><p>OptiFEM " +
    escape(data.engine ?? meta.engine) +
    " · Studio " +
    escape(meta.studio) +
    " · " +
    new Date().toISOString() +
    "</p><p>" +
    data.points.length +
    " nodes · " +
    data.cells.length +
    " elements</p>" +
    svg +
    "<h2>Study metrics</h2><table>" +
    data.metrics.map(([k, v]) => "<tr><td>" + escape(k) + "</td><td>" + escape(v) + "</td></tr>").join("") +
    "</table><h2>Inputs and derived fields</h2><pre>" +
    escape(
      JSON.stringify(
        {
          model,
          fields: data.fields.map(({ values, ...f }) => ({ name: f.name, unit: f.unit, expression: f.expression })),
        },
        null,
        2,
      ),
    ) +
    "</pre>";
  downloadBlob(new Blob([html], { type: "text/html" }), name + ".html");
}
