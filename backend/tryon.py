"""Try-on preview (beta, mock). Optional and off by default (TRYON_PREVIEW=1 turns it on).

A real try-on image needs a paid image model, which this template does not call.
The built-in mock draws a flat SVG placeholder so the page, the API and the states
can be built and tested for free.

THE SEAM: add a class with a `render(garment, color) -> dict` method that calls your
own image model with your own credentials (read from the environment), register it
in PROVIDERS and select it with TRYON_PROVIDER. Return {"mock": False, "image": <data
or https URL>}.
"""
from __future__ import annotations

import os
import re

GARMENT_SHAPES = {
    "tee": "M72 84 L38 100 L46 128 L66 120 L66 232 L134 232 L134 120 L154 128 L162 100 L128 84 Q100 98 72 84 Z",
    "shirt": "M72 84 L36 100 L30 226 L48 228 L62 128 L64 240 L136 240 L138 128 L152 228 L170 226 L164 100 L128 84 L100 104 Z",
    "jacket": "M70 82 L34 100 L26 232 L48 234 L60 130 L60 250 L140 250 L140 130 L152 234 L174 232 L166 100 L130 82 L100 130 Z",
    "jeans": "M66 196 L134 196 L138 400 L106 400 L100 250 L94 400 L62 400 Z",
    "dress": "M76 84 L60 100 L70 128 L68 180 L44 320 L156 320 L132 180 L130 128 L140 100 L124 84 Q100 100 76 84 Z",
}
BODY = ("M100 14 a17 20 0 1 0 0.1 0 Z M92 54 L108 54 L110 70 L142 80 L160 100 L172 226 L158 230 L140 124 "
        "L136 200 L140 410 L106 410 L100 250 L94 410 L60 410 L64 200 L60 124 L42 230 L28 226 L40 100 L58 80 L90 70 Z")


class MockTryOn:
    name = "mock"

    def render(self, garment: str, color: str) -> dict:
        shape = GARMENT_SHAPES[garment]
        svg = (
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 430" width="400" height="860">'
            '<rect width="200" height="430" fill="#f3efe6"/>'
            f'<path d="{BODY}" fill="#d9d2c3"/>'
            f'<path d="{shape}" fill="{color}" stroke="#1d2530" stroke-width="1.2" stroke-linejoin="round"/>'
            '<g fill="#1d2530" font-family="monospace" font-size="9" opacity="0.55">'
            '<text x="100" y="424" text-anchor="middle">MOCK PREVIEW, NOT A REAL TRY-ON</text></g>'
            '<g fill="none" stroke="#1d2530" stroke-width="0.6" opacity="0.18">'
            + "".join(f'<path d="M{x} 0 L{x + 200} 430"/>' for x in range(-200, 200, 40)) + "</g></svg>"
        )
        return {"mock": True, "provider": self.name, "svg": svg}


PROVIDERS = {"mock": MockTryOn()}


def enabled() -> bool:
    return (os.environ.get("TRYON_PREVIEW") or "").strip().lower() in ("1", "true", "yes", "on")


def render(garment: str, color: str) -> dict:
    if garment not in GARMENT_SHAPES:
        raise ValueError("unknown garment type")
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", color or ""):
        raise ValueError("color must look like #a1b2c3")
    provider = PROVIDERS.get(os.environ.get("TRYON_PROVIDER") or "mock")
    if provider is None:
        raise ValueError("try-on provider is not set up")
    return provider.render(garment, color)
