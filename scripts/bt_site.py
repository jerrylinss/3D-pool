"""One-shot SSH command for the BaoTa site and optional IPv4 entry."""
import hashlib
import http.client
import io
import ipaddress
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import zipfile

SITE = Path("/www/wwwroot/cainiaotaiqiu.online")
BACKUPS = Path("/var/backups/cnpool-static")
IP_CONF = Path("/www/server/panel/vhost/nginx/zz-cnpool-ip.conf")
NGINX = "/www/server/nginx/sbin/nginx"
ASSET = re.compile(r"assets/index-[\w-]+\.(?:js|css)", re.ASCII)
LIMIT = 32 * 1024 * 1024


def require(condition, message):
    if not condition:
        raise ValueError(message)


def paths(html):
    refs = re.findall(r'''(?:src|href)=["']\./([^"']+)["']''', html.decode())
    require("rack.svg" in refs, "Missing rack.svg reference")
    assets = {name for name in refs if ASSET.fullmatch(name)}
    for ext in (".js", ".css"):
        require(any(name.endswith(ext) for name in assets), "Missing " + ext)
    require(set(refs) == assets | {"rack.svg"}, "Unsupported asset reference")
    return [*sorted(assets), "rack.svg", "index.html"]


def read_site(root):
    require(root.is_dir() and root.resolve() == root, "Unexpected site path")
    require((root / "assets").is_dir() and not (root / "assets").is_symlink(), "Unsafe assets path")
    index = root / "index.html"
    require(not index.is_symlink(), "Unsafe index path")
    files = {}
    for name in paths(index.read_bytes()):
        path = root / name
        require(not path.is_symlink(), "Unexpected symlink " + name)
        files[name] = path.read_bytes()
    return files


def unpack(data):
    files = {}
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        require(sum(f.file_size for f in archive.infolist()) <= LIMIT, "Release too large")
        for entry in archive.infolist():
            name = re.sub(r"^\./", "", entry.filename)
            if entry.is_dir() and name in ("", "assets/"):
                continue
            require(name in ("index.html", "rack.svg") or ASSET.fullmatch(name), "Unexpected file")
            require(name not in files and entry.file_size, "Duplicate or empty file")
            files[name] = archive.read(entry)
    require("index.html" in files, "Missing index.html")
    order = paths(files["index.html"])
    require(set(order) == files.keys(), "Archive does not match index.html")
    return {name: files[name] for name in order}


