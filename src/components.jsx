import React, { useEffect, useRef, useState } from "react";
import { X, Clock3, FileDown, MapPin } from "lucide-react";
import { clock, format, labels, dayOf, photosFor, modes, absent } from "./data";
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
      {gps.office && (
        <>
          <strong>
            {gps.office} · {gps.distance} m
          </strong>
          <br />
        </>
      )}
      {gps.lat.toFixed(5)}, {gps.lng.toFixed(5)} · ±{gps.accuracy} m
    </>
  );
}
function AttendanceDetail({ row, close }) {
  const [photos, setPhotos] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!absent(row.mode))
      photosFor(row)
        .then(setPhotos)
        .catch((e) => setError(e.message));
  }, [row]);
  return (
    <Modal close={close}>
      <h2 id="modal-title">
        {modes[row.mode] || "Kantor"} · {shortDate(row.day)}
      </h2>
      {row.reason && <p className="details">{row.reason}</p>}
      {absent(row.mode) ? (
        <p>Dilaporkan pukul {clock(row.recorded_at)} WIB</p>
      ) : (
        [
          ["arrived", "arrival", "Masuk"],
          ["departed", "departure", "Pulang"],
        ].map(
          ([key, prefix, title]) =>
            row[key] && (
              <div className="attendanceDetail" key={key}>
                <strong>
                  {title} · {clock(row[key])} WIB
                </strong>
                {row.mode !== "wfh" && (
                  <p>
                    <Coordinates gps={row[prefix + "_gps"]} />
                  </p>
                )}
                {photos?.[prefix + "_selfie"] && (
                  <img
                    alt={"Selfie " + title}
                    src={photos[prefix + "_selfie"]}
                  />
                )}
              </div>
            ),
        )
      )}
      {error && <p role="alert">{error}</p>}
    </Modal>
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
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {attendance.map((a) => (
              <tr key={a.day}>
                <td>
                  {shortDate(a.day)}
                  <small className="modeTag">{modes[a.mode] || "Kantor"}</small>
                </td>
                <td>
                  {clock(a.arrived)}
                  {a.late && <small className="timing">Terlambat</small>}
                </td>
                <td>
                  {clock(a.departed)}
                  {a.early && <small className="timing">Pulang awal</small>}
                </td>
                <td>
                  <button
                    className="icon"
                    aria-label={
                      (a.arrival_gps ? "Lokasi " : "Detail ") + shortDate(a.day)
                    }
                    onClick={() => select(a)}
                  >
                    {a.arrival_gps ? <MapPin /> : <Clock3 />}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {selected && (
        <AttendanceDetail row={selected} close={() => select(null)} />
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
