import Evaluation from "./Evaluation";
import React, { useEffect, useState } from "react";
import {
  Users,
  Link2,
  Copy,
  RefreshCw,
  Check,
  ChevronRight,
  NotebookPen,
} from "lucide-react";
import { fullEntry, load, rpc, unlink } from "./data";
import {
  Modal,
  ReadLog,
  History,
  Badge,
  ExportButton,
  shortDate,
} from "./components";

function LinkForm({ mentor, connect, disconnect, busy }) {
  function submit(e) {
    e.preventDefault();
    const { invitation, mentor_email } = Object.fromEntries(
      new FormData(e.target),
    );
    connect({
      invitation: invitation.trim(),
      mentor_email: mentor_email.trim(),
    });
  }
  return (
    <section className="card connection">
      <h2>
        <Link2 />
        Pembimbing saya
      </h2>
      {mentor ? (
        <>
          <strong>{mentor.email}</strong>
          <p>
            Pembimbing terhubung. Setiap logbook yang kamu simpan otomatis masuk
            ke daftar tinjauan. Buka Logbook untuk membaca catatan dan mengirim
            revisi.
          </p>
          <button
            className="danger"
            disabled={busy}
            onClick={() => disconnect(mentor)}
          >
            Putuskan akses
          </button>
        </>
      ) : (
        <>
          <p>
            Minta kode dari pembimbing melalui menu Undangan. Pastikan alamat
            emailnya benar.
          </p>
          <form onSubmit={submit}>
            <label>
              Email pembimbing
              <input type="email" name="mentor_email" required />
            </label>
            <label>
              Kode pembimbing
              <input
                name="invitation"
                required
                placeholder="Tempel kode undangan"
                autoComplete="off"
              />
            </label>
            <label className="consent">
              <input type="checkbox" required />
              Saya mengizinkan pembimbing melihat dan mengunduh email, seluruh
              logbook, foto, serta presensi termasuk lokasi GPS saya, sejak awal
              magang hingga akses dicabut. Jadwal tetap pribadi.
            </label>
            <button className="primary" disabled={busy}>
              Hubungkan pembimbing
            </button>
          </form>
        </>
      )}
    </section>
  );
}

