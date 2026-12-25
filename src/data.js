import { get, update } from "idb-keyval";
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const cloud = url && key ? createClient(url, key) : null;
const localKey = "pelita-v1";
const empty = { entries: [], attendance: [] };
const zone = "Asia/Jakarta";
export const format = (date, options) =>
  new Date(date).toLocaleString("id-ID", { timeZone: zone, ...options });
export const dayOf = (date) =>
  new Date(date).toLocaleDateString("sv-SE", { timeZone: zone });
export const clock = (date) =>
  date
    ? format(date, {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).replace(".", ":")
    : "–:–";
export function shift(day, offset) {
  const d = new Date(day);
  d.setUTCDate(d.getUTCDate() + offset);
  return dayOf(d);
}

async function readAll(owner, table, columns, order) {
  const records = [];
  for (;;) {
    const { data } = await cloud
      .from(table)
      .select(columns)
      .eq("owner", owner)
      .order(order, { ascending: false })
      .range(records.length, records.length + 99)
      .throwOnError();
    records.push(...data);
    if (data.length < 100) return records;
  }
}

export async function load(owner) {
  if (!cloud) return (await get(localKey)) ?? empty;
  const [entries, attendance] = await Promise.all([
    readAll(
      owner,
      "pelita_entries",
      "id,kind,day,title,details,start_time,created_at,status,feedback,reviewed_at,version",
      "id",
    ),
    readAll(
      owner,
      "pelita_attendance",
      "day,arrived,departed,arrival_gps,departure_gps,late,early",
      "day",
    ),
  ]);
  return { entries, attendance };
}
export async function fullEntry(entry) {
  if (!cloud || entry.kind !== "log") return entry;
  const { data } = await cloud
    .from("pelita_entries")
    .select("photo")
    .eq("version", entry.version)
    .eq("id", entry.id)
    .single()
    .throwOnError();
  return { ...entry, ...data };
}
export async function saveEntry(entry) {
  const row = { ...entry, id: entry.id || crypto.randomUUID() };
  if (cloud) {
    const table = cloud.from("pelita_entries");
    const { day, title, details, photo, start_time } = row;
    const fields = { day, title, details, photo, start_time };
    const query = entry.id
      ? table.update(fields).eq("id", row.id).eq("version", entry.version)
      : table.insert({ ...fields, kind: row.kind, id: row.id });
    await query.select("id").single().throwOnError();
  } else {
    await update(localKey, (state = empty) => ({
      ...state,
      entries: [
        { created_at: new Date().toISOString(), ...row },
        ...state.entries.filter((e) => e.id !== row.id),
      ],
    }));
  }
}
export async function removeEntry(id) {
  if (cloud)
    await cloud
      .from("pelita_entries")
      .delete()
      .eq("id", id)
      .select("id")
      .single()
      .throwOnError();
  else
    await update(localKey, (state) => ({
      ...state,
      entries: state.entries.filter((e) => e.id !== id),
    }));
}
export function locate() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation)
      return reject(
        Error(
          "Perangkat ini tidak mendukung lokasi. Gunakan HTTPS dan aktifkan GPS.",
        ),
      );
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        resolve({
          lat: Number(coords.latitude.toFixed(5)),
          lng: Number(coords.longitude.toFixed(5)),
          accuracy: Math.ceil(coords.accuracy),
        });
      },
      (err) =>
        reject(
          Error(
            err.code === 1
              ? "Izin lokasi ditolak. Izinkan lokasi untuk situs ini lalu coba lagi."
              : "Lokasi belum tersedia. Aktifkan GPS dan coba lagi.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  });
}
export async function record(checkOut, dayExpected) {
  const position = await locate();
  if (dayOf(new Date()) !== dayExpected)
    throw Error("Hari sudah berganti. Buka ulang presensi.");
  if (cloud)
    return cloud
      .rpc("pelita_clock", { check_out: checkOut, ...position })
      .throwOnError();
  const stamp = new Date().toISOString();
  const day = dayOf(stamp);
  await update(localKey, (state = empty) => {
    const current = state.attendance.find((a) => a.day === day);
    if (current?.departed || !!current !== checkOut) return state;
    const row = checkOut
      ? { ...current, departed: stamp, departure_gps: position }
      : { day, arrived: stamp, arrival_gps: position };
    return {
      ...state,
      attendance: [row, ...state.attendance.filter((a) => a.day !== day)],
    };
  });
}

export async function compress(file) {
  if (file.size > 15 * 1024 ** 2) throw Error("Pilih foto maksimal 15 MB.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const result = canvas.toDataURL("image/jpeg", 0.78);
  if (result.length > 1500000)
    throw Error("Foto terlalu besar. Pilih foto lain.");
  return result;
}

export const labels = {
  pending: "Menunggu",
  approved: "Disetujui",
  revision: "Perlu revisi",
};
export async function rpc(name, args) {
  const { data } = await cloud.rpc(name, args).throwOnError();
  return data;
}
export async function unlink(student, mentor) {
  await cloud
    .from("pelita_links")
    .delete()
    .eq("student", student)
    .eq("mentor", mentor)
    .select("student")
    .single()
    .throwOnError();
}
