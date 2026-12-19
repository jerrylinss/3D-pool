"""Run from the project root with python -B -m unittest discover -s tests."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from scripts import bt_site as bt


def release(version):
    js = "assets/index-" + version + ".js"
    css = "assets/index-" + version + ".css"
    return {
        js: b"script",
        css: b"style",
        "rack.svg": version.encode(),
        "index.html": (f'<link href="./rack.svg"><link href="./{css}">'
                       f'<script src="./{js}"></script>').encode(),
    }


class Deployment(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve() / "site"
        self.backups = self.root.parent / "backups"
        self.backups.mkdir()
        (self.root / "assets").mkdir(parents=True)
        bt.install(self.root, release("old"))
        self.previous = self.backups / "previous.zip"

    def verify(self, expected):
        self.assertEqual(bt.read_site(self.root), expected)

    def deploy(self, files, check=None):
        bt.publish(self.root, self.backups, "deploy", bt.snapshot(files), check or self.verify)

    def test_publish_noop_and_rollback(self):
        self.deploy(release("new"))
        self.deploy(release("new"))
        self.assertEqual(bt.unpack(self.previous.read_bytes()), release("old"))
        self.assertTrue((self.root / "assets/index-old.js").exists())
        bt.publish(self.root, self.backups, "rollback", check=self.verify)
        self.verify(release("old"))
        self.assertEqual(bt.unpack(self.previous.read_bytes()), release("new"))

    def test_failed_check_restores_site_and_keeps_previous(self):
        self.deploy(release("working"))

        def reject(files):
            self.verify(files)
            if files == release("bad"):
                raise ValueError("HTTP mismatch")

        with self.assertRaisesRegex(ValueError, "HTTP mismatch"):
            self.deploy(release("bad"), reject)
        self.verify(release("working"))
        self.assertEqual(bt.unpack(self.previous.read_bytes()), release("old"))
        self.assertFalse((self.backups / "pending.zip").exists())

    def test_unverified_recovery_retains_backup(self):
        def unavailable(files):
            raise OSError("Nginx unavailable")

        with self.assertRaises(OSError):
            self.deploy(release("new"), unavailable)
        self.verify(release("old"))
        self.assertEqual(bt.unpack((self.backups / "pending.zip").read_bytes()), release("old"))

    def test_cannot_restore_without_backup(self):
        with self.assertRaisesRegex(ValueError, "No previous"):
            bt.publish(self.root, self.backups, "rollback", check=self.verify)
        self.verify(release("old"))

    def test_unexpected_files_and_missing_assets(self):
        with self.assertRaises(ValueError):
            self.deploy({**release("new"), "../extra": b"x"})
        missing = release("new")
        del missing["assets/index-new.js"]
        with self.assertRaises(ValueError):
            self.deploy(missing)
        self.verify(release("old"))

    def test_conflicting_hash_and_interrupted_update(self):
        with self.assertRaisesRegex(ValueError, "hash conflict"):
            self.deploy({**release("old"), "assets/index-old.js": b"changed"})
        (self.backups / "pending.zip").write_bytes(b"pending")
        with self.assertRaisesRegex(ValueError, "Interrupted"):
            self.deploy(release("new"))
        self.verify(release("old"))

    def test_reject_wrong_response_even_with_http_200(self):
        with patch.object(bt.http.client, "HTTPConnection") as http:
            response = http.return_value.getresponse.return_value
            response.status = 200
            response.read.return_value = b"wrong"
            with self.assertRaisesRegex(ValueError, "Nginx verification failed"):
                bt.verify(release("new"))


class PublicEntry(unittest.TestCase):
    ip = "1.2.3.4"
    template = (Path(__file__).parents[1] / "scripts/bt-ip.conf").read_text(encoding="utf-8")

    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name).resolve()
        conf = root / "test.conf"
        site = root / "site"
        (site / "assets").mkdir(parents=True)
        bt.install(site, release("old"))
        (root / "backups").mkdir()
        for name, value in [("IP_CONF", conf), ("SITE", site), ("BACKUPS", root / "backups")]:
            change = patch.object(bt, name, value)
            change.start()
            self.addCleanup(change.stop)
        self.settings = {"template": self.template, "ip": self.ip}

    def test_only_public_ipv4_allowed(self):
        for ip in ["localhost", "127.0.0.1", "10.0.0.1", "::1", "224.0.0.1", "1.2.3.4;"]:
            with self.assertRaises(ValueError):
                bt.ip_config(self.template, ip)

    @patch.object(bt, "reload_nginx")
    def test_private_deploy_never_opens_port(self, reload):
        with patch.object(bt, "verify") as verify:
            bt.run("deploy", self.settings, bt.snapshot(release("new")))
            verify.assert_called_once_with(release("new"))
        self.assertFalse(bt.IP_CONF.exists())
        reload.assert_not_called()

    @patch.object(bt.time, "sleep")
    @patch.object(bt, "reload_nginx")
    def test_enable_update_rollback_and_disable(self, reload, sleep):
        with patch.object(bt, "verify") as verify:
            bt.run("deploy-ip", self.settings, bt.snapshot(release("old")))
            self.assertEqual(bt.active_ip(self.template), self.ip)
            self.assertIn("listen 80;", bt.IP_CONF.read_text())
            self.assertNotIn("15186", bt.IP_CONF.read_text())
            verify.assert_called_with(release("old"), 80, self.ip)
            bt.run("deploy", self.settings, bt.snapshot(release("new")))
            verify.assert_called_with(release("new"), 80, self.ip)
            bt.run("rollback", self.settings, b"")
            verify.assert_called_with(release("old"), 80, self.ip)
            verify.side_effect = ValueError("IP site unavailable")
            bt.run("ip-off", self.settings, b"")
        self.assertFalse(bt.IP_CONF.exists())
        self.assertEqual(reload.call_count, 2)
        self.assertEqual(bt.read_site(bt.SITE), release("old"))

    @patch.object(bt, "reload_nginx")
    def test_config_failure_and_foreign_file(self, reload):
        reload.side_effect = [ValueError("bad config"), None]
        with self.assertRaisesRegex(ValueError, "bad config"):
            bt.change_ip(self.template, "", self.ip, release("old"))
        self.assertFalse(bt.IP_CONF.exists())
        bt.IP_CONF.write_bytes(b"custom")
        with self.assertRaises(ValueError):
            bt.run("ip-off", self.settings, b"")
        self.assertEqual(bt.IP_CONF.read_bytes(), b"custom")
