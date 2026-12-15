import { afterEach, describe, expect, it } from "vitest";

import type { Env } from "../src/env";
import { AppError } from "../src/errors";
import { buildOtpEmail, createEmailDriver, type EmailMessage } from "../src/libs/email";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function asEnv(partial: Partial<Env>): Env {
  return partial as Env;
}

/** Ejecuta y devuelve el `AppError` lanzado (o falla el test). */
function captureAppError(fn: () => unknown): AppError {
  try {
    fn();
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error("La llamada debía lanzar AppError");
}

interface FetchCall {
  url: string;
  init: RequestInit | undefined;
}

/** Sustituye `fetch` por un mock que no toca la red y registra cada llamada. */
function mockFetch(response: () => Response): FetchCall[] {
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return response();
  }) as unknown as typeof fetch;
  return calls;
}

const message: EmailMessage = buildOtpEmail({
  to: "duena@example.com",
  code: "123456",
  minutes: 10,
});

describe("EMAIL_DRIVER=resend en local", () => {
  it("devuelve el driver resend cuando la configuración está completa", () => {
    const driver = createEmailDriver(
      asEnv({
        ENVIRONMENT: "local",
        EMAIL_DRIVER: "resend",
        RESEND_API_KEY: "re_test",
        EMAIL_FROM: "TuCatálogo <no-reply@localhost>",
      }),
    );
    expect(driver.name).toBe("resend");
  });

  it("503 si falta RESEND_API_KEY, también en local", () => {
    const error = captureAppError(() =>
      createEmailDriver(
        asEnv({
          ENVIRONMENT: "local",
          EMAIL_DRIVER: "resend",
          EMAIL_FROM: "TuCatálogo <no-reply@localhost>",
        }),
      ),
    );
    expect(error.code).toBe("SERVICE_UNAVAILABLE");
  });

  it("503 si falta el remitente, también en local", () => {
    const error = captureAppError(() =>
      createEmailDriver(
        asEnv({
          ENVIRONMENT: "local",
          EMAIL_DRIVER: "resend",
          RESEND_API_KEY: "re_test",
        }),
      ),
    );
    expect(error.code).toBe("SERVICE_UNAVAILABLE");
  });

  it("RESEND_FROM tiene prioridad sobre EMAIL_FROM", async () => {
    const calls = mockFetch(() => new Response(JSON.stringify({ id: "email_1" }), { status: 200 }));
    const driver = createEmailDriver(
      asEnv({
        ENVIRONMENT: "local",
        EMAIL_DRIVER: "resend",
        RESEND_API_KEY: "re_test",
        RESEND_FROM: "TuCatálogo <no-reply@resend.example>",
        EMAIL_FROM: "TuCatálogo <no-reply@localhost>",
      }),
    );

    await driver.send(message);

    expect(calls).toHaveLength(1);
    const body = JSON.parse(String(calls[0]!.init?.body)) as { from: string };
    expect(body.from).toBe("TuCatálogo <no-reply@resend.example>");
  });

  it("envía POST a Resend con Bearer, JSON y el cuerpo esperado", async () => {
    const calls = mockFetch(() => new Response(JSON.stringify({ id: "email_1" }), { status: 200 }));
    const driver = createEmailDriver(
      asEnv({
        ENVIRONMENT: "local",
        EMAIL_DRIVER: "resend",
        RESEND_API_KEY: "re_test",
        RESEND_FROM: "TuCatálogo <no-reply@resend.example>",
      }),
    );

    await driver.send(message);

    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.url).toBe("https://api.resend.com/emails");
    expect(call.init?.method).toBe("POST");

    const headers = new Headers(call.init?.headers);
    expect(headers.get("authorization")).toBe("Bearer re_test");
    expect(headers.get("content-type")).toBe("application/json");

    expect(JSON.parse(String(call.init?.body))).toEqual({
      from: "TuCatálogo <no-reply@resend.example>",
      to: [message.to],
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
  });

  it("respuesta no-OK de Resend lanza SERVICE_UNAVAILABLE (no éxito silencioso)", async () => {
    mockFetch(
      () =>
        new Response(JSON.stringify({ message: "API key is invalid" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        }),
    );
    const driver = createEmailDriver(
      asEnv({
        ENVIRONMENT: "local",
        EMAIL_DRIVER: "resend",
        RESEND_API_KEY: "re_invalid",
        EMAIL_FROM: "TuCatálogo <no-reply@localhost>",
      }),
    );

    await expect(driver.send(message)).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
  });
});
