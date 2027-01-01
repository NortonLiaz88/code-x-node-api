#!/usr/bin/env python3
"""Tries deploy/clean-mailbox.py on a real mail server (Dovecot), with
folders named and used as Gmail's. CI runs it (job "mailbox").

It needs root and dovecot-imapd, and removes what it creates:
  sudo python3 test/smoke/clean-mailbox.py

One thing only Gmail shows: that an email moved to its trash leaves every
label at once. The first run on the server, by hand, checks that.
"""

import imaplib
import os
import ssl
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[2]
USER, PASSWORD, PORT = "codextutor.app@gmail.com", "only for this test", 10993
ALL, TRASH, SPAM = '"[Gmail]/Todos os e-mails"', '"[Gmail]/Lixeira"', '"[Gmail]/Spam"'
STUDENT = "ana@example.com"
CODE = "Código para trocar o email no CodeXLogi"

CONFIG = """
base_dir = {dir}/run
state_dir = {dir}/state
log_path = {dir}/log
protocols = imap
mail_location = maildir:{dir}/mail
mail_uid = mail
mail_gid = mail
first_valid_uid = 1
first_valid_gid = 1
ssl = required
ssl_cert = <{dir}/cert.pem
ssl_key = <{dir}/key.pem
passdb {{
  driver = static
  args = password={password}
}}
userdb {{
  driver = static
  args = uid=mail gid=mail home={dir}/mail allow_all_users=yes
}}
service imap-login {{
  inet_listener imap {{
    port = 0
  }}
  inet_listener imaps {{
    address = 127.0.0.1
    port = {port}
    ssl = yes
  }}
}}
namespace inbox {{
  inbox = yes
  separator = /
  {folders}
}}
"""
GMAIL = """
  mailbox "[Gmail]/Todos os e-mails" {{
    auto = subscribe
    special_use = \\All
  }}
  mailbox "[Gmail]/Lixeira" {{
    auto = subscribe
    special_use = \\Trash
  }}
  mailbox "[Gmail]/Spam" {{
    auto = subscribe
    special_use = \\Junk
  }}
""".replace("{{", "{").replace("}}", "}")
PLAIN = """
  mailbox Sent {
    auto = subscribe
    special_use = \\Sent
  }
"""


def same(what, expected, got):
    if expected != got:
        sys.exit(f"FAILED: {what}: expected {expected!r}, got {got!r}")
    print(f"ok: {what}")


class Server:
    def __init__(self, folders):
        self.folders = folders

    def __enter__(self):
        self.temp = tempfile.TemporaryDirectory()
        self.dir = Path(self.temp.name)
        self.dir.chmod(0o755)
        mail = self.dir / "mail"
        mail.mkdir()
        subprocess.run(["chown", "mail:mail", mail], check=True)
        subprocess.run(
            "openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost "
            f"-addext subjectAltName=DNS:localhost -keyout {self.dir}/key.pem -out {self.dir}/cert.pem".split(),
            check=True,
            capture_output=True,
        )
        config = self.dir / "dovecot.conf"
        config.write_text(
            CONFIG.format(dir=self.dir, password=PASSWORD.replace(" ", "_"), port=PORT, folders=self.folders)
        )
        # Not UTC: an email's hour has to be read with its time zone.
        zone = {**os.environ, "TZ": "America/Sao_Paulo"}
        self.process = subprocess.Popen(["dovecot", "-F", "-c", config], env=zone)
        for _ in range(50):
            try:
                self.imap = imaplib.IMAP4_SSL(
                    "localhost", PORT, ssl_context=ssl.create_default_context(cafile=self.dir / "cert.pem")
                )
                break
            except OSError:
                time.sleep(0.1)
        self.imap.login(USER, PASSWORD.replace(" ", "_"))
        return self

    def __exit__(self, *_):
        self.process.terminate()
        self.process.wait()
        self.temp.cleanup()

    def put(self, folder, subject, sender, days, label):
        email = EmailMessage()
        email["Subject"], email["To"], email["X-Label"] = subject, STUDENT, label
        email.set_content("O som não toca.")
        content = f"From: {sender}\r\n".encode() + email.as_bytes()
        when = datetime.now(timezone.utc) - timedelta(days=days)
        status, _ = self.imap.append(folder, None, when, content)
        assert status == "OK"

    def left(self, folder):
        self.imap.select(folder, readonly=True)
        _, found = self.imap.search(None, "ALL")
        labels = []
        for number in found[0].split():
            _, data = self.imap.fetch(number, "(BODY.PEEK[HEADER.FIELDS (X-LABEL)])")
            labels.append(data[0][1].decode().split(":")[1].strip())
        self.imap.close()
        return sorted(labels)

    def clean(self, *arguments, **changes):
        environment = {
            "PATH": os.environ["PATH"],
            "SSL_CERT_FILE": str(self.dir / "cert.pem"),
            "SMTP_URL": f"smtps://{quote(USER, safe='')}:{PASSWORD.replace(' ', '_')}@smtp.example.com:465",
            "MAILBOX_IMAP_HOST": "localhost",
            "MAILBOX_IMAP_PORT": str(PORT),
            **changes,
        }
        return subprocess.run(
            [sys.executable, ROOT / "deploy" / "clean-mailbox.py", *arguments],
            env=environment,
            capture_output=True,
            text=True,
        )