function Review({ entry, close, refresh, readonly }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function review(decision) {
    if (decision === "revision" && !note.trim())
      return setError("Isi catatan revisi terlebih dahulu.");
    setBusy(true);
    try {
      await rpc("pelita_review", {
        entry_id: entry.id,
        expected_version: entry.version,
        decision,
        note: note.trim(),
      });
      close();
      refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal close={close} busy={busy}>
      <ReadLog entry={entry} />
      {!readonly && entry.status === "pending" && (
        <>
          <label>
            Catatan pembimbing
            <textarea
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Wajib untuk revisi"
              rows={3}
            />
          </label>
          <p>Setelah disetujui, logbook terkunci.</p>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button disabled={busy} onClick={() => review("revision")}>
              Minta revisi
            </button>
            <button
              className="primary"
              disabled={busy}
              onClick={() => review("approved")}
            >
              <Check />
              Setujui
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

export function Student({ student, disconnect, afterReview }) {
  const [data, setData] = useState(null);
  const [entry, setEntry] = useState(null);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, reload] = useState(0);
  function refresh() {
    reload((n) => n + 1);
    afterReview?.();
  }
  useEffect(() => {
    let active = true;
    setData(null);
    setError("");
    load(student.person)
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [revision, student.person]);
  async function open(item) {
    setBusy(true);
    setError("");
    try {
      setEntry(await fullEntry(item));
    } catch {
      setError("Logbook berubah atau akses dicabut. Segarkan data.");
    } finally {
      setBusy(false);
    }
  }
  const logs = (data?.entries || [])
    .filter((e) => e.kind === "log")
    .sort(
      (a, b) =>
        b.day.localeCompare(a.day) || b.created_at.localeCompare(a.created_at),
    );
  const pending = logs.filter((e) => e.status === "pending");
  const rows = pendingOnly ? pending : logs;
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {data ? (
        <>
          <section className="card">
            <div className="heading">
              <h2>
                <NotebookPen />
                Logbook pemagang
              </h2>
              <ExportButton email={student.email} data={data} />
            </div>
            <div className="metrics">
              <div>
                <b>{pending.length}</b>Menunggu
              </div>
              <div>
                <b>{logs.filter((e) => e.status === "revision").length}</b>Perlu
                revisi
              </div>
              <div>
                <b>{logs.filter((e) => e.status === "approved").length}</b>
                Disetujui
              </div>
            </div>
            <label className="consent">
              <input
                type="checkbox"
                checked={pendingOnly}
                onChange={(e) => setPendingOnly(e.target.checked)}
              />
              Hanya yang menunggu
            </label>
            {!rows.length && <p>Tidak ada logbook untuk ditampilkan.</p>}
            {rows.map((log) => (
              <button
                className="entry"
                key={log.id}
                disabled={busy}
                onClick={() => open(log)}
              >
                <span className="summary">
                  <strong>{log.title}</strong>
                  <small>{shortDate(log.day)}</small>
                </span>
                <Badge entry={log} />
                <ChevronRight />
              </button>
            ))}
          </section>
          <History attendance={data.attendance} />
          <Evaluation id={student.person} editable={!!disconnect} />
          {disconnect && (
            <button className="danger" onClick={() => disconnect(student)}>
              Akhiri bimbingan
            </button>
          )}
        </>
      ) : (
        !error && <p>Memuat kegiatan…</p>
      )}
      {entry && (
        <Review
          readonly={!disconnect}
          entry={entry}
          close={() => setEntry(null)}
          refresh={refresh}
        />
      )}
    </>
  );
}

export function Invitation({ email }) {
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function invite(renew) {
    setBusy(true);
    setCopied(false);
    setError("");
    try {
      setCode(await rpc("pelita_invite", { renew }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card connection">
      <h2>
        <Users />
        Undangan pemagang
      </h2>
      <p>
        Bagikan email <b>{email}</b> dan kode undangan secara pribadi kepada
        pemagang. Admin juga dapat menetapkan pemagang langsung.
      </p>
      {code ? (
        <>
          <label>
            Kode undangan
            <input readOnly value={code} onFocus={(e) => e.target.select()} />
          </label>
          <div className="heading">
            <button
              disabled={busy}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(code);
                  setCopied(true);
                } catch {
                  setError("Pilih dan salin kode secara manual.");
                }
              }}
            >
              <Copy />
              {copied ? "Tersalin" : "Salin kode"}
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    "Nonaktifkan kode lama? Pemagang yang sudah terhubung tetap terhubung.",
                  )
                )
                  invite(true);
              }}
            >
              Ganti kode
            </button>
          </div>
        </>
      ) : (
        <button className="add" disabled={busy} onClick={() => invite(false)}>
          Tampilkan kode undangan
        </button>
      )}

      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export default function Mentoring({ userId }) {
  const [contacts, setContacts] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh(action) {
    setBusy(true);
    setError("");
    try {
      if (action) await action();
      setContacts(await rpc("pelita_contacts"));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  return (
    <div className="mentoring">
      <div className="toolbar">
        <p>
          Admin dapat menetapkan pembimbing. Admin dan pembimbing terhubung
          dapat melihat logbook, foto, presensi GPS, dan evaluasi. Jadwal tetap
          pribadi.
        </p>
        <button
          className="icon"
          aria-label="Segarkan data"
          disabled={busy}
          onClick={() => refresh()}
        >
          <RefreshCw />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {contacts && (
        <LinkForm
          mentor={contacts.find((c) => c.is_mentor)}
          busy={busy}
          disconnect={(m) => {
            if (window.confirm("Putuskan akses pembimbing?"))
              refresh(() => unlink(userId, m.person));
          }}
          connect={(args) => refresh(() => rpc("pelita_connect", args))}
        />
      )}
      <Evaluation id={userId} />
    </div>
  );
}
