from typing import Protocol
from pathlib import Path

class ChordRecognizer(Protocol):
    def recognize(self, audio: Path) -> list[dict]: ...

# Chordino and BTC adapters are scheduled for M3.
