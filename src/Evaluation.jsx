import React, { useEffect, useState } from "react";
import { cloud, rpc } from "./data";
import { shortDate } from "./components";
import { ClipboardCheck } from "lucide-react";

export default function Evaluation({ id, editable = false }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  async function read() {
    const { data } = await cloud
      .from("pelita_evaluations")
      .select("*")
      .eq("student", id)
      .order("updated_at", { ascending: false })
      .throwOnError();
    setItems(data);
  }
  useEffect(() => {
    read().catch((e) => setError(e.message));
  }, [id]);
  async function submit(e) {
    e.preventDefault();
    const form = new FormData(e.target);
    setBusy(true);
    setError("");
    try {
      await rpc("pelita_evaluate", {
        person: id,
        grade: Number(form.get("score")),
        comments: form.get("notes").trim(),
      });
      await read();
      setSaved(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card connection">
      <h2>
        <ClipboardCheck />
        Penilaian dan evaluasi
      </h2>
      {editable && items ? (
        <form onSubmit={submit} onChange={() => setSaved(false)}>
          <label>
            Nilai (0–100)
            <input
              name="score"
              type="number"
              min="0"
              max="100"
              required
              defaultValue={items[0]?.score}
            />
          </label>
          <label>
            Evaluasi pembimbing
            <textarea
              name="notes"
              maxLength={2000}
              rows={4}
              required
              defaultValue={items[0]?.notes}
            />
          </label>
          <p>
            Nilai dan catatan ini terlihat oleh pemagang dan admin. Menyimpan
            akan memperbarui evaluasi kamu.
          </p>
          <button className="primary" disabled={busy}>
            Simpan evaluasi
          </button>
          {saved && <p role="status">Evaluasi tersimpan</p>}
        </form>
      ) : items?.length ? (
        items.map((item) => (
          <div key={item.mentor}>
            <strong>
              {item.score}/100 · {shortDate(item.updated_at)}
            </strong>
            <p className="details">{item.notes}</p>
          </div>
        ))
      ) : (
        <p>{items ? "Belum ada evaluasi." : "Memuat evaluasi…"}</p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
