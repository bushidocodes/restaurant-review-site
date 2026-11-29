import { beforeEach, describe, expect, it, vi } from "vitest";
import restaurantHtml from "../restaurant.html?raw";
import CreateReviewModal from "./CreateReviewModal";

function mountReviewForm(): void {
  document.body.innerHTML = new DOMParser().parseFromString(
    restaurantHtml,
    "text/html"
  ).body.innerHTML;
}

function fillReviewForm(comments = "Loved the noodles\nWould return"): void {
  (document.querySelector("#name") as HTMLInputElement).value = "Ada";
  (document.querySelector("#rating") as HTMLInputElement).value = "5";
  (document.querySelector("#comments") as HTMLTextAreaElement).value = comments;
}

function form(): HTMLFormElement {
  return document.querySelector("#create-review-form") as HTMLFormElement;
}

function commentsField(): HTMLTextAreaElement {
  return document.querySelector("#comments") as HTMLTextAreaElement;
}

function openModal(modal: CreateReviewModal): void {
  vi.useFakeTimers();
  modal.open();
  vi.advanceTimersByTime(50);
  vi.useRealTimers();
}

describe("CreateReviewModal", () => {
  beforeEach(() => {
    mountReviewForm();
  });

  it("keeps the form open when Enter is pressed in the comment box", () => {
    const onSubmit = vi.fn();
    const modal = new CreateReviewModal({ restaurantID: "3", onSubmit });
    openModal(modal);
    fillReviewForm();

    const comments = commentsField();
    comments.focus();
    const event = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true
    });
    comments.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(modal.modal.hasAttribute("hidden")).toBe(false);
    expect(modal.modal.style.transform).toBe("translateY(0px)");
    expect(comments.value).toBe("Loved the noodles\nWould return");
  });

  it("does not submit from Cancel or Reset", () => {
    const onSubmit = vi.fn();
    const modal = new CreateReviewModal({ restaurantID: "3", onSubmit });
    openModal(modal);
    fillReviewForm();

    const cancel = document.querySelector(
      "#close-create-review-modal-btn"
    ) as HTMLButtonElement;
    const reset = document.querySelector(
      '#create-review-form button[type="reset"]'
    ) as HTMLButtonElement;
    const submitButtons = [
      ...document.querySelectorAll<HTMLButtonElement>(
        "#create-review-form button"
      )
    ].filter((button) => button.type === "submit");

    expect(cancel.type).toBe("button");
    expect(reset.type).toBe("reset");
    expect(submitButtons.map((button) => button.id)).toEqual([
      "create-review-submit-btn"
    ]);

    for (const control of [cancel, reset]) {
      control.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          bubbles: true,
          cancelable: true
        })
      );
    }
    expect(onSubmit).not.toHaveBeenCalled();
    expect(modal.modal.style.transform).toBe("translateY(0px)");

    reset.click();
    expect((document.querySelector("#name") as HTMLInputElement).value).toBe(
      ""
    );
    expect(commentsField().value).toBe("");
    expect(onSubmit).not.toHaveBeenCalled();

    cancel.click();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(modal.modal.style.transform).toBe("translateY(100vh)");
  });

  it("submits from the submit button and closes only after the post resolves", async () => {
    let resolvePost: (() => void) | undefined;
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolvePost = resolve;
        })
    );
    const modal = new CreateReviewModal({ restaurantID: "8", onSubmit });
    fillReviewForm();

    const submitButton = document.querySelector(
      "#create-review-submit-btn"
    ) as HTMLButtonElement;
    form().requestSubmit(submitButton);
    form().requestSubmit(submitButton);

    expect(onSubmit).toHaveBeenCalledOnce();
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Ada",
      restaurant_id: 8,
      rating: 5,
      comments: "Loved the noodles\nWould return"
    });
    expect(modal.modal.style.transform).not.toBe("translateY(100vh)");
    expect(commentsField().value).toBe("Loved the noodles\nWould return");

    resolvePost?.();
    await vi.waitFor(() => {
      expect(modal.modal.style.transform).toBe("translateY(100vh)");
    });
    expect(commentsField().value).toBe("");
    expect(modal.submitting).toBe(false);
  });

  it("keeps the entered review when the post fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onSubmit = vi.fn().mockRejectedValue(new Error("network"));
    const modal = new CreateReviewModal({ restaurantID: "8", onSubmit });
    fillReviewForm();

    form().requestSubmit();
    await onSubmit.mock.results[0]?.value.catch(() => undefined);

    expect(onSubmit).toHaveBeenCalledOnce();
    expect(modal.modal.style.transform).not.toBe("translateY(100vh)");
    expect(commentsField().value).toBe("Loved the noodles\nWould return");
    expect(modal.submitting).toBe(false);
  });

  it.each([null, "0", "-2", "1.5", "abc"])(
    "does not submit when the restaurant id is %s",
    async (restaurantID: string | null) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const onSubmit = vi.fn();
      const modal = new CreateReviewModal({ restaurantID, onSubmit });
      fillReviewForm();

      form().requestSubmit();
      await Promise.resolve();

      expect(onSubmit).not.toHaveBeenCalled();
      expect(modal.modal.style.transform).not.toBe("translateY(100vh)");
      expect(commentsField().value).toBe("Loved the noodles\nWould return");
    }
  );

  it("wraps Tab inside the dialog and still closes on Escape", () => {
    const onSubmit = vi.fn();
    const modal = new CreateReviewModal({ restaurantID: "3", onSubmit });
    const name = document.querySelector("#name") as HTMLInputElement;
    const submit = document.querySelector(
      "#create-review-submit-btn"
    ) as HTMLButtonElement;
    openModal(modal);

    submit.focus();
    submit.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        bubbles: true,
        cancelable: true
      })
    );
    expect(document.activeElement).toBe(name);

    name.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        bubbles: true,
        cancelable: true,
        shiftKey: true
      })
    );
    expect(document.activeElement).toBe(submit);

    commentsField().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
    );
    expect(modal.modal.style.transform).toBe("translateY(100vh)");
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
