import React, { useState, useEffect, useRef } from "react";
import {
  Users,
  UserRound,
  UsersRound,
  ChevronRight,
  FileDown,
  RefreshCw,
  LayoutGrid,
  Settings2,
  Send,
  MapPin,
  Search,
  NotebookPen,
  ArrowLeft,
  GraduationCap,
  Clock3,
  ShieldCheck,
} from "lucide-react";
import { cloud, dayOf, format, locate, rpc, unlink } from "./data";
import { Student, Invitation } from "./Mentoring";
import { Account, roles, Placement, ProfileFields } from "./Account";
import { Modal } from "./components";

function Manager({ target, mentors, superUser, close, refresh }) {
  const [role, setRole] = useState(target.role);
  const [active, setActive] = useState(target.is_active);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(e) {
    e.preventDefault();
    const { full_name, institution, division, starts, ends, supervisor } =
      Object.fromEntries(new FormData(e.target));
    if (
      (role !== target.role ||
        active !== target.is_active ||
        (supervisor || null) !== target.supervisor) &&
      !window.confirm(
        "Simpan perubahan akses untuk " +
          target.email +
          "? Perubahan peran atau penonaktifan memutus bimbingan terkait.",
      )
    )
      return;
    setBusy(true);
    try {
      await rpc("pelita_manage", {
        person: target.person,
        new_role: role,
        active,
        full_name,
        institution,
        division: division || "",
        starts: starts || null,
        ends: ends || null,
        supervisor: supervisor || null,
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
      <h2 id="modal-title">Kelola pengguna</h2>
      <p>{target.email}</p>
      {!target.verified && (
        <p>
          Email belum terverifikasi. Pemberian peran tambahan menunggu
          verifikasi.
        </p>
      )}
      <form onSubmit={save}>
        <fieldset disabled={busy}>
          <label>
            Peran
            <select
              aria-label="Peran"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="pemagang">Pemagang</option>
              <option value="pembimbing" disabled={!target.verified}>
                Pembimbing
              </option>
              {superUser && (
                <option value="admin" disabled={!target.verified}>
                  Admin
                </option>
              )}
            </select>
          </label>
          <label className="consent">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            Akun aktif
          </label>
          <ProfileFields profile={target} />
          <label>
            Divisi
            <input
              name="division"
              maxLength={100}
              defaultValue={target.divisi}
            />
          </label>
          {role === "pemagang" && (
            <>
              <div className="dates">
                <label>
                  Mulai magang
                  <input
                    type="date"
                    name="starts"
                    defaultValue={target.mulai || ""}
                  />
                </label>
                <label>
                  Selesai magang
                  <input
                    type="date"
                    name="ends"
                    defaultValue={target.selesai || ""}
                  />
                </label>
              </div>
              {active && (
                <>
                  <label>
                    Pembimbing
                    <select
                      aria-label="Pembimbing"
                      name="supervisor"
                      defaultValue={target.supervisor || ""}
                    >
                      <option value="">Belum ditetapkan</option>
                      {mentors.map((m) => (
                        <option value={m.person} key={m.person}>
                          {m.email}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>
                    Pembimbing terpilih mendapat akses ke profil, logbook, foto,
                    dan presensi GPS pemagang sejak awal.
                  </p>
                </>
              )}
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary" type="submit">
            Simpan pengguna
          </button>
        </fieldset>
      </form>
    </Modal>
  );
}

function Office() {
  const [values, setValues] = useState(null);
  const [hours, setHours] = useState(false);
  const [zone, setZone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    cloud
      .from("pelita_office")
      .select("*")
      .single()
      .then(({ data, error }) => {
        if (error) return setError(error.message);
        setHours(!!data.opens);
        setZone(!!data.radius_m);
        setValues(data);
      });
  }, []);
  async function useLocation() {
    setError("");
    setBusy(true);
    setSaved(false);
    try {
      const { lat, lng } = await locate();
      setValues({ ...values, lat, lng });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function save(e) {
    e.preventDefault();
    const form = new FormData(e.target);
    const opens = form.get("opens"),
      closes = form.get("closes");
    if (hours && opens >= closes)
      return setError("Jam pulang harus setelah jam masuk.");
    if (!window.confirm("Terapkan pengaturan ini untuk semua pemagang?"))
      return;
    setBusy(true);
    setError("");
    const { error } = await cloud
      .from("pelita_office")
      .update({
        opens,
        closes,
        radius_m: zone ? Number(form.get("radius")) : null,
        lat: zone ? Number(values.lat) : null,
        lng: zone ? Number(values.lng) : null,
      })
      .eq("singleton", true)
      .select()
      .single();
    setBusy(false);
    if (error) return setError(error.message);
    setSaved(true);
  }
  if (!values) return <p>{error || "Memuat pengaturan…"}</p>;
  return (
    <form
      className="card office"
      onSubmit={save}
      onChange={() => {
        setSaved(false);
        setError("");
      }}
    >
      <fieldset disabled={busy}>
        <h2>
          <Clock3 />
          Jam kerja · WIB
        </h2>
        <label className="consent">
          <input
            type="checkbox"
            checked={hours}
            onChange={(e) => setHours(e.target.checked)}
          />
          Tandai terlambat dan pulang awal
        </label>
        {hours && (
          <div className="dates">
            <label>
              Jam masuk
              <input
                type="time"
                name="opens"
                required
                defaultValue={values.opens?.slice(0, 5)}
              />
            </label>
            <label>
              Jam pulang
              <input
                type="time"
                name="closes"
                required
                defaultValue={values.closes?.slice(0, 5)}
              />
            </label>
          </div>
        )}
        <p>
          Penanda berlaku untuk presensi baru. Pemagang tetap bisa mencatat
          waktu di luar jam kerja.
        </p>
        <hr />
        <h2>
          <MapPin />
          Lokasi kantor
        </h2>
        <label className="consent">
          <input
            type="checkbox"
            checked={zone}
            onChange={(e) => setZone(e.target.checked)}
          />
          Batasi presensi dengan radius GPS
        </label>
        {zone && (
          <>
            <button className="add" type="button" onClick={useLocation}>
              <MapPin />
              Gunakan lokasi saya
            </button>
            <div className="dates">
              {["lat", "lng"].map((key, i) => (
                <label key={key}>
                  {i ? "Bujur" : "Lintang"}
                  <input
                    type="number"
                    min={i ? -180 : -90}
                    max={i ? 180 : 90}
                    step="any"
                    value={values[key] ?? ""}
                    onChange={(e) =>
                      setValues({ ...values, [key]: e.target.value })
                    }
                    required
                  />
                </label>
              ))}
            </div>
            <label>
              Radius (meter)
              <input
                name="radius"
                type="number"
                min="1"
                max="100000"
                required
                defaultValue={values.radius_m}
              />
            </label>
          </>
        )}
        <p>
          Jika aktif, server menolak presensi masuk dan pulang di luar radius.
          Pastikan titik ini berada di kantor sebelum menyimpan.
        </p>
        {error && <p role="alert">{error}</p>}
        {saved && <p role="status">Pengaturan tersimpan</p>}
        <button className="primary">Simpan pengaturan</button>
      </fieldset>
    </form>
  );
}

const basePages = {
  home: ["Beranda", LayoutGrid],
  students: ["Pemagang", GraduationCap],
};
const adminPages = {
  ...basePages,
  users: ["Pengguna", Users],
  office: ["Pengaturan", Settings2],
};
const mentorPages = { ...basePages, invite: ["Undangan", Send] };
const name = (p) => p.nama || p.email;

export default function Staff({ profile, email, setProfile, Brand }) {
  const admin = profile.role !== "pembimbing";
  const superUser = profile.role === "super_admin";
  const pages = admin ? adminPages : mentorPages;
  const [page, setPage] = useState("home");
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(null);
  const [selected, select] = useState("");
  const [query, search] = useState("");
  const [filter, filterBy] = useState("");
  const [revision, reload] = useState(0);
  const request = useRef(0);
  async function refresh() {
    const n = ++request.current;
    setBusy(true);
    setError("");
    try {
      let all = [];
      for (;;) {
        const { data } = await cloud
          .rpc("pelita_directory")
          .range(all.length, all.length + 99)
          .throwOnError();
        all = all.concat(data);
        if (data.length < 100) break;
      }
      if (request.current === n) {
        setRows(all);
        reload((v) => v + 1);
      }
    } catch (e) {
      setError(e.message);
      setRows(null);
    } finally {
      if (request.current === n) setBusy(false);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  function go(target, role = "") {
    select("");
    search("");
    filterBy(role);
    setPage(target);
    setError("");
    window.scrollTo(0, 0);
    refresh();
  }
  async function disconnect(student) {
    if (!window.confirm("Akhiri bimbingan " + student.email + "?")) return;
    try {
      await unlink(student.person, profile.id);
      go("students");
    } catch (e) {
      setError(e.message);
    }
  }
  async function download() {
    setBusy(true);
    setError("");
    try {
      const { recap } = await import("./report");
      await recap(students);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const all = rows || [];
  const students = all.filter((p) => p.role === "pemagang");
  const current = students.find((s) => s.person === selected);
  const mentors = all.filter((p) => p.role === "pembimbing" && p.is_active);
  const pending = students.reduce((n, s) => n + s.waiting, 0);
  const priority = students
    .filter((s) => s.waiting)
    .sort((a, b) => b.waiting - a.waiting);
  const directory = page === "users";
  const list = (directory ? all : students).filter(
    (p) =>
      (!filter || filter === p.role) &&
      [p.email, p.nama, p.instansi, p.divisi]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  function renderRow(p) {
    const locked =
      p.role === "super_admin" || (!superUser && p.role === "admin");
    return (
      <button
        className="entry staffRow"
        key={p.person}
        disabled={directory && locked}
        onClick={() => {
          if (directory) setModal(p);
          else {
            setPage("students");
            select(p.person);
            window.scrollTo(0, 0);
          }
        }}
      >
        <span className="avatar">{name(p).slice(0, 1).toUpperCase()}</span>
        <span className="summary">
          <strong>{name(p)}</strong>
          <small>
            {directory
              ? p.nama
                ? p.email
                : p.verified
                  ? "Email terverifikasi"
                  : "Belum verifikasi"
              : [
                  p.divisi || "Belum ada divisi",
                  p.present ? "Hadir hari ini" : p.days + " hari hadir",
                ].join(" · ")}
          </small>
        </span>
        <span
          className={
            "badge " +
            (!p.is_active
              ? "revision"
              : directory || !p.waiting
                ? "approved"
                : "")
          }
        >
          {!p.is_active
            ? "Nonaktif"
            : directory
              ? roles[p.role]
              : p.waiting
                ? p.waiting + " menunggu"
                : p.logs + " logbook"}
        </span>
        {!(directory && locked) && <ChevronRight />}
      </button>
    );
  }
  return (
    <>
      <aside>
        <Brand />
        <nav>
          {Object.entries(pages).map(([id, [title, Icon]]) => (
            <button
              key={id}
              aria-current={id === page ? "page" : undefined}
              onClick={() => go(id)}
            >
              <Icon />
              {title}
            </button>
          ))}
        </nav>
        <div className="asideFoot">
          {roles[profile.role]}
          <br />
          PELITA
        </div>
      </aside>
      <main className="shell staff">
        <header>
          <Brand />
          <span className="kicker">Buku saku magang</span>
          <button className="account" onClick={() => setModal("account")}>
            <UserRound />
            {roles[profile.role]}
            <ChevronRight />
          </button>
        </header>
        <div className="intro">
          <h1>
            {page === "home"
              ? "Dashboard " + (admin ? "admin" : "pembimbing")
              : pages[page][0]}
          </h1>
          <button
            className="account"
            aria-label="Segarkan data"
            disabled={busy}
            onClick={refresh}
          >
            <RefreshCw />
            Segarkan
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {!rows && !error && <p>Memuat dashboard…</p>}
        {rows && (
          <div className="staffContent">
            {page === "home" && (
              <>
                <section className="staffBanner">
                  <span>
                    {format(dayOf(new Date()), {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                  </span>
                  <h2>
                    {pending
                      ? pending + " logbook menunggu tinjauan"
                      : "Belum ada logbook tertunda"}
                  </h2>
                  <p>
                    {students.filter((p) => p.present).length} pemagang sudah
                    hadir hari ini.
                  </p>
                  <button
                    className="primary"
                    onClick={() => go(admin ? "users" : "students")}
                  >
                    {admin ? "Kelola pengguna" : "Lihat pemagang"}
                    <ChevronRight />
                  </button>
                </section>
                <div className="stats">
                  {[
                    [UsersRound, students.length, "Pemagang", "students"],
                    ...(admin
                      ? [
                          [
                            ShieldCheck,
                            mentors.length,
                            "Pembimbing aktif",
                            "users",
                            "pembimbing",
                          ],
                        ]
                      : [
                          [
                            Clock3,
                            students.filter((s) => s.present).length,
                            "Hadir hari ini",
                            "students",
                          ],
                        ]),
                    [
                      NotebookPen,
                      students.reduce((n, s) => n + s.logs, 0),
                      "Total logbook",
                      "students",
                    ],
                  ].map(([Icon, count, title, target, role]) => (
                    <button key={title} onClick={() => go(target, role)}>
                      <Icon />
                      <b>{count}</b>
                      {title}
                    </button>
                  ))}
                </div>
                <section className="card">
                  <div className="heading">
                    <h2>
                      {priority.length
                        ? "Menunggu tinjauan"
                        : "Daftar pemagang"}
                    </h2>
                    <button onClick={() => go("students")}>Lihat semua</button>
                  </div>
                  {(priority.length ? priority : students)
                    .slice(0, 5)
                    .map(renderRow)}
                  {!students.length && (
                    <p>
                      {admin
                        ? "Akun baru otomatis muncul sebagai pemagang."
                        : "Belum ada pemagang. Bagikan kode undangan atau minta admin mengatur penempatan."}
                    </p>
                  )}
                </section>
              </>
            )}
            {page === "office" && admin && <Office />}
            {page === "invite" && !admin && <Invitation email={email} />}
            {(page === "students" || directory) && !current && (
              <section className="card">
                <div className="heading">
                  <h2>{directory ? "Kelola pengguna" : "Daftar pemagang"}</h2>
                  {!directory && (
                    <button
                      className="account"
                      disabled={busy || !students.length}
                      onClick={download}
                    >
                      <FileDown />
                      Rekap PDF
                    </button>
                  )}
                </div>
                {directory && (
                  <p>
                    Pilih akun untuk mengatur peran, status, penempatan, dan
                    pembimbing.
                  </p>
                )}
                <div className="filters">
                  <label>
                    <Search />
                    <input
                      type="search"
                      placeholder="Cari nama, email, atau divisi"
                      aria-label="Cari pengguna"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                  {directory && (
                    <select
                      value={filter}
                      aria-label="Filter peran"
                      onChange={(e) => filterBy(e.target.value)}
                    >
                      <option value="">Semua peran</option>
                      {Object.entries(roles).map(([id, title]) => (
                        <option key={id} value={id}>
                          {title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                {list.map(renderRow)}
                {!list.length && <p>Belum ada akun yang sesuai.</p>}
              </section>
            )}
            {page === "students" && current && (
              <>
                <button className="back" onClick={() => select("")}>
                  <ArrowLeft />
                  Semua pemagang
                </button>
                <section className="card identity">
                  <h2>{name(current)}</h2>
                  {current.nama && <p>{current.email}</p>}
                  <p>{current.instansi}</p>
                  <Placement profile={current} />
                  {admin && (
                    <>
                      <p>
                        Pembimbing ·{" "}
                        {mentors.find((m) => m.person === current.supervisor)
                          ?.email || "Belum ditetapkan"}
                      </p>
                      <button className="add" onClick={() => setModal(current)}>
                        Atur penempatan
                      </button>
                    </>
                  )}
                </section>
                <Student
                  key={current.person + revision}
                  student={current}
                  disconnect={admin ? null : disconnect}
                  afterReview={refresh}
                />
              </>
            )}
          </div>
        )}
      </main>
      {modal === "account" ? (
        <Account
          {...{ email, profile, setProfile }}
          close={() => setModal(null)}
        />
      ) : (
        modal && (
          <Manager
            target={modal}
            {...{ mentors, superUser, refresh }}
            close={() => setModal(null)}
          />
        )
      )}
    </>
  );
}
