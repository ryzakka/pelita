import React, { useEffect, useState } from "react";
import { MapPin, Plus, Trash2, CalendarDays, ScanFace } from "lucide-react";
import { cloud, locate, officeSettings } from "./data";
import { OfficeMap } from "./MapLoader";

const days = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const presets = [
  ["Sen–Jum", 5],
  ["Sen–Sab", 6],
  ["Setiap hari", 7],
];
export default function Office() {
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [index, setIndex] = useState(0);
  useEffect(() => {
    officeSettings()
      .then(setForm)
      .catch((e) => setError(e.message));
  }, []);
  if (!form) return <p>{error || "Memuat pengaturan…"}</p>;
  const { sites, weekdays } = form;
  const site = sites[index];
  function patch(changes) {
    setSaved(false);
    setError("");
    setForm((old) => ({ ...old, ...changes }));
  }
  function edit(changes) {
    patch({
      sites: sites.map((s, i) => (i === index ? { ...s, ...changes } : s)),
    });
  }
  function add() {
    setIndex(sites.length);
    patch({
      sites: [
        ...sites,
        {
          name: "Kantor " + (sites.length + 1),
          lat: "",
          lng: "",
          radius_m: 100,
        },
      ],
    });
  }
  function remove() {
    if (
      !window.confirm(
        "Hapus titik ini dari daftar? Perubahan berlaku setelah disimpan.",
      )
    )
      return;
    setIndex(0);
    patch({
      sites: sites.filter((_, i) => i !== index),
      enforce_radius: sites.length > 1 && form.enforce_radius,
    });
  }
  function position({ lat, lng }) {
    if (busy) return;
    edit({ lat: +lat.toFixed(5), lng: +lng.toFixed(5) });
  }
  async function locateMe() {
    setBusy(true);
    try {
      position(await locate());
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(event) {
    event.preventDefault();
    if (!weekdays.length) return setError("Pilih minimal satu hari kerja.");
    if (
      !!form.opens !== !!form.closes ||
      (form.opens && form.opens >= form.closes)
    )
      return setError(
        "Lengkapi kedua jam. Jam pulang harus setelah jam masuk.",
      );
    if (form.enforce_radius && !sites.length)
      return setError("Tambahkan lokasi kantor sebelum membatasi radius.");
    const locations = sites.map((s) => ({
      ...s,
      name: s.name.trim(),
      lat: +s.lat,
      lng: +s.lng,
      radius_m: +s.radius_m,
    }));
    const invalid = sites.findIndex(
      (s, i) =>
        !locations[i].name ||
        s.lat === "" ||
        s.lng === "" ||
        Math.abs(s.lat) > 90 ||
        Math.abs(s.lng) > 180 ||
        !Number.isInteger(+s.radius_m) ||
        s.radius_m < 1 ||
        s.radius_m > 100000,
    );
    if (invalid !== -1) {
      setIndex(invalid);
      return setError(
        "Lengkapi nama, titik, dan radius kantor " + (invalid + 1) + ".",
      );
    }
    if (!window.confirm("Terapkan aturan ini untuk semua pemagang?")) return;
    setBusy(true);
    setError("");
    try {
      const values = {
        ...form,
        sites: locations,
        opens: form.opens || null,
        closes: form.closes || null,
        grace: +form.grace,
      };
      await cloud
        .from("pelita_office")
        .update(values)
        .eq("singleton", true)
        .select("singleton")
        .single()
        .throwOnError();
      setForm(values);
      setSaved(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const toggle = (key, title) => (
    <label className="consent">
      <input
        type="checkbox"
        checked={form[key]}
        onChange={(e) => patch({ [key]: e.target.checked })}
      />
      {title}
    </label>
  );
  return (
    <form className="office" onSubmit={submit}>
      <fieldset disabled={busy}>
        <section className="card connection">
          <h2>
            <CalendarDays />
            Hari dan jam kerja
          </h2>
          <div className="presets">
            {presets.map(([name, n]) => (
              <button
                key={n}
                type="button"
                onClick={() =>
                  patch({ weekdays: days.slice(0, n).map((_, i) => i + 1) })
                }
              >
                {name}
              </button>
            ))}
          </div>
          <div className="workweek">
            {days.map((d, i) => {
              const enabled = weekdays.includes(i + 1);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={enabled}
                  onClick={() =>
                    patch({
                      weekdays: enabled
                        ? weekdays.filter((k) => k !== i + 1)
                        : [...weekdays, i + 1],
                    })
                  }
                >
                  {d}
                </button>
              );
            })}
          </div>
          <div className="dates">
            {["opens", "closes"].map((key, i) => (
              <label key={key}>
                {i ? "Jam pulang" : "Jam masuk"} (WIB)
                <input
                  type="time"
                  value={form[key]?.slice(0, 5) || ""}
                  onChange={(e) => patch({ [key]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <label>
            Toleransi terlambat (menit)
            <input
              type="number"
              required
              min={0}
              max={240}
              value={form.grace}
              onChange={(e) => patch({ grace: e.target.value })}
            />
          </label>
          <p>
            Hari berwarna hijau menerima presensi. Kosongkan kedua jam untuk
            menonaktifkan penanda terlambat dan pulang awal.
          </p>
        </section>
        <section className="card connection">
          <div className="heading">
            <h2>
              <MapPin />
              Lokasi kantor
            </h2>
            <button type="button" disabled={sites.length >= 50} onClick={add}>
              <Plus />
              Tambah lokasi
            </button>
          </div>
          {site ? (
            <>
              <label>
                Lokasi yang diedit
                <select
                  value={index}
                  onChange={(e) => setIndex(Number(e.target.value))}
                >
                  {sites.map((s, i) => (
                    <option key={i} value={i}>
                      {s.name || "Lokasi " + (i + 1)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Nama kantor
                <input
                  required
                  maxLength={80}
                  value={site.name}
                  onChange={(e) => edit({ name: e.target.value })}
                />
              </label>
              <button type="button" className="add" onClick={locateMe}>
                <MapPin />
                Gunakan lokasi saya
              </button>
              <OfficeMap sites={sites} selected={index} onMove={position} />
              <p>
                Ketuk peta atau geser pin hijau. Lingkaran menunjukkan batas
                radius setiap kantor.
              </p>
              <div className="dates">
                {["lat", "lng"].map((k, i) => (
                  <label key={k}>
                    {i ? "Bujur" : "Lintang"}
                    <input
                      required
                      type="number"
                      min={i ? -180 : -90}
                      max={i ? 180 : 90}
                      step="any"
                      value={site[k]}
                      onChange={(e) => edit({ [k]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
              <label>
                Radius (meter)
                <input
                  required
                  type="number"
                  min="1"
                  max="100000"
                  value={site.radius_m}
                  onChange={(e) => edit({ radius_m: e.target.value })}
                />
              </label>
              <button type="button" className="danger" onClick={remove}>
                <Trash2 />
                Hapus lokasi
              </button>
            </>
          ) : (
            <p>
              Belum ada lokasi. Tambahkan kantor untuk menampilkan peta dan
              mengatur radius.
            </p>
          )}
          {toggle("enforce_radius", "Batasi presensi kantor sesuai radius")}
          <p>
            Jika aktif, pemagang harus berada di dalam salah satu lingkaran saat
            masuk maupun pulang.
          </p>
        </section>
        <section className="card connection">
          <h2>
            <ScanFace />
            Bukti dan cara kerja
          </h2>
          {toggle("require_selfie", "Wajib selfie saat masuk dan pulang")}
          {toggle("allow_wfh", "Izinkan WFH tanpa GPS")}
          {toggle("allow_field", "Izinkan dinas luar dengan GPS")}
          <p>
            WFH dan dinas luar tidak dibatasi radius. Pemagang dapat memilih
            sendiri opsi yang aktif dengan keterangan. Izin dan sakit tidak
            memerlukan GPS atau selfie.
          </p>
          {error && <p role="alert">{error}</p>}
          {saved && <p role="status">Pengaturan tersimpan</p>}
          <button className="primary">
            {busy ? "Memproses…" : "Simpan pengaturan"}
          </button>
        </section>
      </fieldset>
    </form>
  );
}
