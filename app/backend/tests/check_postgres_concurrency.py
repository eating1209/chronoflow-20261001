"""Run against a disposable, migrated PostgreSQL database via DATABASE_URL."""
from concurrent.futures import ThreadPoolExecutor
from fastapi import HTTPException
from app.challenges import issue, verify

def attempt_issue(_):
    try:
        issue('sms', 'concurrency-test', 'test-ip', '123456')
        return 200
    except HTTPException as exc:
        return exc.status_code

def attempt_verify(_):
    try:
        verify('sms', 'concurrency-test', '123456')
        return 200
    except HTTPException as exc:
        return exc.status_code

with ThreadPoolExecutor(max_workers=8) as pool:
    issued = list(pool.map(attempt_issue, range(8)))
assert issued.count(200) == 1 and issued.count(429) == 7, issued
with ThreadPoolExecutor(max_workers=8) as pool:
    verified = list(pool.map(attempt_verify, range(8)))
assert verified.count(200) == 1 and verified.count(401) == 7, verified
print('PostgreSQL concurrent issue and verification passed')
