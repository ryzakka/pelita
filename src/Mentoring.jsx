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
            Minta kode dari pembimbing melalui menu Bimbingan → Pembimbing.
            Pastikan alamat emailnya benar.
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

function Review({ entry, close, refresh }) {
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
      {entry.status === "pending" && (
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

function Student({ student, disconnect }) {
  const [data, setData] = useState(null);
  const [entry, setEntry] = useState(null);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, reload] = useState(0);
  function refresh() {
    reload((n) => n + 1);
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
          <button className="danger" onClick={() => disconnect(student)}>
            Akhiri bimbingan
          </button>
        </>
      ) : (
        !error && <p>Memuat kegiatan…</p>
      )}
      {entry && (
        <Review entry={entry} close={() => setEntry(null)} refresh={refresh} />
      )}
    </>
  );
}

export default function Mentoring({ userId, email }) {
  const [teaching, setTeaching] = useState(false);
  const [contacts, setContacts] = useState(null);
  const [code, setCode] = useState("");
  const [choice, choose] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [revision, reload] = useState(0);
  const students = contacts?.filter((c) => !c.is_mentor) || [];
  const mentor = contacts?.find((c) => c.is_mentor);
  const current = students.find((c) => c.person === choice) || students[0];
  async function refresh(action) {
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      if (action) await action();
      const list = await rpc("pelita_contacts");
      setContacts(list);
      reload((n) => n + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  function disconnect(person) {
    if (
      window.confirm(
        "Putuskan bimbingan dengan " +
          person.email +
          "? Akses baru berhenti. Tinjauan sebelumnya dan salinan yang sudah diunduh tetap ada.",
      )
    ) {
      refresh(() =>
        person.is_mentor
          ? unlink(userId, person.person)
          : unlink(person.person, userId),
      );
    }
  }
  function invite(renew) {
    refresh(async () => setCode(await rpc("pelita_invite", { renew })));
  }
  return (
    <div className="mentoring">
      <div className="toolbar">
        <div className="modes">
          {["Pemagang", "Pembimbing"].map((name, i) => (
            <button
              key={name}
              aria-pressed={teaching === !!i}
              onClick={() => {
                setTeaching(!!i);
                setError("");
              }}
            >
              {name}
            </button>
          ))}
        </div>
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
      {!contacts && !error && <p>Memuat bimbingan…</p>}
      {contacts &&
        (!teaching ? (
          <LinkForm
            mentor={mentor}
            busy={busy}
            disconnect={disconnect}
            connect={(args) => refresh(() => rpc("pelita_connect", args))}
          />
        ) : (
          <>
            <section className="card connection">
              <h2>
                <Users />
                Dashboard pembimbing
              </h2>
              <p>
                Bagikan email <b>{email}</b> dan kode undangan secara pribadi
                kepada pemagang. Mereka menentukan aksesnya.
              </p>
              {code ? (
                <>
                  <label>
                    Kode undangan
                    <input
                      readOnly
                      value={code}
                      onFocus={(e) => e.target.select()}
                    />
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
                <button
                  className="add"
                  disabled={busy}
                  onClick={() => invite(false)}
                >
                  Tampilkan kode undangan
                </button>
              )}
              {current ? (
                <label>
                  Pemagang ({students.length})
                  <select
                    value={current.person}
                    onChange={(e) => choose(e.target.value)}
                  >
                    {students.map((s) => (
                      <option key={s.person} value={s.person}>
                        {s.email}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p>
                  Belum ada pemagang terhubung. Segarkan data setelah pemagang
                  memasukkan kode.
                </p>
              )}
            </section>
            {current && (
              <Student
                key={current.person + revision}
                student={current}
                disconnect={disconnect}
              />
            )}
          </>
        ))}
    </div>
  );
}
