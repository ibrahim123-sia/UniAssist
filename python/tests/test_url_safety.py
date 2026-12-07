"""SSRF protection in url_safety (DNS is faked — no network)."""

import socket

import pytest

import url_safety

FAKE_DNS = {
    "jinnah.edu": ["104.21.1.1"],
    "rebind.test": ["93.184.216.34", "10.0.0.5"],    # one public + one private record
    "internal.test": ["192.168.1.10"],
    "metadata.test": ["169.254.169.254"],
}


@pytest.fixture(autouse=True)
def fake_dns(monkeypatch):
    def getaddrinfo(host, port, *args, **kwargs):
        host = (host or "").strip("[]")
        try:
            addrs = [str(__import__("ipaddress").ip_address(host.split("%", 1)[0]))]
        except ValueError:
            if host not in FAKE_DNS:
                raise socket.gaierror("unknown host")
            addrs = FAKE_DNS[host]
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (a, port or 0)) for a in addrs]

    monkeypatch.setattr(url_safety.socket, "getaddrinfo", getaddrinfo)


@pytest.mark.parametrize("url", [
    "file:///etc/passwd",
    "ftp://jinnah.edu/x",
    "gopher://jinnah.edu/",
    "http://localhost/admin",
    "http://foo.localhost/",
    "http://127.0.0.1/",
    "http://10.1.2.3/",
    "http://192.168.0.1/",
    "http://169.254.169.254/latest/meta-data/",
    "http://[::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://100.64.0.1/",            # carrier-grade NAT
    "http://0.0.0.0/",
    "http://internal.test/",
    "http://metadata.test/",
    "http://rebind.test/",           # any private record rejects the host
    "http://user:pass@jinnah.edu/",
    "http://jinnah.edu:22/",
    "http://jinnah.edu/a b",
    "http://unresolvable.test/",
    "https://jinnah.edu/" + "a" * 2100,
    "",
])
def test_unsafe_urls_are_rejected(url):
    with pytest.raises(url_safety.UnsafeURLError):
        url_safety.validate_public_url(url)


def test_public_url_is_normalised():
    assert url_safety.validate_public_url("HTTPS://Jinnah.EDU/Admissions#top") == "https://jinnah.edu/Admissions"
    assert url_safety.validate_public_url("http://jinnah.edu:8080/x").startswith("http://jinnah.edu:8080/")


@pytest.mark.parametrize("ip,public", [
    ("8.8.8.8", True), ("10.0.0.1", False), ("127.0.0.1", False), ("169.254.1.1", False),
    ("100.64.0.1", False), ("::1", False), ("::ffff:10.0.0.1", False), ("not-an-ip", False),
])
def test_is_public_ip(ip, public):
    assert url_safety._is_public_ip(ip) is public


def test_is_public_host_for_stored_urls():
    assert url_safety.is_public_host("jinnah.edu")
    assert not url_safety.is_public_host("localhost")
    assert not url_safety.is_public_host("192.168.1.1")
    assert not url_safety.is_public_host("internal.test")
    assert url_safety.is_public_host("unresolvable.test")   # nothing internal to reach
