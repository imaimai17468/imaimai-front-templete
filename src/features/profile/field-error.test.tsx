// @vitest-environment jsdom
import { describe, expect, it } from "vite-plus/test";
import { render } from "@/shared/testing/render";
import { FieldError } from "./field-error.tsx";

describe(FieldError, () => {
  it("should show the message under the id the field points at when the field was refused", () => {
    const { container } = render(
      <FieldError id="name-error" message="Name is required" />
    );

    expect(container.querySelector("#name-error")?.textContent).toBe(
      "Name is required"
    );
  });

  it("should render nothing when the field was not refused", () => {
    const { container } = render(
      <FieldError id="name-error" message={undefined} />
    );

    expect(container.childElementCount).toBe(0);
  });
});
