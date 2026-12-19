const $ = (id) => document.getElementById(id);

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function fmtUsd(cents) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(
    Number(cents || 0) / 100
  );
}

function fmtMoney(cents, currency = "USD") {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(
      Number(cents || 0) / 100
    );
  } catch {
    return fmtUsd(cents);
  }
}

function badgeForEvent(type, recovered) {
  if (type === "payment_failed") {
    return recovered
      ? `<span class="badge badge-green">Recovered</span>`
      : `<span class="badge badge-red">Payment Failed</span>`;
  }
  if (type === "subscription_cancelled") return `<span class="badge badge-amber">Cancelled</span>`;
  if (type === "upgrade") return `<span class="badge badge-blue">Upgrade</span>`;
  return `<span class="badge badge-green">New / Paid</span>`;
}

function toast(msg) {
  $("toast-msg").textContent = msg;
  setTimeout(() => {
    if ($("toast-msg").textContent === msg) $("toast-msg").textContent = "";
  }, 3000);
}

let currentDashboard = null;

function renderDashboard(data) {
  currentDashboard = data;
  $("mode-badge").textContent = data.dryRun ? "DRY RUN" : "LIVE SEND";
  $("mode-badge").className = data.dryRun ? "badge badge-amber" : "badge badge-green";

  const s = data.summary;
  $("kpi-mrr").textContent = fmtUsd(s.totalMrrCents);
  $("kpi-delta").textContent = `Net delta: ${s.netMrrDeltaCents >= 0 ? "+" : ""}${fmtUsd(s.netMrrDeltaCents)} (${s.newCount} new, ${s.cancelCount} churn)`;
  $("kpi-failed").textContent = fmtUsd(s.failedAtRiskCents);
  $("kpi-failed-sub").textContent = `${s.failedCount} open failed payment${s.failedCount === 1 ? "" : "s"}`;
  $("kpi-recovered").textContent = fmtUsd(s.recoveredCents);
  $("kpi-waitlist").textContent = String(s.waitlistCount);

  $("digest-box").textContent = data.digest.text;

  // Channels
  const chList = $("channels-list");
  if (!data.channels.length) {
    chList.textContent = "No outbound channels saved yet — events are stored locally and previewed above.";
  } else {
    chList.innerHTML = data.channels
      .map(
        (c) => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 0; border-top:1px solid var(--border);">
          <span><strong style="color:var(--text);">${esc(c.label)}</strong> (${esc(c.kind)}) — <span class="mono">${esc(c.targetPreview)}</span></span>
          <button class="btn btn-sm" data-del-ch="${esc(c.id)}">Remove</button>
        </div>`
      )
      .join("");
    chList.querySelectorAll("[data-del-ch]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await fetch(`/api/channels/${btn.dataset.delCh}`, { method: "DELETE" });
        loadDashboard();
      });
    });
  }

  // Webhooks
  $("webhooks-tbody").innerHTML = data.webhooks
    .map(
      (w) => `
      <tr>
        <td><strong>${esc(w.name)}</strong></td>
        <td><span class="badge badge-blue">${esc(w.kind)}</span></td>
        <td class="mono">${esc(w.webhookUrl)}</td>
        <td>${w.signatureRequired ? '<span class="badge badge-green">Secret Set</span>' : '<span class="badge badge-amber">Dev Unsigned</span>'}</td>
        <td><button class="btn btn-sm" data-copy-url="${esc(w.webhookUrl)}">Copy</button></td>
      </tr>`
    )
    .join("");
  $("webhooks-tbody").querySelectorAll("[data-copy-url]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await navigator.clipboard.writeText(btn.dataset.copyUrl).catch(() => {});
      toast("Copied webhook URL");
    });
  });

  // Events
  const evMap = new Map();
  $("events-tbody").innerHTML = data.events
    .map((ev) => {
      evMap.set(ev.id, ev);
      const actions = [];
      if (ev.eventType === "payment_failed") {
        actions.push(`<button class="btn btn-sm" data-copy-draft="${esc(ev.id)}">Copy Recovery Email</button>`);
        actions.push(
          `<button class="btn btn-sm" data-toggle-rec="${esc(ev.id)}" data-rec="${!ev.recovered}">${ev.recovered ? "Reopen" : "Mark Recovered"}</button>`
        );
      }
      return `
        <tr>
          <td><strong>${esc(ev.provider)}</strong></td>
          <td>${badgeForEvent(ev.eventType, ev.recovered)}</td>
          <td>${esc(ev.productName)}<br><span style="color:var(--muted); font-size:0.78rem;">${esc(ev.planName)}</span></td>
          <td>${esc(ev.customerName || "Customer")}<br><span class="mono" style="color:var(--muted);">${esc(ev.customerEmail || "—")}</span></td>
          <td><strong>${esc(fmtMoney(ev.amountCents, ev.currency))}</strong>/${esc(ev.interval)}</td>
          <td style="display:flex; gap:6px; flex-wrap:wrap;">${actions.join("") || '<span style="color:var(--muted);">—</span>'}</td>
        </tr>`;
    })
    .join("");

  $("events-tbody").querySelectorAll("[data-copy-draft]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ev = evMap.get(btn.dataset.copyDraft);
      if (!ev?.recoveryDraft) return;
      const text = `To: ${ev.recoveryDraft.to}\nSubject: ${ev.recoveryDraft.subject}\n\n${ev.recoveryDraft.body}`;
      await navigator.clipboard.writeText(text).catch(() => {});
      toast("Copied recovery email draft!");
    });
  });

  $("events-tbody").querySelectorAll("[data-toggle-rec]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const recovered = btn.dataset.rec === "true";
      await fetch(`/api/events/${btn.dataset.toggleRec}/recover`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ recovered })
      });
      toast(recovered ? "Marked payment recovered!" : "Reopened failed payment");
      loadDashboard();
    });
  });
}

async function loadDashboard() {
  const res = await fetch("/api/dashboard");
  const data = await res.json();
  if (data.ok) renderDashboard(data);
}

$("dash-sim-btn").addEventListener("click", async () => {
  const provider = $("dash-sim-provider").value;
  const eventType = $("dash-sim-event").value;
  await fetch("/api/simulate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider, eventType, persist: true })
  });
  toast(`Simulated ${provider} ${eventType}`);
  loadDashboard();
});

$("copy-digest-btn").addEventListener("click", async () => {
  if (!currentDashboard) return;
  await navigator.clipboard.writeText(currentDashboard.digest.text).catch(() => {});
  toast("Copied Daily Digest!");
});

$("channel-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const kind = $("ch-kind").value;
  const label = $("ch-label").value.trim() || `${kind.toUpperCase()} Alerts`;
  const target = $("ch-target").value.trim();
  const extraVal = $("ch-extra").value.trim();
  const payload = { kind, label, target };
  if (kind === "telegram") payload.botToken = extraVal;
  if (kind === "email") payload.resendApiKey = extraVal;

  const res = await fetch("/api/channels", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  $("ch-status").textContent = data.ok ? "Saved!" : data.error;
  $("ch-status").style.color = data.ok ? "var(--accent)" : "var(--danger)";
  if (data.ok) {
    $("channel-form").reset();
    loadDashboard();
  }
});

loadDashboard();
