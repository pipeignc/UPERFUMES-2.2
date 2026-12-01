(() => {
  const { t } = window.UPerfumes;
  const form = document.getElementById("accountForm");
  const title = document.getElementById("accountTitle");
  const submit = document.getElementById("authSubmit");
  const change = document.getElementById("authSwitch");
  const logout = document.getElementById("logout");
  const status = document.getElementById("authStatus");
  let register = false;
  let busy = false;

  function label(element, key) {
    element.dataset.i18n = "account." + key;
    element.textContent = t(element.dataset.i18n);
  }
  function clearStatus() {
    status.removeAttribute("data-i18n");
    status.textContent = "";
  }
  function showUser(user) {
    form.hidden = Boolean(user);
    document.getElementById("signedIn").hidden = !user;
    document.getElementById("accountEmail").textContent = user?.email || "";
    label(title, user ? "title" : register ? "register" : "login");
    label(submit, register ? "register" : "login");
    label(change, register ? "existing" : "new");
    document.getElementById("passwordHint").hidden = !register;
    form.elements.password.autocomplete = register ? "new-password" : "current-password";
  }
  function lock(value) {
    busy = value;
    submit.disabled = change.disabled = logout.disabled = value;
  }
  async function request(action, body) {
    if (busy) return;
    lock(true);
    clearStatus();
    try {
      const response = await fetch("/api/account/" + action, body ? {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      } : {});
      const result = response.status === 204 ? {} : await response.json();
      if (!response.ok) {
        label(status, ["limited", "credentials", "invalid", "unavailable"].includes(result.error) ? result.error : "error");
        return;
      }
      if (action !== "session") {
        form.reset();
        register = false;
      }
      showUser(result.user);
    } catch {
      label(status, "error");
    } finally { lock(false); }
  }
  change.addEventListener("click", () => {
    register = !register;
    form.elements.password.value = "";
    clearStatus();
    showUser(null);
    form.elements.email.focus();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    request(register ? "register" : "login", { email: form.elements.email.value, password: form.elements.password.value });
  });
  logout.addEventListener("click", () => request("logout", {}));
  window.addEventListener("pageshow", event => { if (event.persisted) request("session"); });
  request("session");
})();
