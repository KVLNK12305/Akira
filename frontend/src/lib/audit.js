import api from "../api/axios";

export const formatTime = (value) => {
  if (!value) return "Never";
  return new Date(value).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
};

/** KEY_GENERATED -> Key generated */
export const actionLabel = (action = "") => {
  const text = action.toLowerCase().replaceAll("_", " ")
    .replace(/\b(nhi|mcp|mfa|api)\b/g, (m) => m.toUpperCase());
  return text ? text[0].toUpperCase() + text.slice(1) : "Event";
};

/** One readable sentence from whatever the backend stored in `details`. */
export const describe = (log) => {
  const d = log.details || {};
  const subject = d.machineName || d.keyName || d.name || d.targetUser || d.deletedUsername || d.toolName || d.email;
  const parts = [subject, d.method && d.path && `${d.method} ${d.path}`, d.decision, d.reason, d.riskScore !== undefined && `risk ${d.riskScore}`, d.scopes?.join?.(", ")];
  return parts.filter(Boolean).join(", ") || log.actorDisplay || "No further detail";
};

const save = (blob, name) => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

export async function exportLedger(format) {
  const { data } = await api.get(`/audit-logs/export?format=${format}`);
  const name = `akira_audit_${new Date().toISOString().slice(0, 10)}`;
  const json = JSON.stringify(data, null, format === "json" ? 2 : 0);

  if (format === "json") return save(new Blob([json], { type: "application/json" }), `${name}.json`);
  if (format === "base64") {
    const bytes = new TextEncoder().encode(json);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return save(new Blob([btoa(binary)], { type: "text/plain" }), `${name}.txt`);
  }

  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF();
  doc.setFontSize(20).text("AKIRA audit report", 14, 22);
  doc.setFontSize(10).setTextColor(110).text(new Date().toLocaleString(), 14, 30);
  autoTable(doc, {
    startY: 38,
    theme: "grid",
    headStyles: { fillColor: [25, 25, 27] },
    styles: { fontSize: 9 },
    head: [["Attribute", "Value"]],
    body: [
      ["Exported by", `${data.exportedBy.username} (${data.exportedBy.role})`],
      ["Entries", String(data.logCount)],
      ["Chain check", data.chainIntegrity === "VERIFIED" ? "Verified" : `Failed on ${data.brokenLinks?.length || 0} entries`],
      ["Report signature", data.integritySignature],
    ],
  });
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 10,
    theme: "striped",
    headStyles: { fillColor: [25, 25, 27] },
    styles: { fontSize: 8 },
    head: [["Time", "Event", "Actor", "Detail"]],
    body: data.logs.map((log) => [new Date(log.timestamp).toLocaleString(), actionLabel(log.action), log.actor?.username || log.actorDisplay || "System", describe(log).slice(0, 120)]),
  });
  const pages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i).setFontSize(8);
    doc.text(`Page ${i} of ${pages}`, doc.internal.pageSize.width - 34, doc.internal.pageSize.height - 10);
  }
  doc.save(`${name}.pdf`);
}
