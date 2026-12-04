from django.core.paginator import Paginator
from django.db.models import Count, Q
from django.shortcuts import render
from django.urls import reverse

from .models import Device


def dashboard(request):
    summary = Device.objects.aggregate(
        total=Count("pk"),
        online=Count("pk", filter=Q(status=Device.Status.ONLINE)),
        offline=Count("pk", filter=Q(status=Device.Status.OFFLINE)),
        locations=Count("location", distinct=True),
    )
    context = {
        "total_devices": summary["total"],
        "online_devices": summary["online"],
        "offline_devices": summary["offline"],
        "location_count": summary["locations"],
        "recent_devices": Device.objects.order_by("-created_at", "device_id")[:5],
        "add_device_url": reverse("admin:devices_device_add"),
    }
    return render(request, "devices/dashboard.html", context)


def device_list(request):
    query = request.GET.get("q", "").strip()
    selected_type = request.GET.get("device_type", "")
    selected_status = request.GET.get("status", "")

    devices = Device.objects.all()
    if query:
        devices = devices.filter(
            Q(device_name__icontains=query)
            | Q(device_id__icontains=query)
            | Q(ip_address__icontains=query)
            | Q(location__icontains=query)
        )

    valid_types = {value for value, _label in Device.DeviceType.choices}
    valid_statuses = {value for value, _label in Device.Status.choices}
    if selected_type not in valid_types:
        selected_type = ""
    else:
        devices = devices.filter(device_type=selected_type)

    if selected_status not in valid_statuses:
        selected_status = ""
    else:
        devices = devices.filter(status=selected_status)

    paginator = Paginator(devices.order_by("device_id"), 25)
    page = paginator.get_page(request.GET.get("page"))
    pagination_query = request.GET.copy()
    pagination_query.pop("page", None)
    context = {
        "devices": page,
        "pagination_query": pagination_query.urlencode(),
        "query": query,
        "selected_type": selected_type,
        "selected_status": selected_status,
        "device_types": Device.DeviceType.choices,
        "statuses": Device.Status.choices,
        "add_device_url": reverse("admin:devices_device_add"),
    }
    return render(request, "devices/device_list.html", context)
