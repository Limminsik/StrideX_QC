"""StrideX-QC 단일 파일 빌드: src/ + dataset/ → index.html (표준 라이브러리만 사용)

    python build.py
"""
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent
SRC = ROOT / "src"
DATASET = ROOT / "dataset"


def main() -> None:
    engine = (SRC / "engine.js").read_text(encoding="utf-8")
    version = re.search(r"const VERSION = '([^']+)'", engine).group(1)
    demo = [
        {"name": p.name, "text": json.dumps(json.loads(p.read_text(encoding="utf-8")), ensure_ascii=False, indent=2)}
        for p in sorted(DATASET.glob("*.json"))
    ]
    html = (SRC / "index.template.html").read_text(encoding="utf-8")
    parts = {
        "/*@@CSS@@*/": (SRC / "style.css").read_text(encoding="utf-8"),
        "/*@@ENGINE@@*/": "\n".join((SRC / n).read_text(encoding="utf-8") for n in ("vendor/three.min.js", "body.js", "skeleton.js")) + "\n" + engine + "\n" + "\n".join((SRC / n).read_text(encoding="utf-8") for n in ("gait.js", "human.js")),
        "/*@@DEMO@@*/": json.dumps(demo, ensure_ascii=False).replace("</", "<\\/"),
        "/*@@APP@@*/": (SRC / "app.js").read_text(encoding="utf-8"),
        "@@VERSION@@": version,
    }
    for key, value in parts.items():
        html = html.replace(key, value)
    out = ROOT / "index.html"
    out.write_text(html, encoding="utf-8")
    print(f"wrote {out} · v{version} · {len(html) / 1024:.0f} KB · demo files {len(demo)}")


if __name__ == "__main__":
    main()