def fill(server, everything, spam=None, trash=None):
    me = f"CodeX <{USER}>"
    put = server.put
    put(everything, "CodeXLogi problem report #1: other", me, 81, "old report")
    put(everything, "CodeX problem report #2: other", me, 79, "new report")
    put(everything, "Re: CodeX problem report #1: other", STUDENT, 85, "old answer")
    put(everything, CODE, me, 200, "old code")
    put(everything, CODE, me, 2, "new code")
    put(everything, CODE, me, 80 - 1 / 24, "almost old")
    put(everything, "Redefinir sua senha no CodeXLogi", me, 100, "old link")
    # From before the app was called CodeXLogi.
    put(everything, "O email da sua conta no CodeX mudou", me, 100, "old notice, old name")
    put(everything, "Delivery Status Notification (Failure)", "Mail <mailer-daemon@googlemail.com>", 90, "old bounce")
    put(everything, f"Re: {CODE}", STUDENT, 95, "old answer to a code")
    put(everything, f"Re: {CODE}", me, 94, "old answer to the answer")
    put(everything, "Undeliverable: email", "postmaster@outlook.com", 90, "another old bounce")
    # An address that Python's parser fails on.
    put(everything, "CodeX problem report #4: other", ", :x", 99, "old report with a bad address")
    # Not CodeX's own, however old.
    put(everything, "Aula de CodeX na escola", "escola@example.com", 400, "a person")
    put(everything, "Planos do CodeX", me, 400, "the owner")
    put(everything, "CodeX", ", :x", 400, "a bad address")
    put(everything, "Alerta de segurança", "no-reply@accounts.google.com", 400, "Google")
    if spam:
        put(spam, "CodeX problem report #3: other", me, 95, "old report in spam")
    if trash:
        put(trash, CODE, me, 80 + 1 / 24, "stopped halfway")
        put(trash, "Aula de CodeX na escola", "escola@example.com", 400, "a person, in the trash")


KEPT = sorted(["new report", "new code", "almost old", "a person", "the owner", "a bad address", "Google"])

