import React, { useEffect, useState } from "react";
import { cloud } from "./data";
import { Modal, shortDate } from "./components";
import { LogOut, UserRound } from "lucide-react";

export const roles = {
  super_admin: "Super admin",
  admin: "Admin",
  pembimbing: "Pembimbing",
  pemagang: "Pemagang",
};

export function Logout() {
  const [error, setError] = useState("");
  return (
    <>
      <button
        className="danger"
        onClick={async () => {
          const { error } = await cloud.auth.signOut({ scope: "local" });
          if (error) setError(error.message);
        }}
      >
        <LogOut />
        Keluar
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export function Gate({ user, children }) {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true,
      sequence = 0;
    async function refresh() {
      if (document.hidden) return;
      const request = ++sequence;
      const { data, error } = await cloud
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();
      if (alive && request === sequence) {
        setError(
          error
            ? "Profil belum dapat dimuat. Periksa koneksi lalu coba lagi."
            : "",
        );
        setProfile(data);
      }
    }
    refresh();
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [user.id]);
  if (!profile && !error)
    return (
      <main className="login">
        <p>Memuat profil…</p>
      </main>
    );
  if (error || !profile.is_active)
    return (
      <main className="login">
        <section className="card connection">
          <h2>{error ? "Gagal memuat profil" : "Akun dinonaktifkan"}</h2>
          <p>
            {error || "Hubungi admin PELITA untuk mengaktifkan kembali akunmu."}
          </p>
          <button className="add" onClick={() => location.reload()}>
            Muat ulang
          </button>
          <Logout />
        </section>
      </main>
    );
  return children(profile, setProfile);
}

export function ProfileFields({ profile }) {
  return (
    <>
      <label>
        Nama lengkap
        <input name="full_name" maxLength={100} defaultValue={profile.nama} />
      </label>
      <label>
        Instansi / kampus
        <input
          name="institution"
          maxLength={120}
          defaultValue={profile.instansi}
        />
      </label>
    </>
  );
}

export function Placement({ profile }) {
  return (
    <p>
      {[
        profile.divisi,
        profile.mulai || profile.selesai
          ? [
              profile.mulai ? shortDate(profile.mulai) : "…",
              profile.selesai ? shortDate(profile.selesai) : "…",
            ].join(" – ")
          : null,
      ]
        .filter(Boolean)
        .join(" · ") || "Penempatan belum diatur"}
    </p>
  );
}

export function Account({ email, profile, setProfile, close }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(e) {
    e.preventDefault();
    const input = new FormData(e.target);
    setBusy(true);
    const { data, error } = await cloud
      .from("profiles")
      .update({
        nama: input.get("full_name").trim(),
        instansi: input.get("institution").trim(),
      })
      .eq("id", profile.id)
      .select()
      .single();
    setBusy(false);
    if (error) return setError(error.message);
    setProfile(data);
    close();
  }
  return (
    <Modal close={close} busy={busy}>
      <h2 id="modal-title">
        <UserRound />
        Profil saya
      </h2>
      <strong>{roles[profile.role]}</strong>
      <p>{email}</p>
      {profile.role === "pemagang" && <Placement profile={profile} />}
      <form onSubmit={save}>
        <ProfileFields profile={profile} />
        <button disabled={busy} className="primary">
          Simpan profil
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <Logout />
    </Modal>
  );
}
