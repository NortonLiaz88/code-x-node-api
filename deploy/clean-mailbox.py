#!/usr/bin/env python3
"""Deletes old CodeX emails from the project's mailbox, for good.

The privacy policy promises it within 90 days: the emails about problem
reports have the student's own words, and the ones CodeX sends (password
links, codes) stay in the mailbox's "Sent" with the student's address.

It deletes, when older than MAILBOX_KEEP_DAYS:
  - every email with one of SUBJECTS in its subject: what CodeX sent, and the
    answers to it from either side, which quote it
  - every notice that an email could not be delivered, which quotes it too
Nothing else is touched, and each email's own headers are read again before
it goes.

deploy/install-timers.sh runs it every day. To see what it would delete:
  deploy/clean-mailbox.py --dry-run

Settings come from the environment or from the API's .env:
  SMTP_URL            the mailbox's user and password, as the API uses them
  SUPPORT_EMAIL       where reports go; it has to be this same mailbox
  MAILBOX_KEEP_DAYS   days to keep an email, 1 to 89 (default: 80, so a
                      machine that was off for a week still keeps the promise)
  MAILBOX_IMAP_HOST   default: SMTP_URL's host with imap instead of smtp
  MAILBOX_IMAP_PORT   default: 993, always with TLS
  MAILBOX_PING_URL    URL to ping when it worked (e.g. healthchecks.io). Without
                      it, nobody hears that the clean-up stopped
"""

import imaplib
import os
import re
import ssl
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from email import message_from_bytes, policy
from email.utils import parseaddr
from pathlib import Path

# As in src/mail/support.ts.
DEFAULT_SUPPORT_EMAIL = "codextutor.app@gmail.com"
# The subjects that the API writes. A test keeps them equal to the ones in src/.
SUBJECTS = (
    "CodeXLogi problem report",
    "Redefinir sua senha no CodeXLogi",
    "Código para trocar o email no CodeXLogi",
    "O email da sua conta no CodeXLogi mudou",
    "Este é o novo email da sua conta no CodeXLogi",
    # From when the app was called CodeX. Emails sent then are still here, and
    # people still answer them.
    "CodeX problem report",
    "Redefinir sua senha no CodeX",
    "Código para trocar o email no CodeX",
    "O email da sua conta no CodeX mudou",
    "Este é o novo email da sua conta no CodeX",
)
# Who writes that an email wasn't delivered.
POSTMASTERS = ("mailer-daemon@", "postmaster@")
PROMISED_DAYS = 90
# Emails in one command: a longer line can be refused.
BATCH = 200


def log(text):
    print(f"{datetime.now(timezone.utc):%Y-%m-%dT%H:%M:%SZ} mailbox: {text}", flush=True)


def settings():
    """The environment, and what it doesn't say from .env."""
    wanted = re.compile(r"^(SMTP_URL|SUPPORT_EMAIL|MAILBOX_[A-Z_]+)=(.*)$")
    found = {}
    env_file = Path(__file__).resolve().parent.parent / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            if match := wanted.match(line.strip()):
                found[match[1]] = match[2].strip().strip("\"'")
    found.update({k: v for k, v in os.environ.items() if wanted.match(f"{k}=") and v})
    return found


def header(email, name):
    """A header as text. Anyone can send an email that Python's parser fails
    on, and it must not stop the others from being deleted."""
    try:
        return str(email[name] or "")
    except Exception:  # noqa: BLE001 - it raises whatever it meets
        return ""


