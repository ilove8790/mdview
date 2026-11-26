import type { FavoriteKind } from "./types";

export interface ConfirmButtonSpec {
  id: string;
  label: string;
  variant: "primary" | "danger" | "secondary";
}

export interface ConfirmModalOptions {
  title: string;
  message: string;
  buttons: ConfirmButtonSpec[];
  cancelId?: string;
}

export interface FavoriteModalOptions {
  path: string;
  defaultName: string;
  defaultKind: FavoriteKind;
  lockKind?: boolean;
}

/** 1~3개의 선택 버튼을 제공하는 앱 내 확인/경고 모달 표시 */
export function showConfirmModal(options: ConfirmModalOptions): Promise<string> {
  const modal = document.getElementById("confirm-modal") as HTMLElement;
  const titleEl = document.getElementById("confirm-modal-title") as HTMLElement;
  const messageEl = document.getElementById("confirm-modal-message") as HTMLElement;
  const footerEl = document.getElementById("confirm-modal-footer") as HTMLElement;
  const closeBtn = document.getElementById("btn-confirm-close") as HTMLButtonElement;

  const cancelId = options.cancelId ?? options.buttons[options.buttons.length - 1]?.id ?? "cancel";

  titleEl.textContent = options.title;
  messageEl.textContent = options.message;
  footerEl.innerHTML = "";

  return new Promise<string>((resolve) => {
    let settled = false;

    const cleanup = (result: string) => {
      if (settled) return;
      settled = true;
      modal.classList.add("hidden");
      closeBtn.removeEventListener("click", onClose);
      modal.removeEventListener("click", onBackdrop);
      window.removeEventListener("keydown", onKeyDown, true);
      resolve(result);
    };

    const onClose = () => cleanup(cancelId);
    const onBackdrop = (event: MouseEvent) => {
      if (event.target === modal) {
        cleanup(cancelId);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        cleanup(cancelId);
      }
    };

    options.buttons.forEach((btnSpec, index) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = btnSpec.label;
      btn.className =
        btnSpec.variant === "primary"
          ? "btn-primary"
          : btnSpec.variant === "danger"
            ? "btn-danger"
            : "btn-secondary";
      btn.addEventListener("click", () => cleanup(btnSpec.id));
      footerEl.appendChild(btn);

      if (index === 0) {
        queueMicrotask(() => btn.focus());
      }
    });

    closeBtn.addEventListener("click", onClose);
    modal.addEventListener("click", onBackdrop);
    window.addEventListener("keydown", onKeyDown, true);
    modal.classList.remove("hidden");
  });
}

/** 알림 전용 단일 확인 모달 */
export async function showAlertModal(title: string, message: string): Promise<void> {
  await showConfirmModal({
    title,
    message,
    buttons: [{ id: "ok", label: "확인", variant: "primary" }],
    cancelId: "ok",
  });
}

/** 즐겨찾기 별칭 및 분류(folder/project/file) 입력 모달 */
export function showFavoriteModal(
  options: FavoriteModalOptions
): Promise<{ name: string; kind: FavoriteKind } | null> {
  const modal = document.getElementById("favorite-modal") as HTMLElement;
  const pathInput = document.getElementById("favorite-path-input") as HTMLInputElement;
  const nameInput = document.getElementById("favorite-name-input") as HTMLInputElement;
  const kindSelect = document.getElementById("favorite-kind-select") as HTMLSelectElement;
  const closeBtn = document.getElementById("btn-favorite-close") as HTMLButtonElement;
  const cancelBtn = document.getElementById("btn-favorite-cancel") as HTMLButtonElement;
  const saveBtn = document.getElementById("btn-favorite-save") as HTMLButtonElement;

  pathInput.value = options.path;
  nameInput.value = options.defaultName;
  kindSelect.value = options.defaultKind;
  kindSelect.disabled = Boolean(options.lockKind);

  return new Promise((resolve) => {
    let settled = false;

    const cleanup = (result: { name: string; kind: FavoriteKind } | null) => {
      if (settled) return;
      settled = true;
      modal.classList.add("hidden");
      closeBtn.removeEventListener("click", onCancel);
      cancelBtn.removeEventListener("click", onCancel);
      saveBtn.removeEventListener("click", onSave);
      modal.removeEventListener("click", onBackdrop);
      nameInput.removeEventListener("keydown", onNameKeyDown);
      window.removeEventListener("keydown", onKeyDown, true);
      resolve(result);
    };

    const onCancel = () => cleanup(null);
    const onSave = () => {
      const trimmed = nameInput.value.trim() || options.defaultName;
      cleanup({
        name: trimmed,
        kind: kindSelect.value as FavoriteKind,
      });
    };
    const onBackdrop = (event: MouseEvent) => {
      if (event.target === modal) {
        onCancel();
      }
    };
    const onNameKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Enter") {
        event.preventDefault();
        onSave();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }
    };

    closeBtn.addEventListener("click", onCancel);
    cancelBtn.addEventListener("click", onCancel);
    saveBtn.addEventListener("click", onSave);
    modal.addEventListener("click", onBackdrop);
    nameInput.addEventListener("keydown", onNameKeyDown);
    window.addEventListener("keydown", onKeyDown, true);

    modal.classList.remove("hidden");
    queueMicrotask(() => {
      nameInput.focus();
      nameInput.select();
    });
  });
}
