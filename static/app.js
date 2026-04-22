const CART_KEY = "wots_cart_v2";

function currency(amount) {
  return `$${Number(amount || 0).toLocaleString("es-MX")} MXN`;
}

const CUSTOM_FABRIC_PRICES = { algodon: 0, mixta: 45, poliester: 70 };
const CUSTOM_SHIRT_ADDONS = { clasica: 0, oversize: 70, deportiva: 55 };
const CUSTOM_PLACEMENT_ADDONS = { pecho: 0, centro: 40, espalda: 70 };
const CUSTOM_BASE_FALLBACK_PRICE = 400;

function labelize(value) {
  return String(value || "").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function odooStatusLabel(order) {
  const status = order?.odoo_sync_status || "pending";
  if (status === "synced") {
    return order.odoo_sale_order_name || order.odoo_sale_order_id
      ? `Sincronizado (${order.odoo_sale_order_name || `#${order.odoo_sale_order_id}`})`
      : "Sincronizado";
  }
  if (status === "failed") return `Fallo Odoo: ${order.odoo_sync_error || "reintento disponible"}`;
  if (status === "skipped") return `Odoo omitido: ${order.odoo_sync_error || "sin envio activo"}`;
  return "Pendiente de Odoo";
}

function estimateCustomUnitPrice(custom) {
  const basePrice = Number(custom.basePrice || CUSTOM_BASE_FALLBACK_PRICE);
  const fabric = CUSTOM_FABRIC_PRICES[custom.fabric] ?? CUSTOM_FABRIC_PRICES.algodon;
  const shirt = CUSTOM_SHIRT_ADDONS[custom.shirtType] ?? 0;
  const placement = CUSTOM_PLACEMENT_ADDONS[custom.placement] ?? CUSTOM_PLACEMENT_ADDONS.centro;
  return basePrice + fabric + shirt + placement;
}

function readCart() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  syncCartBadge();
}

function syncCartBadge() {
  const count = readCart().reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  document.querySelectorAll("[data-cart-count]").forEach((node) => {
    node.textContent = String(count);
  });
}

function toast(message) {
  window.alert(message);
}

function getSelectedSize(button) {
  const card = button.closest(".product-card");
  const select = card ? card.querySelector("[data-size-select]") : null;
  return select ? select.value : "M";
}

function addToCart(button, redirect = false) {
  const productId = button.dataset.productId;
  const productName = button.dataset.productName;
  const productPrice = Number(button.dataset.productPrice || 0);
  const size = getSelectedSize(button);

  const cart = readCart();
  const existing = cart.find((item) => item.productId === productId && item.size === size);

  if (existing) {
    existing.quantity += 1;
  } else {
    cart.push({ productId, productName, productPrice, size, quantity: 1 });
  }

  writeCart(cart);
  if (redirect) {
    window.location.href = "/checkout";
    return;
  }
  toast(`${productName} agregado al carrito.`);
}

function addCustomToCart(custom, redirect = false) {
  const unitPrice = estimateCustomUnitPrice(custom);
  const cart = readCart();
  cart.push({
    type: "custom",
    customId: `custom-${Date.now()}`,
    productName: custom.baseName && !custom.designTitle.includes(custom.baseName)
      ? `Personalizacion: ${custom.designTitle} sobre ${custom.baseName}`
      : `Personalizacion: ${custom.designTitle}`,
    productPrice: unitPrice,
    size: custom.size,
    quantity: custom.quantity,
    custom
  });

  writeCart(cart);
  if (redirect) {
    window.location.href = "/checkout";
    return;
  }
  toast("Playera personalizada agregada al carrito.");
}

function bindCartButtons(root = document) {
  root.querySelectorAll("[data-add-cart]").forEach((button) => {
    if (button.dataset.cartBound) return;
    button.dataset.cartBound = "true";
    button.addEventListener("click", () => addToCart(button, false));
  });

  root.querySelectorAll("[data-buy-now]").forEach((button) => {
    if (button.dataset.cartBound) return;
    button.dataset.cartBound = "true";
    button.addEventListener("click", () => addToCart(button, true));
  });
}

