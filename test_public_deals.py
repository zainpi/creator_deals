"""Public PulseDeals feed and page routes.

Run: python3 -m unittest test_public_deals -v
"""

import unittest

from database import GLOBAL_FEED_USER_ID, METHOD_FEED_USER_IDS, init_db, insert_product


class TestPublicDeals(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        init_db()
        insert_product({
            "user_id": GLOBAL_FEED_USER_ID,
            "asin": "B0TESTPUBLIC1",
            "title": "Pulse Test Headphones",
            "marketplace": "DE",
            "current_price": 49.99,
            "savings_percent": 40,
            "category": "Unknown",
            "search_category": "Electronics",
            "seller_name": "Amazon",
            "image": "https://example.com/headphones.jpg",
            "keepa_avg_90": 89.99,
            "keepa_drop_percent": 44.4,
            "ai_score": 72,
            "overall_score": 72,
        })
        insert_product({
            "user_id": METHOD_FEED_USER_IDS[1],
            "asin": "B0TESTPUBLIC2",
            "title": "Pulse Test Garden Table",
            "marketplace": "DE",
            "current_price": 120.0,
            "savings_percent": 55,
            "category": "GardenAndOutdoor (Method 1)",
            "search_category": "GardenAndOutdoor",
            "seller_name": "Garden Co",
            "image": "https://example.com/table.jpg",
            "keepa_avg_90": 240.0,
            "keepa_drop_percent": 50.0,
            "ai_score": 61,
            "overall_score": 61,
        })

    def setUp(self):
        from app import app
        self.client = app.test_client()

    def test_homepage_is_public_pulsedeals(self):
        res = self.client.get("/")
        self.assertEqual(res.status_code, 200)
        html = res.get_data(as_text=True)
        self.assertIn("PulseDeals", html)
        self.assertIn("Live deals", html)
        self.assertNotIn("Test Scanner", html)
        self.assertNotIn("Category ID Test", html)

    def test_admin_keeps_scanner_controls(self):
        res = self.client.get("/admin")
        self.assertEqual(res.status_code, 200)
        html = res.get_data(as_text=True)
        self.assertIn("PulseDeals Admin", html)
        self.assertIn("Live Category Scanner", html)
        self.assertIn("amazon_keywords", html)

    def test_public_deals_merge_filter_and_sort(self):
        res = self.client.get("/api/public/deals?q=headphones&sort=drop")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertGreaterEqual(data["total"], 1)
        self.assertEqual(data["deals"][0]["asin"], "B0TESTPUBLIC1")
        self.assertEqual(data["deals"][0]["category"], "Electronics")
        self.assertGreater(data["deals"][0]["drop_percent"], 40)

        garden = self.client.get("/api/public/deals?category=GardenAndOutdoor")
        garden_data = garden.get_json()
        asins = {deal["asin"] for deal in garden_data["deals"]}
        self.assertIn("B0TESTPUBLIC2", asins)

    @classmethod
    def tearDownClass(cls):
        from database import _connect, _q
        conn = _connect()
        c = conn.cursor()
        c.execute(_q("DELETE FROM discovered_products WHERE asin LIKE ?"), ("B0TESTPUBLIC%",))
        conn.commit()
        conn.close()

    def test_existing_feed_route_still_works(self):
        res = self.client.get("/api/feed")
        self.assertEqual(res.status_code, 200)
        self.assertIsInstance(res.get_json(), list)

        health = self.client.get("/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.get_json()["status"], "ok")


if __name__ == "__main__":
    unittest.main()
