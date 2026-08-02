"""Regression tests for Method 1's shared worker lease and pause state."""

import tempfile
import time
import unittest

import database


class TestMethodEngineCoordination(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_db_path = database.DB_PATH
        database.DB_PATH = f"{self.temp_dir.name}/engine.db"
        database.init_db()

    def tearDown(self):
        database.DB_PATH = self.original_db_path
        self.temp_dir.cleanup()

    def enable_engine(self):
        database.update_method_engine_state(
            enabled=1,
            operator_paused=0,
            owner_id=None,
            lease_until=None,
        )

    def test_only_one_worker_can_hold_a_live_lease(self):
        self.enable_engine()

        self.assertTrue(database.claim_method_engine("worker-a", lease_seconds=60))
        self.assertFalse(database.claim_method_engine("worker-b", lease_seconds=60))
        self.assertTrue(database.renew_method_engine_lease("worker-a", lease_seconds=60))

        state = database.get_method_engine_state()
        self.assertEqual("worker-a", state["owner_id"])
        self.assertEqual(1, state["running"])

    def test_an_expired_lease_can_be_taken_over(self):
        self.enable_engine()

        self.assertTrue(database.claim_method_engine("worker-a", lease_seconds=0.01))
        time.sleep(0.03)
        self.assertTrue(database.claim_method_engine("worker-b", lease_seconds=60))
        self.assertFalse(database.renew_method_engine_lease("worker-a", lease_seconds=60))
        self.assertEqual("worker-b", database.get_method_engine_state()["owner_id"])

    def test_pause_revokes_lease_and_stale_worker_cannot_write_back(self):
        self.enable_engine()
        self.assertTrue(database.claim_method_engine("worker-a", lease_seconds=60))

        database.update_method_engine_state(
            enabled=0,
            running=0,
            operator_paused=1,
            owner_id=None,
            lease_until=None,
            current_target="Paused",
        )

        self.assertFalse(database.renew_method_engine_lease("worker-a", lease_seconds=60))
        self.assertFalse(
            database.update_method_engine_state_if_owner(
                "worker-a", running=1, current_target="stale worker"
            )
        )
        state = database.get_method_engine_state()
        self.assertEqual(0, state["enabled"])
        self.assertEqual(0, state["running"])
        self.assertEqual(1, state["operator_paused"])
        self.assertIsNone(state["owner_id"])
        self.assertEqual("Paused", state["current_target"])

    def test_auto_start_does_not_override_manual_pause(self):
        database.update_method_engine_state(
            enabled=0, operator_paused=1, current_target="Paused"
        )
        self.assertFalse(database.auto_start_method_engine())
        self.assertEqual(0, database.get_method_engine_state()["enabled"])

        database.update_method_engine_state(operator_paused=0)
        self.assertTrue(database.auto_start_method_engine())
        state = database.get_method_engine_state()
        self.assertEqual(1, state["enabled"])
        self.assertEqual(0, state["running"])


if __name__ == "__main__":
    unittest.main()
