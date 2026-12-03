"""Review text files only from the exact version's official PyPI artifact."""
import hashlib
import json
import pathlib
import sys
import urllib.parse
import urllib.request
import zipfile

out = pathlib.Path(sys.argv[1]).resolve()
meta_url = "https://pypi.org/pypi/onnxruntime/1.31.1/json"
with urllib.request.urlopen(meta_url, timeout=30) as response:
    meta = json.load(response)
if meta["info"]["version"] != "1.31.1":
    raise RuntimeError("unexpected version")
candidates = [f for f in meta["urls"] if f["filename"].endswith(".whl")
              and 0 < f["size"] <= 100_000_000
              and not f.get("yanked")]
if not candidates:
    raise RuntimeError("No bounded wheel available")
entry = min(candidates, key=lambda f: (f["size"], f["filename"]))
url = entry["url"]
if urllib.parse.urlsplit(url).hostname != "files.pythonhosted.org":
    raise RuntimeError("Unexpected wheel host")
wheel = out / "ort-review.whl"
digest = hashlib.sha256()
received = 0
try:
    with urllib.request.urlopen(url, timeout=60) as response, wheel.open("wb") as stream:
        if urllib.parse.urlsplit(response.geturl()).hostname != "files.pythonhosted.org":
            raise RuntimeError("Unexpected redirected host")
        while chunk := response.read(1024 * 1024):
            received += len(chunk)
            if received > entry["size"]:
                raise RuntimeError("Wheel exceeds expected size")
            digest.update(chunk)
            stream.write(chunk)
    if received != entry["size"] or digest.hexdigest() != entry["digests"]["sha256"]:
        raise RuntimeError("Wheel integrity mismatch")
    records = []
    with zipfile.ZipFile(wheel) as zf:
        for info in zf.infolist():
            name = pathlib.PurePosixPath(info.filename).name
            if name.lower() not in {"license", "license.txt", "thirdpartynotices.txt", "notice", "notice.txt"}:
                continue
            if not 0 < info.file_size <= 8_000_000:
                raise RuntimeError("Unexpected notice size")
            content = zf.read(info)
            content.decode("utf-8")
            dest = out / ("wheel-" + str(len(records)) + "-" + name)
            dest.write_bytes(content)
            records.append({"path": info.filename, "name": dest.name, "bytes": len(content),
                            "sha256": hashlib.sha256(content).hexdigest(),
                            "preview": content[:180].decode("utf-8", errors="replace")})
    print("PADDLE_ORT_WHEEL " + json.dumps({"filename": entry["filename"], "wheelSha256": digest.hexdigest(),
          "source": meta_url, "files": records}))
    # These notices are for the Python distribution, not yet proven to cover
    # the web/WASM distribution. Retain all unresolved entries until reviewed.
finally:
    wheel.unlink(missing_ok=True)
