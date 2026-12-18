const loginTab = document.getElementById("login-tab");
const registerTab = document.getElementById("register-tab");
const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const authMessage = document.getElementById("auth-message");

function showAuthMessage(message, isError = true) {
  authMessage.textContent = message;
  authMessage.className = `message ${isError ? "error" : "success"}`;
}

function selectTab(which) {
  const login = which === "login";
  loginForm.hidden = !login;
  registerForm.hidden = login;
  loginTab.classList.toggle("active", login);
  registerTab.classList.toggle("active", !login);
  showAuthMessage("");
}

loginTab.addEventListener("click", () => selectTab("login"));
registerTab.addEventListener("click", () => selectTab("register"));

async function sendAuth(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Request failed.");
  return data;
}

loginForm.addEventListener("submit", async event => {
  event.preventDefault();
  try {
    await sendAuth("/api/auth/login", {
      email: document.getElementById("login-email").value,
      password: document.getElementById("login-password").value
    });
    window.location.replace("/");
  } catch (error) {
    showAuthMessage(error.message);
  }
});

registerForm.addEventListener("submit", async event => {
  event.preventDefault();
  try {
    await sendAuth("/api/auth/register", {
      name: document.getElementById("register-name").value,
      email: document.getElementById("register-email").value,
      password: document.getElementById("register-password").value
    });
    window.location.replace("/");
  } catch (error) {
    showAuthMessage(error.message);
  }
});

fetch("/api/auth/me", { credentials: "same-origin" })
  .then(response => { if (response.ok) window.location.replace("/"); })
  .catch(() => {});
