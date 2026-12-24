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

async function readAll(table, columns, order) {
  const records = [];
  for (;;) {
    const { data } = await cloud
      .from(table)
      .select(columns)
      .order(order, { ascending: false })
      .range(records.length, records.length + 99)
      .throwOnError();
    records.push(...data);
    if (data.length < 100) return records;
  }
}

export async function load() {
  if (!cloud) return (await get(localKey)) ?? empty;
  const [entries, attendance] = await Promise.all([
    readAll(
      "pelita_entries",
      "id,kind,day,title,details,start_time,created_at",
      "id",
    ),
    readAll("pelita_attendance", "day,arrived,departed", "day"),
  ]);
  return { entries, attendance };
}
export async function fullEntry(entry) {
  if (!cloud || entry.kind !== "log") return entry;
  const { data } = await cloud
    .from("pelita_entries")
    .select("photo")
    .eq("id", entry.id)
    .single()
    .throwOnError();
  return { ...entry, ...data };
}
export async function saveEntry(entry) {
  const row = { ...entry, id: entry.id || crypto.randomUUID() };
  if (cloud) {
    const table = cloud.from("pelita_entries");
    const query = entry.id
      ? table.update(row).eq("id", row.id)
      : table.insert(row);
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
export async function record(checkOut) {
  if (cloud)
    return cloud.rpc("pelita_clock", { check_out: checkOut }).throwOnError();
  const stamp = new Date().toISOString();
  const day = dayOf(stamp);
  await update(localKey, (state = empty) => {
    const current = state.attendance.find((a) => a.day === day);
    if (current?.departed || !!current !== checkOut) return state;
    const row = checkOut
      ? { ...current, departed: stamp }
      : { day, arrived: stamp };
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
