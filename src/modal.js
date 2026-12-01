import "./modal.css";

// Lightweight styled dialog that replaces window.alert() for status notices.
// Content is set via textContent only, so messages can never inject markup.
const ICONS = { success: "✓", error: "!", info: "i", warning: "?" };

// Safari lacks <dialog closedby>. Press and release must both be outside the box,
// so a text-selection drag that ends on the backdrop does not dismiss.
function lightDismissFallback(dialog) {
  const outside = (event) => {
    const box = dialog.getBoundingClientRect();
    return (
      event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom
    );
  };
  let pressedOutside = false;
  dialog.addEventListener("pointerdown", (event) => {
    pressedOutside = outside(event);
  });
  dialog.addEventListener("pointerup", (event) => {
    if (pressedOutside && outside(event)) dialog.close();
  });
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// stats: [{ label, value }]. Resolves true when the primary button is used and
// false when dismissed (Esc, backdrop click or the cancel button). Passing
// cancelText adds a cancel button and focuses it first (safe default).
export function showModal({
  type = "info",
  title,
  message = "",
  stats = [],
  buttonText = "Done",
  cancelText = "",
}) {
  // Only one status dialog at a time
  document.querySelector("dialog.modal-dialog[open]")?.close();

  return new Promise((resolve) => {
    const dialog = element("dialog", `modal-dialog modal-${type}`);
    dialog.setAttribute("closedby", "any");
    if (type === "error") dialog.setAttribute("role", "alertdialog");

    const titleId = `modal-title-${Date.now()}`;
    const heading = element("h2", "modal-title", title);
    heading.id = titleId;
    dialog.setAttribute("aria-labelledby", titleId);

    dialog.append(element("div", "modal-icon", ICONS[type] || ICONS.info), heading);

    if (message) dialog.append(element("p", "modal-message", message));

    if (stats.length > 0) {
      const grid = element("div", "modal-stats");
      for (const { label, value } of stats) {
        const tile = element("div", "modal-stat");
        tile.append(
          element("span", "modal-stat-value", String(value)),
          element("span", "modal-stat-label", label)
        );
        grid.append(tile);
      }
      dialog.append(grid);
    }

    const button = element("button", "modal-button", buttonText);
    button.type = "button";
    const buttons = [button];
    const actions = element("div", "modal-actions");
    if (cancelText) {
      const cancel = element("button", "modal-button modal-button-secondary", cancelText);
      cancel.type = "button";
      cancel.addEventListener("click", () => dialog.close());
      buttons.unshift(cancel);
    }
    buttons[0].autofocus = true;
    actions.append(...buttons);
    dialog.append(actions);

    button.addEventListener("click", () => dialog.close("confirm"));
    // Esc and backdrop dismissal leave returnValue empty
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "confirm");
    });
    if (!("closedBy" in HTMLDialogElement.prototype)) lightDismissFallback(dialog);

    document.body.append(dialog);
    dialog.showModal();
  });
}

// Styled replacement for window.confirm(); resolves true only on the primary button.
export function showConfirm({
  title,
  message,
  stats,
  confirmText = "Confirm",
  cancelText = "Cancel",
}) {
  return showModal({
    type: "warning",
    title,
    message,
    stats,
    buttonText: confirmText,
    cancelText,
  });
}