def snapshot(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in files.items():
            archive.writestr(name, data)
    data = buf.getvalue()
    require(unpack(data) == files, "Backup verification failed")
    return data


def replace(path, data, mode):
    temp = tempfile.NamedTemporaryFile(dir=path.parent, delete=False)
    try:
        with temp:
            temp.write(data)
            temp.flush()
            os.fsync(temp.fileno())
            os.chmod(temp.name, mode)
        os.replace(temp.name, path)
    finally:
        Path(temp.name).unlink(missing_ok=True)


def install(root, files):
    # Both read_site and unpack order content-hashed assets before the entry page.
    for name, data in files.items():
        path = root / name
        require(not path.is_symlink(), "Unexpected symlink " + name)
        if path.exists() and path.read_bytes() == data:
            continue
        replace(path, data, 0o644)


def verify(files, port=15186, host=SITE.name):
    for name, data in files.items():
        url = "/" if name == "index.html" else "/" + name
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
        try:
            conn.request("GET", url, headers={"Host": host})
            response = conn.getresponse()
            require(
                response.status == 200 and response.read(len(data) + 1) == data,
                "Nginx verification failed for " + host + ":" + str(port) + url,
            )
        finally:
            conn.close()


def ip_config(template, ip):
    address = ipaddress.IPv4Address(ip)
    require(address.is_global and not address.is_multicast, "Expected public IPv4")
    return template.replace("__PUBLIC_IPV4__", str(address)).encode()


def active_ip(template):
    require(not IP_CONF.is_symlink(), "Unexpected Nginx symlink")
    if not IP_CONF.exists():
        return ""
    content = IP_CONF.read_bytes()
    match = re.search(rb"server_name ([0-9.]+);", content)
    require(match is not None, "Unrecognized IP site configuration")
    ip = match[1].decode()
    require(content == ip_config(template, ip), "IP site edited separately, refusing to overwrite")
    return ip


def reload_nginx():
    result = subprocess.run([NGINX, "-t"], capture_output=True, text=True, timeout=20)
    require(result.returncode == 0 and "conflicting server name" not in result.stderr, result.stderr)
    subprocess.run([NGINX, "-s", "reload"], check=True, timeout=20)


def test_config(template, ip):
    # Test outside the live vhost directory. No service start or reload.
    with tempfile.TemporaryDirectory() as folder:
        (Path(folder) / "logs").mkdir()
        conf = Path(folder) / "nginx.conf"
        conf.write_bytes(b"pid nginx.pid; error_log stderr; events {}\nhttp { access_log off;\n"
                         + ip_config(template, ip) + b"\n}\n")
        subprocess.run(
            [NGINX, "-t", "-q", "-e", "stderr", "-p", folder + "/", "-c", str(conf)],
            check=True,
            timeout=20,
        )
    print("Standalone IP configuration syntax OK (not applied).")


def change_ip(template, old, new, files):
    require(active_ip(template) == old, "Nginx configuration changed")
    require(not (old and new and old != new), "Disable the old IP before switching addresses")
    if old == new:
        if new:
            verify(files, 80, new)
        return
    if new:
        replace(IP_CONF, ip_config(template, new), 0o644)
    else:
        IP_CONF.unlink()
    try:
        reload_nginx()
        # The master reloads asynchronously. Check using a new connection each time.
        for _ in range(20):
            time.sleep(0.2)
            try:
                verify(files, 80, new or old)
            except (ValueError, OSError, http.client.HTTPException):
                if not new:
                    return
            else:
                if new:
                    return
        raise RuntimeError("Nginx did not switch the IP entry")
    except Exception:
        if old:
            replace(IP_CONF, ip_config(template, old), 0o644)
        else:
            IP_CONF.unlink()
        reload_nginx()
        raise


def publish(root, backups, action, data=b"", check=verify):
    current = read_site(root)
    previous = backups / "previous.zip"
    pending = backups / "pending.zip"
    if action == "check":
        check(current)
        if previous.is_file():
            unpack(previous.read_bytes())
        print("Nginx OK. Rollback available:", previous.is_file())
        require(not pending.exists(), "Interrupted update: inspect pending.zip before continuing")
        return
    require(action in ("deploy", "rollback"), "Unsupported action")
    require(not pending.exists(), "Interrupted update: inspect pending.zip before continuing")
    if action == "rollback":
        require(previous.is_file(), "No previous release to restore")
        data = previous.read_bytes()
    target = unpack(data)
    if target == current:
        check(current)
        print("Site already up to date. Backup unchanged.")
        return
    for name, content in target.items():
        if name.startswith("assets/"):
            path = root / name
            require(not path.is_symlink(), "Unexpected asset symlink")
            require(not path.exists() or path.read_bytes() == content, "Asset hash conflict: " + name)
    replace(pending, snapshot(current), 0o600)
    try:
        install(root, target)
        check(target)
        os.replace(pending, previous)
    except Exception:
        print("Update failed. Restoring previous site...", file=sys.stderr)
        try:
            install(root, current)
            check(current)
            pending.unlink()
        except Exception:
            print("Cannot verify recovery. Backup retained:", pending, file=sys.stderr)
            raise
        print("Original site restored and verified.", file=sys.stderr)
        raise
    print(action, "OK. Nginx verified. Previous release:", previous)


def run(action, settings, data):
    template = settings["template"]
    current_ip = active_ip(template)
    if action == "ip-off":
        change_ip(template, current_ip, "", read_site(SITE))
        print("Managed public IP entry disabled. Private site retained.")
        return

    def check(files):
        verify(files)
        if current_ip:
            verify(files, 80, current_ip)

    if action == "deploy-ip":
        requested = settings["ip"]
        ip_config(template, requested)
        require(not current_ip or current_ip == requested, "Disable the old IP first")
        publish(SITE, BACKUPS, "deploy", data, check)
        if not current_ip:
            change_ip(template, "", requested, read_site(SITE))
        current_ip = requested
    else:
        publish(SITE, BACKUPS, action, data, check)
        if action == "check" and not current_ip and settings.get("ip"):
            test_config(template, settings["ip"])

    if current_ip:
        hashes = {p: hashlib.sha256(b).hexdigest() for p, b in read_site(SITE).items()}
        print("CNPOOL-IP " + json.dumps({"ip": current_ip, "hashes": hashes}))


def main():
    import fcntl

    action, digest = sys.argv[1:]
    payload = sys.stdin.buffer.read(LIMIT + 8192)
    require(hashlib.sha256(payload).hexdigest() == digest, "Invalid upload")
    header, data = payload.split(b"\n", 1)
    require(len(data) <= LIMIT, "Release too large")
    os.umask(0o077)
    if action in ("deploy", "deploy-ip"):
        BACKUPS.mkdir(mode=0o700, exist_ok=True)
    require(BACKUPS.resolve() == BACKUPS, "Unsafe backup directory")
    # Lock the site directory without writing a lock file into the web root.
    fd = os.open(SITE, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run(action, json.loads(header), data)
    finally:
        os.close(fd)


if __name__ == "__main__":
    main()
