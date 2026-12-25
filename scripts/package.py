"""Create prebuilt, dependency-free local packages from an explicit file list."""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import json
import re

NODE = "node-v24.24.0-win-x64"
DIGEST = "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
PUBLIC = {"index.html", "_headers", "sw.js", "manifest.webmanifest", "THIRD_PARTY.txt",
          "contacts.example.json", "icon-512.png", "icon-192.png"}
APP = ["scripts/serve.mjs", "server/local.ts", "server/review.ts",
       "src/core/analyze.ts", "src/core/types.ts", "src/core/topics.ts", "src/core/cloud.ts",
       "LICENSE", "THIRD_PARTY.md"]
parser = ArgumentParser()
parser.add_argument("--windows-runtime", type=Path, help=NODE + ".zip from nodejs.org")
args = parser.parse_args()
out = Path("release")
out.mkdir(exist_ok=True)
manifest = json.loads(Path("package.json").read_text(encoding="utf-8"))
files = {p: Path(p).read_bytes() for p in APP}
files["package.json"] = json.dumps({key: manifest[key] for key in ["name","version","private","type","engines","license"]},
                                    indent=2).encode() + b"\n"
for p in Path("packaging").iterdir():
    if p.name not in {"start.command", "start.cmd", "使用说明.txt"} or p.is_symlink():
        raise ValueError(f"Unknown packaging file {p}")
    buf = p.read_bytes()
    if p.name == "start.cmd":
        buf = buf.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
    files[p.name] = buf
for p in sorted(Path("dist").rglob("*")):
    if p.is_symlink():
        raise ValueError("Symbolic link in build")
    if p.is_dir():
        continue
    name = p.relative_to("dist").as_posix()
    if name not in PUBLIC and not re.fullmatch(
            r"(?:assets/[\w.-]+\.(?:js|css|wasm|woff2)|art/[\w-]+\.webp|models/(?:tokenizer(?:_config)?\.json|(?:vision|model_quantized)\.onnx))",
            name):
        raise ValueError("Unknown asset " + name)
    files[p.as_posix()] = p.read_bytes()
for p in PUBLIC:
    if "dist/" + p not in files:
        raise ValueError("Missing public file " + p)
for name, data in files.items():
    if re.search(rb"\b(?:sk-[a-zA-Z0-9_-]{20,}|gh[pousr]_[a-zA-Z0-9]{20,}|github_pat_[a-zA-Z0-9_]{20,})\b|-----BEGIN [^\n]{0,20}PRIVATE KEY-----", data):
        raise ValueError("Possible secret, check " + name)

def archive(target):
    path = out / f"zhiyin-router-{target}.zip"
    with ZipFile(path, "w", compression=ZIP_DEFLATED, compresslevel=6) as z:
        for name, data in sorted(files.items()):
            info = ZipInfo("zhiyin-router/" + name, (2026, 12, 25, 0, 0, 0))
            info.create_system = 3
            executable = name in ("start.command", "start.cmd", "runtime/node.exe")
            info.external_attr = (0o100755 if executable else 0o100644) << 16
            z.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=6)
    with ZipFile(path) as z:
        if z.testzip() is not None:
            raise RuntimeError("Archive verification failed")
    print(path, path.stat().st_size, "bytes")
    return sha256(path.read_bytes()).hexdigest() + "  " + path.name + "\n"

checksums = archive("desktop")
if args.windows_runtime:
    if sha256(args.windows_runtime.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Windows runtime does not match the pinned official SHA-256")
    with ZipFile(args.windows_runtime) as source:
        for name in ("LICENSE", "node.exe"):
            files["runtime/" + name] = source.read(NODE + "/" + name)
    checksums += archive("windows-x64")
(out / "SHA256SUMS.txt").write_bytes(checksums.encode("ascii"))