function renderCartLines({ editable = true } = {}) {
  const cartItemsNode = document.getElementById("checkout-cart-items");
  const subtotalNode = document.querySelector("[data-subtotal]");
  const shippingNode = document.querySelector("[data-shipping]");
  const totalNode = document.querySelector("[data-total]");
  if (!cartItemsNode) return { subtotal: 0, shipping: 0, total: 0, count: 0 };

  const cart = readCart();
  cartItemsNode.innerHTML = "";

  if (!cart.length) {
    cartItemsNode.innerHTML = '<div class="order-line"><span>Tu carrito esta vacio.</span></div>';
  } else {
    cart.forEach((item, index) => {
      const isCustom = item.type === "custom";
      const detail = isCustom
        ? `${item.custom.baseName ? `Base ${item.custom.baseName} - ` : ""}${labelize(item.custom.shirtType)} - ${labelize(item.custom.fabric)} - ${labelize(item.custom.placement)} - talla ${item.size}`
        : `Talla ${item.size}`;
      const image = isCustom && item.custom.imageData
        ? `<img class="cart-thumb" src="${item.custom.imageData}" alt="Imagen personalizada">`
        : "";
      const actions = editable
        ? `
            <button class="button tiny" type="button" data-minus="${index}">-</button>
            <span>${item.quantity}</span>
            <button class="button tiny" type="button" data-plus="${index}">+</button>
            <button class="button tiny" type="button" data-remove="${index}">Quitar</button>
          `
        : `<span>x${item.quantity}</span>`;
      const row = document.createElement("div");
      row.className = "order-line";
      row.innerHTML = `
        <div>
          ${image}
          <strong>${item.productName}</strong>
          <div>${detail}</div>
          <div>${currency(item.productPrice)} c/u</div>
        </div>
        <div>${actions}</div>
      `;
      cartItemsNode.appendChild(row);
    });
  }

  const subtotal = cart.reduce((sum, item) => sum + item.productPrice * item.quantity, 0);
  const shipping = subtotal === 0 ? 0 : subtotal >= 999 ? 0 : 99;
  const total = subtotal + shipping;
  if (subtotalNode) subtotalNode.textContent = currency(subtotal);
  if (shippingNode) shippingNode.textContent = currency(shipping);
  if (totalNode) totalNode.textContent = currency(total);

  if (editable) {
    cartItemsNode.querySelectorAll("[data-minus]").forEach((button) => {
      button.addEventListener("click", () => {
        const cart = readCart();
        const index = Number(button.dataset.minus);
        if (!cart[index]) return;
        cart[index].quantity -= 1;
        if (cart[index].quantity <= 0) cart.splice(index, 1);
        writeCart(cart);
        renderCartLines({ editable: true });
      });
    });

    cartItemsNode.querySelectorAll("[data-plus]").forEach((button) => {
      button.addEventListener("click", () => {
        const cart = readCart();
        const index = Number(button.dataset.plus);
        if (!cart[index]) return;
        cart[index].quantity += 1;
        writeCart(cart);
        renderCartLines({ editable: true });
      });
    });

    cartItemsNode.querySelectorAll("[data-remove]").forEach((button) => {
      button.addEventListener("click", () => {
        const cart = readCart();
        cart.splice(Number(button.dataset.remove), 1);
        writeCart(cart);
        renderCartLines({ editable: true });
      });
    });
  }

  return { subtotal, shipping, total, count: cart.length };
}

function renderCartPage() {
  const app = document.getElementById("cart-app");
  if (!app) return;

  const messageNode = document.getElementById("checkout-message");
  const clearButton = document.getElementById("clear-cart");
  const continueButton = document.getElementById("continue-checkout");

  if (clearButton) {
    clearButton.addEventListener("click", () => {
      writeCart([]);
      renderCartLines({ editable: true });
    });
  }

  if (continueButton) {
    continueButton.addEventListener("click", () => {
      const cart = readCart();
      if (!cart.length) {
        messageNode.textContent = "Agrega al menos un producto para continuar.";
        return;
      }
      window.location.href = continueButton.dataset.next || "/checkout/continuar";
    });
  }

  renderCartLines({ editable: true });
}

function buildOrderPayloadFromReview(app) {
  const cart = readCart();
  const normalItems = cart.filter((item) => item.type !== "custom");
  const customItems = cart.filter((item) => item.type === "custom");

  return {
    customer: {
      name: app.dataset.name,
      email: app.dataset.email,
      phone: app.dataset.phone,
      address: app.dataset.address,
      city: app.dataset.city,
      state: app.dataset.state,
      zip_code: app.dataset.zipCode
    },
    items: normalItems.map((item) => ({
      product_id: item.productId,
      quantity: item.quantity,
      size: item.size
    })),
    custom_requests: customItems.map((item) => ({
      design_title: item.custom.designTitle,
      color: item.custom.color,
      size: item.size,
      quantity: item.quantity,
      reference_url: item.custom.imageData ? "Imagen cargada en el configurador del navegador" : "",
      notes: [
        item.custom.notes,
        item.custom.baseSku ? `Base seleccionada: ${item.custom.baseSku} - ${item.custom.baseName}` : ""
      ].filter(Boolean).join("\n"),
      base_sku: item.custom.baseSku,
      base_name: item.custom.baseName,
      base_price: item.custom.basePrice,
      base_image: item.custom.baseImage,
      fabric: item.custom.fabric,
      shirt_type: item.custom.shirtType,
      placement: item.custom.placement,
      print_scale: item.custom.printScale,
      print_offset_x: item.custom.printOffsetX,
      print_offset_y: item.custom.printOffsetY
    })),
    payment: {
      method: app.dataset.paymentMethod,
      card_last4: app.dataset.paymentLast4
    },
    notes: ""
  };
}

