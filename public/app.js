let lastSimResponse = null;
let activeTab = "slack";

const simProvider = document.getElementById("sim-provider");
const simEvent = document.getElementById("sim-event");
const simFireBtn = document.getElementById("sim-fire-btn");
const simPreview = document.getElementById("sim-preview");
const simRaw = document.getElementById("sim-raw");
const simStatus = document.getElementById("sim-status");
const tabButtons = document.querySelectorAll("#channel-tabs .tab-btn");

function renderPreview() {
  if (!lastSimResponse) return;
  const { previews, event } = lastSimResponse;
  simPreview.classList.remove("failed", "cancel");
  if (event.eventType === "payment_failed") simPreview.classList.add("failed");
  if (event.eventType === "subscription_cancelled") simPreview.classList.add("cancel");

  if (activeTab === "slack") {
    simPreview.textContent = previews.slack.blocks[0].text.text.replaceAll("*", "");
  } else if (activeTab === "discord") {
    const emb = previews.discord.embeds[0];
    const fieldLines = emb.fields.map((f) => `${f.name}: ${f.value}`).join("\n");
    simPreview.textContent = `${emb.title}\n${emb.description.replaceAll("**", "")}\n\n${fieldLines}`;
  } else if (activeTab === "telegram") {
    simPreview.textContent = previews.telegram.text.replace(/<\/?b>/g, "");
  } else if (activeTab === "recovery") {
    if (previews.recoveryDraft) {
      simPreview.textContent =
        `To: ${previews.recoveryDraft.to}\n` +
        `Subject: ${previews.recoveryDraft.subject}\n\n` +
        `${previews.recoveryDraft.body}`;
    } else {
      simPreview.textContent = "Switch Money Event to 'Failed Payment' to see the auto-generated recovery email draft.";
    }
  }
}

async function runSimulation(persist = false) {
  simStatus.textContent = "Firing...";
  simStatus.className = "badge badge-blue";
  try {
    const res = await fetch("/api/simulate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: simProvider.value,
        eventType: simEvent.value,
        persist
      })
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "Simulation failed");
    lastSimResponse = data;
    renderPreview();
    simRaw.textContent = JSON.stringify(data.rawPayload, null, 2);
    simStatus.textContent = "Alert Previewed";
    simStatus.className = "badge badge-green";
  } catch (err) {
    simStatus.textContent = "Error";
    simStatus.className = "badge badge-red";
    simPreview.textContent = err.message;
  }
}

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    tabButtons.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    activeTab = btn.dataset.tab;
    renderPreview();
  });
});

simFireBtn.addEventListener("click", () => runSimulation(false));
simProvider.addEventListener("change", () => runSimulation(false));
simEvent.addEventListener("change", () => runSimulation(false));

// Waitlist capture
const waitlistForm = document.getElementById("waitlist-form");
const wlStatus = document.getElementById("wl-status");
waitlistForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("wl-email").value.trim();
  const mrrBand = document.getElementById("wl-mrr").value;
  const providers = Array.from(document.querySelectorAll('input[name="providers"]:checked')).map((el) => el.value);
  wlStatus.style.color = "var(--muted)";
  wlStatus.textContent = "Saving your spot...";
  try {
    const res = await fetch("/api/waitlist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, mrrBand, providers, source: "landing" })
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || "Could not save email");
    wlStatus.style.color = "var(--accent)";
    wlStatus.textContent = data.message;
    waitlistForm.reset();
  } catch (err) {
    wlStatus.style.color = "var(--danger)";
    wlStatus.textContent = err.message;
  }
});

// Preload initial realistic preview on page open
runSimulation(false);
