"""Produce a portable, network-disabled demo from an explicit public allowlist."""
from pathlib import Path

ROOT = Path(__file__).parent


def read(name):
    return (ROOT / name).read_text(encoding="utf-8")


def build():
    page = read("index.html").replace('<link rel="stylesheet" href="style.css">',
                                      '<style>' + read("style.css") + '</style>')
    for name in ("engine.js", "evidence.js", "app.js"):
        page = page.replace(f'<script src="{name}"></script>',
                            '<script>' + read(name) + '</script>')
    policy = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'"
    return page.replace("<head>", f'<head><meta http-equiv="Content-Security-Policy" content="{policy}">')


if __name__ == "__main__":
    (ROOT / "dist").mkdir(exist_ok=True)
    (ROOT / "dist" / "SourceRabbit.html").write_text(build(), encoding="utf-8")
