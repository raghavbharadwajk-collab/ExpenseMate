const byId = id => document.getElementById(id);

async function profileApi(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) { window.location.replace("/auth.html"); throw new Error("Please log in."); }
  if (!response.ok) throw new Error(data.message || "Request failed.");
  return data;
}

function showProfileMessage(id, text, error = false) {
  byId(id).textContent = text;
  byId(id).className = `message ${error ? "error" : "success"}`;
}

async function loadProfile() {
  try {
    const data = await profileApi("/api/profile");
    byId("profile-name").value = data.user.name;
    byId("profile-email").value = data.user.email;
  } catch (error) {
    if (error.message !== "Please log in.") showProfileMessage("profile-message", error.message, true);
  }
}

byId("profile-form").addEventListener("submit", async event => {
  event.preventDefault();
  try {
    const data = await profileApi("/api/profile", {
      method: "PUT",
      body: JSON.stringify({ name: byId("profile-name").value.trim(), email: byId("profile-email").value.trim() })
    });
    showProfileMessage("profile-message", data.message);
  } catch (error) { showProfileMessage("profile-message", error.message, true); }
});

byId("password-form").addEventListener("submit", async event => {
  event.preventDefault();
  const currentPassword = byId("current-password").value;
  const newPassword = byId("new-password").value;
  const confirmPassword = byId("confirm-password").value;
  if (newPassword !== confirmPassword) return showProfileMessage("password-message", "New passwords do not match.", true);
  if (newPassword.length < 8) return showProfileMessage("password-message", "Use at least 8 characters.", true);
  try {
    const data = await profileApi("/api/profile/password", {
      method: "PUT",
      body: JSON.stringify({ currentPassword, newPassword })
    });
    showProfileMessage("password-message", data.message);
    byId("password-form").reset();
  } catch (error) { showProfileMessage("password-message", error.message, true); }
});

byId("profile-logout").addEventListener("click", async () => {
  try { await profileApi("/api/auth/logout", { method: "POST" }); window.location.replace("/auth.html"); }
  catch (error) { showProfileMessage("profile-message", error.message, true); }
});

loadProfile();