class Mailbox:
    """The mailbox over IMAP, with its folders found by what they are for."""

    def __init__(self, host, port, user, password):
        # Without a context of its own, imaplib checks no certificate.
        self.imap = imaplib.IMAP4_SSL(
            host, port, ssl_context=ssl.create_default_context(), timeout=60
        )
        self.imap.login(user, password)
        # Read after the login: some servers say more then.
        self.capabilities = self.ok(self.imap.capability())[0].decode().upper().split()
        self.folders = self._folders()
        gmail = "X-GM-EXT-1" in self.capabilities
        if gmail and not {"\\all", "\\trash"} <= self.folders.keys():
            raise RuntimeError(
                'Gmail hides "All Mail" or "Trash": in its settings, under Labels, '
                'mark "Show in IMAP" for both'
            )

    @staticmethod
    def ok(answer):
        status, data = answer
        if status != "OK":
            raise RuntimeError(f"the mail server answered {status}")
        return data

    def _folders(self):
        """Names by use (RFC 6154). They differ by language: "[Gmail]/Lixeira"."""
        found = {}
        for line in self.ok(self.imap.list()):
            match = re.match(rb'\((?P<flags>[^)]*)\) (?:"[^"]*"|NIL) (?P<name>.+)$', line or b"")
            if match:
                name = match["name"].decode()
                name = name if name.startswith('"') else f'"{name}"'
                for flag in match["flags"].decode().lower().split():
                    found.setdefault(flag, name)
        return found

    def places(self):
        """Every folder where an email to delete can be, but for the trash."""
        everything = self.folders.get("\\all")
        kept = [everything] if everything else ['"INBOX"', self.folders.get("\\sent")]
        kept.append(self.folders.get("\\junk"))
        return [folder for folder in kept if folder]

    def old(self, folder, before, readonly=False):
        """The emails of a folder to delete, by UID. Opens the folder."""
        self.ok(self.imap.select(folder, readonly))
        # The search only narrows it down: servers read a subject their own
        # way, and BEFORE knows days, not hours.
        day = before + timedelta(days=1)
        month = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()[day.month - 1]
        found = self.ok(
            self.imap.uid(
                "SEARCH",
                *("BEFORE", f"{day.day}-{month}-{day.year}"),
                # Both names: Gmail looks for whole words.
                *("OR", "SUBJECT", "CodeXLogi", "OR", "SUBJECT", "CodeX"),
                *("OR", "FROM", "mailer-daemon", "FROM", "postmaster"),
            )
        )
        uids = (found[0] or b"").split()
        chosen = []
        for start in range(0, len(uids), BATCH):
            batch = b",".join(uids[start : start + BATCH]).decode()
            answer = self.ok(
                self.imap.uid(
                    "FETCH", batch, "(UID INTERNALDATE BODY.PEEK[HEADER.FIELDS (SUBJECT FROM)])"
                )
            )
            for part, after in zip(answer, [*answer[1:], None]):
                if not isinstance(part, tuple):
                    continue
                # A server may say the facts before the headers or after them.
                facts = part[0] + (after if isinstance(after, bytes) else b"")
                if uid := self._to_delete(facts, part[1], before):
                    chosen.append(uid)
        return chosen

    def _to_delete(self, facts, headers, before):
        uid = re.search(rb"\bUID (\d+)", facts)
        arrived = re.search(rb'INTERNALDATE "([^"]+)"', facts)
        if not uid or not arrived:
            raise RuntimeError("the mail server answered in a way this can't read")
        when = datetime.strptime(arrived[1].decode().strip(), "%d-%b-%Y %H:%M:%S %z")
        if when >= before:
            return None
        email = message_from_bytes(headers, policy=policy.default)
        subject = " ".join(header(email, "Subject").split())
        sender = parseaddr(header(email, "From"))[1].lower()
        ours = any(known in subject for known in SUBJECTS)
        return uid[1].decode() if ours or sender.startswith(POSTMASTERS) else None

    def delete(self, uids):
        """Deletes emails of the open folder for good."""
        for start in range(0, len(uids), BATCH):
            batch = ",".join(uids[start : start + BATCH])
            self.ok(self.imap.uid("STORE", batch, "+FLAGS.SILENT", r"(\Deleted)"))
            if "UIDPLUS" in self.capabilities:
                self.ok(self.imap.uid("EXPUNGE", batch))
            else:
                self.ok(self.imap.expunge())

    def to_trash(self, uids):
        for start in range(0, len(uids), BATCH):
            batch = ",".join(uids[start : start + BATCH])
            self.ok(self.imap.uid("MOVE", batch, self.folders["\\trash"]))

    def close(self):
        try:
            self.imap.logout()
        except (OSError, imaplib.IMAP4.error):
            pass


def clean(mailbox, before, dry_run=False):
    """Deletes what is older than `before`, and answers how many there were."""
    total = 0
    trash = mailbox.folders.get("\\trash")
    # In Gmail only the trash deletes for good: anywhere else an email just
    # loses a label, and stays in "All Mail".
    through_trash = bool(trash and "MOVE" in mailbox.capabilities)
    for folder in mailbox.places():
        uids = mailbox.old(folder, before, readonly=dry_run)
        total += len(uids)
        if uids and not dry_run:
            (mailbox.to_trash if through_trash else mailbox.delete)(uids)
    if trash:
        uids = mailbox.old(trash, before, readonly=dry_run)
        # Also what someone put there by hand, or a run that stopped halfway.
        if dry_run:
            return total + len(uids)
        total = max(total, len(uids)) if through_trash else total + len(uids)
        mailbox.delete(uids)
    if dry_run:
        return total
    left = sum(len(mailbox.old(f, before)) for f in [*mailbox.places(), *([trash] if trash else [])])
    if left:
        raise RuntimeError(f"{left} old emails are still there")
    return total


def main(arguments):
    dry_run = arguments == ["--dry-run"]
    if arguments and not dry_run:
        sys.exit("usage: clean-mailbox.py [--dry-run]")
    config = settings()

    url = urllib.parse.urlsplit(config.get("SMTP_URL", ""))
    if not (url.hostname and url.username and url.password):
        sys.exit("SMTP_URL needs a host, a user and a password")
    user = urllib.parse.unquote(url.username)
    support = config.get("SUPPORT_EMAIL") or DEFAULT_SUPPORT_EMAIL
    if support.strip().lower() != user.lower():
        sys.exit("SUPPORT_EMAIL is another mailbox: its reports would never be deleted")
    try:
        days = int(config.get("MAILBOX_KEEP_DAYS", "80"))
    except ValueError:
        days = 0
    if not 1 <= days < PROMISED_DAYS:
        sys.exit(f"MAILBOX_KEEP_DAYS must be from 1 to {PROMISED_DAYS - 1}")
    host = config.get("MAILBOX_IMAP_HOST") or re.sub(r"^smtp\b", "imap", url.hostname)

    try:
        mailbox = Mailbox(
            host,
            int(config.get("MAILBOX_IMAP_PORT", "993")),
            user,
            urllib.parse.unquote(url.password),
        )
        try:
            count = clean(mailbox, datetime.now(timezone.utc) - timedelta(days=days), dry_run)
        finally:
            mailbox.close()
    except (OSError, imaplib.IMAP4.error, RuntimeError) as error:
        # Without an IMAP refusal's own text, which can quote the address.
        reason = error if isinstance(error, (OSError, RuntimeError)) else "the mail server refused"
        log(f"failed, and will try again on the next run: {reason}")
        sys.exit(1)
    except Exception as error:  # noqa: BLE001 - its text could quote an email
        log(f"failed, and will try again on the next run: {type(error).__name__}")
        sys.exit(1)

    log(f"{count} emails older than {days} days " + ("would be deleted" if dry_run else "deleted"))
    ping = config.get("MAILBOX_PING_URL")
    if ping and not dry_run:
        try:
            urllib.request.urlopen(ping, timeout=10).close()
        except OSError:
            log("ping failed")


if __name__ == "__main__":
    main(sys.argv[1:])
