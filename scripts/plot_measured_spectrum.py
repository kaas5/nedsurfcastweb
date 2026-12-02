"""
Plot one measured (buoy) wave spectrum from an example forecast file,
for the Information page.

Usage (from the project folder):
    python scripts/plot_measured_spectrum.py
    python scripts/plot_measured_spectrum.py data/best_1_SGAT_20251204_00z.json --lead 12

The image is saved to info/images/measured_spectrum_example.png
"""

import argparse
import json
from datetime import datetime
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
from matplotlib.colors import to_rgba

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_FILE = ROOT / "data" / "best_1_SGAT_20251204_00z.json"
DEFAULT_OUT = ROOT / "info" / "images" / "measured_spectrum_example.png"

# Colours: site blue for the spectrum
LINE_COLOUR = "#0b4f6c"
TEXT_GREY = "#5a6b7b"

def load_measurement(path, lead):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    station = data["stations"][0]
    step = next(s for s in station["forecast"] if s["lead_hours"] == lead)
    measured = step.get("measured")
    if not measured or measured.get("energy") is None:
        raise SystemExit(f"No measurement at lead {lead} h in {path}")
    return data, station, step, measured


def plot(path, lead, out):
    data, station, step, m = load_measurement(path, lead)
    freq = np.array(data["freq"])
    energy = np.array(m["energy"], dtype=float)
    direction = np.array([np.nan if d is None else d for d in m["direction"]], dtype=float)

    fig, ax = plt.subplots(figsize=(8, 5), layout="constrained")

    # ---- Energy density E(f) ----
    ax.fill_between(freq, energy, color=LINE_COLOUR, alpha=0.15, lw=0)
    ax.plot(freq, energy, color=LINE_COLOUR, lw=1.8, marker="o", ms=3)
    ax.set_ylabel("Energy density E(f)  [m²/Hz]")
    ax.set_xlabel("Frequency  [Hz]")
    y_top = energy.max() * 1.25   # headroom for the arrows
    ax.set_ylim(0, y_top)
    ax.set_xlim(freq[0] - 0.008, freq[-1] + 0.008)   # room for the outer arrows

    # Vertical grid lines at the labelled frequencies of the bottom axis
    ax.set_xticks(np.arange(0.05, 0.51, 0.05))
    ax.grid(alpha=0.3)

    # ---- Direction arrows just below the top axis line ----
    # "direction" is where the waves come FROM; like the partition table on the
    # website, the arrow points where the waves travel TO (north = up).
    # Bins with almost no energy (< 2 % of the peak) have a meaningless direction: no arrow.
    show = (energy >= 0.02 * energy.max()) & ~np.isnan(direction)
    towards = (direction[show] + 180) % 360
    strength = energy[show] / energy.max()
    base = to_rgba(LINE_COLOUR)
    colours = [(*base[:3], 0.35 + 0.65 * s) for s in strength]   # more energy = darker arrow
    n = int(show.sum())
    ax.quiver(freq[show], np.full(n, y_top * 0.94), np.ones(n), np.zeros(n),
              angles=90 - towards,                 # compass (clockwise from N) -> screen angle
              pivot="middle", scale_units="inches", scale=1 / 0.14,
              width=0.0035, headwidth=4, headlength=4, headaxislength=3.6,
              color=colours)

    # Period axis along the top
    ax_t = ax.secondary_xaxis("top", functions=(lambda f: f, lambda f: f))
    periods = [20, 10, 6, 4, 3, 2.5, 2]
    ax_t.set_xticks([1 / t for t in periods])
    ax_t.set_xticklabels([f"{t:g} s" for t in periods], color=TEXT_GREY)

    # ---- Title ----
    t = datetime.strptime(step["valid_time"], "%Y-%m-%dT%H:%MZ")
    ax.set_title(f"Wave spectrum: {station['name']} ({station['id']}), "
                 f"{t.day} {t:%b %Y, %H:%M} UTC",
                 pad=12, fontsize=13, fontweight="bold")

    out.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(out, dpi=200, bbox_inches="tight", facecolor="white")
    print(f"Saved {out}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("file", nargs="?", default=DEFAULT_FILE, help="example JSON file")
    parser.add_argument("--lead", type=int, default=12, help="lead time in hours (default 12)")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help="output image")
    args = parser.parse_args()
    plot(args.file, args.lead, args.out)
