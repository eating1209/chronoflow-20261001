import unittest
from pydantic import ValidationError
from app.schemas import EventInput

class EventValidationTests(unittest.TestCase):
    def setUp(self):
        self.data = dict(title='会议', start_at='2026-12-05T02:00:00Z', place_name='办公室', latitude=30, longitude=120, recurrence=dict(interval=1, unit='month', end_type='count', end_value=3))

    def test_valid_event(self):
        self.assertEqual(EventInput.model_validate(self.data).recurrence.interval, 1)

    def test_rejects_unsafe_recurrence(self):
        for interval in (0, -1):
            with self.subTest(interval=interval), self.assertRaises(ValidationError):
                EventInput.model_validate({**self.data, 'recurrence': {**self.data['recurrence'], 'interval': interval}})

    def test_rejects_invalid_location_or_time(self):
        for field, value in [('latitude', 91), ('longitude', 181), ('start_at', 'not-a-date'), ('start_at', '2026-12-05T02:00:00'), ('place_name', '  ')]:
            with self.subTest(field=field, value=value), self.assertRaises(ValidationError):
                EventInput.model_validate({**self.data, field: value})

    def test_rejects_bad_end_condition(self):
        for end_type, value in [('count', 0), ('date', '2026-02-30')]:
            with self.subTest(value=value), self.assertRaises(ValidationError):
                EventInput.model_validate({**self.data, 'recurrence': {**self.data['recurrence'], 'end_type': end_type, 'end_value': value}})

if __name__ == '__main__': unittest.main()
