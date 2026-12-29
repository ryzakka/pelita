import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  GraduationCap,
  ShieldCheck,
} from "lucide-react";
import { cloud } from "./data";
import { Logout, roles } from "./Account";
import "./login.css";

const portals = {
  pemagang: {
    title: "Portal Pemagang",
    description: "Catat kegiatan, isi presensi, dan atur jadwal magang.",
    icon: GraduationCap,
    hint: "Masuk dengan akun pemagangmu.",
    roles: ["pemagang"],
  },
  pengelola: {
    title: "Portal Pengelola",
    description: "Untuk pembimbing, admin, dan super admin.",
    icon: ShieldCheck,
    hint: "Untuk pembimbing, admin, dan super admin.",
    roles: ["pembimbing", "admin", "super_admin"],
  },
};

function selectedPortal() {
  const id = new URLSearchParams(location.search).get("portal");
  // Pertahankan tautan lama yang sudah dibagikan.
  if (id === "magang") return "pemagang";
  if (id === "admin") return "pengelola";
  return Object.hasOwn(portals, id) ? id : null;
}

function Welcome({ Brand, children }) {
  return (
    <main className="welcome">
      <div className="welcomePanel">
        <div className="welcomeArt">
          <Brand />
          <p>Pelaporan Informasi Tugas dan Aktivitas</p>
        </div>
        <section className="welcomeBody">{children}</section>
      </div>
    </main>
  );
}

function Options() {
  return (
    <>
      <h1>Masuk ke PELITA</h1>
      <p>Pilih akses sesuai peranmu.</p>
      <div className="portalOptions">
        {Object.entries(portals).map(
          ([id, { title, description, icon: Icon }]) => (
            <a className="portalOption" key={id} href={"?portal=" + id}>
              <span className={"portalIcon " + id}>
                <Icon />
              </span>
              <span>
                <strong>{title}</strong>
                <small>{description}</small>
              </span>
              <ArrowRight />
            </a>
          ),
        )}
      </div>
      <p className="welcomeSwitch">
        Belum punya akun?{" "}
        <a href="?portal=pemagang&daftar=1">Daftar sebagai pemagang</a>
      </p>
    </>
  );
}

function Credentials({ portal }) {
  const signup =
    portal === "pemagang" &&
    new URLSearchParams(location.search).get("daftar") === "1";
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [notice, setNotice] = useState("");
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(event.target));
    setBusy(true);
    setNotice("");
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
      const messages = {
        invalid_credentials: "Email atau kata sandi salah. Coba lagi.",
        email_not_confirmed: "Konfirmasikan email sebelum masuk.",
        over_request_rate_limit: "Terlalu banyak percobaan. Coba lagi nanti.",
      };
      setNotice(messages[e.code] || e.message || "Gagal terhubung. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <a className="portalBack" href={import.meta.env.BASE_URL}>
        <ArrowLeft /> Pilih akses
      </a>
      <h1>{signup ? "Daftar sebagai pemagang" : portals[portal].title}</h1>
      <p>
        {signup
          ? "Gunakan email aktif untuk konfirmasi akun."
          : portals[portal].hint}
      </p>
      <form onSubmit={submit}>
        <label htmlFor="login-email">Email</label>
        <input
          id="login-email"
          required
          name="email"
          type="email"
          autoComplete="email"
          placeholder="nama@contoh.id"
        />
        <label htmlFor="login-password">Kata sandi</label>
        <div className="portalPassword">
          <input
            id="login-password"
            required
            name="password"
            type={visible ? "text" : "password"}
            minLength={signup ? 6 : undefined}
            placeholder={signup ? "Minimal 6 karakter" : "Masukkan kata sandi"}
            autoComplete={signup ? "new-password" : "current-password"}
          />
          <button
            type="button"
            onClick={() => setVisible(!visible)}
            aria-label={
              visible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
            }
          >
            {visible ? <EyeOff /> : <Eye />}
          </button>
        </div>
        {notice && <p role="status">{notice}</p>}
        <button type="submit" className="primary" disabled={busy}>
          {busy ? "Memproses…" : signup ? "Daftar" : "Masuk"}
          <ArrowRight />
        </button>
      </form>
      {portal === "pemagang" && (
        <p className="welcomeSwitch">
          {signup ? (
            <>
              Sudah punya akun? <a href="?portal=pemagang">Masuk</a>
            </>
          ) : (
            <>
              Belum punya akun?{" "}
              <a href="?portal=pemagang&daftar=1">Daftar sebagai pemagang</a>
            </>
          )}
        </p>
      )}
    </>
  );
}

export function Login({ Brand }) {
  const portal = selectedPortal();
  return (
    <Welcome Brand={Brand}>
      {portal ? <Credentials portal={portal} /> : <Options />}
    </Welcome>
  );
}

// The URL only selects a sign-in screen. The active profile controls access.
export function PortalGate({ Brand, role, children }) {
  const selected = selectedPortal();
  const actual = Object.keys(portals).find((id) =>
    portals[id].roles.includes(role),
  );
  if (actual && (!selected || actual === selected)) return children;
  return (
    <Welcome Brand={Brand}>
      <h1>Akses tidak sesuai</h1>
      {actual ? (
        <>
          <p>
            Peran akunmu adalah <strong>{roles[role]}</strong>. Lanjutkan ke
            portal yang sesuai atau keluar untuk memakai akun lain.
          </p>
          <a className="primary" href={"?portal=" + actual}>
            Buka {portals[actual].title}
            <ArrowRight />
          </a>
        </>
      ) : (
        <p>Peran akun belum dikenali. Hubungi admin PELITA.</p>
      )}
      <Logout />
    </Welcome>
  );
}
