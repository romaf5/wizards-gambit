"""python export.py - write the trained players to ../bot/models for the web game."""
import torch

from wizards import HERE, export, load

for path in sorted((HERE / "runs").glob("p?.pt")):
    info = torch.load(path, map_location="cpu", weights_only=True)["info"]
    export(load(path), HERE.parent / "bot/models" / path.stem, **info)
    print("exported", path.stem, info)