function renderReviewPage() {
  const app = document.getElementById("review-app");
  if (!app) return;

  const messageNode = document.getElementById("checkout-message");
  const orderMessageNode = document.getElementById("place-order-message") || messageNode;
  const placeOrderButton = document.getElementById("place-order");
  const mongoStep = document.querySelector('[data-order-step="mongo"]');
  const odooStep = document.querySelector('[data-order-step="odoo"]');
  renderCartLines({ editable: false });

  if (placeOrderButton) {
    placeOrderButton.addEventListener("click", async () => {
      if (placeOrderButton.disabled) return;
      const cart = readCart();
      if (!cart.length) {
        orderMessageNode.textContent = "Tu carrito esta vacio.";
        return;
      }

      const originalButtonText = placeOrderButton.textContent;
      placeOrderButton.disabled = true;
      placeOrderButton.textContent = "Creando pedido...";
      orderMessageNode.textContent = "Guardando pedido en MongoDB...";
      if (mongoStep) mongoStep.textContent = "Guardando en MongoDB";
      if (odooStep) odooStep.textContent = "Odoo en espera";
      try {
        const response = await fetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(buildOrderPayloadFromReview(app))
        });
        const result = await response.json();
        if (!response.ok || !result.ok) {
          throw new Error(result.error || "No se pudo crear el pedido.");
        }

        writeCart([]);
        renderCartLines({ editable: false });
        if (mongoStep) mongoStep.textContent = "MongoDB guardado";
        if (odooStep) odooStep.textContent = result.odoo?.ok ? "Odoo sincronizado" : "Odoo en segundo plano";
        const odooMessage = result.odoo?.ok
          ? ` Se envio a Odoo con folio interno ${result.odoo.sale_order_id}.`
          : " Odoo se sincronizara en segundo plano.";
        orderMessageNode.innerHTML = `Pedido creado: <strong>${result.order.order_number}</strong>. Puedes rastrearlo en <a href="/seguimiento">seguimiento</a>.${odooMessage}`;
        window.setTimeout(() => {
          window.location.href = `/checkout/confirmacion/${encodeURIComponent(result.order.order_number)}`;
        }, 650);
      } catch (error) {
        orderMessageNode.textContent = error.message;
        if (mongoStep) mongoStep.textContent = "MongoDB sin guardar";
        if (odooStep) odooStep.textContent = "Odoo en espera";
        placeOrderButton.disabled = false;
        placeOrderButton.textContent = originalButtonText;
      }
    });
  }
}

function renderTracking(order) {
  const target = document.getElementById("tracking-result") || document.getElementById("profile-tracking-result");
  const actions = `
    <div class="button-row">
      ${order.actions?.can_cancel ? `<button class="button ghost" type="button" data-cancel-order="${order.order_number}">Cancelar pedido</button>` : ""}
      ${order.actions?.can_return ? `<button class="button ghost" type="button" data-return-order="${order.order_number}">Solicitar devolucion</button>` : ""}
      <button class="button ghost" type="button" data-print-order="${order.order_number}">Ver recibo</button>
      <a class="button ghost" href="mailto:tshirts@gmail.com?subject=Ayuda%20con%20pedido%20${encodeURIComponent(order.order_number)}">Ayuda con este pedido</a>
    </div>
  `;
  target.innerHTML = `
    <div class="form-card">
      <h2>${order.order_number}</h2>
      <p><strong>Estado actual:</strong> ${order.status}</p>
      <p><strong>Estrategia:</strong> ${order.strategy}</p>
      <p><strong>Total:</strong> ${currency(order.totals.grand_total)}</p>
      <p><strong>ETA:</strong> ${order.ship_eta}</p>
      <p><strong>ERP:</strong> ${escapeHtml(odooStatusLabel(order))}</p>
      ${order.tracking_code ? `<p><strong>Guia:</strong> ${order.tracking_code}</p>` : ""}
      ${actions}
    </div>
    <div class="form-card">
      <h2>Timeline</h2>
      <div class="stack compact">
        ${order.timeline.map((step) => `
          <div class="order-line">
            <div>
              <strong>${step.label}</strong>
              <div>${step.detail}</div>
            </div>
            <span>${step.completed_at ? "Completado" : "Pendiente"}</span>
          </div>
        `).join("")}
      </div>
    </div>
    <div class="form-card">
      <h2>Items</h2>
      <div class="stack compact">
        ${order.items.map((item) => `
          <div class="order-line">
            <div>
              <strong>${item.name}</strong>
              <div>${item.strategy} - talla ${item.size} - x${item.quantity}</div>
            </div>
            <span>${currency(item.subtotal)}</span>
          </div>
        `).join("")}
      </div>
    </div>
  `;
  bindOrderActions();
}

