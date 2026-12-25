import React, { useEffect, useRef, useState } from "react";
import { X, Clock3, FileDown, MapPin } from "lucide-react";
import { clock, format, labels, dayOf } from "./data";
export const shortDate = (day) =>
  format(day, { day: "numeric", month: "short", year: "numeric" });
export function Modal({ children, close, busy }) {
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

export function Badge({ entry }) {
  return (
    <span className={"badge " + entry.status}>{labels[entry.status]}</span>
  );
}

export function ReadLog({ entry }) {
  return (
    <>
      <h2 id="modal-title">{entry.title}</h2>
      <Badge entry={entry} />
      <p>{shortDate(entry.day)}</p>
      <p className="details">{entry.details}</p>
      {entry.photo && (
        <div className="photo">
          <img alt="Dokumentasi kegiatan" src={entry.photo} />
        </div>
      )}
      {entry.feedback && <p className="feedback">{entry.feedback}</p>}
      {entry.reviewed_at && (
        <p>
          Ditinjau pada {shortDate(entry.reviewed_at)} ·{" "}
          {clock(entry.reviewed_at)} WIB
        </p>
      )}
    </>
  );
}

function Coordinates({ gps }) {
  if (!gps) return <>Lokasi tidak tercatat</>;
  return (
    <>
      {gps.lat.toFixed(5)}, {gps.lng.toFixed(5)} · ±{gps.accuracy} m
    </>
  );
}
export function History({ attendance }) {
  const [selected, select] = useState(null);
  return (
    <section className="card history">
      <h2>
        <Clock3 />
        Riwayat presensi
      </h2>
      {!attendance.length ? (
        <p>Belum ada presensi.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Tanggal</th>
              <th>Masuk</th>
              <th>Pulang</th>
              <th>GPS</th>
            </tr>
          </thead>
          <tbody>
            {attendance.map((a) => (
              <tr key={a.day}>
                <td>{shortDate(a.day)}</td>
                <td>
                  {clock(a.arrived)}
                  {a.late && <small className="timing">Terlambat</small>}
                </td>
                <td>
                  {clock(a.departed)}
                  {a.early && <small className="timing">Pulang awal</small>}
                </td>
                <td>
                  {a.arrival_gps || a.departure_gps ? (
                    <button
                      className="icon"
                      aria-label={"Lokasi " + shortDate(a.day)}
                      onClick={() => select(a)}
                    >
                      <MapPin />
                    </button>
                  ) : (
                    "–"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {selected && (
        <Modal close={() => select(null)}>
          <h2 id="modal-title">Lokasi presensi</h2>
          <p>{shortDate(selected.day)}</p>
          <strong>Masuk · {clock(selected.arrived)} WIB</strong>
          <p>
            <Coordinates gps={selected.arrival_gps} />
          </p>
          {selected.departed && (
            <>
              <strong>Pulang · {clock(selected.departed)} WIB</strong>
              <p>
                <Coordinates gps={selected.departure_gps} />
              </p>
            </>
          )}
        </Modal>
      )}
    </section>
  );
}

export function ExportButton({ email, data }) {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const today = dayOf(new Date());
  const from = [
    ...data.entries.filter((e) => e.kind === "log"),
    ...data.attendance,
  ].reduce((d, e) => (e.day < d ? e.day : d), today);
  async function download(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.target));
    if (values.to < values.from)
      return setError("Tanggal akhir harus sama atau setelah tanggal awal.");
    setError("");
    setBusy(true);
    try {
      const { report } = await import("./report");
      await report({ ...data, email, ...values });
      setShow(false);
    } catch (e) {
      setError(e.message || "PDF gagal dibuat. Coba lagi tanpa foto.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="account export"
        aria-label="Ekspor PDF"
        onClick={() => {
          setShow(true);
          setError("");
        }}
      >
        <FileDown />
        PDF
      </button>
      {show && (
        <Modal close={() => setShow(false)} busy={busy}>
          <h2 id="modal-title">Ekspor laporan PDF</h2>
          <p>{email || "Mode lokal"}</p>
          <p>
            Logbook, hasil tinjauan, dan presensi. Koordinat GPS tidak
            dicantumkan.
          </p>
          <form onSubmit={download}>
            <fieldset disabled={busy}>
              <div className="dates">
                <label>
                  Mulai
                  <input type="date" name="from" defaultValue={from} required />
                </label>
                <label>
                  Sampai
                  <input type="date" name="to" defaultValue={today} required />
                </label>
              </div>
              <label className="consent">
                <input type="checkbox" name="photos" />
                Sertakan foto kegiatan
              </label>
              {error && <p role="alert">{error}</p>}
              <button className="primary">
                <FileDown />
                {busy ? "Menyiapkan…" : "Unduh PDF"}
              </button>
            </fieldset>
          </form>
        </Modal>
      )}
    </>
  );
}
