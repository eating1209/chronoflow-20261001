import os
import tempfile
import unittest
from pathlib import Path

_tmp = tempfile.TemporaryDirectory()
os.environ['DATABASE_URL'] = 'sqlite:///' + str(Path(_tmp.name) / 'test.db')
os.environ['APP_ENV'] = 'development'
os.environ['DEV_OTP'] = '123456'
os.environ['SMS_PROVIDER'] = ''
os.environ['MAIL_PROVIDER'] = ''
from fastapi.testclient import TestClient
from sqlalchemy import select
from alembic.config import Config
from alembic import command
command.upgrade(Config('alembic.ini'), 'head')
from app.main import app
from app.database import SessionLocal
from app.models import AdminAccount, AdminAudit
from app.admin_security import hash_password

class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)
        with SessionLocal.begin() as db:
            db.add_all([AdminAccount(username='viewer', password_hash=hash_password('long-viewer-password'), role='viewer'), AdminAccount(username='operator', password_hash=hash_password('long-operator-password'), role='operator')])

    def test_ready_schema(self):
        self.assertEqual(self.client.get('/ready').status_code, 200)

    def test_admin_roles_and_audit(self):
        token = self.client.post('/admin/login', json={'username':'viewer','password':'long-viewer-password'}).json()['access_token']
        headers = {'Authorization': 'Bearer ' + token}
        self.assertEqual(self.client.get('/admin/users', headers=headers).status_code, 200)
        self.assertEqual(self.client.patch('/admin/users/1/status?disabled=true', headers=headers).status_code, 403)
        self.assertEqual(self.client.get('/auth/me', headers=headers).status_code, 401)
        with SessionLocal() as db:
            self.assertTrue(db.scalar(select(AdminAudit).where(AdminAudit.status == 403)))

    def test_otp_one_time_and_user_isolation(self):
        tokens = []
        for phone in ['13800138001', '13800138002']:
            self.assertEqual(self.client.post('/auth/request-code', json={'phone':phone}).status_code, 200)
            body = {'phone':phone, 'code':'123456', 'age_confirmed':True, 'legal_policy_version':'2.1'}
            result = self.client.post('/auth/verify', json=body)
            self.assertEqual(result.status_code, 200, result.text)
            tokens.append(result.json()['access_token'])
            self.assertEqual(self.client.post('/auth/verify', json=body).status_code, 401)
        h1, h2 = ({'Authorization':'Bearer '+t} for t in tokens)
        created = self.client.post('/todos', headers=h1, json={'title':'private'}).json()
        self.assertEqual(self.client.get('/todos', headers=h2).json(), [])
        self.assertEqual(self.client.delete('/todos/' + str(created['id']), headers=h2).status_code, 404)

if __name__ == '__main__': unittest.main()
