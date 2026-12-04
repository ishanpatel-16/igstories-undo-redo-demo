"""
Two-tier read-through cache with generation-based invalidation.

  L1 "local"  : per-process LocMem (like the in-process cache each IG Django worker keeps)
  L2 "shared" : Redis when REDIS_URL is set, else a file cache (memcached stand-in)

Invalidation is done the way large memcache deployments do it: instead of
deleting every key derived from an object, keys embed a *generation number*
(e.g. reel_core:<owner>:g<gen>). Writers bump the generation; old keys simply
stop being read and age out.
"""
import time

from django.core.cache import caches

_l1 = caches["local"]
_l2 = caches["shared"]

def get_generation(namespace: str, ident) -> int:
    key = f"gen:{namespace}:{ident}"
    gen = _l2.get(key)
    if gen is None:
        gen = int(time.time() * 1000)  # unique starting point survives L2 eviction
        _l2.add(key, gen, timeout=None)
        gen = _l2.get(key, gen)
    return gen


def bump_generation(namespace: str, ident) -> int:
    key = f"gen:{namespace}:{ident}"
    gen = int(time.time() * 1000)
    current = _l2.get(key) or 0
    gen = max(gen, current + 1)
    _l2.set(key, gen, timeout=None)
    return gen


_MISSING = object()


def get_or_compute(key: str, producer, l1_ttl: int = 15, l2_ttl: int = 300):
    """Return (value, tier) where tier is 'L1', 'L2' or 'MISS'."""
    value = _l1.get(key, _MISSING)
    if value is not _MISSING:
        return value, "L1"
    value = _l2.get(key, _MISSING)
    if value is not _MISSING:
        _l1.set(key, value, timeout=l1_ttl)
        return value, "L2"
    value = producer()
    _l2.set(key, value, timeout=l2_ttl)
    _l1.set(key, value, timeout=l1_ttl)
    return value, "MISS"


def worst_tier(tiers):
    """Summarise a request's cache outcome for the X-IG-Cache header."""
    if not tiers:
        return "NONE"
    if "MISS" in tiers:
        return "MISS" if all(t == "MISS" for t in tiers) else "PARTIAL"
    return "L2" if "L2" in tiers else "L1"
