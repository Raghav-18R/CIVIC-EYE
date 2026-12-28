"""Fetch only the pinned model during a clean container build."""
from pathlib import Path
from urllib.request import urlopen
import hashlib
import shutil

target = Path("data/disk.onnx")
target.parent.mkdir(exist_ok=True)
url = "https://github.com/fabio-sim/LightGlue-ONNX/releases/download/v2.0/disk_lightglue_pipeline.onnx"
with urlopen(url, timeout=120) as response, target.open("xb") as out:
    shutil.copyfileobj(response, out)
with target.open("rb") as stream:
    if hashlib.file_digest(stream, "sha256").hexdigest() != "23300fb62b76bca5639e61ec6b7f8579757f49b15c5fe70d93fb1f403d93c6d3":
        raise ValueError("Unrecognized model digest")