function bindTracking() {
  const form = document.getElementById("tracking-form");
  const input = document.getElementById("tracking-order-number");
  const message = document.getElementById("tracking-message");
  const resultTarget = document.getElementById("tracking-result") || document.getElementById("profile-tracking-result");

  async function lookupOrder(orderNumber) {
    orderNumber = String(orderNumber || "").trim().toUpperCase();
    if (!orderNumber) return;

    if (message) message.textContent = "Consultando pedido...";
    if (resultTarget) resultTarget.innerHTML = "";

    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}`);
      const result = await response.json();
      if (!response.ok || !result.ok) {
        throw new Error(result.error || "Pedido no encontrado.");
      }
      if (message) message.textContent = "";
      renderTracking(result.order);
    } catch (error) {
      if (message) message.textContent = error.message;
      if (!message && resultTarget) resultTarget.innerHTML = `<p class="status-message auth-alert">${error.message}</p>`;
    }
  }

  if (form) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      lookupOrder(input.value);
    });
  }

  if (input && input.value) {
    lookupOrder(input.value);
  }

  document.querySelectorAll("[data-track-order]").forEach((button) => {
    button.addEventListener("click", () => {
      lookupOrder(button.dataset.trackOrder);
      const target = document.getElementById("tracking-result") || document.getElementById("profile-tracking-result");
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

function printOrderReceipt(orderNumber) {
  window.print();
}

function bindOrderActions() {
  document.querySelectorAll("[data-cancel-order]").forEach((button) => {
    if (button.dataset.boundAction) return;
    button.dataset.boundAction = "true";
    button.addEventListener("click", async () => {
      const orderNumber = button.dataset.cancelOrder;
      const confirmed = window.confirm(`Quieres cancelar el pedido ${orderNumber}?`);
      if (!confirmed) return;
      button.disabled = true;
      try {
        const response = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/cancel`, { method: "POST" });
        const result = await response.json();
        if (!response.ok || !result.ok) {
          throw new Error(result.error || "No se pudo cancelar el pedido.");
        }
        renderTracking(result.order);
      } catch (error) {
        window.alert(error.message);
      } finally {
        button.disabled = false;
      }
    });
  });

  document.querySelectorAll("[data-return-order]").forEach((button) => {
    if (button.dataset.boundAction) return;
    button.dataset.boundAction = "true";
    button.addEventListener("click", async () => {
      const orderNumber = button.dataset.returnOrder;
      const confirmed = window.confirm(`Quieres solicitar devolucion del pedido ${orderNumber}?`);
      if (!confirmed) return;
      button.disabled = true;
      try {
        const response = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}/return`, { method: "POST" });
        const result = await response.json();
        if (!response.ok || !result.ok) {
          throw new Error(result.error || "No se pudo solicitar la devolucion.");
        }
        renderTracking(result.order);
      } catch (error) {
        window.alert(error.message);
      } finally {
        button.disabled = false;
      }
    });
  });

  document.querySelectorAll("[data-print-order]").forEach((button) => {
    if (button.dataset.boundAction) return;
    button.dataset.boundAction = "true";
    button.addEventListener("click", () => printOrderReceipt(button.dataset.printOrder));
  });
}

function bindScrollAnimations() {
  const animatedNodes = document.querySelectorAll(".reveal, .stagger-grid");
  if (!animatedNodes.length) return;

  if (!("IntersectionObserver" in window)) {
    animatedNodes.forEach((node) => node.classList.add("in-view"));
    return;
  }

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("in-view");
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.18 });

  animatedNodes.forEach((node) => observer.observe(node));
}

function renderCustomizer() {
  const form = document.getElementById("customizer-form");
  if (!form) return;

  const mockup = document.getElementById("shirt-mockup");
  const estimate = document.getElementById("custom-estimate");
  const message = document.getElementById("customizer-message");
  const imageInput = form.elements.design_image;
  const preview = document.getElementById("custom-image-preview");
  const printZone = document.getElementById("print-zone");
  const baseSummary = document.getElementById("custom-base-summary");
  const priceBreakdown = document.getElementById("custom-price-breakdown");
  let imageData = "";
  let printOffsetX = 0;
  let printOffsetY = 0;

  function readCustom() {
    const scaleInput = form.elements.print_scale;
    return {
      designTitle: String(form.elements.design_title.value || "").trim(),
      baseSku: String(form.dataset.baseSku || "").trim(),
      baseName: String(form.dataset.baseName || "").trim(),
      basePrice: Number(form.dataset.basePrice || 0),
      baseImage: String(form.dataset.baseImage || "").trim(),
      shirtType: form.elements.shirt_type.value,
      fabric: form.elements.fabric.value,
      placement: form.elements.placement.value,
      size: form.elements.size.value,
      color: form.elements.color.value,
      quantity: Math.max(Number(form.elements.quantity.value || 1), 1),
      notes: String(form.elements.notes.value || "").trim(),
      printScale: Math.max(Number(scaleInput?.value || 100), 55),
      printOffsetX,
      printOffsetY,
      imageData
    };
  }

  function updatePreview() {
    const custom = readCustom();
    const basePrice = Number(custom.basePrice || CUSTOM_BASE_FALLBACK_PRICE);
    const fabricPrice = CUSTOM_FABRIC_PRICES[custom.fabric] ?? 0;
    const shirtPrice = CUSTOM_SHIRT_ADDONS[custom.shirtType] ?? 0;
    const placementPrice = CUSTOM_PLACEMENT_ADDONS[custom.placement] ?? 0;
    mockup.dataset.shirt = custom.shirtType;
    mockup.dataset.placement = custom.placement;
    mockup.dataset.color = custom.color.toLowerCase();
    if (printZone) {
      printZone.style.transform = `translate(calc(-50% + ${custom.printOffsetX}px), calc(-50% + ${custom.printOffsetY}px)) scale(${custom.printScale / 100})`;
    }
    mockup.classList.toggle("has-base", Boolean(custom.baseImage));
    const basePreview = document.getElementById("base-shirt-preview");
    if (basePreview) {
      basePreview.src = custom.baseImage || "";
      basePreview.alt = custom.baseName ? `Base ${custom.baseName}` : "Base seleccionada";
    }
    estimate.textContent = currency(estimateCustomUnitPrice(custom) * custom.quantity);
    if (priceBreakdown) {
      priceBreakdown.innerHTML = `
        <div><span>Base</span><strong>${currency(basePrice)}</strong></div>
        <div><span>Tela ${labelize(custom.fabric)}</span><strong>${currency(fabricPrice)}</strong></div>
        <div><span>${labelize(custom.shirtType)}</span><strong>${currency(shirtPrice)}</strong></div>
        <div><span>${labelize(custom.placement)}</span><strong>${currency(placementPrice)}</strong></div>
        <div><span>Cantidad</span><strong>x${custom.quantity}</strong></div>
      `;
    }
    if (baseSummary) {
      baseSummary.textContent = custom.baseSku
        ? `Base seleccionada: ${custom.baseName} (${custom.baseSku}). Ahora sube tu imagen y ajusta impresion.`
        : "Selecciona una base de abajo o configura tu playera desde cero.";
    }
  }

  function selectBase(button) {
    const card = button.closest(".product-card");
    const sizeSelect = card ? card.querySelector("[data-size-select]") : null;
    const name = button.dataset.productName || "Base personalizada";
    form.dataset.baseSku = button.dataset.productSku || "";
    form.dataset.baseName = name;
    form.dataset.basePrice = button.dataset.productPrice || "0";
    form.dataset.baseImage = button.dataset.productImage || "";
    form.elements.design_title.placeholder = `Ej. Logo para ${name}`;
    if (sizeSelect) form.elements.size.value = sizeSelect.value;
    if (/oversize/i.test(name)) form.elements.shirt_type.value = "oversize";
    if (/deportiva|racing/i.test(name)) form.elements.shirt_type.value = "deportiva";
    message.textContent = `Base seleccionada: ${name}. Sube tu imagen para terminar la personalizada.`;
    updatePreview();
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function nudgePrint(direction) {
    const step = 8;
    if (direction === "up") printOffsetY -= step;
    if (direction === "down") printOffsetY += step;
    if (direction === "left") printOffsetX -= step;
    if (direction === "right") printOffsetX += step;
    updatePreview();
  }

  form.addEventListener("input", updatePreview);
  form.addEventListener("change", updatePreview);

  document.querySelectorAll("[data-select-custom-base]").forEach((button) => {
    button.addEventListener("click", () => selectBase(button));
  });

  const requestedBase = new URLSearchParams(window.location.search).get("base");
  if (requestedBase) {
    const button = Array.from(document.querySelectorAll("[data-select-custom-base]"))
      .find((node) => node.dataset.productSku === requestedBase);
    if (button) selectBase(button);
  }

  document.querySelectorAll("[data-nudge-print]").forEach((button) => {
    button.addEventListener("click", () => nudgePrint(button.dataset.nudgePrint));
  });

  document.querySelectorAll("[data-reset-print]").forEach((button) => {
    button.addEventListener("click", () => {
      printOffsetX = 0;
      printOffsetY = 0;
      if (form.elements.print_scale) form.elements.print_scale.value = "100";
      updatePreview();
    });
  });

  if (printZone) {
    let dragState = null;
    printZone.addEventListener("pointerdown", (event) => {
      dragState = {
        startX: event.clientX,
        startY: event.clientY,
        originalX: printOffsetX,
        originalY: printOffsetY
      };
      printZone.setPointerCapture(event.pointerId);
    });
    printZone.addEventListener("pointermove", (event) => {
      if (!dragState) return;
      printOffsetX = dragState.originalX + Math.round(event.clientX - dragState.startX);
      printOffsetY = dragState.originalY + Math.round(event.clientY - dragState.startY);
      updatePreview();
    });
    printZone.addEventListener("pointerup", () => {
      dragState = null;
    });
    printZone.addEventListener("pointercancel", () => {
      dragState = null;
    });
  }

  imageInput.addEventListener("change", () => {
    const file = imageInput.files && imageInput.files[0];
    if (!file) return;
    if (file.size > 1600000) {
      message.textContent = "Usa una imagen menor a 1.6 MB para que el carrito no se vuelva pesado.";
      imageInput.value = "";
      return;
    }
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      imageData = String(reader.result || "");
      preview.src = imageData;
      preview.classList.add("visible");
      message.textContent = "";
      updatePreview();
    });
    reader.readAsDataURL(file);
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const custom = readCustom();
    if (!custom.designTitle) {
      message.textContent = "Ponle un nombre al diseno.";
      return;
    }
    if (!custom.imageData) {
      message.textContent = "Agrega una imagen para generar la vista previa.";
      return;
    }
    addCustomToCart(custom, false);
    message.innerHTML = 'Personalizada agregada. <a href="/checkout">Ir al carrito</a>.';
  });

  updatePreview();
}

function bindCatalogFilters() {
  const tools = document.querySelector("[data-catalog-tools]");
  const grid = document.querySelector("[data-catalog-grid]");
  if (!tools || !grid) return;

  const searchInput = tools.querySelector("[data-catalog-search]");
  const strategySelect = tools.querySelector("[data-catalog-strategy]");
  const priceSelect = tools.querySelector("[data-catalog-price]");
  const emptyState = document.querySelector("[data-catalog-empty]");
  const cards = Array.from(grid.querySelectorAll("[data-product-card]"));

  function applyFilters() {
    const query = String(searchInput?.value || "").trim().toLowerCase();
    const strategy = String(strategySelect?.value || "");
    const maxPrice = Number(priceSelect?.value || 0);
    let visibleCount = 0;

    cards.forEach((card) => {
      const haystack = `${card.dataset.name || ""} ${card.dataset.category || ""}`;
      const price = Number(card.dataset.price || 0);
      const matchesQuery = !query || haystack.includes(query);
      const matchesStrategy = !strategy || card.dataset.strategy === strategy;
      const matchesPrice = !maxPrice || price <= maxPrice;
      const visible = matchesQuery && matchesStrategy && matchesPrice;
      card.hidden = !visible;
      if (visible) visibleCount += 1;
    });

    if (emptyState) emptyState.hidden = visibleCount > 0;
  }

  [searchInput, strategySelect, priceSelect].forEach((node) => {
    if (!node) return;
    node.addEventListener("input", applyFilters);
    node.addEventListener("change", applyFilters);
  });

  applyFilters();
}

function renderOutfitRecommender() {
  const root = document.getElementById("outfit-recommender");
  if (!root) return;

  const form = document.getElementById("outfit-form");
  const message = document.getElementById("outfit-message");
  const resultsNode = document.getElementById("outfit-results");
  if (!form || !resultsNode) return;

  function recommendationCard(product, index) {
    const sizes = Array.isArray(product.sizes) && product.sizes.length ? product.sizes : ["M"];
    const sizeOptions = sizes.map((size) => `<option value="${escapeHtml(size)}">${escapeHtml(size)}</option>`).join("");
    const canAddDirectly = product.strategy === "push";
    const actionMarkup = canAddDirectly
      ? `
        <button class="button primary" data-add-cart data-product-id="${escapeHtml(product.id)}" data-product-name="${escapeHtml(product.name)}" data-product-price="${product.price}">Agregar</button>
        <button class="button ghost" data-buy-now data-product-id="${escapeHtml(product.id)}" data-product-name="${escapeHtml(product.name)}" data-product-price="${product.price}">Comprar ahora</button>
      `
      : `<a class="button primary" href="/personaliza?base=${encodeURIComponent(product.sku)}">Personalizar con esta base</a>`;

    return `
      <article class="product-card recommendation-card">
        <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}">
        <div class="card-body">
          <div class="card-top">
            <span class="badge ${product.strategy === "push" ? "push" : "pull"}">Opcion ${index + 1}</span>
            <span class="stock-label">${Math.round(product.match_score || 0)} pts</span>
          </div>
          <h3>${escapeHtml(product.name)}</h3>
          <p>${escapeHtml(product.match_reason || product.description)}</p>
          <div class="product-meta">
            <strong>${escapeHtml(product.price_label)}</strong>
            <span>${product.strategy === "push" ? `Disponible ${product.stock}` : "Solo bajo pedido"}</span>
          </div>
          <label class="field-label">Talla</label>
          <select data-size-select>${sizeOptions}</select>
          <div class="button-row">${actionMarkup}</div>
        </div>
      </article>
    `;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    message.textContent = "Buscando combinaciones en el catalogo...";
    resultsNode.innerHTML = "";

    try {
      const response = await fetch("/api/recommendations/outfit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          style: formData.get("style"),
          color: formData.get("color"),
          occasion: formData.get("occasion"),
          vibe: formData.get("vibe"),
          description: formData.get("description")
        })
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        throw new Error(result.error || "No se pudieron generar recomendaciones.");
      }
      resultsNode.innerHTML = result.recommendations.map(recommendationCard).join("");
      bindCartButtons(resultsNode);
      message.textContent = "Listo. Estas 3 opciones tienen mejor match con tu outfit.";
    } catch (error) {
      message.textContent = error.message;
    }
  });
}

function renderAdmin() {
  const root = document.getElementById("admin-app");
  if (!root) return;

  const metricsNode = document.getElementById("admin-metrics");
  const topSellersNode = document.getElementById("top-sellers");
  const abcNode = document.getElementById("abc-summary");
  const lowStockNode = document.getElementById("low-stock");
  const recentOrdersNode = document.getElementById("recent-orders");
  const statusForm = document.getElementById("admin-status-form");
  const statusMessage = document.getElementById("admin-status-message");
  const odooStatusMessage = document.getElementById("odoo-status-message");
  const odooStatusDetails = document.getElementById("odoo-status-details");
  const odooTestButton = document.getElementById("odoo-test-connection");
  const odooSyncForm = document.getElementById("odoo-sync-form");
  const odooSyncResult = document.getElementById("odoo-sync-result");

  async function loadDashboard() {
    const response = await fetch("/api/dashboard");
    const result = await response.json();
    if (!response.ok || !result.ok) {
      throw new Error(result.error || "No se pudo cargar el dashboard.");
    }
    return result.dashboard;
  }

  async function loadOdooStatus() {
    const response = await fetch("/api/admin/odoo/status");
    const result = await response.json();
    if (!response.ok && !result.message) {
      throw new Error(result.message || result.error || "No se pudo consultar Odoo.");
    }
    return result;
  }

  function drawDashboard(data) {
    metricsNode.innerHTML = `
      <div class="metric-tile"><span>Pedidos</span><strong>${data.metrics.total_orders}</strong></div>
      <div class="metric-tile"><span>Ingresos</span><strong>${data.metrics.total_revenue}</strong></div>
      <div class="metric-tile"><span>Ticket promedio</span><strong>${data.metrics.avg_ticket}</strong></div>
      <div class="metric-tile"><span>Pedidos pull/hibridos</span><strong>${data.metrics.custom_orders}</strong></div>
      <div class="metric-tile"><span>Salud inventario</span><strong>${data.metrics.inventory_health}%</strong></div>
    `;

    topSellersNode.innerHTML = data.top_sellers.map((item) => `
      <div class="bar-shell">
        <div class="bar-row">
          <strong>${item.name}</strong>
          <span>${item.sold_count} ventas</span>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${item.bar_width}%"></div></div>
      </div>
    `).join("");

    abcNode.innerHTML = data.abc_summary.map((item) => `
      <div class="order-line">
        <div><strong>Clase ${item.class_name}</strong><div>${item.strategy_mix}</div></div>
        <span>${item.count} producto(s)</span>
      </div>
    `).join("");

    lowStockNode.innerHTML = data.low_stock.length
      ? data.low_stock.map((item) => `
          <div class="order-line">
            <div><strong>${item.name}</strong><div>Stock ${item.stock} / seguridad ${item.safety_stock}</div></div>
            <span>Clase ${item.abc_class}</span>
          </div>
        `).join("")
      : '<div class="order-line"><span>Sin alertas de stock critico.</span></div>';

    recentOrdersNode.innerHTML = data.recent_orders.length
      ? data.recent_orders.map((order) => `
          <div class="order-line">
            <div>
              <strong>${order.order_number}</strong>
              <div>${escapeHtml(order.customer.name)} - ${escapeHtml(order.status)}</div>
              <div class="odoo-status ${order.odoo_sync_status || "pending"}">Odoo: ${escapeHtml(odooStatusLabel(order))}</div>
              ${order.odoo_sync_error ? `<div>${escapeHtml(order.odoo_sync_error)}</div>` : ""}
            </div>
            <div class="stack compact">
              <span>${currency(order.totals.grand_total)}</span>
              ${order.odoo_sync_status !== "synced" ? `<button class="button ghost" type="button" data-retry-odoo="${order.order_number}">Reenviar a Odoo</button>` : ""}
            </div>
          </div>
        `).join("")
      : '<div class="order-line"><span>Sin pedidos recientes.</span></div>';
  }

  function drawOdooStatus(status) {
    if (odooStatusMessage) odooStatusMessage.textContent = status.message;
    if (!odooStatusDetails) return;
    const values = {
      configured: status.configured ? "si" : "no",
      authenticated: status.authenticated ? "ok" : "pendiente",
      server_version: status.server_version || "sin version",
      last_error: status.last_error || "ninguno"
    };
    Object.entries(values).forEach(([key, value]) => {
      const node = odooStatusDetails.querySelector(`[data-odoo-field="${key}"]`);
      if (node) node.textContent = value;
    });
  }

  statusForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(statusForm);
    const orderNumber = String(formData.get("order_number") || "").trim().toUpperCase();
    statusMessage.textContent = "Actualizando pedido...";

    try {
      const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderNumber)}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: formData.get("status"),
          note: formData.get("note")
        })
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        throw new Error(result.error || "No se pudo actualizar el pedido.");
      }
      statusMessage.textContent = `Pedido ${result.order.order_number} actualizado a ${result.order.status}.`;
      statusForm.reset();
      const dashboard = await loadDashboard();
      drawDashboard(dashboard);
    } catch (error) {
      statusMessage.textContent = error.message;
    }
  });

  if (odooSyncForm) {
    odooSyncForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const formData = new FormData(odooSyncForm);
      odooSyncResult.textContent = "Sincronizando productos desde Odoo...";

      try {
        const response = await fetch("/api/admin/odoo/sync-products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prune_missing: formData.get("prune_missing") === "on"
          })
        });
        const result = await response.json();
        if (!response.ok || !result.ok) {
          throw new Error(result.error || "No se pudo sincronizar con Odoo.");
        }
        drawOdooStatus(result.odoo);
        odooSyncResult.textContent = `Productos sincronizados: ${result.result.synced_count}. Omitidos: ${result.result.skipped_count || 0}. Total local: ${result.result.current_count}.`;
        const dashboard = await loadDashboard();
        drawDashboard(dashboard);
      } catch (error) {
        odooSyncResult.textContent = error.message;
      }
    });
  }

  if (odooTestButton) {
    odooTestButton.addEventListener("click", async () => {
      odooTestButton.disabled = true;
      odooStatusMessage.textContent = "Probando conexion con Odoo...";
      try {
        const status = await loadOdooStatus();
        drawOdooStatus(status);
      } catch (error) {
        odooStatusMessage.textContent = error.message;
      } finally {
        odooTestButton.disabled = false;
      }
    });
  }

  if (recentOrdersNode) {
    recentOrdersNode.addEventListener("click", async (event) => {
      const button = event.target.closest("[data-retry-odoo]");
      if (!button) return;
      const orderNumber = button.dataset.retryOdoo;
      button.disabled = true;
      button.textContent = "Reenviando...";
      try {
        const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderNumber)}/odoo/retry`, {
          method: "POST",
          headers: { "Content-Type": "application/json" }
        });
        const result = await response.json();
        if (!response.ok || !result.ok) {
          throw new Error(result.error || result.odoo?.message || "No se pudo reenviar a Odoo.");
        }
        statusMessage.textContent = result.odoo?.ok
          ? `Pedido ${result.order.order_number} sincronizado con Odoo.`
          : `Pedido ${result.order.order_number}: ${result.odoo?.message || "Odoo no acepto el pedido."}`;
        const dashboard = await loadDashboard();
        drawDashboard(dashboard);
        loadOdooStatus().then(drawOdooStatus).catch(() => {});
      } catch (error) {
        statusMessage.textContent = error.message;
        button.disabled = false;
        button.textContent = "Reenviar a Odoo";
      }
    });
  }

  loadDashboard().then(drawDashboard).catch((error) => {
    statusMessage.textContent = error.message;
  });
  loadOdooStatus()
    .then((status) => {
      drawOdooStatus(status);
    })
    .catch((error) => {
      if (odooStatusMessage) odooStatusMessage.textContent = error.message;
    });
}

document.addEventListener("DOMContentLoaded", () => {
  syncCartBadge();
  bindCartButtons();
  renderCustomizer();
  bindCatalogFilters();
  renderOutfitRecommender();
  renderCartPage();
  renderReviewPage();
  bindTracking();
  bindOrderActions();
  bindScrollAnimations();
  renderAdmin();
});

