"""Generate the figure and slow-motion clip directly from solve.py's arrays."""

from pathlib import Path
import io, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.spatial import Delaunay

out = Path(__file__).resolve().parent
a = np.load(out / "wake.npz")
xy = a["points"][a["cells"]].mean(1)
v, t = a["v"], a["t"]
tri = Delaunay(xy)
x0 = -13
scale = 43
y, x = np.mgrid[0:420, 0:1080]
grid = np.c_[x.ravel() / scale + x0, (210 - y.ravel()) / scale]
idx = tri.find_simplex(grid)
b = np.einsum("ijk,ik->ij", tri.transform[idx, :2], grid - tri.transform[idx, 2])
weights = np.c_[b, 1 - b.sum(1)]
assert idx.min() >= 0
# Piecewise linear interpolation from Studio cell centers. Mask the cylinder below.
field = np.array([np.sum(weights * f[tri.simplices[idx]], axis=1).reshape(420, 1080) for f in a["curl"]], dtype="f")
stops = [-250, -170, -95, -40, 0, 40, 95, 170, 250]
colors = np.array(
    [
        [218, 252, 255],
        [49, 214, 255],
        [22, 122, 243],
        [20, 54, 119],
        [8, 19, 35],
        [114, 37, 61],
        [235, 61, 41],
        [255, 144, 42],
        [255, 236, 163],
    ]
)
lut = np.array([np.interp(np.linspace(-250, 250, 2001), stops, c) for c in colors.T], dtype="uint8").T
bg = "#081323"
white = "#f6f7fc"
light = "#b1c6de"
orange = "#ffac62"
blue = "#57d9ff"
fonts = {}
canvas = Image.new("RGB", (1080, 1350), bg)
draw = ImageDraw.Draw(canvas)


def label(x, y, s, size=30, color=white, weight="SemiBold", anchor="lm"):
    key = (weight, size)
    if key not in fonts:
        fonts[key] = ImageFont.truetype("/Library/Fonts/Aptos-" + weight + ".ttf", size)
    draw.text((x, y), s, font=fonts[key], fill=color, anchor=anchor)


def dot(x, y, r, fill, edge=None, width=2):
    draw.ellipse((x - r, y - r, x + r, y + r), fill, outline=edge, width=width)


logo = Image.open(
    io.BytesIO(
        subprocess.check_output(
            ["rsvg-convert", "-w", "251", str(out.parents[2] / "optifem_studio/assets/logo-dark.svg")]
        )
    )
)
canvas.paste(logo, (49, 39), logo)
label(1022, 72, "STUDIO SERIES   /   01", 26, light, "Mono", "rm")
label(52, 177, "Steady inflow.", 101, white, "Display-Bold")
label(52, 277, "A wake at ≈ 14 Hz.", 101, orange, "Display-Bold")
label(56, 362, "Vortex shedding behind a 2 mm cylinder", 38, light)
top = 417
cy = top + 210
px, py = (a["probe"] * [scale, -scale] + [-x0 * scale, cy]).round().astype(int)
cx = round((-8.5 - x0) * scale)
label(56, 880, "Vorticity  (1/s)", 29)
canvas.paste(Image.fromarray(lut[np.linspace(0, 2000, 500).astype(int)][None, :, :].repeat(14, 0)), (418, 872))
for x, s in [(352, "≤ −250"), (668, "0"), (984, "≥ +250")]:
    label(x, 905 if s == "0" else 880, s, 24, light, "Mono", "mm")
draw.line((56, 934, 1024, 934), "#344458", 2)
label(56, 980, "Transverse velocity at the probe", 36)
left, right = 147, 1018


def graph(time, value):
    return (left + (right - left) * time / t[-1], 1136 - value * 1.03)


for value in [-100, 0, 100]:
    y = graph(0, value)[1]
    draw.line((left, y, right, y), "#54667e" if not value else "#27374d", 2)
    label(left - 18, y, str(value).replace("-", "−"), 25, light, "Mono", "rm")
for time in (0, 70, 140, 210):
    x = graph(time, 0)[0]
    label(x, 1269, str(time), 26, light, "Mono", "mm")
label(55, 1312, "Time after warm-up (ms)", 27, light)
label(1024, 1312, "2D simulation  •  OptiFEM Studio", 26, light, "SemiBold", "rm")
trace = [graph(s, u) for s, u in zip(t, v)]
draw.line(trace, "#84a4c4", 4, joint="curve")
for x, y in trace:
    dot(x, y, 4, "#c7daee")
base = canvas
movie = "--movie" in sys.argv
if movie:
    cmd = [
        "ffmpeg",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        "1080x1350",
        "-r",
        "24",
        "-i",
        "-",
        "-c:v",
        "libx264",
        "-threads",
        "4",
        "-crf",
        "15",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(out / "cylinder-wake.mp4"),
    ]
    pipe = subprocess.Popen(cmd, stdin=subprocess.PIPE)
for frame in range(193) if movie else [88]:
    i = min(frame // 8, len(t) - 2)
    f = frame / 8 - i
    canvas = base.copy()
    draw = ImageDraw.Draw(canvas)
    omega = field[i] * (1 - f) + field[i + 1] * f
    canvas.paste(Image.fromarray(lut[np.clip(omega * 4 + 1000, 0, 2000).astype(int)]), (0, top))
    dot(cx, cy, 43, white, bg, 3)
    for y in (cy - 52, cy, cy + 52):
        draw.line((40, y, 110, y), white, 4)
        draw.line((96, y - 11, 110, y, 96, y + 11), white, 4)
    draw.line((px, py, px, cy - 99), bg, 5)
    draw.line((px, py, px, cy - 99), white, 2)
    dot(px, py, 12, white, bg, 4)
    draw.rounded_rectangle((px - 53, cy - 140, px + 53, cy - 96), 10, bg)
    label(px, cy - 118, "Probe", 26, white, "Bold", "mm")
    time = (1 - f) * t[i] + f * t[i + 1]
    u = (1 - f) * v[i] + f * v[i + 1]
    x, y = graph(time, u)
    draw.line((x, 1033, x, 1239), "#849ab6", 2)
    draw.line(trace[: i + 1] + [(x, y)], orange, 5, joint="curve")
    dot(x, y, 10, white, orange, 3)
    label(1024, 980, f"{round(u):+d} mm/s".replace("-", "−"), 32, orange, "Mono-Bold", "rm")
    if frame == 88:
        canvas.save(out / "cylinder-wake.png")
    if movie:
        pipe.stdin.write(canvas.tobytes())
if movie:
    pipe.stdin.close()
    assert pipe.wait() == 0
