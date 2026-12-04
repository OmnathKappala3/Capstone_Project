from datetime import timedelta
from io import StringIO
from ipaddress import ip_address

from django.contrib import admin
from django.core.management import call_command
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from .management.commands.seed_devices import SEED_DEVICES
from .models import Device


class DeviceFactoryMixin:
    def make_device(self, **overrides):
        values = {
            "device_id": "RTR-TEST-001",
            "device_name": "Test Router",
            "device_type": Device.DeviceType.ROUTER,
            "ip_address": "192.168.10.1",
            "location": "Chennai",
        }
        values.update(overrides)
        return Device.objects.create(**values)


class DeviceModelAndAdminTests(DeviceFactoryMixin, TestCase):
    def test_device_defaults_status_and_created_timestamp(self):
        device = self.make_device()

        self.assertEqual(device.status, Device.Status.ONLINE)
        self.assertIsNotNone(device.created_at)

    def test_device_id_is_unique(self):
        self.make_device()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                self.make_device(device_name="Duplicate identifier")

    def test_device_string_representation(self):
        device = self.make_device()

        self.assertEqual(str(device), "RTR-TEST-001 - Test Router")

    def test_device_is_registered_with_expected_admin_controls(self):
        model_admin = admin.site._registry[Device]

        self.assertEqual(
            model_admin.list_display,
            ("device_id", "device_name", "device_type", "ip_address", "status", "location"),
        )
        self.assertEqual(model_admin.search_fields, ("device_id", "device_name", "ip_address"))
        self.assertEqual(model_admin.list_filter, ("device_type", "status"))
        self.assertEqual(model_admin.ordering, ("device_id",))


class DashboardAndInventoryTests(DeviceFactoryMixin, TestCase):
    def test_dashboard_shows_database_derived_counts_and_empty_state(self):
        response = self.client.get(reverse("devices:dashboard"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.context["total_devices"], 0)
        self.assertEqual(response.context["online_devices"], 0)
        self.assertEqual(response.context["offline_devices"], 0)
        self.assertEqual(response.context["location_count"], 0)
        self.assertContains(response, "No devices yet")

        self.make_device()
        self.make_device(
            device_id="SWT-TEST-001",
            device_name="Test Switch",
            device_type=Device.DeviceType.SWITCH,
            ip_address="192.168.10.2",
            status=Device.Status.OFFLINE,
            location="Bengaluru",
        )
        response = self.client.get(reverse("devices:dashboard"))

        self.assertEqual(response.context["total_devices"], 2)
        self.assertEqual(response.context["online_devices"], 1)
        self.assertEqual(response.context["offline_devices"], 1)
        self.assertEqual(response.context["location_count"], 2)

    def test_dashboard_recent_devices_are_newest_first_and_limited(self):
        created_at = timezone.now()
        for index in range(7):
            device = self.make_device(device_id=f"RTR-RECENT-{index:02d}")
            Device.objects.filter(pk=device.pk).update(
                created_at=created_at + timedelta(seconds=index),
            )

        response = self.client.get(reverse("devices:dashboard"))

        self.assertEqual(
            [device.device_id for device in response.context["recent_devices"]],
            [
                "RTR-RECENT-06",
                "RTR-RECENT-05",
                "RTR-RECENT-04",
                "RTR-RECENT-03",
                "RTR-RECENT-02",
            ],
        )

    def test_inventory_lists_fields_and_admin_add_link(self):
        self.make_device()

        response = self.client.get(reverse("devices:list"))

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "RTR-TEST-001")
        self.assertContains(response, "Test Router")
        self.assertContains(response, "192.168.10.1")
        self.assertContains(response, reverse("admin:devices_device_add"))

    def test_search_matches_name_id_ip_or_location_case_insensitively(self):
        self.make_device()
        self.make_device(
            device_id="SRV-OTHER-001",
            device_name="Archive Server",
            device_type=Device.DeviceType.SERVER,
            ip_address="10.1.2.3",
            location="Bengaluru",
        )

        for search in ("test router", "rtr-test", "192.168.10.1", "CHENNAI"):
            with self.subTest(search=search):
                response = self.client.get(reverse("devices:list"), {"q": search})
                self.assertEqual(
                    [device.device_id for device in response.context["devices"]],
                    ["RTR-TEST-001"],
                )

    def test_type_and_status_filters_can_be_combined(self):
        self.make_device()
        self.make_device(
            device_id="SWT-TEST-001",
            device_name="Test Switch",
            device_type=Device.DeviceType.SWITCH,
            ip_address="192.168.10.2",
            status=Device.Status.OFFLINE,
        )
        self.make_device(
            device_id="SWT-TEST-002",
            device_name="Online Switch",
            device_type=Device.DeviceType.SWITCH,
            ip_address="192.168.10.3",
        )

        response = self.client.get(
            reverse("devices:list"),
            {"device_type": Device.DeviceType.SWITCH, "status": Device.Status.OFFLINE},
        )

        self.assertEqual(
            [device.device_id for device in response.context["devices"]],
            ["SWT-TEST-001"],
        )
        self.assertEqual(response.context["selected_type"], Device.DeviceType.SWITCH)
        self.assertEqual(response.context["selected_status"], Device.Status.OFFLINE)
        self.assertContains(response, 'name="device_type"')
        self.assertContains(response, 'name="status"')
        self.assertEqual(Device.objects.count(), 3)

    def test_invalid_filter_values_are_ignored_and_no_match_has_empty_state(self):
        self.make_device()
        invalid_response = self.client.get(
            reverse("devices:list"),
            {"device_type": "Unknown", "status": "Unknown"},
        )
        self.assertEqual(len(invalid_response.context["devices"]), 1)

        empty_response = self.client.get(reverse("devices:list"), {"q": "not-found"})
        self.assertEqual(empty_response.status_code, 200)
        self.assertEqual(len(empty_response.context["devices"]), 0)
        self.assertContains(empty_response, "No matching devices")

    def test_inventory_paginates_and_keeps_filters_in_page_links(self):
        for index in range(30):
            self.make_device(device_id=f"RTR-{index:03d}")

        response = self.client.get(
            reverse("devices:list"),
            {
                "q": "Test Router",
                "device_type": Device.DeviceType.ROUTER,
                "status": Device.Status.ONLINE,
                "page": "2",
            },
        )

        self.assertEqual(response.context["devices"].number, 2)
        self.assertEqual(len(response.context["devices"]), 5)
        self.assertEqual(response.context["devices"].paginator.count, 30)
        self.assertIn("q=Test+Router", response.context["pagination_query"])
        self.assertIn("status=Online", response.context["pagination_query"])
        self.assertContains(response, "Page 2 of 2")

        invalid_page = self.client.get(reverse("devices:list"), {"page": "not-a-page"})
        self.assertEqual(invalid_page.context["devices"].number, 1)

        out_of_range_page = self.client.get(reverse("devices:list"), {"page": "999"})
        self.assertEqual(out_of_range_page.context["devices"].number, 2)

    def test_add_device_link_uses_admin_route(self):
        response = self.client.get(reverse("devices:dashboard"))

        self.assertEqual(
            response.context["add_device_url"],
            reverse("admin:devices_device_add"),
        )


