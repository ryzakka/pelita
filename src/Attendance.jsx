import React, { useEffect, useRef, useState } from "react";
import {
  MapPin,
  Camera,
  RefreshCw,
  Check,
  LogIn,
  LogOut,
  LocateFixed,
} from "lucide-react";
import { Modal } from "./components";
import {
  cloud,
  absent,
  clock,
  record,
  locate,
  modes,
  nearestSite,
  officeSettings,
  format,
} from "./data";
import { OfficeMap } from "./MapLoader";
import "./attendance.css";

function Selfie({ photo, setPhoto, required }) {
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const video = useRef(null);
  useEffect(() => {
    if (!live) return;
    let stream,
      closed = false;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 720 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (closed) {
          stop();
          return;
        }
        video.current.srcObject = stream;
        await video.current.play();
      } catch {
        if (closed) return;
        setLive(false);
        setError(
          "Kamera tidak dapat dibuka. Izinkan kamera, tutup aplikasi kamera lain, lalu coba lagi.",
        );
      }
    }
    start();
    function hide() {
      if (document.hidden) setLive(false);
    }
    document.addEventListener("visibilitychange", hide);
    return () => {
      closed = true;
      stop();
      document.removeEventListener("visibilitychange", hide);
    };
  }, [live]);
  function capture() {
    const v = video.current;
    if (v.readyState < 2) return;
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    canvas.getContext("2d").drawImage(v, 0, 0, canvas.width, canvas.height);
    setPhoto(canvas.toDataURL("image/jpeg", 0.76));
    setLive(false);
  }
  return (
    <div className="camera">
      <strong>Selfie {required ? "(wajib)" : "(opsional)"}</strong>
      {live ? (
        <>
          <video
            muted
            playsInline
            autoPlay
            ref={video}
            onLoadedData={() => setReady(true)}
          />
          <div className="actions">
            <button onClick={() => setLive(false)}>Tutup kamera</button>
            <button className="primary" disabled={!ready} onClick={capture}>
              <Camera />
              Ambil foto
            </button>
          </div>
        </>
      ) : (
        <>
          {photo && <img src={photo} alt="Pratinjau selfie" />}
          <button
            className="add"
            onClick={() => {
              setReady(false);
              setLive(true);
              setError("");
            }}
          >
            {photo ? <RefreshCw /> : <Camera />}
            {photo ? "Foto ulang" : "Buka kamera"}
          </button>
          {photo && !required && (
            <button onClick={() => setPhoto(null)}>Hapus selfie</button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

const noSites = [];
function Position({ office, mode }) {
  const [point, setPoint] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sites = mode === "office" ? office.sites : noSites;
  const match = nearestSite(point, sites);
  async function check() {
    setBusy(true);
    setError("");
    try {
      setPoint(await locate());
    } catch (e) {
      setError(e.message);
      setPoint(null);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="position">
      <button className="add" disabled={busy} onClick={check}>
        <LocateFixed />
        {busy
          ? "Mencari lokasi…"
          : point
            ? "Perbarui posisi"
            : "Cek posisi saya"}
      </button>
      {error && <p role="alert">{error}</p>}
      {point && (
        <>
          <OfficeMap sites={sites} selected={match?.index} position={point} />
          <p>
            Titik biru menunjukkan posisi kamu · Akurasi ±{point.accuracy} m
          </p>
          {match && (
            <div className={"proximity " + (match.inside ? "inside" : "")}>
              <MapPin />
              <span>
                <strong>
                  {match.name} · {Math.round(match.meters)} m
                </strong>
                <br />
                {match.inside ? "Di dalam" : "Di luar"} radius {match.radius_m}{" "}
                m{!office.enforce_radius ? " (tidak dibatasi)" : ""}
              </span>
            </div>
          )}
        </>
      )}
      <p>
        Saat konfirmasi, lokasi diambil ulang dan disimpan.{" "}
        {office.enforce_radius && mode === "office"
          ? "Kamu harus berada di salah satu radius kantor."
          : ""}
      </p>
    </div>
  );
}

export function Presence({ today, now, attendance, open, busy, office }) {
  const row = attendance.find((a) => a.day === today);
  const off =
    office && !office.weekdays.includes(new Date(today).getUTCDay() || 7);
  const leave = absent(row?.mode);
  return (
    <>
      <section className="hero">
        <div className="heroLabel">
          <span className="dot" />
          Presensi hari ini{row?.mode && " · " + modes[row.mode]}
        </div>
        <div className="time">
          {clock(now)} <span>WIB</span>
        </div>
        {leave ? (
          <div className="times">
            Dilaporkan pukul {clock(row.recorded_at)} WIB
          </div>
        ) : (
          <div className="times">
            Masuk <b>{clock(row?.arrived)}</b>
            <i /> Pulang <b>{clock(row?.departed)}</b>
          </div>
        )}
        {leave || row?.departed ? (
          <div className="done">
            <Check />
            {leave ? modes[row.mode] + " tercatat" : "Presensi selesai"}
          </div>
        ) : off && !row ? (
          <div className="done">Hari libur</div>
        ) : (
          <button
            className="primary"
            disabled={busy || !office}
            onClick={() =>
              open({ checkOut: !!row, day: today, mode: row?.mode || "office" })
            }
          >
            {row ? <LogOut /> : <LogIn />}Presensi {row ? "pulang" : "masuk"}
          </button>
        )}
      </section>
      {office && (
        <p className="officeNote">
          {office.opens &&
            "Jam kerja " +
              office.opens.slice(0, 5) +
              "–" +
              office.closes.slice(0, 5) +
              " WIB · Toleransi " +
              office.grace +
              " menit. "}
          {office.enforce_radius &&
            "Radius aktif di " + office.sites.length + " lokasi. "}
          {!row && !off && "Pilih jenis kehadiran melalui Presensi masuk."}
        </p>
      )}
    </>
  );
}
export function ClockDialog({ modal, close, busy, error, run, today }) {
  const [office, setOffice] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [mode, setMode] = useState(modal.mode);
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState(null);
  const [warning, setWarning] = useState("");
  const leave = absent(mode);
  const needNote = mode !== "office" && !modal.checkOut;
  useEffect(() => {
    officeSettings()
      .then(setOffice)
      .catch((e) => setLoadError(e.message));
  }, []);
  function confirm() {
    if (needNote && !note.trim()) return setWarning("Lengkapi keterangan.");
    if (!leave && office.require_selfie && !photo)
      return setWarning("Ambil selfie terlebih dahulu.");
    setWarning("");
    run(
      () => record(modal.checkOut, modal.day, mode, note, leave ? null : photo),
      "Presensi tercatat",
    );
  }
  return (
    <Modal close={close} busy={busy}>
      <h2 id="modal-title">Presensi {modal.checkOut ? "pulang" : "masuk"}</h2>
      <p>
        {format(today, {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        })}{" "}
        · WIB
      </p>
      {!office ? (
        <p>{loadError || "Memuat aturan presensi…"}</p>
      ) : (
        <fieldset disabled={busy} className="attendance">
          {modal.checkOut ? (
            <strong>{modes[mode]}</strong>
          ) : (
            <label>
              Jenis kehadiran
              <select
                aria-label="Jenis kehadiran"
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value);
                  setNote("");
                  setPhoto(null);
                  setWarning("");
                }}
              >
                {Object.entries(modes)
                  .filter(([k]) =>
                    k === "wfh"
                      ? office.allow_wfh
                      : k === "field"
                        ? office.allow_field
                        : true,
                  )
                  .map(([k, name]) => (
                    <option key={k} value={k}>
                      {name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {needNote && (
            <label>
              Keterangan
              <textarea
                rows="2"
                required
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  leave
                    ? "Alasan singkat, tanpa rincian medis"
                    : "Tugas atau kegiatan hari ini"
                }
              />
            </label>
          )}
          <p>
            {leave
              ? "Tercatat sebagai tidak hadir untuk hari ini. Tidak perlu lokasi, selfie, atau presensi pulang."
              : mode === "wfh"
                ? "WFH tidak menyimpan lokasi rumah."
                : mode === "field"
                  ? "Dinas luar tidak dibatasi radius kantor."
                  : ""}
            {cloud
              ? " Admin dan pembimbing terhubung dapat melihat data presensi yang kamu kirim."
              : " Data hanya tersimpan di perangkat ini."}
          </p>
          {!leave && (
            <Selfie
              key={mode}
              photo={photo}
              setPhoto={setPhoto}
              required={office.require_selfie}
            />
          )}
          {(mode === "office" || mode === "field") && (
            <Position key={"gps" + mode} mode={mode} office={office} />
          )}
          {(warning || error) && <p role="alert">{warning || error}</p>}
          <div className="actions">
            <button onClick={close}>Batal</button>
            <button
              className="primary"
              disabled={busy || modal.day !== today}
              onClick={confirm}
            >
              {busy ? "Memproses…" : "Konfirmasi"}
            </button>
          </div>
        </fieldset>
      )}
    </Modal>
  );
}
