"""Answers each record agree.ts sends with the Python engine: one JSON object
per line in, one out, in the same order.

usage: answer.py <the colregs npm package>, whose data is read in place of the
installed distribution's, so that both engines read the same files.
"""

import json
import sys
from pathlib import Path

import colregs

package = Path(sys.argv[1])
colregs.DATA = package / "data"
colregs.__version__ = json.loads((package / "package.json").read_text(encoding="utf-8"))["version"]

# After the lines above: the engine reads the data as it is imported.
from colregs_engine import evaluate  # noqa: E402

for line in sys.stdin:
    record = json.loads(line)
    evaluation = evaluate(record["circumstances"], jurisdiction=record["jurisdiction"])
    answer = {"signals": evaluation.signals, "appraisal": evaluation.appraisal}
    print(json.dumps(answer, ensure_ascii=False, separators=(",", ":")))