print("--- a mailbox with Gmail's folders")
with Server(GMAIL) as server:
    fill(server, ALL, SPAM, TRASH)
    before = (server.left(ALL), server.left(SPAM), server.left(TRASH))

    run = server.clean("--dry-run")
    same("--dry-run counts them", (0, True), (run.returncode, "12 emails older than 80 days would be" in run.stdout))
    same("and deletes none", before, (server.left(ALL), server.left(SPAM), server.left(TRASH)))

    run = server.clean()
    same("it works", (0, ""), (run.returncode, run.stderr))
    same("only what is not old, or not CodeX's, is left", KEPT, server.left(ALL))
    same("the spam has none", [], server.left(SPAM))
    same("they don't wait in the trash, where only a person's email stays", ["a person, in the trash"], server.left(TRASH))
    same("the log has no address and no subject", False, any(w in run.stdout for w in ("@", "report #", "Código")))

    run = server.clean()
    same("the next run has nothing to do", True, "0 emails" in run.stdout)

    run = server.clean(SUPPORT_EMAIL="other@example.com")
    same("reports that go to another mailbox stop it", (1, True), (run.returncode, "another mailbox" in run.stderr))
    run = server.clean(MAILBOX_KEEP_DAYS="90")
    same("so does keeping them for longer than promised", (1, True), (run.returncode, "1 to 89" in run.stderr))
    run = server.clean(MAILBOX_KEEP_DAYS="0")
    same("and deleting today's", (1, True), (run.returncode, "1 to 89" in run.stderr))
    run = server.clean(SMTP_URL=f"smtps://{quote(USER, safe='')}:wrong@smtp.example.com:465")
    same("a wrong password fails, and shows nothing of it", (1, False), (run.returncode, "@" in run.stdout + run.stderr or "wrong" in run.stdout + run.stderr))
    run = server.clean(SSL_CERT_FILE="/dev/null")
    same("a certificate that can't be checked stops it", 1, run.returncode)

print("--- a mailbox with an inbox and a Sent folder")
with Server(PLAIN) as server:
    fill(server, "INBOX")
    server.put("Sent", CODE, USER, 90, "old sent")
    server.put("Sent", CODE, USER, 10, "new sent")
    run = server.clean()
    same("it works", (0, ""), (run.returncode, run.stderr))
    same("the inbox keeps the same ones", KEPT, server.left("INBOX"))
    same("Sent keeps the new one", ["new sent"], server.left("Sent"))

print("--- answers that Dovecot doesn't give")
spec = spec_from_file_location("clean_mailbox", ROOT / "deploy" / "clean-mailbox.py")
script = module_from_spec(spec)
spec.loader.exec_module(script)


class Answers:
    """A mail server that answers what it is told to."""

    def __init__(self, *_, folders=(), fetched=(), **__):
        self.folders, self.fetched = folders, fetched

    def login(self, *_):
        return "OK", []

    def capability(self):
        return "OK", [b"IMAP4REV1 MOVE UIDPLUS X-GM-EXT-1"]

    def list(self):
        return "OK", list(self.folders)

    def select(self, *_):
        return "OK", [b"1"]

    def uid(self, command, *_):
        return "OK", [b"5"] if command == "SEARCH" else list(self.fetched)


def gmail(**answers):
    script.imaplib.IMAP4_SSL = lambda *_, **__: Answers(**answers)
    return script.Mailbox("imap.example.com", 993, USER, PASSWORD)


SHOWN = [rb'(\HasNoChildren \All) "/" "[Gmail]/Todos os e-mails"', rb'(\HasNoChildren \Trash) "/" "[Gmail]/Lixeira"']
HEADERS = b"Subject: CodeX problem report #1: other\r\nFrom: a@b.c\r\n\r\n"
now = datetime.now(timezone.utc)
late = [(b'1 (BODY[HEADER.FIELDS (SUBJECT FROM)] {60}', HEADERS), b' UID 5 INTERNALDATE "01-Jan-2020 10:00:00 +0000")']
same("the facts can come after the headers", ["5"], gmail(folders=SHOWN, fetched=late).old(ALL, now))
for what, arguments in {
    "facts that are missing stop it": {"folders": SHOWN, "fetched": [(b"1 (BODY {60}", HEADERS), b")"]},
    "Gmail hiding a folder stops it": {"folders": SHOWN[:1]},
}.items():
    try:
        gmail(**arguments).old(ALL, now)
        stopped = False
    except RuntimeError:
        stopped = True
    same(what, True, stopped)

print("The mailbox keeps its promise.")
