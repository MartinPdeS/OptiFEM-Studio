"""Validate and compile example files for the offline browser bundle."""

import base64
import json
from pathlib import Path
import sys
import yaml

root = Path(__file__).resolve().parents[1]
output = root / "frontend/src/generated-examples.json"
fields = json.loads((root / "examples/schema-fields.json").read_text(encoding="utf-8"))


def convert(value):
    if isinstance(value, list):
        return [convert(item) for item in value]
    if not isinstance(value, dict):
        return value
    result = {}
    for key, item in value.items():
        if key not in fields:
            raise ValueError(f"unknown model field {key}")
        target = fields[key]
        if target in result:
            raise ValueError(f"duplicate model field {target}")
        result[target] = convert(item)
    return result


entries = {}
for path in sorted((root / "examples").glob("*/example.yml")):
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError("example must be a mapping")
        for field in ("name", "category", "description", "kind", "thumbnail", "thumbnail_caption"):
            if not isinstance(data.get(field), str) or not data[field]:
                raise ValueError(f"{field} must be a non-empty string")
        if (
            type(data.get("schema_version")) is not int
            or data["schema_version"] != 1
            or type(data.get("catalog_order")) is not int
            or data["catalog_order"] < 0
            or type(data.get("new")) is not bool
        ):
            raise ValueError("unsupported schema version or invalid catalog ordering")
        name = data["name"]
        if name in entries or data["kind"] not in ("section", "volume", "guided"):
            raise ValueError("duplicate name or unsupported kind")
        model = data.get("model")
        if not isinstance(model, dict) or model.get("name", name) != name:
            raise ValueError("model must be a mapping with a matching name")
        if data["kind"] == "section" and model.get("project_format_version") != 2:
            raise ValueError("section model must use project format 2")
        if data["kind"] == "volume" and model.get("project_format_version") != 3:
            raise ValueError("volume model must use project format 3")
        if data["kind"] == "guided" and (
            model.get("guided_format_version") != 1
            or not isinstance(model.get("settings"), dict)
            or model["settings"].get("preset") != name
        ):
            raise ValueError("guided model must use format 1 and a matching preset")
        image = path.parent / data["thumbnail"]
        if image.parent != path.parent or image.suffix not in (".webp", ".png"):
            raise ValueError("thumbnail must be a PNG or WebP in the example folder")
        content = image.read_bytes()
        if not (
            content.startswith(b"RIFF") and content[8:12] == b"WEBP"
            if image.suffix == ".webp"
            else content.startswith(b"\x89PNG\r\n\x1a\n")
        ):
            raise ValueError("thumbnail image signature is invalid")
        entries[name] = {
            **data,
            "model": convert(data["model"]),
            "image": f"data:image/{image.suffix[1:]};base64," + base64.b64encode(content).decode("ascii"),
        }
    except (OSError, ValueError, yaml.YAMLError) as error:
        raise SystemExit(f"{path}: {error}") from error
if len({entry["catalog_order"] for entry in entries.values()}) != len(entries):
    raise SystemExit("Duplicate catalog order")
if not entries:
    raise SystemExit("No examples found")
compiled = json.dumps(entries, ensure_ascii=False, separators=(",", ":")) + "\n"
if "--check" in sys.argv:
    if not output.exists() or output.read_text(encoding="utf-8") != compiled:
        raise SystemExit("Compiled examples are stale; run tools/compile_examples.py")
else:
    output.write_text(compiled, encoding="utf-8")
print(f"Validated {len(entries)} examples")
