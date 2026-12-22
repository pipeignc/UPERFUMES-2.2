(() => {
  const { t, getLang, formatCLP, localize } = window.UPerfumes;
  const byId = id => document.getElementById(id);
  const form = byId("accountForm");
  const personal = byId("personalForm");
  const delivery = byId("deliveryForm");
  const preferences = byId("preferences");
  const password = byId("passwordForm");
  const nav = document.querySelectorAll("[data-panel]");
  const status = byId("authStatus");
  let account = null;
  let csrfToken = "";
  let registering = false;
  let busy = false;
  let timer;

  function label(element, key) {
    element.dataset.i18n = "account." + key;
    element.textContent = t(element.dataset.i18n);
  }

  function notify(key) {
    clearTimeout(timer);
    status.removeAttribute("data-i18n");
    status.textContent = "";
    if (!key) return;
    label(status, t("account." + key) ? key : "error");
    timer = setTimeout(() => notify(), 6000);
  }

  function switchMode(register) {
    registering = register;
    byId("access").classList.toggle("registering", register);
    byId("registration").disabled = byId("registration").hidden = !register;
    byId("passwordHint").hidden = !register;
    form.elements.password.minLength = register ? 15 : 8;
    form.elements.password.autocomplete = register ? "new-password" : "current-password";
    form.elements.password.value = "";
    label(byId("accountTitle"), register ? "register" : "login");
    label(byId("authSubmit"), register ? "register" : "login");
    label(byId("authSwitch"), register ? "existing" : "new");
    notify();
  }

  function identity(user) {
    account = user;
    const name = byId("displayName");
    name.removeAttribute("data-i18n");
    name.textContent = user?.fullName || "";
    if (user && !user.fullName) label(name, "profile");
    byId("accountEmail").textContent = user?.email || "";
    const words = (user?.fullName || user?.email || "").split(" ");
    byId("initials").textContent = (words[0].slice(0, 1) + (words[1]?.[0] || "")).toUpperCase();
    byId("photo").hidden = byId("removePhoto").hidden = !user?.photo;
    byId("initials").hidden = Boolean(user?.photo);
    if (user?.photo) byId("photo").src = user.photo;
    else byId("photo").removeAttribute("src");
    label(byId("upload"), user?.photo ? "upload" : "addPhoto");
  }

  function fill(target, user) {
    for (const field of target.querySelectorAll("[name]")) {
      if (field.type === "checkbox") field.checked = user[field.name];
      else field.value = user[field.name];
    }
  }

  function showAccount(user) {
    for (const target of [form, personal, delivery, preferences, password]) target.reset();
    byId("orderList").replaceChildren();
    switchMode(false);
    identity(user);
    byId("access").hidden = Boolean(user);
    byId("signedIn").hidden = !user;
    if (user) {
      for (const target of [personal, delivery, preferences]) fill(target, user);
      openPanel("profile");
    }
  }

  async function request(action, body, done, message) {
    if (busy) return;
    busy = true;
    notify();
    const controls = document.querySelectorAll(".account-main button");
    controls.forEach(button => button.disabled = true);
    try {
      const headers = {};
      if (account) headers["X-Account-Key"] = account.accountKey;
      if (body && csrfToken) headers["X-CSRF-Token"] = csrfToken;
      if (body) headers["Content-Type"] = "application/json";
      const result = await fetch("/api/account/" + action, {
        method: body ? "POST" : "GET", headers, body: JSON.stringify(body)
      });
      const data = result.status === 204 ? {} : await result.json();
      if (!result.ok) {
        if (data.error === "expired") showAccount(null);
        notify(data.error || "error");
        return;
      }
      if (result.headers.has("X-CSRF-Token")) csrfToken = result.headers.get("X-CSRF-Token");
      if (action === "logout") csrfToken = "";
      done(data);
      if (message) notify(message);
    } catch {
      notify("error");
    } finally {
      busy = false;
      controls.forEach(button => button.disabled = false);
    }
  }

  function openPanel(id) {
    notify();
    nav.forEach(button => {
      const active = button.dataset.panel === id;
      byId(button.dataset.panel).hidden = !active;
      if (active) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    });
    password.reset();
    if (id === "orders") {
      byId("orderList").replaceChildren();
      byId("noOrders").hidden = true;
      request("orders", undefined, ({ orders }) => {
        byId("noOrders").hidden = orders.length > 0;
        byId("orderList").append(...orders.map(orderCard));
      });
    }
  }

  function element(tag, value, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof value === "function") localize(node, value);
    else if (value) node.textContent = value;
    return node;
  }

  function orderCard(order) {
    const card = element("details");
    const summary = element("summary");
    const ref = element("span", "#" + order.buyOrder);
    const date = new Date(order.createdAt.replace(" ", "T") + "Z");
    ref.append(element("time", () => date.toLocaleDateString(getLang(), {
      day: "numeric", month: "short", year: "numeric", timeZone: "America/Santiago"
    }), "order-date"));
    summary.append(ref, element("span", () => t("account." + order.status) || t("account.pending"), "order-state"),
      element("strong", formatCLP(order.amount)));
    card.append(summary);
    function line(left, right, total = false) {
      const row = element("div", null, "order-line" + (total ? " total" : ""));
      row.append(element("span", left), element("span", right));
      card.append(row);
    }
    for (const item of order.items) {
      const pack = item.perfumeId.startsWith("pack-");
      line(() => item.qty + " × " + (pack
        ? t("shop." + item.perfumeId) + " · 3 × 3 ml"
        : item.house + " " + item.name + " · " + item.ml + " ml"), formatCLP(item.lineTotal));
    }
    line(() => t("cart.subtotal"), formatCLP(order.subtotal));
    line(() => t("account.shipping") + " · " + order.shippingRegion, formatCLP(order.shippingAmount));
    line(() => t("cart.total"), formatCLP(order.amount), true);
    line(() => t("order.payment.label"), () => order.paymentMethod === "webpay" ? "Webpay" : t("order.payment.transfer.label"));
    line(() => t("order.address.label"), order.deliveryAddress);
    return card;
  }

  nav.forEach(button => button.addEventListener("click", () => openPanel(button.dataset.panel)));
  byId("authSwitch").addEventListener("click", () => {
    switchMode(!registering);
    form.elements.email.focus();
  });
  byId("logout").addEventListener("click", () => request("logout", {}, () => showAccount(null)));
  byId("revoke").addEventListener("click", () => request("sessions/close-others", {}, () => {}, "closed"));

  function onSubmit(target, handler) {
    target.addEventListener("submit", event => {
      event.preventDefault();
      const body = Object.fromEntries(new FormData(target));
      if (target.elements.autofill && (target !== form || registering)) body.autofill = target.elements.autofill.checked;
      handler(body);
    });
  }
  onSubmit(form, body => request(registering ? "register" : "login", body, ({ user }) => {
    showAccount(user);
    window.scrollTo(0, 0);
  }));
  for (const [target, action] of [[personal, "profile"], [delivery, "address"], [preferences, "privacy"]]) {
    onSubmit(target, body => request(action, body, ({ user }) => {
      identity(user);
      fill(target, user);
    }, "saved"));
  }
  onSubmit(password, ({ currentPassword, newPassword, repeat }) => {
    if (newPassword !== repeat) return notify("mismatch");
    request("password", { currentPassword, newPassword }, () => password.reset(), "changed");
  });

  const fileInput = byId("photoFile");
  const savePhoto = photo => request("photo", { photo }, ({ user }) => identity(user), "saved");
  byId("upload").addEventListener("click", () => fileInput.click());
  byId("removePhoto").addEventListener("click", () => savePhoto(""));
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024)
      return notify("badPhoto");
    const owner = account.accountKey;
    try {
      // Solo se envía la miniatura cuadrada, sin metadatos de la foto original.
      const image = await createImageBitmap(file);
      const size = Math.min(image.width, image.height);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 256;
      const context = canvas.getContext("2d");
      context.fillStyle = "#ede3d3";
      context.fillRect(0, 0, 256, 256);
      context.drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size, 0, 0, 256, 256);
      image.close();
      if (account?.accountKey === owner) savePhoto(canvas.toDataURL("image/jpeg", 0.82));
    } catch {
      notify("badPhoto");
    }
  });

  async function loadRegions() {
    try {
      const response = await fetch("/api/shipping");
      const { regions } = await response.json();
      for (const select of document.querySelectorAll('select[name="region"]')) {
        for (const name of Object.keys(regions)) select.add(new Option(name, name));
      }
    } catch {
      return false;
    }
    return true;
  }
  window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
  loadRegions().then(async regionsLoaded => {
    showAccount(null);
    await request("session", undefined, ({ user }) => showAccount(user));
    if (!regionsLoaded) notify("error");
  });
})();
