import {
  messageAuthorsService,
  type MessageAuthor,
  type MessageAuthorsService,
} from "./message-authors";

export const MESSAGE_AUTHOR_ELEMENT_NAME = "codex-web-message-author";

type AuthorService = Pick<MessageAuthorsService, "get" | "subscribe">;

function renderAuthor(
  element: HTMLElement,
  author: MessageAuthor | null,
): void {
  element.replaceChildren();
  if (!author) {
    element.style.display = "none";
    element.removeAttribute("title");
    return;
  }

  element.style.display = "flex";
  const labelText = author.display_name
    ? `${author.display_name} · @${author.username}`
    : `@${author.username}`;
  const isPreview = element.getAttribute("variant") === "preview";
  element.className = isPreview
    ? "mt-1 w-full items-center justify-end px-0.5 text-right text-[11px] leading-4 text-token-description-foreground"
    : "mb-0.5 max-w-[77%] items-center justify-end gap-1.5 px-1 text-xs text-token-description-foreground";
  element.title = labelText;

  if (!isPreview && author.avatar_url) {
    const avatar = document.createElement("img");
    avatar.alt = "";
    avatar.className = "size-4 shrink-0 rounded-full object-cover";
    avatar.referrerPolicy = "no-referrer";
    avatar.src = author.avatar_url;
    avatar.addEventListener("error", () => avatar.remove(), { once: true });
    element.append(avatar);
  }

  const label = document.createElement("span");
  label.className = isPreview ? "max-w-full truncate" : "max-w-64 truncate";
  label.textContent = labelText;
  element.append(label);
}

export function bindMessageAuthorElement(
  element: HTMLElement,
  messageId: string,
  service: AuthorService = messageAuthorsService,
): () => void {
  let connected = true;
  const update = (author: MessageAuthor | null): void => {
    if (connected) {
      renderAuthor(element, author);
    }
  };
  const unsubscribe = service.subscribe(messageId, update);
  void service.get(messageId).then(update);
  return () => {
    connected = false;
    unsubscribe();
    renderAuthor(element, null);
  };
}

class CodexWebMessageAuthorElement extends HTMLElement {
  static readonly observedAttributes = ["message-id", "variant"];
  private cleanup: (() => void) | null = null;

  connectedCallback(): void {
    this.bind();
  }

  disconnectedCallback(): void {
    this.cleanup?.();
    this.cleanup = null;
  }

  attributeChangedCallback(): void {
    if (this.isConnected) {
      this.bind();
    }
  }

  private bind(): void {
    this.cleanup?.();
    this.cleanup = null;
    const messageId = this.getAttribute("message-id")?.trim();
    if (!messageId) {
      renderAuthor(this, null);
      return;
    }
    this.cleanup = bindMessageAuthorElement(this, messageId);
  }
}

export function registerMessageAuthorElement(): void {
  if (!customElements.get(MESSAGE_AUTHOR_ELEMENT_NAME)) {
    customElements.define(
      MESSAGE_AUTHOR_ELEMENT_NAME,
      CodexWebMessageAuthorElement,
    );
  }
}
