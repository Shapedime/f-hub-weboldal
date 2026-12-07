"""Runs reference solutions (one <id>.py per challenge) through the same harness the browser uses.
Usage: python3 scripts/check-challenges.py <solutions-dir>
Also checks that each challenge's starter code fails at least one test."""
import json, pathlib, sys

root = pathlib.Path(__file__).resolve().parent.parent
namespace = {}
exec((root / 'src/lib/harness.py').read_text(), namespace)
challenges = json.loads((root / 'src/data/challenges.json').read_text())
solutions = pathlib.Path(sys.argv[1])
bad = 0
for c in challenges:
    tests = json.dumps(c['tests'])
    ref = json.loads(namespace['sv_run']((solutions / f"{c['id']}.py").read_text(), tests))
    starter = json.loads(namespace['sv_run'](c['starter'], tests))
    failed = [r for r in ref['results'] if not r['ok']] or ([ref['error']] if ref.get('error') else [])
    starter_passes = not starter.get('error') and all(r['ok'] for r in starter['results'])
    status = 'OK ' if not failed and not starter_passes else 'BAD'
    if status == 'BAD':
        bad += 1
    print(status, c['id'], c['title'], failed[:2], 'starter passes!' if starter_passes else '')
sys.exit(1 if bad else 0)
