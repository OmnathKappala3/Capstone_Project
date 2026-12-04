from django.core.management.base import BaseCommand

from devices.models import Device


SEED_DEVICES = (
    ("RTR-CHN-001", "Chennai Core Router", "Router", "10.80.0.1", "Online", "Chennai"),
    ("RTR-BLR-001", "Bengaluru Edge Router", "Router", "10.80.0.2", "Online", "Bengaluru"),
    ("RTR-HYD-001", "Hyderabad Branch Router", "Router", "10.80.0.3", "Offline", "Hyderabad"),
    ("RTR-CBE-001", "Coimbatore Gateway Router", "Router", "10.80.0.4", "Online", "Coimbatore"),
    ("RTR-MUM-001", "Mumbai Backbone Router", "Router", "10.80.0.5", "Online", "Mumbai"),
    ("SWT-CHN-001", "Chennai Access Switch", "Switch", "10.80.0.6", "Online", "Chennai"),
    ("SWT-BLR-001", "Bengaluru Distribution Switch", "Switch", "10.80.0.7", "Online", "Bengaluru"),
    ("SWT-HYD-001", "Hyderabad Office Switch", "Switch", "10.80.0.8", "Online", "Hyderabad"),
    ("SWT-CBE-001", "Coimbatore Floor Switch", "Switch", "10.80.0.9", "Offline", "Coimbatore"),
    ("SWT-MUM-001", "Mumbai Data Center Switch", "Switch", "10.80.0.10", "Online", "Mumbai"),
    ("SRV-CHN-001", "Chennai Application Server", "Server", "10.80.0.11", "Offline", "Chennai"),
    ("SRV-BLR-001", "Bengaluru File Server", "Server", "10.80.0.12", "Online", "Bengaluru"),
    ("SRV-HYD-001", "Hyderabad Database Server", "Server", "10.80.0.13", "Online", "Hyderabad"),
    ("SRV-CBE-001", "Coimbatore Backup Server", "Server", "10.80.0.14", "Online", "Coimbatore"),
    ("SRV-MUM-001", "Mumbai Monitoring Server", "Server", "10.80.0.15", "Offline", "Mumbai"),
)


class Command(BaseCommand):
    help = "Add the repeatable NetPulse demonstration devices without changing existing records."

    def handle(self, *args, **options):
        created_count = 0
        existing_count = 0

        for device_id, name, device_type, ip, status, location in SEED_DEVICES:
            _device, created = Device.objects.get_or_create(
                device_id=device_id,
                defaults={
                    "device_name": name,
                    "device_type": device_type,
                    "ip_address": ip,
                    "status": status,
                    "location": location,
                },
            )
            if created:
                created_count += 1
            else:
                existing_count += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Seed complete: created={created_count}, "
                f"existing={existing_count}, total={Device.objects.count()}"
            )
        )
