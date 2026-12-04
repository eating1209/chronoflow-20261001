"""Provision an individual administrator from a trusted shell."""
import argparse
import getpass
from sqlalchemy import select
from app.admin_security import hash_password
from app.database import SessionLocal
from app.models import AdminAccount

parser = argparse.ArgumentParser()
parser.add_argument('username')
parser.add_argument('--role', choices=['viewer', 'operator'], required=True)
args = parser.parse_args()
password = getpass.getpass('Password: ')
if password != getpass.getpass('Confirm password: '):
    raise SystemExit('Passwords do not match')
encoded = hash_password(password)
with SessionLocal.begin() as session:
    if session.scalar(select(AdminAccount).where(AdminAccount.username == args.username)):
        raise SystemExit('Administrator already exists')
    session.add(AdminAccount(username=args.username, password_hash=encoded, role=args.role))
print('Administrator created')
