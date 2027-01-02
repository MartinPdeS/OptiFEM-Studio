export function download(data: Blob, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(data);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// Single-page PDF with an embedded JPEG. Object offsets are byte positions.
export function rasterPDF(jpeg: Uint8Array, width: number, height: number, pageWidth: number) {
  const parts: BlobPart[] = [],
    offsets: number[] = [0];
  const enc = new TextEncoder();
  let size = 0;
  const write = (s: string) => {
    const bytes = enc.encode(s);
    parts.push(bytes);
    size += bytes.length;
  };
  const object = (s: string) => {
    offsets.push(size);
    write(offsets.length - 1 + " 0 obj\n" + s + "\nendobj\n");
  };
  const h = (pageWidth * height) / width;
  write("%PDF-1.4\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${h}] /Resources << /XObject << /F 5 0 R >> >> /Contents 4 0 R >>`
  );
  const stream = `q ${pageWidth} 0 0 ${h} 0 0 cm /F Do Q\n`;
  object(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
  offsets.push(size);
  write(
    `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`
  );
  parts.push(jpeg.slice());
  size += jpeg.length;
  write("\nendstream\nendobj\n");
  const xref = size;
  write("xref\n0 6\n0000000000 65535 f \n");
  offsets.slice(1).forEach((n) => write(String(n).padStart(10, "0") + " 00000 n \n"));
  write(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}
export async function publish(
  svg: SVGSVGElement,
  format: "SVG" | "PNG" | "PDF",
  scale: number,
  filename: string
) {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.querySelectorAll("[data-interactive]").forEach((node) => node.remove());
  copy.querySelectorAll("[data-vector]").forEach((node) => node.removeAttribute("visibility"));
  const { width, height } = svg.viewBox.baseVal;
  copy.setAttribute("width", String(width));
  copy.setAttribute("height", String(height));
  copy.removeAttribute("style");
  const source = new Blob([new XMLSerializer().serializeToString(copy)], { type: "image/svg+xml" });
  if (format === "SVG") return download(source, filename + ".svg");
  const image = new Image();
  image.src = URL.createObjectURL(source);
  try {
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Image export unavailable.");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(Error("Reduce output scale."))),
        format === "PNG" ? "image/png" : "image/jpeg",
        0.98
      )
    );
    if (format === "PNG") return download(blob, filename + ".png");
    download(
      rasterPDF(new Uint8Array(await blob.arrayBuffer()), canvas.width, canvas.height, width * 0.75),
      filename + ".pdf"
    );
  } finally {
    URL.revokeObjectURL(image.src);
  }
}
