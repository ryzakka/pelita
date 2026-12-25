import pdfMake from "pdfmake/build/pdfmake";
import fonts from "pdfmake/build/vfs_fonts";
import { clock, format, fullEntry, labels, modes, absent } from "./data";

const date = (day) =>
  format(day, { day: "numeric", month: "short", year: "numeric" });
const green = "#115b4c";
const section = (text) => ({
  text,
  bold: true,
  color: green,
  fontSize: 15,
  margin: [0, 20, 0, 8],
});

export async function report({ email, entries, attendance, from, to, photos }) {
  const inRange = (item) => item.day >= from && item.day <= to;
  const logs = entries
    .filter((e) => e.kind === "log" && inRange(e))
    .sort((a, b) => a.day.localeCompare(b.day));
  const rows = attendance
    .filter(inRange)
    .sort((a, b) => a.day.localeCompare(b.day));
  if (!rows.length && !logs.length)
    throw Error("Tidak ada data pada periode ini.");
  if (photos && logs.length > 30)
    throw Error("Pilih periode hingga 30 logbook untuk menyertakan foto.");
  const content = [
    {
      text: "PELITA    /    BUKU SAKU MAGANG",
      color: green,
      bold: true,
      characterSpacing: 1.2,
    },
    {
      text: "Laporan aktivitas magang",
      bold: true,
      fontSize: 24,
      margin: [0, 12, 0, 5],
    },
    { text: email || "Mode lokal", fontSize: 12 },
    {
      text: date(from) + " – " + date(to) + "   •   WIB",
      color: "#52675f",
      margin: [0, 4, 0, 14],
    },
    {
      text:
        rows.filter((r) => !absent(r.mode)).length +
        " hari hadir     /     " +
        logs.length +
        " logbook     /     " +
        logs.filter((e) => e.status === "approved").length +
        " disetujui",
      bold: true,
    },
    section("Riwayat presensi"),
    rows.length
      ? {
          layout: "lightHorizontalLines",
          table: {
            headerRows: 1,
            widths: ["*", 74, 74, 102],
            body: [
              ["Tanggal", "Masuk", "Pulang", "GPS masuk / pulang"].map(
                (text) => ({ text, bold: true, color: green }),
              ),
              ...rows.map((a) => [
                date(a.day) +
                  " · " +
                  (modes[a.mode] || "Kantor") +
                  (a.arrival_gps?.office ? "\n" + a.arrival_gps.office : ""),
                clock(a.arrived) + (a.late ? " (terlambat)" : ""),
                clock(a.departed) + (a.early ? " (awal)" : ""),
                [a.arrival_gps, a.departure_gps]
                  .map((g) => (g ? "Tercatat" : "–"))
                  .join(" / "),
              ]),
            ],
          },
        }
      : "Tidak ada presensi.",
    section("Logbook kegiatan"),
  ];
  if (!logs.length) content.push("Tidak ada kegiatan.");
  for (const e of logs) {
    content.push(
      {
        unbreakable: true,
        stack: [
          {
            text:
              date(e.day) +
              "   •   " +
              (labels[e.status] || "Lokal") +
              (e.reviewed_at ? " pada " + date(e.reviewed_at) : ""),
            bold: true,
            color: green,
            margin: [0, 10, 0, 3],
          },
          { text: e.title, bold: true, fontSize: 12, margin: [0, 0, 0, 4] },
        ],
      },
      { text: e.details, lineHeight: 1.3 },
    );
    if (e.feedback)
      content.push({
        text: "Catatan pembimbing: " + e.feedback,
        italics: true,
        margin: [0, 5, 0, 2],
      });
    if (photos) {
      const { photo } = await fullEntry(e);
      if (photo)
        content.push({ image: photo, fit: [330, 180], margin: [0, 8, 0, 5] });
    }
  }
  const doc = pdfMake.createPdf(
    {
      pageSize: "A4",
      pageMargins: [42, 48, 42, 60],
      defaultStyle: { fontSize: 10, color: "#18382f" },
      footer: (page, count) => ({
        text: "PELITA     •     " + page + " / " + count,
        alignment: "right",
        margin: [0, 20, 42, 0],
        color: green,
      }),
      content,
    },
    undefined,
    undefined,
    fonts,
  );
  await new Promise((resolve, reject) => {
    try {
      doc.download("PELITA-" + from + "_" + to + ".pdf", resolve);
    } catch (err) {
      reject(err);
    }
  });
}

export async function recap(students) {
  const doc = pdfMake.createPdf(
    {
      pageSize: "A4",
      pageOrientation: "landscape",
      defaultStyle: { fontSize: 10, color: "#18382f" },
      content: [
        {
          text: "PELITA   /   Rekap semua periode",
          bold: true,
          fontSize: 20,
          color: green,
        },
        {
          text:
            "Dicetak " +
            date(new Date()) +
            " WIB  •  " +
            students.length +
            " pemagang",
          margin: [0, 6, 0, 18],
        },
        {
          layout: "lightHorizontalLines",
          table: {
            headerRows: 1,
            widths: ["*", 120, 70, 70, 70, 70],
            body: [
              [
                "Pemagang",
                "Divisi",
                "Hari hadir",
                "Logbook",
                "Menunggu",
                "Disetujui",
              ].map((text) => ({ text, bold: true, color: green })),
              ...students.map((p) =>
                [
                  [p.nama, p.email].filter(Boolean).join(" • "),
                  p.divisi || "–",
                  p.days,
                  p.logs,
                  p.waiting,
                  p.approved,
                ].map(String),
              ),
            ],
          },
        },
      ],
    },
    undefined,
    undefined,
    fonts,
  );
  await new Promise((resolve) => doc.download("Rekap-PELITA.pdf", resolve));
}
