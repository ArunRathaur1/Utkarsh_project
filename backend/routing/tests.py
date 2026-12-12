from unittest.mock import patch

import requests
from django.test import SimpleTestCase
from rest_framework.test import APIClient


class PlaceSuggestionsTests(SimpleTestCase):
    @patch("routing.services.requests.get", side_effect=requests.Timeout)
    def test_provider_timeout_returns_bad_gateway_and_sanitized_log(self, _mock_get):
        with self.assertLogs("routing.services", level="WARNING") as logs:
            response = APIClient().get("/api/places/", {"q": "Private address"})

        self.assertEqual(response.status_code, 502)
        self.assertEqual(
            response.json(),
            {"error": "The place search service is temporarily unavailable. Please try again."},
        )
        self.assertIn("Photon place search failed (Timeout)", logs.output[0])
        self.assertNotIn("Private address", logs.output[0])