class SeedDevicesCommandTests(TestCase):
    def run_seed(self):
        output = StringIO()
        call_command("seed_devices", stdout=output)
        return output.getvalue()

    def test_seed_adds_expected_inventory_and_is_idempotent(self):
        first_output = self.run_seed()

        self.assertIn("created=15, existing=0, total=15", first_output)
        self.assertEqual(Device.objects.count(), 15)
        self.assertEqual(Device.objects.filter(status=Device.Status.ONLINE).count(), 11)
        self.assertEqual(Device.objects.filter(status=Device.Status.OFFLINE).count(), 4)
        self.assertEqual(Device.objects.values("location").distinct().count(), 5)
        self.assertEqual(
            {device_type: Device.objects.filter(device_type=device_type).count()
             for device_type, _label in Device.DeviceType.choices},
            {"Router": 5, "Switch": 5, "Server": 5},
        )
        self.assertEqual(
            {device.ip_address for device in Device.objects.all()},
            {row[3] for row in SEED_DEVICES},
        )
        self.assertTrue(
            all(ip_address(row[3]).is_private for row in SEED_DEVICES),
            "Every demo device must use a private IP address.",
        )

        second_output = self.run_seed()

        self.assertIn("created=0, existing=15, total=15", second_output)
        self.assertEqual(Device.objects.count(), 15)

    def test_seed_preserves_existing_learner_record_with_seed_id(self):
        Device.objects.create(
            device_id="RTR-CHN-001",
            device_name="Learner-edited device",
            device_type=Device.DeviceType.ROUTER,
            ip_address="192.168.99.1",
            status=Device.Status.OFFLINE,
            location="Learner location",
        )

        output = self.run_seed()

        learner_device = Device.objects.get(device_id="RTR-CHN-001")
        self.assertEqual(learner_device.device_name, "Learner-edited device")
        self.assertEqual(learner_device.ip_address, "192.168.99.1")
        self.assertEqual(learner_device.location, "Learner location")
        self.assertIn("created=14, existing=1, total=15", output)
