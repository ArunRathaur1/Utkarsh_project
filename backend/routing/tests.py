from unittest.mock import patch

import requests
from django.test import SimpleTestCase
from rest_framework.test import APIClient


class PlaceSuggestionsTests(SimpleTestCase):
    @patch("routing.services.requests.get", side_effect=requests.Timeout)
    def test_provider_timeout_returns_bad_gateway(self, _mock_get):
        response = APIClient().get("/api/places/", {"q": "Raipur"})

        self.assertEqual(response.status_code, 502)
        self.assertEqual(
            response.json(),
            {"error": "The place search service is temporarily unavailable. Please try again."},
        )
