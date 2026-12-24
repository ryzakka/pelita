import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutGrid,
  NotebookPen,
  CalendarDays,
  Clock3,
  ArrowUpRight,
  Plus,
  ChevronLeft,
  ChevronRight,
  LogIn,
  LogOut,
  HardDrive,
  Cloud,
  Trash2,
  Camera,
  X,
  Check,
  Sun,
  Sunset,
  Moon,
  BookOpen,
  CalendarPlus,
  ArrowRight,
} from "lucide-react";
import "@fontsource-variable/plus-jakarta-sans";
import "./style.css";
import {
  cloud,
  dayOf,
  format,
  clock,
  shift,
  load,
  saveEntry,
  removeEntry,
  fullEntry,
  compress,
  record,
} from "./data";

const pages = {
  home: ["Beranda", LayoutGrid],
  log: ["Logbook", NotebookPen],
  presence: ["Presensi", Clock3],
  agenda: ["Jadwal", CalendarDays],
};
const longDate = (day) =>
  format(day, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const shortDate = (day) =>
  format(day, { day: "numeric", month: "short", year: "numeric" });
const label = (kind) => (kind === "log" ? "logbook" : "jadwal");

function Brand() {
  return (
    <div className="brand">
      <img src={import.meta.env.BASE_URL + "sun.svg"} alt="" width="42" />
      PELITA
    </div>
  );
}

function Login() {
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.target));
    setBusy(true);
    try {
      const { error, data } = signup
        ? await cloud.auth.signUp({
            ...values,
            options: {
              emailRedirectTo: new URL(
                import.meta.env.BASE_URL,
                location.origin,
              ).href,
            },
          })
        : await cloud.auth.signInWithPassword(values);
      if (error) throw error;
      if (!data.session)
        setNotice("Periksa email untuk mengonfirmasi pendaftaran, lalu masuk.");
    } catch (e) {
      setNotice(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login">
      <form className="card" onSubmit={submit}>
        <Brand />
        <p>Pelaporan Informasi Tugas dan Aktivitas</p>
        <h2>{signup ? "Daftar akun" : "Masuk ke PELITA"}</h2>
        <label>
          Email
          <input required name="email" type="email" autoComplete="email" />
        </label>
        <label>
          Kata sandi
          <input
            required
            name="password"
            type="password"
            minLength={6}
            autoComplete={signup ? "new-password" : "current-password"}
          />
        </label>
        {notice && <p role="status">{notice}</p>}
        <button className="primary" disabled={busy}>
          {signup ? "Daftar" : "Masuk"}
          <ArrowRight />
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setSignup(!signup);
            setNotice("");
          }}
        >
          {signup ? "Sudah punya akun? Masuk" : "Belum punya akun? Daftar"}
        </button>
      </form>
    </main>
  );
}

function Modal({ children, close, busy }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <button
        className="close icon"
        aria-label="Tutup"
        disabled={busy}
        onClick={close}
      >
        <X />
      </button>
      {children}
    </dialog>
  );
}

