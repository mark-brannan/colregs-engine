"""Runs the README's example and the notebook, and holds each to the output it shows."""

import ast
import json
import re
from pathlib import Path

PYTHON = Path(__file__).parent.parent


def run(source, scope):
    """Executes `source` and returns the value of its last line, as a notebook cell does."""
    tree = ast.parse(source)
    last = tree.body.pop() if isinstance(tree.body[-1], ast.Expr) else None
    exec(compile(tree, "<example>", "exec"), scope)
    return last and eval(compile(ast.Expression(last.value), "<example>", "eval"), scope)


def test_the_readme_example_answers_as_shown():
    [block] = re.findall(r"```python\n(.*?)```", (PYTHON / "README.md").read_text("utf-8"), re.S)
    shown = block.rstrip().rpartition("# ")[2]
    assert run(block, {}) == ast.literal_eval(shown)


def test_the_notebook_answers_as_shown():
    notebook = json.loads((PYTHON / "examples/evaluate.ipynb").read_text("utf-8"))
    scope = {}
    compared = 0
    for cell in notebook["cells"]:
        if cell["cell_type"] != "code":
            continue
        value = run("".join(cell["source"]), scope)
        for output in cell["outputs"]:
            assert value == ast.literal_eval("".join(output["data"]["text/plain"]))
            compared += 1
    assert compared
