"""Verification-cost benchmark, step 2 (py_mini_racer, as the server runs it).

Builds the replay script exactly like acosmibot-api's replay_flight (engine source with
every 'export ' removed, the checked seed and integer controls appended), evaluates it in
a fresh MiniRacer with a 32 MiB hard heap limit, and reports wall time (context creation
plus eval) and heap figures. The engine evaluated is the deaths-disabled copy, so each
flight runs its full input log (a genuine 36,000-tick flight costs the same).

  <api venv python> dev/eh13-verify-bench.py [flights.json] [--engine sim.mjs] [--repeat 7]
"""
import json
import statistics
import sys
import time
from pathlib import Path

from py_mini_racer import MiniRacer

args = sys.argv[1:]
def opt(name, default):
    if '--' + name in args:
        i = args.index('--' + name)
        value = args[i + 1]
        del args[i:i + 2]
        return value
    return default

repeat = int(opt('repeat', '7'))
engine_path = opt('engine', str(Path(__file__).resolve().parents[1] / 'src/activities/event-horizon/sim.mjs'))
flights_path = args[0] if args else '/tmp/eh13-bench/flights.json'
flights = json.loads(Path(flights_path).read_text())['flights']
source = Path(engine_path).read_text().replace('function die(s, cause) {', 'function die(s, cause) { return false;')
assert 'return false;' in source
source = source.replace('export ', '')

def script(seed, flags, inputs):
    return source + '\nconst flight=createRun(' + str(seed) + ',' + str(flags) + '); const controls=' + json.dumps(inputs) + ''';
let extra=false,maxCombo=0;
for(const bits of controls){if(!flight.alive){extra=true;break;}step(flight,{boost:!!(bits&1),dash:!!(bits&2)});if(flight.combo>maxCombo)maxCombo=flight.combo;}
JSON.stringify({alive:flight.alive,extra,score:Math.floor(flight.score),ticks:flight.tick,
  nearMisses:flight.nearMisses,shards:flight.shards,maxCombo});'''

def run_once(text, limit_mb=32, timeout=5):
    t0 = time.perf_counter()
    engine = MiniRacer()
    try:
        engine.set_hard_memory_limit(limit_mb * 1024 * 1024)
        result = json.loads(engine.eval(text, timeout_sec=timeout))
        ms = (time.perf_counter() - t0) * 1000
        return ms, result, engine.heap_stats()
    finally:
        engine.close()

def min_limit(text):
    """Smallest hard limit (MiB) at which the replay still completes."""
    lo, hi = 1, 32
    while lo < hi:
        mid = (lo + hi) // 2
        try:
            run_once(text, mid)
            hi = mid
        except Exception:
            lo = mid + 1
    return lo

all_ms = []
print(f'engine {engine_path}')
print('seed        flags  ticks  median_ms  max_ms  used_heap_MiB  total_heap_MiB  min_limit_MiB')
for f in flights:
    text = script(f['seed'], f['flags'], f['inputs'])
    times, heap = [], None
    for _ in range(repeat):
        ms, result, heap = run_once(text)
        times.append(ms)
    all_ms.extend(times)
    print(f"{f['seed']:<11} {f['flags']:>5} {result['ticks']:>6} {statistics.median(times):>10.1f} {max(times):>7.1f}"
          f" {heap['used_heap_size'] / 2**20:>14.2f} {heap['total_heap_size'] / 2**20:>15.2f} {min_limit(text):>14}")
print(f'all flights x {repeat}: median {statistics.median(all_ms):.1f} ms, max {max(all_ms):.1f} ms')