function Editor({ entry, today, close, run, busy, error }) {
  const [photo, setPhoto] = useState(entry.photo || null);
  const [processing, setProcessing] = useState(false);
  const [warning, setWarning] = useState("");
  const [deleting, setDeleting] = useState(false);
  const log = entry.kind === "log";
  async function selectFile(event) {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = "";
    setProcessing(true);
    setWarning("");
    try {
      setPhoto(await compress(file));
    } catch (e) {
      setWarning(
        e.name === "Error"
          ? e.message
          : "Foto tidak terbaca. Coba JPG atau PNG.",
      );
    } finally {
      setProcessing(false);
    }
  }
  function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.target));
    values.title = values.title.trim();
    values.details = values.details.trim();
    if (!values.title || (log && !values.details))
      return setWarning("Lengkapi judul dan rincian kegiatan.");
    run(
      () => saveEntry({ ...entry, ...values, photo }),
      "Perubahan tersimpan",
      log ? null : values.day,
    );
  }
  return (
    <Modal close={close} busy={busy || processing}>
      <h2 id="modal-title">
        {deleting ? "Hapus" : entry.id ? "Edit" : "Tambah"} {label(entry.kind)}
        {deleting ? "?" : ""}
      </h2>
      {deleting ? (
        <>
          <p>“{entry.title}” akan dihapus secara permanen.</p>
          <div className="actions">
            <button disabled={busy} onClick={() => setDeleting(false)}>
              Batal
            </button>
            <button
              className="primary red"
              disabled={busy}
              onClick={() =>
                run(() => removeEntry(entry.id), "Catatan dihapus")
              }
            >
              Ya, hapus
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={submit}>
          <fieldset disabled={busy || processing}>
            <label>
              Judul kegiatan
              <input
                name="title"
                maxLength={120}
                required
                defaultValue={entry.title}
                placeholder={
                  log
                    ? "Contoh: Membuat desain beranda"
                    : "Contoh: Evaluasi mingguan"
                }
              />
            </label>
            <div className="dates">
              <label>
                Tanggal
                <input
                  type="date"
                  name="day"
                  defaultValue={entry.day}
                  max={log ? today : undefined}
                  required
                />
              </label>
              {!log && (
                <label>
                  Waktu (WIB)
                  <input
                    type="time"
                    name="start_time"
                    defaultValue={entry.start_time?.slice(0, 5)}
                    required
                  />
                </label>
              )}
            </div>
            <label>
              {log ? "Rincian kegiatan" : "Catatan (opsional)"}
              <textarea
                rows="4"
                maxLength={3000}
                name="details"
                required={log}
                defaultValue={entry.details}
                placeholder={
                  log
                    ? "Ceritakan tugas, hasil, dan kendala hari ini…"
                    : "Lokasi atau hal yang perlu disiapkan…"
                }
              />
            </label>
            {log && (
              <>
                {photo && (
                  <div className="photo">
                    <img src={photo} alt="Dokumentasi kegiatan" />
                    <button
                      type="button"
                      className="icon"
                      aria-label="Hapus foto"
                      onClick={() => setPhoto(null)}
                    >
                      <X />
                    </button>
                  </div>
                )}
                <label className="upload">
                  <Camera />
                  {processing
                    ? "Memproses…"
                    : photo
                      ? "Ganti foto"
                      : "Tambah foto (opsional)"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={selectFile}
                  />
                </label>
              </>
            )}
            {warning && <p role="alert">{warning}</p>}
            <div className="actions">
              {entry.id && (
                <button
                  className="danger"
                  type="button"
                  onClick={() => setDeleting(true)}
                >
                  <Trash2 />
                  Hapus
                </button>
              )}
              <button className="primary" type="submit">
                {busy ? "Menyimpan…" : "Simpan"}
              </button>
            </div>
          </fieldset>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}

function Presence({ today, now, attendance, open, busy }) {
  const row = attendance.find((a) => a.day === today);
  return (
    <section className="hero">
      <div className="heroLabel">
        <span className="dot" />
        Presensi hari ini
      </div>
      <div className="time">
        {clock(now)} <span>WIB</span>
      </div>
      <div className="times">
        Masuk <b>{clock(row?.arrived)}</b>
        <i /> Pulang <b>{clock(row?.departed)}</b>
      </div>
      {row?.departed ? (
        <div className="done">
          <Check />
          Presensi selesai
        </div>
      ) : (
        <button
          className="primary"
          disabled={busy}
          onClick={() => open({ checkOut: !!row, day: today })}
        >
          {row ? <LogOut /> : <LogIn />}Presensi {row ? "pulang" : "masuk"}
        </button>
      )}
    </section>
  );
}

function Week({ day, setDay, entries }) {
  const monday = shift(day, -((new Date(day).getUTCDay() + 6) % 7));
  return (
    <div className="week">
      <div className="weekHeader">
        <b>{format(day, { month: "long", year: "numeric" })}</b>
        <button
          className="icon"
          aria-label="Minggu sebelumnya"
          onClick={() => setDay(shift(day, -7))}
        >
          <ChevronLeft />
        </button>
        <button
          className="icon"
          aria-label="Minggu berikutnya"
          onClick={() => setDay(shift(day, 7))}
        >
          <ChevronRight />
        </button>
      </div>
      <div className="days">
        {Array.from({ length: 7 }, (_, i) => {
          const d = shift(monday, i);
          return (
            <button
              key={d}
              aria-pressed={day === d}
              aria-label={longDate(d)}
              onClick={() => setDay(d)}
            >
              {format(d, { weekday: "short" }).slice(0, 3)}
              <b>{Number(d.slice(-2))}</b>
              {entries.some((e) => e.day === d) && <i />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Entries({ kind, entries, open, day, setDay, today, home, go }) {
  const log = kind === "log";
  const Icon = log ? BookOpen : CalendarDays;
  const all = entries
    .filter((e) => e.kind === kind)
    .sort((a, b) =>
      log
        ? b.day.localeCompare(a.day) || b.created_at.localeCompare(a.created_at)
        : a.start_time.localeCompare(b.start_time),
    );
  const rows = log ? all : all.filter((e) => e.day === day);
  return (
    <section className={"card " + kind}>
      <div className="heading">
        <h2>
          <span className="tile">
            <Icon />
          </span>
          {log
            ? home
              ? "Logbook terbaru"
              : "Daftar logbook"
            : "Agenda harian"}
        </h2>
        {home && (
          <button
            className="icon"
            aria-label={"Buka " + label(kind)}
            onClick={() => go(kind)}
          >
            <ArrowUpRight />
          </button>
        )}
      </div>
      {!log && <Week {...{ day, setDay, entries: all }} />}
      {!log && day !== today && (
        <button className="return" onClick={() => setDay(today)}>
          Kembali ke hari ini
        </button>
      )}
      {rows.length === 0 ? (
        <div className="empty">
          {log && (
            <div className="paper">
              <NotebookPen />
            </div>
          )}
          <strong>
            {log
              ? "Belum ada logbook"
              : day === today
                ? "Belum ada agenda hari ini"
                : "Belum ada agenda"}
          </strong>
          {log && <p>Catat kegiatan dan hasil kerjamu di sini.</p>}
        </div>
      ) : (
        <div className="list">
          {rows.slice(0, home ? 3 : undefined).map((e) => (
            <button className="entry" key={e.id} onClick={() => open(e)}>
              {log ? (
                <span className="date">
                  {Number(e.day.slice(-2))}
                  <small>{format(e.day, { month: "short" })}</small>
                </span>
              ) : (
                <span className="slot">{e.start_time.slice(0, 5)}</span>
              )}
              <span className="summary">
                <strong>{e.title}</strong>
                <small>
                  {log && !home ? shortDate(e.day) + " · " : ""}
                  {e.details}
                </small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
      <button
        className="add"
        onClick={() => open({ kind, day: log ? today : day })}
      >
        {log ? <Plus /> : <CalendarPlus />}Tambah {label(kind)}
      </button>
    </section>
  );
}

function Dashboard({ email }) {
  const [page, go] = useState("home");
  const [now, tick] = useState(new Date());
  const today = dayOf(now);
  const [day, setDay] = useState(today);
  const [data, setData] = useState(null);
  const [modal, setModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const home = page === "home";
  const hour = Number(clock(now).slice(0, 2));
  const [greeting, Light] =
    hour < 4 || hour >= 18
      ? ["malam", Moon]
      : hour < 11
        ? ["pagi", Sun]
        : hour < 15
          ? ["siang", Sun]
          : ["sore", Sunset];
  useEffect(() => {
    const timer = setInterval(() => tick(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    setDay(today);
  }, [today]);
  useEffect(() => {
    load()
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (toast) {
      const id = setTimeout(() => setToast(""), 2500);
      return () => clearTimeout(id);
    }
  }, [toast]);
  function close() {
    setModal(null);
    setError("");
  }
  async function open(entry) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      setModal(entry.id ? await fullEntry(entry) : entry);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function run(action, message, selectedDay) {
    setBusy(true);
    setError("");
    try {
      await action();
      if (selectedDay) setDay(selectedDay);
      close();
      setData(await load());
      setToast(message);
    } catch (e) {
      setError(e.message || "Gagal menyimpan. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }
  const shared = { today, day, setDay, open, go, home, ...data };
  return (
    <>
      <aside>
        <Brand />
        <nav>
          {Object.entries(pages).map(([id, [name, Icon]]) => (
            <button
              key={id}
              aria-current={page === id ? "page" : undefined}
              onClick={() => {
                go(id);
                window.scrollTo(0, 0);
              }}
            >
              <Icon />
              {name}
            </button>
          ))}
        </nav>
        <div className="asideFoot">
          Pelaporan Informasi
          <br />
          Tugas dan Aktivitas
        </div>
      </aside>
      <main className="shell">
        <header>
          <Brand />
          <span className="kicker">Buku saku magang</span>
          <button className="account" onClick={() => open({ account: true })}>
            {cloud ? <Cloud /> : <HardDrive />}
            {cloud ? "Akun saya" : "Mode lokal"}
            <ChevronRight />
          </button>
        </header>
        <div className="intro">
          <h1>
            {home ? (
              <>
                Selamat {greeting}! <Light />
              </>
            ) : (
              pages[page][0]
            )}
          </h1>
          <span>
            <CalendarDays />
            {longDate(today)}
          </span>
        </div>
        {!modal && error && (
          <div role="alert">
            {error}{" "}
            <button onClick={() => location.reload()}>Muat ulang</button>
          </div>
        )}
        {!data && !error && <p>Memuat data…</p>}
        {data && (
          <>
            {(home || page === "presence") && (
              <Presence {...shared} now={now} busy={busy} />
            )}
            <div className={home ? "grid" : "single"}>
              {(home || page === "log") && <Entries kind="log" {...shared} />}
              {(home || page === "agenda") && (
                <Entries kind="agenda" {...shared} />
              )}
              {page === "presence" && (
                <section className="card history">
                  <h2>
                    <Clock3 />
                    Riwayat presensi
                  </h2>
                  {data.attendance.length === 0 ? (
                    <p>Belum ada presensi.</p>
                  ) : (
                    <table>
                      <thead>
                        <tr>
                          <th>Tanggal</th>
                          <th>Masuk</th>
                          <th>Pulang</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.attendance.map((a) => (
                          <tr key={a.day}>
                            <td>{shortDate(a.day)}</td>
                            <td>{clock(a.arrived)}</td>
                            <td>{clock(a.departed)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </section>
              )}
            </div>
          </>
        )}
      </main>
      {modal &&
        (modal.account ? (
          <Modal {...{ close, busy }}>
            <h2 id="modal-title">{cloud ? "Akun saya" : "Mode lokal"}</h2>
            {cloud ? (
              <>
                <p>{email}</p>
                <button
                  className="primary"
                  onClick={async () => {
                    const { error } = await cloud.auth.signOut({
                      scope: "local",
                    });
                    if (error) setError(error.message);
                  }}
                >
                  Keluar
                </button>
              </>
            ) : (
              <p>
                Data dan foto hanya tersimpan di browser ini. Data bisa hilang
                jika penyimpanan browser dihapus. Gunakan perangkat pribadi.
              </p>
            )}
            {error && <p role="alert">{error}</p>}
          </Modal>
        ) : modal.kind ? (
          <Editor entry={modal} {...{ today, close, run, busy, error }} />
        ) : (
          <Modal {...{ close, busy }}>
            <h2 id="modal-title">
              Presensi {modal.checkOut ? "pulang" : "masuk"}?
            </h2>
            <p>
              {longDate(today)} · {clock(now)} WIB
            </p>
            <p>Waktu dicatat saat kamu mengonfirmasi dan tidak bisa diedit.</p>
            {error && <p role="alert">{error}</p>}
            <div className="actions">
              <button disabled={busy} onClick={close}>
                Batal
              </button>
              <button
                disabled={busy || modal.day !== today}
                className="primary"
                onClick={() =>
                  run(() => record(modal.checkOut), "Presensi tercatat")
                }
              >
                Konfirmasi
              </button>
            </div>
          </Modal>
        ))}
      {toast && (
        <div className="toast" role="status">
          <Check />
          {toast}
        </div>
      )}
    </>
  );
}

function Demo() {
  const [accepted, setAccepted] = useState(false);
  if (accepted) return <Dashboard />;
  return (
    <main className="login">
      <section className="card">
        <Brand />
        <p>Pelaporan Informasi Tugas dan Aktivitas</p>
        <h2>Coba PELITA di perangkat ini</h2>
        <p>
          Supabase belum terhubung. Gunakan data contoh saja. Catatan, foto, dan
          presensi hanya tersimpan di browser ini dan tidak akan disinkronkan ke
          akun.
        </p>
        <button className="primary" onClick={() => setAccepted(true)}>
          Coba mode lokal <ArrowRight />
        </button>
      </section>
    </main>
  );
}
function App() {
  const [user, setUser] = useState(undefined);
  useEffect(() => {
    if (!cloud) return;
    const { data } = cloud.auth.onAuthStateChange((_, session) =>
      setUser(session?.user ?? null),
    );
    return () => data.subscription.unsubscribe();
  }, []);
  if (import.meta.env.MODE === "demo") return <Demo />;
  if (cloud && user === undefined) return <p>Memuat akun…</p>;
  if (cloud && !user) return <Login />;
  return <Dashboard key={user?.id} email={user?.email} />;
}
createRoot(document.getElementById("root")).render(<App />);
