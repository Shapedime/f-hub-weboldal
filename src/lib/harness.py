# Shape Volley test harness: runs a solution against JSON test cases inside Pyodide.
import sys, io, json, math, re, traceback


def _sv_eq(a, b):
    if isinstance(a, bool) or isinstance(b, bool):
        return isinstance(a, bool) and isinstance(b, bool) and a == b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-9)
    return a == b


def _sv_raises(fn, exc=Exception):
    try:
        fn()
    except exc:
        return True
    except Exception:
        return False
    return False


def _sv_norm(text):
    return "\n".join(line.rstrip() for line in text.strip().splitlines())


def sv_run(code, tests_json):
    tests = json.loads(tests_json)
    try:
        compiled = compile(code, "megoldas.py", "exec")
    except SyntaxError as e:
        return json.dumps({"error": f"Szintaktikai hiba a(z) {e.lineno}. sorban: {e.msg}", "results": []})
    results = []
    for t in tests:
        inputs = list(t.get("stdin", []))
        out = io.StringIO()

        def fake_input(prompt=""):
            out.write(str(prompt))
            if not inputs:
                raise EOFError("A program több bemenetet kért, mint amennyit a teszt ad.")
            return inputs.pop(0)

        ns = {"__name__": "__main__", "input": fake_input, "_sv_raises": _sv_raises}
        res = {"label": t.get("label", ""), "ok": False, "got": "", "expected": ""}
        old = sys.stdout
        sys.stdout = out
        try:
            exec(compiled, ns)
            if "out" in t:
                got, exp = _sv_norm(out.getvalue()), _sv_norm(t["out"])
                res.update(ok=got == exp, got=got, expected=exp)
            elif "call" in t:
                value = eval(t["call"], ns)
                expected = eval(t["expect"], {})
                res.update(ok=_sv_eq(value, expected), got=repr(value), expected=repr(expected))
            elif "check" in t:
                res.update(ok=bool(eval(t["check"], {"SOURCE": code, "re": re, "ns": ns})))
        except BaseException as e:
            if isinstance(e, KeyboardInterrupt):
                raise
            tb = traceback.extract_tb(e.__traceback__)
            line = next((f.lineno for f in reversed(tb) if f.filename == "megoldas.py"), None)
            res.update(ok=False, got=f"{type(e).__name__}: {e}" + (f" ({line}. sor)" if line else ""))
        finally:
            sys.stdout = old
        res["stdout"] = out.getvalue()[:2000]
        results.append(res)
    return json.dumps({"results": results}, ensure_ascii=False)
